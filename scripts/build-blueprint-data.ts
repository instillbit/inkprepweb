import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const DATA_DIR = path.resolve('data');
const INPUT_JSONL = path.join(DATA_DIR, 'questions.jsonl');
const OUTPUT_CLEAN_JSONL = path.join(DATA_DIR, 'questions_clean.jsonl');
const OUTPUT_TAXONOMY = path.join(DATA_DIR, 'taxonomy_subjects.json');
const OUTPUT_STATS = path.join(DATA_DIR, 'app_stats.json');

interface RawQuestion {
  id: string;
  question?: string;
  options?: string[];
  answer?: string;
  answerIndex?: number;
  answerLetter?: string | null;
  explanation?: string;
  subjectSlug?: string;
  subjectName?: string;
  topicSlug?: string;
  topicName?: string;
  section?: string;
  isPyq?: boolean;
  examYear?: number | null;
  paper?: string | null;
  questionFormat?: string;
  hasExplanation?: boolean;
  hasImage?: boolean;
  imageUrl?: string | null;
  metaTags?: string[];
  questionIndex?: number;
  wordCount?: number;
}

interface CleanQuestion {
  id: string;
  question: string;
  options: string[];
  answer: string;
  answerIndex: number;
  answerLetter: string;
  explanation: string;
  subjectSlug: string;
  subjectName: string;
  topicSlug: string;
  topicName: string;
  section: string;
  isPyq: boolean;
  examYear: number | null;
  paper: string | null;
  questionFormat: string;
  hasExplanation: boolean;
  hasImage: boolean;
  imageUrl: string | null;
  metaTags: string[];
  questionIndex: number;
  wordCount: number;
  randBucket: number;
}

function deterministicBucket(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}

function cleanQuestion(raw: RawQuestion, fallbackIdx: number): CleanQuestion {
  const letterToIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
  const letter = (raw.answerLetter || '').toUpperCase();
  const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o)) : [];
  let resolvedIndex =
    typeof raw.answerIndex === 'number' && raw.answerIndex >= 0 && raw.answerIndex < options.length
      ? raw.answerIndex
      : (letterToIdx[letter] ?? -1);
  if (resolvedIndex < 0 && raw.answer) {
    resolvedIndex = options.findIndex((o) => o === raw.answer);
  }
  const explanation = String(raw.explanation || '');
  const imageUrl = raw.imageUrl ? String(raw.imageUrl) : null;

  return {
    id: String(raw.id),
    question: String(raw.question || ''),
    options,
    answer: String(raw.answer || ''),
    answerIndex: resolvedIndex,
    answerLetter: letter || (resolvedIndex >= 0 && resolvedIndex < 6 ? 'ABCDEF'[resolvedIndex] : ''),
    explanation,
    subjectSlug: String(raw.subjectSlug || 'general'),
    subjectName: String(raw.subjectName || 'General'),
    // Preserve exact mixed casing of topicSlug per ANDROID_APP_SPEC.md
    topicSlug: String(raw.topicSlug || 'misc'),
    topicName: String(raw.topicName || 'Miscellaneous'),
    section: String(raw.section || 'upsc').toLowerCase(),
    isPyq: Boolean(raw.isPyq),
    examYear: typeof raw.examYear === 'number' ? raw.examYear : null,
    paper: raw.paper ? String(raw.paper) : null,
    questionFormat: String(raw.questionFormat || 'single-choice'),
    hasExplanation: Boolean(raw.hasExplanation && explanation.trim().length > 0),
    hasImage: Boolean(raw.hasImage && imageUrl),
    imageUrl,
    metaTags: Array.isArray(raw.metaTags) ? raw.metaTags.slice(0, 12).map((t) => String(t)) : [],
    questionIndex: typeof raw.questionIndex === 'number' ? raw.questionIndex : fallbackIdx,
    wordCount: typeof raw.wordCount === 'number' ? raw.wordCount : 0,
    randBucket: deterministicBucket(String(raw.id)),
  };
}

async function run() {
  if (!fs.existsSync(INPUT_JSONL)) {
    throw new Error(`Missing source file: ${INPUT_JSONL}`);
  }

  const outStream = fs.createWriteStream(OUTPUT_CLEAN_JSONL, { encoding: 'utf8' });
  const rl = readline.createInterface({
    input: fs.createReadStream(INPUT_JSONL, 'utf8'),
    crlfDelay: Infinity,
  });

  const subjects = new Map<
    string,
    {
      subjectSlug: string;
      subjectName: string;
      sections: Set<string>;
      totalQuestions: number;
      pyqCount: number;
      topics: Map<
        string,
        {
          topicSlug: string;
          topicName: string;
          questionCount: number;
          pyqCount: number;
        }
      >;
    }
  >();

  const sections = new Set<string>();
  const papers = new Set<string>();
  const examYears = new Set<number>();
  let totalQuestions = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    let raw: RawQuestion;
    try {
      raw = JSON.parse(line) as RawQuestion;
    } catch {
      continue;
    }
    if (!raw.id) continue;

    const doc = cleanQuestion(raw, totalQuestions);
    outStream.write(`${JSON.stringify(doc)}\n`);
    totalQuestions++;

    sections.add(doc.section);
    if (doc.paper) papers.add(doc.paper);
    if (doc.examYear) examYears.add(doc.examYear);

    let subj = subjects.get(doc.subjectSlug);
    if (!subj) {
      subj = {
        subjectSlug: doc.subjectSlug,
        subjectName: doc.subjectName,
        sections: new Set<string>(),
        totalQuestions: 0,
        pyqCount: 0,
        topics: new Map(),
      };
      subjects.set(doc.subjectSlug, subj);
    }
    subj.sections.add(doc.section);
    subj.totalQuestions++;
    if (doc.isPyq) subj.pyqCount++;

    let topic = subj.topics.get(doc.topicSlug);
    if (!topic) {
      topic = {
        topicSlug: doc.topicSlug,
        topicName: doc.topicName,
        questionCount: 0,
        pyqCount: 0,
      };
      subj.topics.set(doc.topicSlug, topic);
    }
    topic.questionCount++;
    if (doc.isPyq) topic.pyqCount++;
  }

  await new Promise<void>((resolve, reject) => {
    outStream.end(() => resolve());
    outStream.on('error', reject);
  });

  const taxonomyList = [...subjects.values()]
    .map((s) => {
      const topics = [...s.topics.values()].sort((a, b) => a.topicName.localeCompare(b.topicName));
      return {
        subjectSlug: s.subjectSlug,
        subjectName: s.subjectName,
        sections: [...s.sections].sort(),
        totalQuestions: s.totalQuestions,
        pyqCount: s.pyqCount,
        topicCount: topics.length,
        topics,
      };
    })
    .sort((a, b) => b.totalQuestions - a.totalQuestions);

  const appStats = {
    totalQuestions,
    sections: [...sections].sort(),
    papers: [...papers].sort(),
    examYears: [...examYears].sort((a, b) => b - a),
  };

  fs.writeFileSync(OUTPUT_TAXONOMY, JSON.stringify(taxonomyList, null, 2), 'utf8');
  fs.writeFileSync(OUTPUT_STATS, JSON.stringify(appStats, null, 2), 'utf8');

  const rawBytes = fs.statSync(INPUT_JSONL).size;
  const cleanBytes = fs.statSync(OUTPUT_CLEAN_JSONL).size;
  console.log(
    JSON.stringify(
      {
        totalQuestions,
        subjectCount: taxonomyList.length,
        sections: appStats.sections,
        papers: appStats.papers,
        examYears: appStats.examYears,
        rawMB: Number((rawBytes / 1024 / 1024).toFixed(2)),
        cleanMB: Number((cleanBytes / 1024 / 1024).toFixed(2)),
        savedPct: Number((((rawBytes - cleanBytes) / rawBytes) * 100).toFixed(1)),
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
