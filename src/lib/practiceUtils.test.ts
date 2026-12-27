import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePracticeSet,
  parseUpscQuestionLines,
  resolveAnswerIndex,
  splitExplanation,
  type Question,
} from './practiceUtils.ts';

function makeQ(id: string, answerIndex: number, answerLetter: string): Question {
  return {
    id,
    question: `Sample question ${id}`,
    options: ['A opt', 'B opt', 'C opt', 'D opt'],
    answer: 'opt',
    answerIndex,
    answerLetter,
    explanation: 'Verdict.\n\nDetailed breakdown.',
    subjectSlug: 'history',
    subjectName: 'History',
    topicSlug: 'Ancient-India',
    topicName: 'Ancient India',
    section: 'upsc',
    isPyq: false,
    examYear: null,
    paper: 'GS Paper 1',
    questionFormat: 'statement-based',
    hasExplanation: true,
    hasImage: false,
    imageUrl: null,
    metaTags: ['history'],
    questionIndex: 0,
    wordCount: 10,
    randBucket: 100,
  };
}

test('parseUpscQuestionLines separates intro, numbered statements, and final prompt', () => {
  const input =
    'Consider the following statements:\n1. First statement.\n2. Second statement.\n\nHow many of the statements given above are correct?';
  const lines = parseUpscQuestionLines(input);
  assert.equal(lines.length, 4);
  assert.equal(lines[0].kind, 'intro');
  assert.equal(lines[1].kind, 'statement');
  assert.equal(lines[2].kind, 'statement');
  assert.equal(lines[3].kind, 'prompt');
});

test('splitExplanation extracts verdict header and detailed explanation', () => {
  const res = splitExplanation('Statement 1 is incorrect.\n\nBecause of reason X.');
  assert.equal(res.verdict, 'Statement 1 is incorrect.');
  assert.equal(res.detail, 'Because of reason X.');
});

test('resolveAnswerIndex falls back to answerLetter', () => {
  const q = makeQ('q_1', -1, 'C');
  assert.equal(resolveAnswerIndex(q), 2);
});

test('evaluatePracticeSet applies UPSC +2.0 / -0.66 negative marking and SOLID stamp', () => {
  const qs = [makeQ('q1', 0, 'A'), makeQ('q2', 1, 'B'), makeQ('q3', 2, 'C'), makeQ('q4', 3, 'D')];
  const res = evaluatePracticeSet(qs, { q1: 0, q2: 1, q3: 2, q4: 0 }, true);
  assert.equal(res.correctCount, 3);
  assert.equal(res.wrongCount, 1);
  assert.equal(res.skippedCount, 0);
  assert.equal(res.score, 5.34);
  assert.equal(res.maxScore, 8);
  assert.equal(res.accuracyPct, 75);
  assert.equal(res.stampLabel, 'SOLID!');
  assert.equal(res.stampTone, 'green');
  assert.equal(res.wrongQuestions.length, 1);
});

test('evaluatePracticeSet supports raw scoring with skipped questions', () => {
  const qs = [makeQ('q1', 0, 'A'), makeQ('q2', 1, 'B')];
  const res = evaluatePracticeSet(qs, { q1: 2 }, false);
  assert.equal(res.correctCount, 0);
  assert.equal(res.wrongCount, 1);
  assert.equal(res.skippedCount, 1);
  assert.equal(res.score, 0);
  assert.equal(res.stampLabel, 'REVIEW TIME');
});
