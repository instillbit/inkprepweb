import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from './firebase';
import type {
  AppStats,
  ChunkAttempt,
  ChunkCursor,
  ChunkPage,
  ChunkSize,
  DataSourceMode,
  Question,
  SavedQuestionRecord,
  SubjectTaxonomy,
  SyncProgress,
  UserPreferences,
} from '../types';

const LOCAL_PREFS_KEY = 'inkprep_preferences_v1';
const LOCAL_SAVED_KEY = 'inkprep_saved_v1';
const LOCAL_ATTEMPTS_KEY = 'inkprep_attempts_v1';

let taxonomyCache: { subjects: SubjectTaxonomy[]; stats: AppStats; source: DataSourceMode } | null =
  null;

function sanitizeQuestionForFirestore(q: Question): Question {
  const options = Array.isArray(q.options) ? q.options.slice(0, 6).map(String) : [];
  const explanation = String(q.explanation || '').slice(0, 16000);
  const imageUrl = q.imageUrl ? String(q.imageUrl).slice(0, 1000) : null;
  const section =
    q.section === 'upsc' || q.section === 'random' || q.section === 'bpsc' || q.section === 'uppcs'
      ? q.section
      : 'upsc';

  return {
    id: String(q.id).slice(0, 128),
    question: String(q.question || '').slice(0, 12000),
    options,
    answer: String(q.answer || '').slice(0, 2000),
    answerIndex:
      typeof q.answerIndex === 'number' && q.answerIndex >= -1 && q.answerIndex <= 5
        ? q.answerIndex
        : -1,
    answerLetter: String(q.answerLetter || '').slice(0, 2),
    explanation,
    subjectSlug: String(q.subjectSlug || 'general').toLowerCase().slice(0, 80),
    subjectName: String(q.subjectName || 'General').slice(0, 120),
    // Preserve exact mixed casing of topicSlug
    topicSlug: String(q.topicSlug || 'misc').slice(0, 200),
    topicName: String(q.topicName || 'Miscellaneous').slice(0, 200),
    section,
    isPyq: Boolean(q.isPyq),
    examYear: typeof q.examYear === 'number' ? q.examYear : null,
    paper: q.paper ? String(q.paper).slice(0, 80) : null,
    questionFormat: String(q.questionFormat || 'single-choice').slice(0, 48),
    hasExplanation: Boolean(q.hasExplanation && explanation.length > 0),
    hasImage: Boolean(q.hasImage && imageUrl),
    imageUrl,
    metaTags: Array.isArray(q.metaTags) ? q.metaTags.slice(0, 12).map(String) : [],
    questionIndex: typeof q.questionIndex === 'number' && q.questionIndex >= 0 ? q.questionIndex : 0,
    wordCount: typeof q.wordCount === 'number' && q.wordCount >= 0 ? q.wordCount : 0,
    randBucket:
      typeof q.randBucket === 'number' && q.randBucket >= 0 && q.randBucket <= 999
        ? q.randBucket
        : 0,
  };
}

export async function loadTaxonomy(forceRefresh = false): Promise<{
  subjects: SubjectTaxonomy[];
  stats: AppStats;
  source: DataSourceMode;
}> {
  if (!forceRefresh && taxonomyCache) return taxonomyCache;

  // Try Firestore pre-aggregated taxonomy first (~18 reads max)
  try {
    const statsSnap = await getDoc(doc(db, 'metadata', 'app_stats'));
    if (statsSnap.exists()) {
      const taxSnap = await getDocs(query(collection(db, 'taxonomy_subjects'), limit(50)));
      if (!taxSnap.empty) {
        const subjects = taxSnap.docs
          .map((d) => d.data() as SubjectTaxonomy)
          .sort((a, b) => b.totalQuestions - a.totalQuestions);
        const sData = statsSnap.data() as Partial<AppStats>;
        const stats: AppStats = {
          totalQuestions: Number(sData.totalQuestions || 0),
          sections: Array.isArray(sData.sections) ? sData.sections : ['upsc'],
          papers: Array.isArray(sData.papers) ? sData.papers : [],
          examYears: Array.isArray(sData.examYears) ? sData.examYears : [],
        };
        taxonomyCache = { subjects, stats, source: 'firestore' };
        return taxonomyCache;
      }
    }
  } catch {
    // Fallback cleanly to local paginated API before Firestore is synced
  }

  const res = await fetch('/api/taxonomy');
  if (!res.ok) throw new Error(`Unable to load taxonomy (HTTP ${res.status})`);
  const json = (await res.json()) as { subjects: SubjectTaxonomy[]; stats: AppStats };
  taxonomyCache = { subjects: json.subjects, stats: json.stats, source: 'local' };
  return taxonomyCache;
}

export function clearTaxonomyCache(): void {
  taxonomyCache = null;
}

export async function loadTopicChunk(
  subjectSlug: string,
  topicSlug: string,
  chunkSize: ChunkSize,
  cursor: ChunkCursor | null,
  preferFirestore: boolean
): Promise<ChunkPage> {
  const safeLimit: ChunkSize = chunkSize === 15 ? 15 : 10;

  if (preferFirestore) {
    try {
      const baseConstraints = [
        where('subjectSlug', '==', subjectSlug),
        // Exact mixed casing of topicSlug preserved!
        where('topicSlug', '==', topicSlug),
        orderBy('questionIndex', 'asc'),
      ];
      const q =
        cursor && cursor.lastQuestionIndex !== null
          ? query(
              collection(db, 'questions'),
              ...baseConstraints,
              startAfter(cursor.lastQuestionIndex),
              limit(safeLimit + 1)
            )
          : query(collection(db, 'questions'), ...baseConstraints, limit(safeLimit + 1));

      const snap = await getDocs(q);
      if (!snap.empty) {
        const docs = snap.docs.map((d) => d.data() as Question);
        const hasMore = docs.length > safeLimit;
        const questions = hasMore ? docs.slice(0, safeLimit) : docs;
        const last = questions[questions.length - 1];
        return {
          questions,
          cursor: {
            lastQuestionIndex: last ? last.questionIndex : null,
            lastExamYear: null,
            lastId: last ? last.id : null,
          },
          hasMore,
          source: 'firestore',
        };
      }
    } catch {
      // Composite index may still be building or topic not synced yet — fall back cleanly
    }
  }

  const params = new URLSearchParams({
    subjectSlug,
    topicSlug,
    limit: String(safeLimit),
  });
  if (cursor && cursor.lastQuestionIndex !== null) {
    params.set('afterIndex', String(cursor.lastQuestionIndex));
  }
  if (cursor && cursor.lastId) {
    params.set('afterId', cursor.lastId);
  }

  const res = await fetch(`/api/chunk/topic?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to fetch topic chunk (HTTP ${res.status})`);
  const data = (await res.json()) as {
    questions: Question[];
    lastQuestionIndex: number | null;
    lastId: string | null;
    hasMore: boolean;
    totalInTopic?: number;
  };
  return {
    questions: data.questions,
    cursor: {
      lastQuestionIndex: data.lastQuestionIndex,
      lastExamYear: null,
      lastId: data.lastId,
    },
    hasMore: data.hasMore,
    totalCount: data.totalInTopic,
    source: 'local',
  };
}

export async function loadPyqChunk(
  section: string,
  examYear: number | null,
  paper: string,
  chunkSize: ChunkSize,
  cursor: ChunkCursor | null,
  preferFirestore: boolean
): Promise<ChunkPage> {
  const safeLimit: ChunkSize = chunkSize === 15 ? 15 : 10;

  if (preferFirestore && (!paper || paper === 'all') && section !== 'all') {
    try {
      const constraints = [
        where('section', '==', section.toLowerCase()),
        where('isPyq', '==', true),
      ];
      if (examYear !== null) {
        constraints.push(where('examYear', '==', examYear));
        const q =
          cursor && cursor.lastQuestionIndex !== null
            ? query(
                collection(db, 'questions'),
                ...constraints,
                orderBy('questionIndex', 'asc'),
                startAfter(cursor.lastQuestionIndex),
                limit(safeLimit + 1)
              )
            : query(
                collection(db, 'questions'),
                ...constraints,
                orderBy('questionIndex', 'asc'),
                limit(safeLimit + 1)
              );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const docs = snap.docs.map((d) => d.data() as Question);
          const hasMore = docs.length > safeLimit;
          const questions = hasMore ? docs.slice(0, safeLimit) : docs;
          const last = questions[questions.length - 1];
          return {
            questions,
            cursor: {
              lastQuestionIndex: last ? last.questionIndex : null,
              lastExamYear: last ? last.examYear : null,
              lastId: last ? last.id : null,
            },
            hasMore,
            source: 'firestore',
          };
        }
      } else {
        const q =
          cursor && cursor.lastExamYear !== null && cursor.lastQuestionIndex !== null
            ? query(
                collection(db, 'questions'),
                ...constraints,
                orderBy('examYear', 'desc'),
                orderBy('questionIndex', 'asc'),
                startAfter(cursor.lastExamYear, cursor.lastQuestionIndex),
                limit(safeLimit + 1)
              )
            : query(
                collection(db, 'questions'),
                ...constraints,
                orderBy('examYear', 'desc'),
                orderBy('questionIndex', 'asc'),
                limit(safeLimit + 1)
              );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const docs = snap.docs.map((d) => d.data() as Question);
          const hasMore = docs.length > safeLimit;
          const questions = hasMore ? docs.slice(0, safeLimit) : docs;
          const last = questions[questions.length - 1];
          return {
            questions,
            cursor: {
              lastQuestionIndex: last ? last.questionIndex : null,
              lastExamYear: last ? last.examYear : null,
              lastId: last ? last.id : null,
            },
            hasMore,
            source: 'firestore',
          };
        }
      }
    } catch {
      // Fallback cleanly to local paginated API
    }
  }

  const params = new URLSearchParams({
    section: section || 'all',
    limit: String(safeLimit),
  });
  if (examYear !== null) params.set('examYear', String(examYear));
  if (paper && paper !== 'all') params.set('paper', paper);
  if (cursor && cursor.lastQuestionIndex !== null) {
    params.set('afterIndex', String(cursor.lastQuestionIndex));
  }
  if (cursor && cursor.lastExamYear !== null) {
    params.set('afterYear', String(cursor.lastExamYear));
  }
  if (cursor && cursor.lastId) {
    params.set('afterId', cursor.lastId);
  }

  const res = await fetch(`/api/chunk/pyq?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to fetch PYQ chunk (HTTP ${res.status})`);
  const data = (await res.json()) as {
    questions: Question[];
    lastQuestionIndex: number | null;
    lastExamYear: number | null;
    lastId: string | null;
    hasMore: boolean;
    totalMatching?: number;
  };
  return {
    questions: data.questions,
    cursor: {
      lastQuestionIndex: data.lastQuestionIndex,
      lastExamYear: data.lastExamYear,
      lastId: data.lastId,
    },
    hasMore: data.hasMore,
    totalCount: data.totalMatching,
    source: 'local',
  };
}

// --- Preferences (Firestore when signed in + localStorage mirror) ---

const DEFAULT_PREFS: UserPreferences = {
  theme: 'light',
  chunkSize: 10,
  negativeMarking: true,
};

export function loadLocalPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: p.theme === 'beige' || p.theme === 'dark' ? p.theme : 'light',
      chunkSize: p.chunkSize === 15 ? 15 : 10,
      negativeMarking: typeof p.negativeMarking === 'boolean' ? p.negativeMarking : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveLocalPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences> {
  const local = loadLocalPreferences();
  const path = `users/${uid}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'settings'));
    if (snap.exists()) {
      const data = snap.data() as Partial<UserPreferences>;
      const merged: UserPreferences = {
        theme: data.theme === 'beige' || data.theme === 'dark' ? data.theme : 'light',
        chunkSize: data.chunkSize === 15 ? 15 : 10,
        negativeMarking: typeof data.negativeMarking === 'boolean' ? data.negativeMarking : true,
      };
      saveLocalPreferences(merged);
      return merged;
    }
    return local;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserPreferences(uid: string | null, prefs: UserPreferences): Promise<void> {
  saveLocalPreferences(prefs);
  if (!uid) return;
  const path = `users/${uid}/preferences/settings`;
  try {
    await setDoc(doc(db, 'users', uid, 'preferences', 'settings'), {
      ownerId: uid,
      theme: prefs.theme,
      chunkSize: prefs.chunkSize,
      negativeMarking: prefs.negativeMarking,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Saved Bookmarks & Mistakes ---

export function loadLocalSaved(): SavedQuestionRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_KEY);
    return raw ? (JSON.parse(raw) as SavedQuestionRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalSaved(items: SavedQuestionRecord[]): void {
  try {
    localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    // ignore
  }
}

export async function loadSavedQuestions(uid: string | null): Promise<SavedQuestionRecord[]> {
  if (!uid) return loadLocalSaved();
  const path = `users/${uid}/bookmarks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => d.data() as SavedQuestionRecord)
      .sort((a, b) => b.savedAtMillis - a.savedAtMillis);
    writeLocalSaved(list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertSavedQuestion(
  uid: string | null,
  record: SavedQuestionRecord
): Promise<void> {
  const cleanQ = sanitizeQuestionForFirestore(record.questionData);
  const next: SavedQuestionRecord = {
    questionId: cleanQ.id,
    type: record.type,
    subjectName: cleanQ.subjectName,
    topicName: cleanQ.topicName,
    questionPreview: cleanQ.question.slice(0, 380),
    questionData: cleanQ,
    savedAtMillis: record.savedAtMillis || Date.now(),
  };

  const local = loadLocalSaved().filter((x) => x.questionId !== next.questionId);
  writeLocalSaved([next, ...local]);

  if (!uid) return;
  const path = `users/${uid}/bookmarks/${next.questionId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'bookmarks', next.questionId), {
      ownerId: uid,
      ...next,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeSavedQuestion(uid: string | null, questionId: string): Promise<void> {
  const local = loadLocalSaved().filter((x) => x.questionId !== questionId);
  writeLocalSaved(local);
  if (!uid) return;
  const path = `users/${uid}/bookmarks/${questionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookmarks', questionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Chunk Attempts ---

export function loadLocalAttempts(): ChunkAttempt[] {
  try {
    const raw = localStorage.getItem(LOCAL_ATTEMPTS_KEY);
    return raw ? (JSON.parse(raw) as ChunkAttempt[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAttempts(items: ChunkAttempt[]): void {
  try {
    localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore
  }
}

export async function loadAttempts(uid: string | null): Promise<ChunkAttempt[]> {
  if (!uid) return loadLocalAttempts();
  const path = `users/${uid}/attempts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'attempts'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((d) => d.data() as ChunkAttempt)
      .sort((a, b) => b.timestampMillis - a.timestampMillis);
    writeLocalAttempts(list);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAttempt(uid: string | null, attempt: ChunkAttempt): Promise<void> {
  const local = [attempt, ...loadLocalAttempts()].slice(0, 100);
  writeLocalAttempts(local);
  if (!uid) return;
  const path = `users/${uid}/attempts/${attempt.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'attempts', attempt.id), {
      ownerId: uid,
      id: attempt.id.slice(0, 128),
      subjectSlug: attempt.subjectSlug.slice(0, 80),
      topicSlug: attempt.topicSlug.slice(0, 200),
      topicName: attempt.topicName.slice(0, 200),
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      skippedCount: attempt.skippedCount,
      score: attempt.score,
      maxScore: attempt.maxScore,
      timestampMillis: attempt.timestampMillis,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Admin Resumable Firestore Sync ---

export async function loadSyncProgress(): Promise<SyncProgress | null> {
  try {
    const snap = await getDoc(doc(db, 'sync_state', 'progress'));
    if (!snap.exists()) return null;
    const d = snap.data() as Partial<SyncProgress>;
    return {
      uploadedCount: Number(d.uploadedCount || 0),
      totalAvailable: Number(d.totalAvailable || 0),
      taxonomySynced: Boolean(d.taxonomySynced),
    };
  } catch {
    return null;
  }
}

export async function syncTaxonomyAndStatsToFirestore(): Promise<{
  subjectsWritten: number;
  totalAvailable: number;
}> {
  const res = await fetch('/api/taxonomy');
  if (!res.ok) throw new Error('Unable to load local taxonomy');
  const { subjects, stats } = (await res.json()) as {
    subjects: SubjectTaxonomy[];
    stats: AppStats;
  };

  const batch = writeBatch(db);
  for (const s of subjects) {
    batch.set(doc(db, 'taxonomy_subjects', s.subjectSlug), {
      subjectSlug: s.subjectSlug,
      subjectName: s.subjectName,
      sections: s.sections.slice(0, 10),
      totalQuestions: s.totalQuestions,
      pyqCount: s.pyqCount,
      topicCount: s.topicCount,
      topics: s.topics.slice(0, 150),
    });
  }
  batch.set(doc(db, 'metadata', 'app_stats'), {
    totalQuestions: stats.totalQuestions,
    sections: stats.sections.slice(0, 12),
    papers: stats.papers.slice(0, 20),
    examYears: stats.examYears.slice(0, 50),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  clearTaxonomyCache();
  return { subjectsWritten: subjects.length, totalAvailable: stats.totalQuestions };
}

export async function syncQuestionsBatchToFirestore(
  maxCount: number,
  onProgress: (info: { uploadedCount: number; total: number; writtenThisRun: number }) => void,
  shouldStop: () => boolean
): Promise<{
  uploadedCount: number;
  total: number;
  writtenThisRun: number;
  quotaHit: boolean;
  stopped: boolean;
}> {
  const existing = await loadSyncProgress();
  let offset = existing?.uploadedCount || 0;
  let writtenThisRun = 0;
  let total = existing?.totalAvailable || 49729;
  let quotaHit = false;
  let stopped = false;

  // Ensure taxonomy is synced once first
  if (!existing?.taxonomySynced) {
    const res = await syncTaxonomyAndStatsToFirestore();
    total = res.totalAvailable;
    await setDoc(doc(db, 'sync_state', 'progress'), {
      uploadedCount: offset,
      totalAvailable: total,
      taxonomySynced: true,
      updatedAt: serverTimestamp(),
    });
  }

  while (writtenThisRun < maxCount && offset < total) {
    if (shouldStop()) {
      stopped = true;
      break;
    }
    const batchLimit = Math.min(200, maxCount - writtenThisRun);
    const res = await fetch(`/api/sync/batch?offset=${offset}&limit=${batchLimit}`);
    if (!res.ok) throw new Error(`Sync feed error (HTTP ${res.status})`);
    const page = (await res.json()) as {
      items: Question[];
      nextOffset: number;
      total: number;
      done: boolean;
    };
    total = page.total;
    if (page.items.length === 0) break;

    const batch = writeBatch(db);
    for (const rawQ of page.items) {
      const clean = sanitizeQuestionForFirestore(rawQ);
      batch.set(doc(db, 'questions', clean.id), clean);
    }

    try {
      await batch.commit();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        quotaHit = true;
        break;
      }
      throw err;
    }

    offset = page.nextOffset;
    writtenThisRun += page.items.length;

    await setDoc(doc(db, 'sync_state', 'progress'), {
      uploadedCount: offset,
      totalAvailable: total,
      taxonomySynced: true,
      updatedAt: serverTimestamp(),
    });

    onProgress({ uploadedCount: offset, total, writtenThisRun });
    if (page.done) break;
  }

  return { uploadedCount: offset, total, writtenThisRun, quotaHit, stopped };
}
