import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSitemapXml,
  extractPageMeta,
  extractQuizData,
  normalizeQuizItem,
  detectQuestionFormat,
  computeContentHash,
  csvEscape,
  questionToSqlInsert,
} from './parser.ts';

test('parseSitemapXml classifies upsc, notes, random, and static URLs', () => {
  const xml = `
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://mcqupsc.in/</loc><lastmod>2026-12-27T17:44:13+05:30</lastmod><priority>1.00</priority></url>
      <url><loc>https://mcqupsc.in/random/polity/</loc><priority>0.80</priority></url>
      <url><loc>https://mcqupsc.in/upsc/pyq/2024-UPSC-Prelims-GS1/</loc><lastmod>2026-07-24T16:12:16+05:30</lastmod><priority>0.64</priority></url>
      <url><loc>https://mcqupsc.in/notes/arts-and-culture/Ancient-Indian-Numismatics/</loc><priority>0.75</priority></url>
    </urlset>
  `;
  const entries = parseSitemapXml(xml);
  assert.equal(entries.length, 4);
  assert.equal(entries[0].section, 'static');
  assert.equal(entries[1].section, 'random');
  assert.equal(entries[1].subjectSlug, 'polity');
  assert.equal(entries[2].section, 'upsc');
  assert.equal(entries[2].subjectSlug, 'pyq');
  assert.equal(entries[2].topicSlug, '2024-UPSC-Prelims-GS1');
  assert.equal(entries[3].section, 'notes');
  assert.equal(entries[3].subjectName, 'Arts and Culture');
});

test('extractPageMeta and extractQuizData parse embedded quiz JSON and HTML meta tags', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>2024 UPSC Prelims GS1</title>
        <meta name="description" content="Questions from 2024 Prelims &amp; keys.">
        <link rel="canonical" href="https://mcqupsc.in/upsc/pyq/2024-UPSC-Prelims-GS1/">
      </head>
      <body>
        <script type="application/json" id="quiz-data">
          [{"question":"How many Delimitation Commissions?","options":["One","Two","Three","Four"],"answer":"Four","explanation":"Four times.","subject":"Indian Polity","topic":"Bodies","year":"2024","paper":"GS1","__file_path":"data/pyq.json","__q_index":0}]
        </script>
      </body>
    </html>
  `;
  const meta = extractPageMeta(html);
  assert.equal(meta.title, '2024 UPSC Prelims GS1');
  assert.equal(meta.description, 'Questions from 2024 Prelims & keys.');
  assert.equal(meta.canonical, 'https://mcqupsc.in/upsc/pyq/2024-UPSC-Prelims-GS1/');

  const quiz = extractQuizData(html);
  assert.ok(quiz);
  assert.equal(quiz.length, 1);

  const [entry] = parseSitemapXml(
    `<urlset><url><loc>https://mcqupsc.in/upsc/pyq/2024-UPSC-Prelims-GS1/</loc></url></urlset>`
  );
  const record = normalizeQuizItem(quiz[0], entry, meta, 0, '2026-12-27T00:00:00.000Z');
  assert.ok(record);
  assert.equal(record.answerIndex, 3);
  assert.equal(record.answerLetter, 'D');
  assert.equal(record.isPyq, true);
  assert.equal(record.examYear, 2024);
  assert.ok(record.metaTags.includes('pyq'));
  assert.ok(record.metaTags.includes('2024'));
});

test('detectQuestionFormat identifies statement, passage, match, and pair MCQs', () => {
  assert.equal(
    detectQuestionFormat('Consider the following statements:\n1. Alpha\n2. Beta', 'history'),
    'statement-based'
  );
  assert.equal(
    detectQuestionFormat('Read the following passage and answer the item. Passage: ...', 'csat'),
    'passage-comprehension'
  );
  assert.equal(
    detectQuestionFormat('Match List-I with List-II and select the answer', 'geography'),
    'match-the-following'
  );
  assert.equal(
    detectQuestionFormat('How many of the above pairs are correctly matched?', 'polity'),
    'pair-based'
  );
});

test('computeContentHash deduplicates normalized whitespace and punctuation', () => {
  const h1 = computeContentHash('What is Article 21?', ['Life', 'Speech', 'Equality', 'Religion']);
  const h2 = computeContentHash('  what is   article 21  ', ['life', 'speech!', 'equality', 'religion']);
  assert.equal(h1, h2);
});

test('csvEscape and questionToSqlInsert escape quotes safely', () => {
  assert.equal(csvEscape('He said, "hello"'), '"He said, ""hello"""');
  const [entry] = parseSitemapXml(
    `<urlset><url><loc>https://mcqupsc.in/upsc/history/Vedic-age/</loc></url></urlset>`
  );
  const record = normalizeQuizItem(
    {
      question: "India's earliest text?",
      options: ['Rigveda', 'Samaveda', 'Yajurveda', 'Atharvaveda'],
      answer: 'Rigveda',
      explanation: "It's the oldest.",
    },
    entry,
    { title: 'Vedic Age', description: null, canonical: null, ogTitle: null, ogDescription: null, keywords: null },
    0,
    '2026-12-27T00:00:00.000Z'
  );
  assert.ok(record);
  const sql = questionToSqlInsert(record);
  assert.ok(sql.includes("India''s earliest text?"));
  assert.ok(sql.includes('ON CONFLICT (id) DO NOTHING;'));
});
