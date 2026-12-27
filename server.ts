import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import express from 'express';
import {
  buildSqlSchema,
  csvEscape,
  questionToSqlInsert,
  type CrawlUrlStatus,
  type QuestionRecord,
} from './src/lib/parser.ts';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve('data');
const QUESTIONS_JSONL = path.join(DATA_DIR, 'questions.jsonl');
const QUESTIONS_CLEAN_JSONL = path.join(DATA_DIR, 'questions_clean.jsonl');
const TAXONOMY_JSON = path.join(DATA_DIR, 'taxonomy_subjects.json');
const STATS_JSON = path.join(DATA_DIR, 'app_stats.json');
const SITEMAP_STATUS_JSON = path.join(DATA_DIR, 'sitemap-status.json');
const INDEXES_JSON = path.resolve('firestore.indexes.json');

export interface CleanQuestion {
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

export interface TopicSummary {
  topicSlug: string;
  topicName: string;
  questionCount: number;
  pyqCount: number;
}

export interface SubjectTaxonomy {
  subjectSlug: string;
  subjectName: string;
  sections: string[];
  totalQuestions: number;
  pyqCount: number;
  topicCount: number;
  topics: TopicSummary[];
}

export interface AppStats {
  totalQuestions: number;
  sections: string[];
  papers: string[];
  examYears: number[];
}

function clampChunkSize(raw: unknown): 10 | 15 {
  const n = Number(raw);
  return n === 15 ? 15 : 10;
}

class PracticeStore {
  cleanQuestions: CleanQuestion[] = [];
  byTopicKey = new Map<string, CleanQuestion[]>();
  pyqQuestions: CleanQuestion[] = [];
  taxonomy: SubjectTaxonomy[] = [];
  appStats: AppStats = { totalQuestions: 0, sections: ['upsc'], papers: [], examYears: [] };
  rawQuestionsCache: QuestionRecord[] | null = null;
  sitemapStatuses: CrawlUrlStatus[] = [];
  loaded = false;
  loadingPromise: Promise<void> | null = null;

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = this.loadFromDisk();
    return this.loadingPromise;
  }

  private async loadFromDisk(): Promise<void> {
    this.cleanQuestions = [];
    this.byTopicKey.clear();
    this.pyqQuestions = [];

    if (fs.existsSync(TAXONOMY_JSON)) {
      this.taxonomy = JSON.parse(fs.readFileSync(TAXONOMY_JSON, 'utf8')) as SubjectTaxonomy[];
    }
    if (fs.existsSync(STATS_JSON)) {
      this.appStats = JSON.parse(fs.readFileSync(STATS_JSON, 'utf8')) as AppStats;
    }
    if (fs.existsSync(SITEMAP_STATUS_JSON)) {
      this.sitemapStatuses = JSON.parse(fs.readFileSync(SITEMAP_STATUS_JSON, 'utf8')) as CrawlUrlStatus[];
    }

    if (fs.existsSync(QUESTIONS_CLEAN_JSONL)) {
      const rl = readline.createInterface({
        input: fs.createReadStream(QUESTIONS_CLEAN_JSONL, 'utf8'),
        crlfDelay: Infinity,
      });
      for await (const line of rl) {
        if (!line.trim()) continue;
        try {
          const q = JSON.parse(line) as CleanQuestion;
          this.cleanQuestions.push(q);
          // Preserve exact casing of topicSlug per blueprint contract
          const key = `${q.subjectSlug}::${q.topicSlug}`;
          let bucket = this.byTopicKey.get(key);
          if (!bucket) {
            bucket = [];
            this.byTopicKey.set(key, bucket);
          }
          bucket.push(q);
          if (q.isPyq) {
            this.pyqQuestions.push(q);
          }
        } catch {
          // skip malformed line
        }
      }
    }

    for (const bucket of this.byTopicKey.values()) {
      bucket.sort((a, b) => a.questionIndex - b.questionIndex || a.id.localeCompare(b.id));
    }

    this.pyqQuestions.sort(
      (a, b) =>
        (b.examYear || 0) - (a.examYear || 0) ||
        a.questionIndex - b.questionIndex ||
        a.id.localeCompare(b.id)
    );

    if (!this.appStats.totalQuestions) {
      this.appStats.totalQuestions = this.cleanQuestions.length;
    }

    this.loaded = true;
    console.log(
      `PracticeStore loaded: ${this.cleanQuestions.length} cleaned questions, ${this.taxonomy.length} subjects, ${this.pyqQuestions.length} PYQs.`
    );
  }

  async loadRawQuestions(): Promise<QuestionRecord[]> {
    if (this.rawQuestionsCache) return this.rawQuestionsCache;
    const list: QuestionRecord[] = [];
    if (fs.existsSync(QUESTIONS_JSONL)) {
      const rl = readline.createInterface({
        input: fs.createReadStream(QUESTIONS_JSONL, 'utf8'),
        crlfDelay: Infinity,
      });
      for await (const line of rl) {
        if (!line.trim()) continue;
        try {
          list.push(JSON.parse(line) as QuestionRecord);
        } catch {
          // skip
        }
      }
    }
    this.rawQuestionsCache = list;
    return list;
  }
}

const store = new PracticeStore();

async function start() {
  await store.ensureLoaded();
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/stats', async (_req, res) => {
    await store.ensureLoaded();
    res.json(store.appStats);
  });

  app.get('/api/taxonomy', async (_req, res) => {
    await store.ensureLoaded();
    res.json({ subjects: store.taxonomy, stats: store.appStats });
  });

  // Strictly 10 or 15 questions per page with deterministic cursor pagination
  app.get('/api/chunk/topic', async (req, res) => {
    await store.ensureLoaded();
    const subjectSlug = String(req.query.subjectSlug || '').trim();
    // Preserve exact mixed casing of topicSlug
    const topicSlug = String(req.query.topicSlug || '').trim();
    const chunkSize = clampChunkSize(req.query.limit);
    const hasAfterIndex = typeof req.query.afterIndex === 'string' && req.query.afterIndex !== '';
    const afterIndex = hasAfterIndex ? Number(req.query.afterIndex) : null;
    const afterId = typeof req.query.afterId === 'string' ? req.query.afterId : '';

    if (!subjectSlug || !topicSlug) {
      res.status(400).json({ error: 'subjectSlug and topicSlug are required.' });
      return;
    }

    const bucket = store.byTopicKey.get(`${subjectSlug}::${topicSlug}`) || [];
    let filtered = bucket;
    if (afterIndex !== null && Number.isFinite(afterIndex)) {
      filtered = bucket.filter(
        (q) =>
          q.questionIndex > afterIndex ||
          (q.questionIndex === afterIndex && afterId !== '' && q.id.localeCompare(afterId) > 0)
      );
    }

    const slice = filtered.slice(0, chunkSize + 1);
    const hasMore = slice.length > chunkSize;
    const questions = hasMore ? slice.slice(0, chunkSize) : slice;
    const last = questions[questions.length - 1];

    res.json({
      questions,
      lastQuestionIndex: last ? last.questionIndex : null,
      lastExamYear: null,
      lastId: last ? last.id : null,
      hasMore,
      totalInTopic: bucket.length,
    });
  });

  // Strictly 10 or 15 PYQ questions per page with deterministic cursor pagination
  app.get('/api/chunk/pyq', async (req, res) => {
    await store.ensureLoaded();
    const section = String(req.query.section || 'all').trim().toLowerCase();
    const examYearRaw = typeof req.query.examYear === 'string' ? req.query.examYear.trim() : '';
    const examYear = /^\d{4}$/.test(examYearRaw) ? Number(examYearRaw) : null;
    const paper = typeof req.query.paper === 'string' ? req.query.paper.trim() : '';
    const chunkSize = clampChunkSize(req.query.limit);
    const hasAfterIndex = typeof req.query.afterIndex === 'string' && req.query.afterIndex !== '';
    const afterIndex = hasAfterIndex ? Number(req.query.afterIndex) : null;
    const hasAfterYear = typeof req.query.afterYear === 'string' && req.query.afterYear !== '';
    const afterYear = hasAfterYear ? Number(req.query.afterYear) : null;
    const afterId = typeof req.query.afterId === 'string' ? req.query.afterId : '';

    let pool = store.pyqQuestions;
    if (section && section !== 'all') {
      pool = pool.filter((q) => q.section === section);
    }
    if (examYear !== null) {
      pool = pool.filter((q) => q.examYear === examYear);
    }
    if (paper && paper !== 'all') {
      pool = pool.filter((q) => q.paper === paper);
    }

    const totalMatching = pool.length;
    if (afterIndex !== null && Number.isFinite(afterIndex)) {
      pool = pool.filter((q) => {
        const y = q.examYear || 0;
        const ay = afterYear !== null && Number.isFinite(afterYear) ? afterYear : y;
        if (y < ay) return true;
        if (y > ay) return false;
        if (q.questionIndex > afterIndex) return true;
        if (q.questionIndex < afterIndex) return false;
        return afterId !== '' && q.id.localeCompare(afterId) > 0;
      });
    }

    const slice = pool.slice(0, chunkSize + 1);
    const hasMore = slice.length > chunkSize;
    const questions = hasMore ? slice.slice(0, chunkSize) : slice;
    const last = questions[questions.length - 1];

    res.json({
      questions,
      lastQuestionIndex: last ? last.questionIndex : null,
      lastExamYear: last ? last.examYear : null,
      lastId: last ? last.id : null,
      hasMore,
      totalMatching,
    });
  });

  // Batch feed for resumable admin sync directly to Cloud Firestore
  app.get('/api/sync/batch', async (req, res) => {
    await store.ensureLoaded();
    const offset = Math.max(0, Number(req.query.offset || 0));
    const limit = Math.min(400, Math.max(10, Number(req.query.limit || 200)));
    const items = store.cleanQuestions.slice(offset, offset + limit);
    const nextOffset = offset + items.length;
    res.json({
      offset,
      limit,
      nextOffset,
      total: store.cleanQuestions.length,
      done: nextOffset >= store.cleanQuestions.length,
      items,
    });
  });

  // Export endpoints (cleaned Firestore JSONL + taxonomy + indexes + legacy formats)
  app.get('/api/export/firestore-jsonl', (_req, res) => {
    if (!fs.existsSync(QUESTIONS_CLEAN_JSONL)) {
      res.status(404).json({ error: 'Cleaned JSONL not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="upsc_questions_firestore.jsonl"');
    fs.createReadStream(QUESTIONS_CLEAN_JSONL).pipe(res);
  });

  app.get('/api/export/taxonomy', (_req, res) => {
    if (!fs.existsSync(TAXONOMY_JSON)) {
      res.status(404).json({ error: 'Taxonomy file not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="taxonomy_subjects.json"');
    fs.createReadStream(TAXONOMY_JSON).pipe(res);
  });

  app.get('/api/export/indexes', (_req, res) => {
    if (!fs.existsSync(INDEXES_JSON)) {
      res.status(404).json({ error: 'Indexes file not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="firestore.indexes.json"');
    fs.createReadStream(INDEXES_JSON).pipe(res);
  });

  app.get('/api/export/schema', (_req, res) => {
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="upsc_questions_schema.sql"');
    res.send(buildSqlSchema());
  });

  app.get('/api/export/sitemap', async (_req, res) => {
    await store.ensureLoaded();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mcqupsc_sitemap_status.json"');
    res.send(JSON.stringify(store.sitemapStatuses, null, 2));
  });

  app.get('/api/export/jsonl', async (req, res) => {
    const raw = await store.loadRawQuestions();
    const subject = typeof req.query.subject === 'string' ? req.query.subject : 'all';
    const items = subject && subject !== 'all' ? raw.filter((q) => q.subjectSlug === subject) : raw;
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="upsc_questions_${subject}.jsonl"`);
    for (const q of items) res.write(`${JSON.stringify(q)}\n`);
    res.end();
  });

  app.get('/api/export/csv', async (req, res) => {
    const raw = await store.loadRawQuestions();
    const subject = typeof req.query.subject === 'string' ? req.query.subject : 'all';
    const items = subject && subject !== 'all' ? raw.filter((q) => q.subjectSlug === subject) : raw;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="upsc_questions_${subject}.csv"`);
    const headers = [
      'id',
      'subject_slug',
      'subject_name',
      'topic_slug',
      'topic_name',
      'is_pyq',
      'exam_year',
      'paper',
      'question_format',
      'question',
      'option_a',
      'option_b',
      'option_c',
      'option_d',
      'answer',
      'answer_letter',
      'explanation',
      'meta_tags',
      'source_url',
    ];
    res.write(`${headers.join(',')}\n`);
    for (const q of items) {
      res.write(
        `${[
          q.id,
          q.subjectSlug,
          q.subjectName,
          q.topicSlug,
          q.topicName,
          q.isPyq,
          q.examYear ?? '',
          q.paper ?? '',
          q.questionFormat,
          q.question,
          q.options[0] ?? '',
          q.options[1] ?? '',
          q.options[2] ?? '',
          q.options[3] ?? '',
          q.answer,
          q.answerLetter ?? '',
          q.explanation,
          q.metaTags.join(';'),
          q.sourceUrl,
        ]
          .map(csvEscape)
          .join(',')}\n`
      );
    }
    res.end();
  });

  app.get('/api/export/sql', async (req, res) => {
    const raw = await store.loadRawQuestions();
    const subject = typeof req.query.subject === 'string' ? req.query.subject : 'all';
    const items = subject && subject !== 'all' ? raw.filter((q) => q.subjectSlug === subject) : raw;
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="upsc_questions_${subject}.sql"`);
    res.write(`${buildSqlSchema()}\nBEGIN;\n`);
    for (const q of items) res.write(`${questionToSqlInsert(q)}\n`);
    res.write('COMMIT;\n');
    res.end();
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`INKPREP server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
