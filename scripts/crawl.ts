import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  buildSqlSchema,
  extractPageMeta,
  extractQuizData,
  getFormatLabel,
  normalizeQuizItem,
  parseSitemapXml,
  type CrawlUrlStatus,
  type QuestionFormat,
  type QuestionRecord,
  type RepositorySummary,
  type SitemapEntry,
} from '../src/lib/parser.ts';

const SITEMAP_PATH = path.resolve(
  'public/assets/aistudio/Paste_December_27__2026_-_5_45PM_ee3a0251'
);
const DATA_DIR = path.resolve('data');
const PAGES_CACHE = path.join(DATA_DIR, 'pages-cache.jsonl');

const args = process.argv.slice(2);
const phaseArg = args.find((a) => a.startsWith('--phase='))?.split('=')[1] || 'all';
const limitArg = Number(args.find((a) => a.startsWith('--limit='))?.split('=')[1] || '0');
const concurrency = Number(
  args.find((a) => a.startsWith('--concurrency='))?.split('=')[1] || '36'
);
const retryErrors = args.includes('--retry-errors');
const REQUEST_TIMEOUT_MS = 30000;
const RETRIES = 3;

interface CachedPage {
  url: string;
  status: CrawlUrlStatus;
  questions: QuestionRecord[];
}

async function fetchWithRetry(url: string): Promise<{ status: number; html: string }> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'UPSC-Repository-Indexer/1.0 (+sitemap-crawl)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'gzip, deflate, br',
        },
      });
      const html = await res.text();
      clearTimeout(timer);
      if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
        const retryAfter = Number(res.headers.get('retry-after') || '0');
        const waitMs = retryAfter > 0 ? retryAfter * 1000 : 1200 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, Math.min(waitMs, 8000)));
        continue;
      }
      return { status: res.status, html };
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < RETRIES) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function loadExistingCache(): Promise<Map<string, CachedPage>> {
  const map = new Map<string, CachedPage>();
  if (!fs.existsSync(PAGES_CACHE)) return map;
  const rl = readline.createInterface({
    input: fs.createReadStream(PAGES_CACHE, 'utf8'),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as CachedPage;
      if (parsed && parsed.url && parsed.status) {
        map.set(parsed.url, parsed);
      }
    } catch {
      // skip partial trailing line if interrupted
    }
  }
  return map;
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) return;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

async function crawlBatch(entries: SitemapEntry[], cache: Map<string, CachedPage>) {
  const pending = entries.filter((e) => {
    const existing = cache.get(e.url);
    if (!existing) return true;
    if (retryErrors && existing.status.status === 'error') return true;
    return false;
  });

  const targets = limitArg > 0 ? pending.slice(0, limitArg) : pending;
  console.log(
    `Crawling ${targets.length} URLs (already cached: ${entries.length - pending.length}, remaining after batch: ${pending.length - targets.length})`
  );
  if (targets.length === 0) return;

  const stream = fs.createWriteStream(PAGES_CACHE, { flags: 'a', encoding: 'utf8' });
  let done = 0;
  let errs = 0;
  let qs = 0;
  const t0 = Date.now();

  await runPool(targets, concurrency, async (entry) => {
    const now = new Date().toISOString();
    let page: CachedPage;
    try {
      const { status, html } = await fetchWithRetry(entry.url);
      const meta = extractPageMeta(html);
      const quizItems = extractQuizData(html);

      if (status >= 400) {
        errs++;
        page = {
          url: entry.url,
          status: {
            url: entry.url,
            section: entry.section,
            subjectSlug: entry.subjectSlug,
            subjectName: entry.subjectName,
            topicSlug: entry.topicSlug,
            topicName: entry.topicName,
            lastmod: entry.lastmod,
            priority: entry.priority,
            status: 'error',
            httpStatus: status,
            questionCount: 0,
            uniqueAdded: 0,
            duplicateCount: 0,
            pageTitle: meta.title,
            pageDescription: meta.description,
            canonicalUrl: meta.canonical || entry.url,
            error: `HTTP ${status}`,
            crawledAt: now,
          },
          questions: [],
        };
      } else if (!quizItems || quizItems.length === 0) {
        page = {
          url: entry.url,
          status: {
            url: entry.url,
            section: entry.section,
            subjectSlug: entry.subjectSlug,
            subjectName: entry.subjectName,
            topicSlug: entry.topicSlug,
            topicName: entry.topicName,
            lastmod: entry.lastmod,
            priority: entry.priority,
            status: entry.section === 'notes' ? 'metadata-only' : 'no-quiz-data',
            httpStatus: status,
            questionCount: 0,
            uniqueAdded: 0,
            duplicateCount: 0,
            pageTitle: meta.title,
            pageDescription: meta.description,
            canonicalUrl: meta.canonical || entry.url,
            error: null,
            crawledAt: now,
          },
          questions: [],
        };
      } else {
        const normalized: QuestionRecord[] = [];
        for (let i = 0; i < quizItems.length; i++) {
          const rec = normalizeQuizItem(quizItems[i], entry, meta, i, now);
          if (rec) normalized.push(rec);
        }
        qs += normalized.length;
        page = {
          url: entry.url,
          status: {
            url: entry.url,
            section: entry.section,
            subjectSlug: entry.subjectSlug,
            subjectName: entry.subjectName,
            topicSlug: entry.topicSlug,
            topicName: entry.topicName,
            lastmod: entry.lastmod,
            priority: entry.priority,
            status: 'crawled',
            httpStatus: status,
            questionCount: normalized.length,
            uniqueAdded: 0,
            duplicateCount: 0,
            pageTitle: meta.title,
            pageDescription: meta.description,
            canonicalUrl: meta.canonical || entry.url,
            error: null,
            crawledAt: now,
          },
          questions: normalized,
        };
      }
    } catch (err) {
      errs++;
      page = {
        url: entry.url,
        status: {
          url: entry.url,
          section: entry.section,
          subjectSlug: entry.subjectSlug,
          subjectName: entry.subjectName,
          topicSlug: entry.topicSlug,
          topicName: entry.topicName,
          lastmod: entry.lastmod,
          priority: entry.priority,
          status: 'error',
          httpStatus: null,
          questionCount: 0,
          uniqueAdded: 0,
          duplicateCount: 0,
          pageTitle: null,
          pageDescription: null,
          canonicalUrl: entry.url,
          error: err instanceof Error ? err.message : String(err),
          crawledAt: now,
        },
        questions: [],
      };
    }

    cache.set(page.url, page);
    stream.write(`${JSON.stringify(page)}\n`);
    done++;
    if (done % 100 === 0 || done === targets.length) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`  [${done}/${targets.length}] raw_q=${qs} errs=${errs} elapsed=${elapsed}s`);
    }
  });

  await new Promise<void>((resolve, reject) => {
    stream.end(() => resolve());
    stream.on('error', reject);
  });
}

async function compileRepository(entries: SitemapEntry[], cache: Map<string, CachedPage>) {
  console.log('\nCompiling deduplicated repository...');
  const uniqueMap = new Map<string, QuestionRecord>();
  const urlStatuses = new Map<string, CrawlUrlStatus>();

  let totalRawExtracted = 0;
  let exactDuplicatesRemoved = 0;

  const weight = (e: SitemapEntry) =>
    e.section === 'upsc' ? 0 : e.section === 'random' ? 1 : e.section === 'notes' ? 2 : 3;
  const ordered = [...entries].sort((a, b) => weight(a) - weight(b));

  for (const e of ordered) {
    if (e.section === 'static') {
      urlStatuses.set(e.url, {
        url: e.url,
        section: e.section,
        subjectSlug: e.subjectSlug,
        subjectName: e.subjectName,
        topicSlug: e.topicSlug,
        topicName: e.topicName,
        lastmod: e.lastmod,
        priority: e.priority,
        status: 'skipped-static',
        httpStatus: null,
        questionCount: 0,
        uniqueAdded: 0,
        duplicateCount: 0,
        pageTitle: null,
        pageDescription: null,
        canonicalUrl: e.url,
        error: null,
        crawledAt: new Date().toISOString(),
      });
      continue;
    }

    const cached = cache.get(e.url);
    if (!cached) {
      urlStatuses.set(e.url, {
        url: e.url,
        section: e.section,
        subjectSlug: e.subjectSlug,
        subjectName: e.subjectName,
        topicSlug: e.topicSlug,
        topicName: e.topicName,
        lastmod: e.lastmod,
        priority: e.priority,
        status: 'error',
        httpStatus: null,
        questionCount: 0,
        uniqueAdded: 0,
        duplicateCount: 0,
        pageTitle: null,
        pageDescription: null,
        canonicalUrl: e.url,
        error: 'Not yet crawled',
        crawledAt: new Date().toISOString(),
      });
      continue;
    }

    let uniqueAdded = 0;
    let duplicateCount = 0;
    for (const q of cached.questions) {
      totalRawExtracted++;
      const existing = uniqueMap.get(q.id);
      if (existing) {
        duplicateCount++;
        exactDuplicatesRemoved++;
        if (existing.sourceUrl !== q.sourceUrl && !existing.alternateUrls.includes(q.sourceUrl)) {
          existing.alternateUrls.push(q.sourceUrl);
        }
        if (!existing.explanation && q.explanation) {
          existing.explanation = q.explanation;
          existing.hasExplanation = true;
        }
        if (!existing.examYear && q.examYear) {
          existing.examYear = q.examYear;
        }
        if (q.isPyq && !existing.isPyq) {
          existing.isPyq = true;
          if (!existing.metaTags.includes('pyq')) existing.metaTags.push('pyq');
        }
        if (!existing.rawSubject && q.rawSubject) existing.rawSubject = q.rawSubject;
        if (!existing.rawTopic && q.rawTopic) existing.rawTopic = q.rawTopic;
      } else {
        uniqueMap.set(q.id, { ...q, alternateUrls: [...q.alternateUrls] });
        uniqueAdded++;
      }
    }

    urlStatuses.set(e.url, {
      ...cached.status,
      uniqueAdded,
      duplicateCount,
    });
  }

  const allQuestions = [...uniqueMap.values()];
  const allStatuses = entries.map((e) => urlStatuses.get(e.url)!).filter(Boolean);

  const subjMap = new Map<
    string,
    {
      slug: string;
      name: string;
      quizPages: number;
      notesPages: number;
      uniqueQuestions: number;
      rawQuestions: number;
      pyqCount: number;
    }
  >();

  for (const s of allStatuses) {
    if (s.section === 'static') continue;
    const rec = subjMap.get(s.subjectSlug) || {
      slug: s.subjectSlug,
      name: s.subjectName,
      quizPages: 0,
      notesPages: 0,
      uniqueQuestions: 0,
      rawQuestions: 0,
      pyqCount: 0,
    };
    if (s.section === 'upsc') {
      rec.quizPages++;
      rec.rawQuestions += s.questionCount;
    } else if (s.section === 'notes') {
      rec.notesPages++;
    }
    subjMap.set(s.subjectSlug, rec);
  }

  const formatCounts = new Map<QuestionFormat, number>();
  const yearCounts = new Map<number, number>();
  const tagCounts = new Map<string, number>();
  let pyqCount = 0;
  let withExplanationCount = 0;
  let withImageCount = 0;

  for (const q of allQuestions) {
    const rec = subjMap.get(q.subjectSlug);
    if (rec) {
      rec.uniqueQuestions++;
      if (q.isPyq) rec.pyqCount++;
    }
    if (q.isPyq) pyqCount++;
    if (q.hasExplanation) withExplanationCount++;
    if (q.hasImage) withImageCount++;

    formatCounts.set(q.questionFormat, (formatCounts.get(q.questionFormat) || 0) + 1);
    if (q.examYear) yearCounts.set(q.examYear, (yearCounts.get(q.examYear) || 0) + 1);
    for (const t of q.metaTags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  }

  const summary: RepositorySummary = {
    generatedAt: new Date().toISOString(),
    sitemapUrlCount: entries.length,
    quizPagesTotal: entries.filter((e) => e.section === 'upsc').length,
    quizPagesCrawled: allStatuses.filter((s) => s.section === 'upsc' && s.status === 'crawled')
      .length,
    quizPagesErrored: allStatuses.filter((s) => s.section === 'upsc' && s.status === 'error')
      .length,
    notesPagesTotal: entries.filter((e) => e.section === 'notes').length,
    notesPagesIndexed: allStatuses.filter(
      (s) => s.section === 'notes' && (s.status === 'metadata-only' || s.status === 'crawled')
    ).length,
    randomPagesTotal: entries.filter((e) => e.section === 'random').length,
    randomPagesCrawled: allStatuses.filter(
      (s) => s.section === 'random' && s.status === 'crawled'
    ).length,
    staticPagesTotal: entries.filter((e) => e.section === 'static').length,
    totalRawExtracted,
    totalUniqueQuestions: allQuestions.length,
    exactDuplicatesRemoved,
    pyqCount,
    withExplanationCount,
    withImageCount,
    subjects: [...subjMap.values()].sort((a, b) => b.uniqueQuestions - a.uniqueQuestions),
    formats: [...formatCounts.entries()]
      .map(([format, count]) => ({ format, label: getFormatLabel(format), count }))
      .sort((a, b) => b.count - a.count),
    years: [...yearCounts.entries()]
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => b.year - a.year),
    topTags: [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 60),
  };

  const jsonlPath = path.join(DATA_DIR, 'questions.jsonl');
  const writeStream = fs.createWriteStream(jsonlPath, 'utf8');
  for (const q of allQuestions) {
    writeStream.write(`${JSON.stringify(q)}\n`);
  }
  await new Promise<void>((resolve, reject) => {
    writeStream.end(() => resolve());
    writeStream.on('error', reject);
  });

  fs.writeFileSync(
    path.join(DATA_DIR, 'sitemap-status.json'),
    JSON.stringify(allStatuses, null, 2),
    'utf8'
  );
  fs.writeFileSync(path.join(DATA_DIR, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(path.join(DATA_DIR, 'schema.sql'), buildSqlSchema(), 'utf8');

  console.log('=== COMPILE SUMMARY ===');
  console.log(`Sitemap URLs: ${summary.sitemapUrlCount}`);
  console.log(
    `UPSC Quiz Pages: ${summary.quizPagesCrawled}/${summary.quizPagesTotal} (errors: ${summary.quizPagesErrored})`
  );
  console.log(`Random Pages: ${summary.randomPagesCrawled}/${summary.randomPagesTotal}`);
  console.log(`Notes Pages Indexed: ${summary.notesPagesIndexed}/${summary.notesPagesTotal}`);
  console.log(`Raw Extracted: ${summary.totalRawExtracted}`);
  console.log(`Unique Questions: ${summary.totalUniqueQuestions}`);
  console.log(`Duplicates Merged: ${summary.exactDuplicatesRemoved}`);
  console.log(`PYQs Tagged: ${summary.pyqCount}`);
  console.log(`With Explanations: ${summary.withExplanationCount}`);
  console.log(`JSONL Size: ${(fs.statSync(jsonlPath).size / 1024 / 1024).toFixed(2)} MB`);
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const entries = parseSitemapXml(xml);
  const cache = await loadExistingCache();

  if (phaseArg === 'quiz' || phaseArg === 'all') {
    const upsc = entries.filter((e) => e.section === 'upsc' || e.section === 'random');
    await crawlBatch(upsc, cache);
  }
  if (phaseArg === 'notes' || phaseArg === 'all') {
    const notes = entries.filter((e) => e.section === 'notes');
    await crawlBatch(notes, cache);
  }
  if (phaseArg === 'compile' || phaseArg === 'all') {
    await compileRepository(entries, cache);
  }
}

main().catch((err) => {
  console.error('Crawl failed:', err);
  process.exit(1);
});
