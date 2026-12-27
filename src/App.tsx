import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { BottomNav, TopBar } from './components/AppChrome';
import { ExploreView } from './components/ExploreView';
import { PracticeView } from './components/PracticeView';
import { ProfileView } from './components/ProfileView';
import { PyqView } from './components/PyqView';
import { SavedView } from './components/SavedView';
import {
  clearTaxonomyCache,
  loadAttempts,
  loadLocalAttempts,
  loadLocalPreferences,
  loadLocalSaved,
  loadSavedQuestions,
  loadTaxonomy,
  loadUserPreferences,
  removeSavedQuestion,
  saveAttempt,
  saveUserPreferences,
  upsertSavedQuestion,
} from './lib/dataRepo';
import { auth } from './lib/firebase';
import type {
  ActiveRoute,
  AppStats,
  AppTab,
  ChunkAttempt,
  ChunkSize,
  DataSourceMode,
  PracticeLaunchConfig,
  Question,
  SavedQuestionRecord,
  SubjectTaxonomy,
  UserPreferences,
} from './types';

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [preferences, setPreferences] = useState<UserPreferences>(() => loadLocalPreferences());
  const [route, setRoute] = useState<ActiveRoute>('explore');
  const [activeTab, setActiveTab] = useState<AppTab>('explore');
  const [practiceConfig, setPracticeConfig] = useState<PracticeLaunchConfig | null>(null);

  const [subjects, setSubjects] = useState<SubjectTaxonomy[]>([]);
  const [stats, setStats] = useState<AppStats>({
    totalQuestions: 0,
    sections: ['upsc'],
    papers: [],
    examYears: [],
  });
  const [dataSource, setDataSource] = useState<DataSourceMode>('local');
  const [taxLoading, setTaxLoading] = useState(true);

  const [savedItems, setSavedItems] = useState<SavedQuestionRecord[]>(() => loadLocalSaved());
  const [attempts, setAttempts] = useState<ChunkAttempt[]>(() => loadLocalAttempts());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply flat theme token set to root HTML element
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
  }, [preferences.theme]);

  // Firebase Auth listener (with readiness gate)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshTaxonomy = useCallback(async (force = false) => {
    if (force) clearTaxonomyCache();
    setTaxLoading(true);
    try {
      const res = await loadTaxonomy(force);
      setSubjects(res.subjects);
      setStats(res.stats);
      setDataSource(res.source);
    } catch {
      // keep existing state
    } finally {
      setTaxLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTaxonomy(false);
  }, [refreshTaxonomy]);

  // Load user-specific preferences, saved bank, and attempts once auth is ready
  useEffect(() => {
    if (!authReady) return;
    const uid = user?.uid || null;
    if (!uid) {
      setSavedItems(loadLocalSaved());
      setAttempts(loadLocalAttempts());
      return;
    }

    if (user?.emailVerified) {
      loadUserPreferences(uid)
        .then((p) => setPreferences(p))
        .catch(() => {});
      loadSavedQuestions(uid)
        .then((items) => setSavedItems(items))
        .catch(() => {});
      loadAttempts(uid)
        .then((list) => setAttempts(list))
        .catch(() => {});
    }
  }, [authReady, user]);

  const savedMap = useMemo(() => {
    const map = new Map<string, SavedQuestionRecord>();
    for (const item of savedItems) map.set(item.questionId, item);
    return map;
  }, [savedItems]);

  const verifiedUid = user?.emailVerified ? user.uid : null;

  const handleUpdatePreferences = (next: UserPreferences) => {
    setPreferences(next);
    void saveUserPreferences(verifiedUid, next).catch(() => {});
  };

  const handleChunkSizeChange = (size: ChunkSize) => {
    handleUpdatePreferences({ ...preferences, chunkSize: size });
  };

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    setRoute(tab);
  };

  const handleStartTopic = (subject: SubjectTaxonomy, topic: { topicSlug: string; topicName: string }) => {
    setPracticeConfig({
      mode: 'topic',
      title: topic.topicName,
      subtitle: subject.subjectName,
      subjectSlug: subject.subjectSlug,
      // Exact casing preserved verbatim!
      topicSlug: topic.topicSlug,
      chunkSize: preferences.chunkSize,
    });
    setRoute('practice');
  };

  const handleStartPyq = (params: {
    section: string;
    examYear: number | null;
    paper: string;
    chunkSize: ChunkSize;
  }) => {
    const parts = ['PYQ'];
    if (params.section !== 'all') parts.push(params.section.toUpperCase());
    if (params.examYear) parts.push(String(params.examYear));
    if (params.paper && params.paper !== 'all') parts.push(params.paper);
    setPracticeConfig({
      mode: 'pyq',
      title: parts.join(' · '),
      section: params.section,
      examYear: params.examYear,
      paper: params.paper,
      chunkSize: params.chunkSize,
    });
    setRoute('practice');
  };

  const handlePracticeMistakes = (questions: Question[]) => {
    setPracticeConfig({
      mode: 'mistakes',
      title: 'Mistakes Review',
      chunkSize: preferences.chunkSize,
      initialQuestions: questions,
    });
    setRoute('practice');
  };

  const handleToggleBookmark = (q: Question) => {
    const existing = savedMap.get(q.id);
    if (existing && existing.type === 'bookmark') {
      setSavedItems((prev) => prev.filter((x) => x.questionId !== q.id));
      void removeSavedQuestion(verifiedUid, q.id).catch(() => {});
      showToast('Removed from Bookmarks.');
    } else {
      const record: SavedQuestionRecord = {
        questionId: q.id,
        type: 'bookmark',
        subjectName: q.subjectName,
        topicName: q.topicName,
        questionPreview: q.question.slice(0, 380),
        questionData: q,
        savedAtMillis: Date.now(),
      };
      setSavedItems((prev) => [record, ...prev.filter((x) => x.questionId !== q.id)]);
      void upsertSavedQuestion(verifiedUid, record).catch(() => {});
      showToast('Saved to Bookmarks.');
    }
  };

  const handleDeleteSaved = (questionId: string) => {
    setSavedItems((prev) => prev.filter((x) => x.questionId !== questionId));
    void removeSavedQuestion(verifiedUid, questionId).catch(() => {});
  };

  const handleRecordEvaluation = (attempt: ChunkAttempt, wrongQuestions: Question[]) => {
    setAttempts((prev) => [attempt, ...prev].slice(0, 100));
    void saveAttempt(verifiedUid, attempt).catch(() => {});

    if (wrongQuestions.length > 0) {
      const now = Date.now();
      const newMistakes: SavedQuestionRecord[] = wrongQuestions.map((q) => ({
        questionId: q.id,
        type: 'mistake',
        subjectName: q.subjectName,
        topicName: q.topicName,
        questionPreview: q.question.slice(0, 380),
        questionData: q,
        savedAtMillis: now,
      }));
      setSavedItems((prev) => {
        const nextMap = new Map(prev.map((x) => [x.questionId, x]));
        for (const m of newMistakes) {
          // Keep explicit bookmarks untouched if already bookmarked
          if (nextMap.get(m.questionId)?.type !== 'bookmark') {
            nextMap.set(m.questionId, m);
          }
        }
        return [...nextMap.values()].sort((a, b) => b.savedAtMillis - a.savedAtMillis);
      });
      for (const m of newMistakes.slice(0, 15)) {
        if (savedMap.get(m.questionId)?.type !== 'bookmark') {
          void upsertSavedQuestion(verifiedUid, m).catch(() => {});
        }
      }
    }
  };

  const showBottomNav = route === 'explore' || route === 'pyq' || route === 'saved';

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--ink-primary)' }}
    >
      {route !== 'practice' && (
        <TopBar
          route={route}
          title={route === 'profile' ? 'Profile & Settings' : undefined}
          user={user}
          onBack={() => setRoute(activeTab)}
          onOpenProfile={() => setRoute('profile')}
        />
      )}

      <main
        className={`flex-1 w-full max-w-[960px] mx-auto px-4 ${
          route === 'practice' ? 'pt-4 pb-8' : showBottomNav ? 'pt-5 pb-[88px]' : 'pt-5 pb-8'
        }`}
      >
        {route === 'explore' && (
          <ExploreView
            subjects={subjects}
            stats={stats}
            dataSource={dataSource}
            loading={taxLoading}
            chunkSize={preferences.chunkSize}
            onChunkSizeChange={handleChunkSizeChange}
            onStartTopic={handleStartTopic}
          />
        )}

        {route === 'pyq' && (
          <PyqView
            stats={stats}
            chunkSize={preferences.chunkSize}
            onChunkSizeChange={handleChunkSizeChange}
            onStartPyq={handleStartPyq}
          />
        )}

        {route === 'saved' && (
          <SavedView
            items={savedItems}
            chunkSize={preferences.chunkSize}
            onDelete={handleDeleteSaved}
            onPracticeMistakes={handlePracticeMistakes}
          />
        )}

        {route === 'practice' && practiceConfig && (
          <PracticeView
            config={practiceConfig}
            negativeMarking={preferences.negativeMarking}
            preferFirestore={dataSource === 'firestore'}
            savedMap={savedMap}
            onToggleBookmark={handleToggleBookmark}
            onRecordEvaluation={handleRecordEvaluation}
            onExit={() => setRoute(activeTab)}
          />
        )}

        {route === 'profile' && (
          <ProfileView
            user={user}
            authReady={authReady}
            preferences={preferences}
            attempts={attempts}
            stats={stats}
            dataSource={dataSource}
            onUpdatePreferences={handleUpdatePreferences}
            onSyncedRefresh={() => void refreshTaxonomy(true)}
          />
        )}
      </main>

      {showBottomNav && (
        <BottomNav
          activeTab={activeTab}
          savedCount={savedItems.length}
          onSelectTab={handleSelectTab}
          onGenAiTap={() =>
            showToast('AI Question Mixer (3-Pattern Generator) unlocks in Phase 2.')
          }
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-[8px] border font-mono text-[11.5px] font-bold ${
            showBottomNav ? 'bottom-[82px]' : 'bottom-6'
          }`}
          style={{
            backgroundColor: 'var(--ink-primary)',
            color: 'var(--bg)',
            borderColor: 'var(--border-ink)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
