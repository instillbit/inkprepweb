export interface Question {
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

export interface ParsedPromptLine {
  kind: 'intro' | 'statement' | 'prompt';
  text: string;
}

export function resolveAnswerIndex(q: Pick<Question, 'answerIndex' | 'answerLetter' | 'answer' | 'options'>): number {
  if (q.answerIndex >= 0 && q.answerIndex < q.options.length) return q.answerIndex;
  const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
  const byLetter = letterMap[(q.answerLetter || '').toUpperCase()];
  if (typeof byLetter === 'number' && byLetter < q.options.length) return byLetter;
  if (q.answer) {
    return q.options.findIndex((o) => o === q.answer);
  }
  return -1;
}

/**
 * Splits UPSC multi-statement questions into clean intro, numbered statements, and final prompt.
 */
export function parseUpscQuestionLines(text: string): ParsedPromptLine[] {
  const lines = (text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const statementRe = /^(\d+\.\s|[IVX]+\.\s|[a-d]\)\s)/;
  const promptRe = /^(how many|which of the|select the|consider the correct|what is|which one)/i;

  const hasStatements = lines.some((l) => statementRe.test(l));
  if (!hasStatements) {
    return lines.map((l, idx) => ({
      kind: idx === lines.length - 1 && lines.length > 1 && l.endsWith('?') ? 'prompt' : 'intro',
      text: l,
    }));
  }

  return lines.map((line, idx) => {
    if (statementRe.test(line)) {
      return { kind: 'statement', text: line };
    }
    if (idx === lines.length - 1 && (line.endsWith('?') || promptRe.test(line))) {
      return { kind: 'prompt', text: line };
    }
    return { kind: 'intro', text: line };
  });
}

export function splitExplanation(explanation: string): { verdict: string; detail: string } {
  const trimmed = (explanation || '').trim();
  if (!trimmed) return { verdict: '', detail: '' };
  const sepIdx = trimmed.indexOf('\n\n');
  if (sepIdx === -1) {
    return { verdict: trimmed, detail: '' };
  }
  return {
    verdict: trimmed.slice(0, sepIdx).trim(),
    detail: trimmed.slice(sepIdx + 2).trim(),
  };
}

export interface EvaluationResult {
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  score: number;
  maxScore: number;
  accuracyPct: number;
  stampLabel: 'SOLID!' | 'KEEP GOING' | 'REVIEW TIME';
  stampTone: 'green' | 'blue' | 'red';
  wrongQuestions: Question[];
}

export function evaluatePracticeSet(
  questions: Question[],
  answers: Record<string, number>,
  negativeMarking: boolean
): EvaluationResult {
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const wrongQuestions: Question[] = [];

  for (const q of questions) {
    const picked = answers[q.id];
    const correctIdx = resolveAnswerIndex(q);
    if (typeof picked !== 'number' || picked < 0) {
      skippedCount++;
    } else if (picked === correctIdx) {
      correctCount++;
    } else {
      wrongCount++;
      wrongQuestions.push(q);
    }
  }

  const totalQuestions = questions.length;
  const maxScore = negativeMarking ? totalQuestions * 2 : totalQuestions;
  const rawScore = negativeMarking ? correctCount * 2 - wrongCount * 0.66 : correctCount;
  const score = Number(rawScore.toFixed(2));
  const accuracyPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  let stampLabel: EvaluationResult['stampLabel'] = 'REVIEW TIME';
  let stampTone: EvaluationResult['stampTone'] = 'red';
  if (accuracyPct >= 75) {
    stampLabel = 'SOLID!';
    stampTone = 'green';
  } else if (accuracyPct >= 45) {
    stampLabel = 'KEEP GOING';
    stampTone = 'blue';
  }

  return {
    totalQuestions,
    correctCount,
    wrongCount,
    skippedCount,
    score,
    maxScore,
    accuracyPct,
    stampLabel,
    stampTone,
    wrongQuestions,
  };
}
