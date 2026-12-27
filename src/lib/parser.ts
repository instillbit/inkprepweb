export type SitemapSection = 'upsc' | 'notes' | 'random' | 'static';

export interface SitemapEntry {
  url: string;
  lastmod: string | null;
  priority: number | null;
  section: SitemapSection;
  subjectSlug: string;
  subjectName: string;
  topicSlug: string;
  topicName: string;
}

export interface PageMeta {
  title: string | null;
  description: string | null;
  canonical: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  keywords: string | null;
}

export type QuestionFormat =
  | 'statement-based'
  | 'match-the-following'
  | 'assertion-reason'
  | 'passage-comprehension'
  | 'pair-based'
  | 'numerical-aptitude'
  | 'single-choice';

export interface RawQuizItem {
  question?: unknown;
  options?: unknown;
  answer?: unknown;
  explanation?: unknown;
  subject?: unknown;
  topic?: unknown;
  year?: unknown;
  paper?: unknown;
  image?: unknown;
  image_url?: unknown;
  __file_path?: unknown;
  __q_index?: unknown;
  [key: string]: unknown;
}

export interface QuestionRecord {
  id: string;
  sourceKey: string;
  contentHash: string;
  question: string;
  options: string[];
  answer: string;
  answerIndex: number;
  answerLetter: 'A' | 'B' | 'C' | 'D' | string | null;
  explanation: string;
  subjectSlug: string;
  subjectName: string;
  rawSubject: string | null;
  topicSlug: string;
  topicName: string;
  rawTopic: string | null;
  section: SitemapSection;
  isPyq: boolean;
  examYear: number | null;
  paper: string | null;
  dateSlug: string | null;
  questionFormat: QuestionFormat;
  hasExplanation: boolean;
  hasImage: boolean;
  imageUrl: string | null;
  metaTags: string[];
  sourceUrl: string;
  canonicalUrl: string | null;
  pageTitle: string | null;
  pageDescription: string | null;
  lastmod: string | null;
  filePath: string | null;
  questionIndex: number | null;
  alternateUrls: string[];
  wordCount: number;
  crawledAt: string;
}

export interface CrawlUrlStatus {
  url: string;
  section: SitemapSection;
  subjectSlug: string;
  subjectName: string;
  topicSlug: string;
  topicName: string;
  lastmod: string | null;
  priority: number | null;
  status: 'crawled' | 'metadata-only' | 'skipped-static' | 'no-quiz-data' | 'error';
  httpStatus: number | null;
  questionCount: number;
  uniqueAdded: number;
  duplicateCount: number;
  pageTitle: string | null;
  pageDescription: string | null;
  canonicalUrl: string | null;
  error: string | null;
  crawledAt: string;
}

export interface RepositorySummary {
  generatedAt: string;
  sitemapUrlCount: number;
  quizPagesTotal: number;
  quizPagesCrawled: number;
  quizPagesErrored: number;
  notesPagesTotal: number;
  notesPagesIndexed: number;
  randomPagesTotal: number;
  randomPagesCrawled: number;
  staticPagesTotal: number;
  totalRawExtracted: number;
  totalUniqueQuestions: number;
  exactDuplicatesRemoved: number;
  pyqCount: number;
  withExplanationCount: number;
  withImageCount: number;
  subjects: Array<{
    slug: string;
    name: string;
    quizPages: number;
    notesPages: number;
    uniqueQuestions: number;
    rawQuestions: number;
    pyqCount: number;
  }>;
  formats: Array<{ format: QuestionFormat; label: string; count: number }>;
  years: Array<{ year: number; count: number }>;
  topTags: Array<{ tag: string; count: number }>;
}

const SUBJECT_LABELS: Record<string, string> = {
  'arts-and-culture': 'Arts and Culture',
  biology: 'Biology',
  csat: 'CSAT',
  'current-affairs': 'Current Affairs',
  diplomacy: 'Diplomacy & IR',
  economy: 'Economy',
  environment: 'Environment & Ecology',
  ethics: 'Ethics (GS4)',
  geography: 'Geography',
  governance: 'Governance',
  history: 'History',
  'internal-security': 'Internal Security',
  jurisprudence: 'Jurisprudence & Law',
  physics: 'Physics',
  polity: 'Polity',
  pyq: 'Previous Year Questions',
  technology: 'Science & Technology',
  general: 'General',
};

const FORMAT_LABELS: Record<QuestionFormat, string> = {
  'statement-based': 'Statement-based',
  'match-the-following': 'Match the following',
  'assertion-reason': 'Assertion & Reason',
  'passage-comprehension': 'Reading Comprehension',
  'pair-based': 'Pair-based',
  'numerical-aptitude': 'Numerical / CSAT',
  'single-choice': 'Single Choice',
};

export function getFormatLabel(format: QuestionFormat): string {
  return FORMAT_LABELS[format] || format;
}

export function formatSubjectName(slug: string): string {
  if (!slug) return 'General';
  if (SUBJECT_LABELS[slug]) return SUBJECT_LABELS[slug];
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatTopicName(slug: string): string {
  if (!slug) return 'General';
  const cleaned = slug.replace(/\.html$/i, '').replace(/^-+|-+$/g, '');
  return cleaned
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    });
}

export function parseSitemapXml(xml: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  const urlBlocks = xml.matchAll(/<url>([\s\S]*?)<\/url>/gi);
  for (const match of urlBlocks) {
    const block = match[1];
    const locMatch = block.match(/<loc>\s*([\s\S]*?)\s*<\/loc>/i);
    if (!locMatch) continue;
    const url = decodeHtmlEntities(locMatch[1].trim());
    const lastmodMatch = block.match(/<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/i);
    const priorityMatch = block.match(/<priority>\s*([\s\S]*?)\s*<\/priority>/i);

    let pathname = '/';
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = url;
    }
    const segments = pathname.split('/').filter(Boolean);
    let section: SitemapSection = 'static';
    let subjectSlug = 'general';
    let topicSlug = segments.join('/') || 'home';

    if (segments[0] === 'upsc' && segments.length >= 2) {
      section = 'upsc';
      subjectSlug = segments[1].toLowerCase();
      topicSlug = segments.slice(2).join('/') || subjectSlug;
    } else if (segments[0] === 'notes' && segments.length >= 2) {
      section = 'notes';
      subjectSlug = segments[1].toLowerCase();
      topicSlug = segments.slice(2).join('/') || subjectSlug;
    } else if (segments[0] === 'random' && segments.length >= 2) {
      section = 'random';
      subjectSlug = segments[1].toLowerCase();
      topicSlug = `random-${subjectSlug}`;
    } else {
      section = 'static';
      subjectSlug = 'site';
      topicSlug = segments[0] || 'home';
    }

    const priorityVal = priorityMatch ? Number(priorityMatch[1].trim()) : null;
    entries.push({
      url,
      lastmod: lastmodMatch ? lastmodMatch[1].trim() : null,
      priority: priorityVal !== null && Number.isFinite(priorityVal) ? priorityVal : null,
      section,
      subjectSlug,
      subjectName: section === 'static' ? 'Site Pages' : formatSubjectName(subjectSlug),
      topicSlug,
      topicName:
        section === 'random'
          ? `Random Mix (${formatSubjectName(subjectSlug)})`
          : formatTopicName(topicSlug),
    });
  }
  return entries;
}

function getMetaAttr(html: string, attrName: string, attrValue: string): string | null {
  const regex = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([\\s\\S]*?)["'][^>]*>`,
    'i'
  );
  const m = html.match(regex);
  if (m) return decodeHtmlEntities(m[1].trim());
  const revRegex = new RegExp(
    `<meta[^>]*content=["']([\\s\\S]*?)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const rm = html.match(revRegex);
  return rm ? decodeHtmlEntities(rm[1].trim()) : null;
}

export function extractPageMeta(html: string): PageMeta {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const canonicalMatch = html.match(
    /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i
  );
  return {
    title: titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : null,
    description: getMetaAttr(html, 'name', 'description'),
    canonical: canonicalMatch ? decodeHtmlEntities(canonicalMatch[1].trim()) : null,
    ogTitle: getMetaAttr(html, 'property', 'og:title'),
    ogDescription: getMetaAttr(html, 'property', 'og:description'),
    keywords: getMetaAttr(html, 'name', 'keywords'),
  };
}

export function extractQuizData(html: string): RawQuizItem[] | null {
  const match = html.match(
    /<script[^>]*type=["']application\/json["'][^>]*id=["']quiz-data["'][^>]*>([\s\S]*?)<\/script>/i
  );
  const altMatch =
    match ||
    html.match(
      /<script[^>]*id=["']quiz-data["'][^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/i
    );
  if (!altMatch) return null;
  const rawJson = altMatch[1].trim();
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    return Array.isArray(parsed) ? (parsed as RawQuizItem[]) : null;
  } catch {
    return null;
  }
}

export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim();
}

export function computeContentHash(question: string, options: string[]): string {
  const payload = `${normalizeQuestionText(question)}||${options
    .map((o) => normalizeQuestionText(o))
    .join('|')}`;
  // Fast deterministic 64-bit FNV-1a-style pair encoded as hex (works in browser & Node)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `q_${part1}${part2}`;
}

export function detectQuestionFormat(
  question: string,
  subjectSlug: string
): QuestionFormat {
  const q = question.toLowerCase();
  if (
    q.includes('read the following passage') ||
    (q.includes('passage:') && q.length > 260)
  ) {
    return 'passage-comprehension';
  }
  if (
    q.includes('assertion (a)') ||
    q.includes('statement-i') ||
    q.includes('statement i:') ||
    q.includes('statement 1:')
  ) {
    return 'assertion-reason';
  }
  if (
    q.includes('match list') ||
    q.includes('match the following') ||
    q.includes('list-i') ||
    q.includes('list i ')
  ) {
    return 'match-the-following';
  }
  if (
    q.includes('how many of the above') ||
    q.includes('how many pairs') ||
    q.includes('correctly matched')
  ) {
    return 'pair-based';
  }
  if (
    q.includes('consider the following statements') ||
    /\n\s*1\.\s+[\s\S]*\n\s*2\.\s+/.test(question) ||
    /\b1\.\s+[\s\S]{15,}\b2\.\s+/.test(question)
  ) {
    return 'statement-based';
  }
  if (
    subjectSlug === 'csat' &&
    /\d/.test(question) &&
    (q.includes('find') ||
      q.includes('percentage') ||
      q.includes('ratio') ||
      q.includes('probability') ||
      q.includes('average') ||
      q.includes('remainder') ||
      q.includes('distance') ||
      q.includes('speed') ||
      q.includes('days'))
  ) {
    return 'numerical-aptitude';
  }
  return 'single-choice';
}

export function extractExamYear(
  rawYear: unknown,
  topicSlug: string,
  paper: unknown
): number | null {
  if (rawYear !== null && rawYear !== undefined) {
    const match = String(rawYear).match(/\b(19|20)\d{2}\b/);
    if (match) return Number(match[0]);
  }
  const paperStr = typeof paper === 'string' ? paper : '';
  const slugMatch = `${topicSlug} ${paperStr}`.match(/\b(201[1-9]|202[0-9])\b/);
  if (slugMatch && !/^\d{4}-\d{2}(-\d{2})?$/.test(topicSlug)) {
    return Number(slugMatch[1]);
  }
  return null;
}

export function extractDateSlug(subjectSlug: string, topicSlug: string): string | null {
  if (subjectSlug === 'current-affairs') {
    const m = topicSlug.match(/\b(\d{4}-\d{2}(?:-\d{2})?)\b/);
    if (m) return m[1];
  }
  return null;
}

export function extractPaper(
  rawPaper: unknown,
  topicSlug: string,
  subjectSlug: string
): string | null {
  if (typeof rawPaper === 'string' && rawPaper.trim()) {
    return rawPaper.trim();
  }
  const lower = topicSlug.toLowerCase();
  if (subjectSlug === 'pyq') {
    if (lower.includes('gs1')) return 'GS Paper 1';
    if (lower.includes('gs2')) return 'GS Paper 2 (CSAT)';
  }
  if (subjectSlug === 'csat') {
    return 'CSAT (GS Paper 2)';
  }
  if (subjectSlug === 'ethics') {
    return 'GS Paper 4';
  }
  if (subjectSlug === 'polity' || subjectSlug === 'governance' || subjectSlug === 'diplomacy' || subjectSlug === 'jurisprudence') {
    return 'GS Paper 2';
  }
  if (subjectSlug === 'economy' || subjectSlug === 'environment' || subjectSlug === 'technology' || subjectSlug === 'internal-security' || subjectSlug === 'biology' || subjectSlug === 'physics') {
    return 'GS Paper 3';
  }
  if (subjectSlug === 'history' || subjectSlug === 'geography' || subjectSlug === 'arts-and-culture') {
    return 'GS Paper 1';
  }
  return null;
}

function slugifyTag(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildMetaTags(params: {
  subjectSlug: string;
  topicSlug: string;
  rawSubject: string | null;
  rawTopic: string | null;
  isPyq: boolean;
  examYear: number | null;
  paper: string | null;
  dateSlug: string | null;
  questionFormat: QuestionFormat;
  hasExplanation: boolean;
  hasImage: boolean;
}): string[] {
  const tags = new Set<string>();
  tags.add(params.subjectSlug);
  if (params.paper) {
    tags.add(slugifyTag(params.paper));
  }
  if (params.isPyq) {
    tags.add('pyq');
    tags.add('prelims');
  }
  if (params.examYear) {
    tags.add(String(params.examYear));
  }
  if (params.dateSlug) {
    tags.add(`ca-${params.dateSlug.slice(0, 7)}`);
  }
  tags.add(params.questionFormat);
  if (params.rawSubject) {
    const s = slugifyTag(params.rawSubject);
    if (s && s.length <= 40) tags.add(s);
  }
  if (params.rawTopic) {
    const t = slugifyTag(params.rawTopic);
    if (t && t.length <= 48) tags.add(t);
  }
  const topicClean = slugifyTag(params.topicSlug);
  if (topicClean && topicClean.length <= 48) tags.add(topicClean);
  if (params.hasImage) tags.add('has-image');
  if (!params.hasExplanation) tags.add('missing-explanation');
  return [...tags].slice(0, 12);
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function normalizeQuizItem(
  item: RawQuizItem,
  entry: SitemapEntry,
  meta: PageMeta,
  fallbackIndex: number,
  crawledAt: string
): QuestionRecord | null {
  const question = typeof item.question === 'string' ? item.question.trim() : '';
  if (!question) return null;

  const rawOptions = Array.isArray(item.options) ? item.options : [];
  const options = rawOptions
    .map((o) => (typeof o === 'string' ? o.trim() : String(o ?? '').trim()))
    .filter((o) => o.length > 0);
  if (options.length < 2) return null;

  const answer = typeof item.answer === 'string' ? item.answer.trim() : String(item.answer ?? '').trim();
  const explanation = typeof item.explanation === 'string' ? item.explanation.trim() : '';

  let answerIndex = options.findIndex((o) => o === answer);
  if (answerIndex < 0) {
    const normAns = normalizeQuestionText(answer);
    answerIndex = options.findIndex((o) => normalizeQuestionText(o) === normAns);
  }
  const answerLetter =
    answerIndex >= 0 && answerIndex < OPTION_LETTERS.length
      ? OPTION_LETTERS[answerIndex]
      : null;

  const rawSubject = typeof item.subject === 'string' && item.subject.trim() ? item.subject.trim() : null;
  const rawTopic = typeof item.topic === 'string' && item.topic.trim() ? item.topic.trim() : null;
  const filePath = typeof item.__file_path === 'string' && item.__file_path.trim() ? item.__file_path.trim() : null;
  const qIndex =
    typeof item.__q_index === 'number' && Number.isFinite(item.__q_index)
      ? item.__q_index
      : fallbackIndex;

  const imageUrl =
    typeof item.image === 'string' && item.image.trim()
      ? item.image.trim()
      : typeof item.image_url === 'string' && item.image_url.trim()
      ? item.image_url.trim()
      : null;

  const examYear = extractExamYear(item.year, entry.topicSlug, item.paper);
  const dateSlug = extractDateSlug(entry.subjectSlug, entry.topicSlug);
  const paper = extractPaper(item.paper, entry.topicSlug, entry.subjectSlug);
  const isPyq =
    entry.subjectSlug === 'pyq' ||
    entry.topicSlug.toLowerCase().includes('previous-year') ||
    (entry.subjectSlug === 'csat' && /\b20\d{2}-csat-questions\b/i.test(entry.topicSlug)) ||
    (examYear !== null && item.year !== undefined);

  const questionFormat = detectQuestionFormat(question, entry.subjectSlug);
  const hasExplanation = explanation.length > 0;
  const hasImage = Boolean(imageUrl);
  const contentHash = computeContentHash(question, options);
  const sourceKey = filePath ? `${filePath}::${qIndex}` : `${entry.url}::${fallbackIndex}`;
  const metaTags = buildMetaTags({
    subjectSlug: entry.subjectSlug,
    topicSlug: entry.topicSlug,
    rawSubject,
    rawTopic,
    isPyq,
    examYear,
    paper,
    dateSlug,
    questionFormat,
    hasExplanation,
    hasImage,
  });

  const wordCount = question.split(/\s+/).filter(Boolean).length;

  return {
    id: contentHash,
    sourceKey,
    contentHash,
    question,
    options,
    answer,
    answerIndex,
    answerLetter,
    explanation,
    subjectSlug: entry.subjectSlug,
    subjectName: entry.subjectName,
    rawSubject,
    topicSlug: entry.topicSlug,
    topicName: entry.topicName,
    rawTopic,
    section: entry.section,
    isPyq,
    examYear,
    paper,
    dateSlug,
    questionFormat,
    hasExplanation,
    hasImage,
    imageUrl,
    metaTags,
    sourceUrl: entry.url,
    canonicalUrl: meta.canonical || entry.url,
    pageTitle: meta.title,
    pageDescription: meta.description,
    lastmod: entry.lastmod,
    filePath,
    questionIndex: qIndex,
    alternateUrls: [],
    wordCount,
    crawledAt,
  };
}

export function csvEscape(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  const s = String(value).replace(/'/g, "''");
  return `'${s}'`;
}

export function buildSqlSchema(): string {
  return `-- UPSC MCQ Repository Database Schema (PostgreSQL)
CREATE TABLE IF NOT EXISTS upsc_questions (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL,
  question TEXT NOT NULL,
  options JSONB NOT NULL,
  answer TEXT NOT NULL,
  answer_index INTEGER,
  answer_letter TEXT,
  explanation TEXT,
  subject_slug TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  raw_subject TEXT,
  topic_slug TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  raw_topic TEXT,
  section TEXT NOT NULL,
  is_pyq BOOLEAN NOT NULL DEFAULT FALSE,
  exam_year INTEGER,
  paper TEXT,
  date_slug TEXT,
  question_format TEXT NOT NULL,
  has_explanation BOOLEAN NOT NULL DEFAULT FALSE,
  has_image BOOLEAN NOT NULL DEFAULT FALSE,
  image_url TEXT,
  meta_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT NOT NULL,
  canonical_url TEXT,
  page_title TEXT,
  page_description TEXT,
  lastmod TIMESTAMPTZ,
  file_path TEXT,
  question_index INTEGER,
  alternate_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  word_count INTEGER NOT NULL DEFAULT 0,
  crawled_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upsc_q_subject ON upsc_questions (subject_slug);
CREATE INDEX IF NOT EXISTS idx_upsc_q_topic ON upsc_questions (topic_slug);
CREATE INDEX IF NOT EXISTS idx_upsc_q_year ON upsc_questions (exam_year);
CREATE INDEX IF NOT EXISTS idx_upsc_q_format ON upsc_questions (question_format);
CREATE INDEX IF NOT EXISTS idx_upsc_q_pyq ON upsc_questions (is_pyq);
CREATE INDEX IF NOT EXISTS idx_upsc_q_tags ON upsc_questions USING GIN (meta_tags);
`;
}

export function questionToSqlInsert(q: QuestionRecord): string {
  return `INSERT INTO upsc_questions (id, source_key, question, options, answer, answer_index, answer_letter, explanation, subject_slug, subject_name, raw_subject, topic_slug, topic_name, raw_topic, section, is_pyq, exam_year, paper, date_slug, question_format, has_explanation, has_image, image_url, meta_tags, source_url, canonical_url, page_title, page_description, lastmod, file_path, question_index, alternate_urls, word_count, crawled_at) VALUES (${[
    sqlLiteral(q.id),
    sqlLiteral(q.sourceKey),
    sqlLiteral(q.question),
    `${sqlLiteral(JSON.stringify(q.options))}::jsonb`,
    sqlLiteral(q.answer),
    sqlLiteral(q.answerIndex >= 0 ? q.answerIndex : null),
    sqlLiteral(q.answerLetter),
    sqlLiteral(q.explanation || null),
    sqlLiteral(q.subjectSlug),
    sqlLiteral(q.subjectName),
    sqlLiteral(q.rawSubject),
    sqlLiteral(q.topicSlug),
    sqlLiteral(q.topicName),
    sqlLiteral(q.rawTopic),
    sqlLiteral(q.section),
    sqlLiteral(q.isPyq),
    sqlLiteral(q.examYear),
    sqlLiteral(q.paper),
    sqlLiteral(q.dateSlug),
    sqlLiteral(q.questionFormat),
    sqlLiteral(q.hasExplanation),
    sqlLiteral(q.hasImage),
    sqlLiteral(q.imageUrl),
    `${sqlLiteral(JSON.stringify(q.metaTags))}::jsonb`,
    sqlLiteral(q.sourceUrl),
    sqlLiteral(q.canonicalUrl),
    sqlLiteral(q.pageTitle),
    sqlLiteral(q.pageDescription),
    sqlLiteral(q.lastmod),
    sqlLiteral(q.filePath),
    sqlLiteral(q.questionIndex),
    `${sqlLiteral(JSON.stringify(q.alternateUrls))}::jsonb`,
    sqlLiteral(q.wordCount),
    sqlLiteral(q.crawledAt),
  ].join(', ')}) ON CONFLICT (id) DO NOTHING;`;
}
