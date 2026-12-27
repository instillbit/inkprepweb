import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Flag,
} from 'lucide-react';
import { loadPyqChunk, loadTopicChunk } from '../lib/dataRepo';
import {
  evaluatePracticeSet,
  parseUpscQuestionLines,
  resolveAnswerIndex,
  splitExplanation,
} from '../lib/practiceUtils';
import type {
  ChunkAttempt,
  ChunkCursor,
  DataSourceMode,
  PracticeLaunchConfig,
  Question,
  SavedQuestionRecord,
} from '../types';
import { FlatBadge, FlatButton, FlatCard, OptionTile, type OptionState } from './UiPrimitives';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

interface PracticeViewProps {
  config: PracticeLaunchConfig;
  negativeMarking: boolean;
  preferFirestore: boolean;
  savedMap: Map<string, SavedQuestionRecord>;
  onToggleBookmark: (q: Question) => void;
  onRecordEvaluation: (attempt: ChunkAttempt, wrongQuestions: Question[]) => void;
  onExit: () => void;
  onHeaderMeta?: (meta: { title: string; counter: string; right?: React.ReactNode }) => void;
}

export function PracticeView({
  config,
  negativeMarking,
  preferFirestore,
  savedMap,
  onToggleBookmark,
  onRecordEvaluation,
  onExit,
}: PracticeViewProps) {
  const [questions, setQuestions] = useState<Question[]>(config.initialQuestions || []);
  const [cursor, setCursor] = useState<ChunkCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [source, setSource] = useState<DataSourceMode>('local');
  const [loading, setLoading] = useState(!config.initialQuestions);
  const [error, setError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [instantMode, setInstantMode] = useState(false);
  const [evaluated, setEvaluated] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'skipped' | 'correct'>('all');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const fetchChunk = useCallback(
    async (nextCursor: ChunkCursor | null) => {
      if (config.mode === 'mistakes') {
        setQuestions((config.initialQuestions || []).slice(0, config.chunkSize));
        setHasMore(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const page =
          config.mode === 'topic' && config.subjectSlug && config.topicSlug
            ? await loadTopicChunk(
                config.subjectSlug,
                config.topicSlug,
                config.chunkSize,
                nextCursor,
                preferFirestore
              )
            : await loadPyqChunk(
                config.section || 'all',
                config.examYear ?? null,
                config.paper || 'all',
                config.chunkSize,
                nextCursor,
                preferFirestore
              );
        setQuestions(page.questions);
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        setSource(page.source);
        setCurrentIndex(0);
        setAnswers({});
        setFlags({});
        setEvaluated(false);
        setReviewFilter('all');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch questions.');
      } finally {
        setLoading(false);
      }
    },
    [config, preferFirestore]
  );

  useEffect(() => {
    void fetchChunk(null);
  }, [fetchChunk]);

  const currentQuestion = questions[currentIndex] || null;
  const evaluation = useMemo(
    () => evaluatePracticeSet(questions, answers, negativeMarking),
    [questions, answers, negativeMarking]
  );

  const handleSubmit = () => {
    setEvaluated(true);
    setReviewFilter('all');
    const attempt: ChunkAttempt = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      subjectSlug: config.subjectSlug || currentQuestion?.subjectSlug || 'pyq',
      topicSlug: config.topicSlug || currentQuestion?.topicSlug || 'mixed',
      topicName: config.title,
      totalQuestions: evaluation.totalQuestions,
      correctCount: evaluation.correctCount,
      wrongCount: evaluation.wrongCount,
      skippedCount: evaluation.skippedCount,
      score: evaluation.score,
      maxScore: evaluation.maxScore,
      timestampMillis: Date.now(),
    };
    onRecordEvaluation(attempt, evaluation.wrongQuestions);
  };

  const handleExitClick = () => {
    if (!evaluated && Object.keys(answers).length > 0) {
      const ok = window.confirm('Leave this practice set? Your current selections will be discarded.');
      if (!ok) return;
    }
    onExit();
  };

  const handleOptionSelect = (q: Question, idx: number) => {
    if (evaluated) return;
    setAnswers((prev) => {
      // In Instant Mode lock answer once picked
      if (instantMode && typeof prev[q.id] === 'number') return prev;
      // In Test Mode tapping an already-selected option deselects it (deliberate skip)
      if (!instantMode && prev[q.id] === idx) {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      }
      return { ...prev, [q.id]: idx };
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <FlatButton compact variant="outline" onClick={onExit}>
            <ChevronLeft className="h-3.5 w-3.5" />
            Back
          </FlatButton>
          <span
            className="font-mono text-[11px] uppercase"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Loading {config.chunkSize} Qs...
          </span>
        </div>
        <FlatCard className="p-6 space-y-3 animate-pulse">
          <div className="h-4 w-32 rounded" style={{ backgroundColor: 'var(--surface-muted)' }} />
          <div className="h-4 w-full rounded" style={{ backgroundColor: 'var(--surface-muted)' }} />
          <div className="h-4 w-5/6 rounded" style={{ backgroundColor: 'var(--surface-muted)' }} />
        </FlatCard>
      </div>
    );
  }

  if (error || questions.length === 0) {
    return (
      <FlatCard className="p-8 text-center space-y-3">
        <p className="text-[15px] font-bold">{error || 'No questions found for this selection.'}</p>
        <div className="flex items-center justify-center gap-2">
          <FlatButton variant="outline" onClick={onExit}>
            Back
          </FlatButton>
          {error && (
            <FlatButton variant="blue" onClick={() => void fetchChunk(null)}>
              Retry
            </FlatButton>
          )}
        </div>
      </FlatCard>
    );
  }

  // --- Post-Evaluation Scorecard & Filterable Answer Review ---
  if (evaluated) {
    const filteredReview = questions.filter((q) => {
      const picked = answers[q.id];
      const correctIdx = resolveAnswerIndex(q);
      const isSkipped = typeof picked !== 'number';
      const isCorrect = !isSkipped && picked === correctIdx;
      const isWrong = !isSkipped && !isCorrect;
      if (reviewFilter === 'wrong') return isWrong;
      if (reviewFilter === 'skipped') return isSkipped;
      if (reviewFilter === 'correct') return isCorrect;
      return true;
    });

    return (
      <div className="space-y-5 pb-10">
        <div className="flex items-center justify-between gap-3">
          <FlatButton compact variant="outline" onClick={onExit}>
            <ChevronLeft className="h-3.5 w-3.5" />
            Done
          </FlatButton>
          <span
            className="font-mono text-[11px] uppercase"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {source === 'firestore' ? 'Firestore' : 'Local'} · Evaluated
          </span>
        </div>

        <FlatCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div
                className="font-mono text-[10.5px] font-bold uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {config.title}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[30px] font-extrabold font-mono tabular-nums tracking-tight">
                  {evaluation.score.toFixed(negativeMarking ? 2 : 0)}
                </span>
                <span
                  className="font-mono text-[14px] tabular-nums"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  / {evaluation.maxScore.toFixed(negativeMarking ? 2 : 0)}
                </span>
              </div>
              <div
                className="mt-0.5 font-mono text-[11px] tabular-nums"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {evaluation.accuracyPct}% Accuracy
                {negativeMarking ? ' · +2.0 / -0.66 marking' : ' · Raw score'}
              </div>
            </div>
            <FlatBadge tone={evaluation.stampTone}>{evaluation.stampLabel}</FlatBadge>
          </div>

          <div
            className="grid grid-cols-3 border rounded-[8px] divide-x"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="py-2.5 text-center">
              <div
                className="font-mono text-[18px] font-extrabold tabular-nums"
                style={{ color: 'var(--splash-green)' }}
              >
                {evaluation.correctCount}
              </div>
              <div
                className="font-mono text-[10px] font-bold uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Correct
              </div>
            </div>
            <div className="py-2.5 text-center">
              <div
                className="font-mono text-[18px] font-extrabold tabular-nums"
                style={{ color: 'var(--splash-red)' }}
              >
                {evaluation.wrongCount}
              </div>
              <div
                className="font-mono text-[10px] font-bold uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Wrong
              </div>
            </div>
            <div className="py-2.5 text-center">
              <div className="font-mono text-[18px] font-extrabold tabular-nums">
                {evaluation.skippedCount}
              </div>
              <div
                className="font-mono text-[10px] font-bold uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Skipped
              </div>
            </div>
          </div>

          {hasMore && (
            <FlatButton
              variant="primary"
              className="w-full"
              onClick={() => void fetchChunk(cursor)}
            >
              Load Next {config.chunkSize} Questions
              <ArrowRight className="h-4 w-4" />
            </FlatButton>
          )}
        </FlatCard>

        {/* Answer Review Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              ['all', `All (${questions.length})`],
              ['wrong', `Wrong (${evaluation.wrongCount})`],
              ['skipped', `Skipped (${evaluation.skippedCount})`],
              ['correct', `Correct (${evaluation.correctCount})`],
            ] as const
          ).map(([id, label]) => {
            const active = reviewFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setReviewFilter(id)}
                className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--splash-blue-tint)' : 'var(--surface)',
                  borderColor: active ? 'var(--splash-blue)' : 'var(--border-subtle)',
                  color: active ? 'var(--splash-blue)' : 'var(--ink-secondary)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Filterable Answer Review List */}
        <div className="space-y-3">
          {filteredReview.map((q) => {
            const idxInSet = questions.findIndex((x) => x.id === q.id);
            const picked = answers[q.id];
            const correctIdx = resolveAnswerIndex(q);
            const { verdict, detail } = splitExplanation(q.explanation);
            const promptLines = parseUpscQuestionLines(q.question);
            const isBookmarked = savedMap.get(q.id)?.type === 'bookmark';

            return (
              <FlatCard key={q.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold">
                      Q.{String(idxInSet + 1).padStart(2, '0')}
                    </span>
                    {typeof picked !== 'number' ? (
                      <FlatBadge tone="mono">SKIPPED</FlatBadge>
                    ) : picked === correctIdx ? (
                      <FlatBadge tone="green">CORRECT</FlatBadge>
                    ) : (
                      <FlatBadge tone="red">WRONG</FlatBadge>
                    )}
                    {q.isPyq && <FlatBadge tone="red">PYQ {q.examYear ?? ''}</FlatBadge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(q)}
                    aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark question'}
                    className="p-1.5 rounded-[6px] border cursor-pointer"
                    style={{
                      borderColor: isBookmarked ? 'var(--splash-blue)' : 'var(--border-subtle)',
                      color: isBookmarked ? 'var(--splash-blue)' : 'var(--ink-secondary)',
                    }}
                  >
                    {isBookmarked ? (
                      <BookmarkCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <div className="space-y-1.5 text-[14.5px] leading-[1.55]">
                  {promptLines.map((line, i) => (
                    <p
                      key={i}
                      className={
                        line.kind === 'statement'
                          ? 'pl-3 border-l'
                          : line.kind === 'prompt'
                          ? 'pt-1 font-semibold'
                          : ''
                      }
                      style={
                        line.kind === 'statement' ? { borderColor: 'var(--border-subtle)' } : undefined
                      }
                    >
                      {line.text}
                    </p>
                  ))}
                </div>

                <div className="space-y-1.5">
                  {q.options.map((opt, optIdx) => {
                    let st: OptionState = 'idle';
                    if (optIdx === correctIdx) st = 'correct';
                    else if (picked === optIdx) st = 'wrong';
                    return (
                      <OptionTile
                        key={optIdx}
                        letter={OPTION_LETTERS[optIdx] || String(optIdx + 1)}
                        text={opt}
                        state={st}
                        disabled
                        onClick={() => {}}
                      />
                    );
                  })}
                </div>

                {q.explanation && (
                  <div
                    className="rounded-[8px] border p-3.5 space-y-2"
                    style={{
                      backgroundColor: 'var(--surface-muted)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="font-mono text-[10px] font-bold uppercase tracking-wide"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      Explanation
                    </div>
                    {verdict && <p className="text-[13.5px] font-semibold leading-relaxed">{verdict}</p>}
                    {detail && (
                      <p
                        className="text-[13px] leading-relaxed whitespace-pre-line"
                        style={{ color: 'var(--ink-secondary)' }}
                      >
                        {detail}
                      </p>
                    )}
                  </div>
                )}
              </FlatCard>
            );
          })}
        </div>
      </div>
    );
  }

  // --- Active Practice Solver ---
  if (!currentQuestion) return null;
  const promptLines = parseUpscQuestionLines(currentQuestion.question);
  const picked = answers[currentQuestion.id];
  const correctIdx = resolveAnswerIndex(currentQuestion);
  const revealInstant = instantMode && typeof picked === 'number';
  const isFlagged = Boolean(flags[currentQuestion.id]);
  const isBookmarked = savedMap.get(currentQuestion.id)?.type === 'bookmark';
  const progressPct = ((currentIndex + 1) / questions.length) * 100;
  const { verdict: instVerdict, detail: instDetail } = splitExplanation(currentQuestion.explanation);

  return (
    <div className="space-y-4 pb-8">
      {/* Compact Practice Controls Header */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleExitClick}
              aria-label="Exit practice set"
              className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-ink)',
              }}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold truncate">{config.title}</div>
              <div
                className="font-mono text-[10.5px] tabular-nums uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Q.{String(currentIndex + 1).padStart(2, '0')} / {questions.length} ·{' '}
                {source === 'firestore' ? 'Firestore' : 'Local'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex rounded-[8px] border p-0.5"
              style={{
                backgroundColor: 'var(--surface-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {([false, true] as const).map((isInst) => {
                const active = instantMode === isInst;
                return (
                  <button
                    key={String(isInst)}
                    type="button"
                    onClick={() => setInstantMode(isInst)}
                    className="h-7 px-2 rounded-[6px] font-mono text-[10.5px] font-bold cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--surface)' : 'transparent',
                      color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      border: active ? '1px solid var(--border-ink)' : '1px solid transparent',
                    }}
                  >
                    {isInst ? 'Instant' : 'Test'}
                  </button>
                );
              })}
            </div>
            <FlatButton compact variant="blue" onClick={handleSubmit}>
              Submit
            </FlatButton>
          </div>
        </div>

        {/* Flat Progress Bar */}
        <div
          className="h-1.5 w-full rounded-full overflow-hidden border"
          style={{
            backgroundColor: 'var(--surface-muted)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="h-full transition-all"
            style={{
              width: `${progressPct}%`,
              backgroundColor: 'var(--splash-blue)',
            }}
          />
        </div>

        {/* Horizontal Question Palette 1..15 */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {questions.map((q, idx) => {
            const qPicked = answers[q.id];
            const qCorrect = resolveAnswerIndex(q);
            const isActive = idx === currentIndex;
            const qFlagged = Boolean(flags[q.id]);

            let bg = 'var(--surface)';
            let border = 'var(--border-subtle)';
            let color = 'var(--ink-secondary)';
            if (instantMode && typeof qPicked === 'number') {
              if (qPicked === qCorrect) {
                bg = 'var(--splash-green-tint)';
                border = 'var(--splash-green)';
                color = 'var(--splash-green)';
              } else {
                bg = 'var(--splash-red-tint)';
                border = 'var(--splash-red)';
                color = 'var(--splash-red)';
              }
            } else if (typeof qPicked === 'number') {
              bg = 'var(--splash-blue-tint)';
              border = 'var(--splash-blue)';
              color = 'var(--splash-blue)';
            }
            if (isActive) {
              border = 'var(--border-ink)';
              color = 'var(--ink-primary)';
            }

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className="relative w-8 h-8 rounded-[6px] border font-mono text-[11px] font-bold shrink-0 tabular-nums cursor-pointer"
                style={{ backgroundColor: bg, borderColor: border, color }}
              >
                {idx + 1}
                {qFlagged && (
                  <span
                    className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--splash-red)' }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Question Panel */}
      <FlatCard className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {currentQuestion.paper && <FlatBadge tone="mono">{currentQuestion.paper}</FlatBadge>}
          <FlatBadge tone="mono">{currentQuestion.questionFormat.replace(/-/g, ' ')}</FlatBadge>
          {currentQuestion.isPyq && (
            <FlatBadge tone="red">
              PYQ {currentQuestion.examYear ?? ''}
            </FlatBadge>
          )}
        </div>

        {/* Smart UPSC Multi-Statement Renderer */}
        <div className="space-y-2 text-[15.5px] leading-[1.6]">
          {promptLines.map((line, i) => (
            <p
              key={i}
              className={
                line.kind === 'statement'
                  ? 'pl-3 border-l-2'
                  : line.kind === 'prompt'
                  ? 'pt-1.5 font-semibold'
                  : ''
              }
              style={
                line.kind === 'statement'
                  ? { borderColor: 'var(--border-subtle)' }
                  : undefined
              }
            >
              {line.text}
            </p>
          ))}
        </div>

        {currentQuestion.hasImage && currentQuestion.imageUrl && (
          <button
            type="button"
            onClick={() => setZoomedImage(currentQuestion.imageUrl)}
            className="block rounded-[8px] overflow-hidden border cursor-pointer"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <img
              src={currentQuestion.imageUrl}
              alt="Question figure"
              className="max-h-72 w-auto object-contain"
            />
          </button>
        )}
      </FlatCard>

      {/* Options A..D */}
      <div className="space-y-2.5">
        {currentQuestion.options.map((opt, idx) => {
          let state: OptionState = 'idle';
          if (revealInstant) {
            if (idx === correctIdx) state = 'correct';
            else if (picked === idx) state = 'wrong';
          } else if (picked === idx) {
            state = 'selected';
          }
          return (
            <OptionTile
              key={idx}
              letter={OPTION_LETTERS[idx] || String(idx + 1)}
              text={opt}
              state={state}
              disabled={revealInstant}
              onClick={() => handleOptionSelect(currentQuestion, idx)}
            />
          );
        })}
      </div>

      {/* Instant Check Explanation */}
      {revealInstant && currentQuestion.explanation && (
        <FlatCard muted className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span
              className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Explanation
            </span>
            <FlatBadge tone={picked === correctIdx ? 'green' : 'red'}>
              {picked === correctIdx ? 'Correct' : `Ans: ${currentQuestion.answerLetter}`}
            </FlatBadge>
          </div>
          {instVerdict && <p className="text-[13.5px] font-semibold leading-relaxed">{instVerdict}</p>}
          {instDetail && (
            <p
              className="text-[13px] leading-relaxed whitespace-pre-line"
              style={{ color: 'var(--ink-secondary)' }}
            >
              {instDetail}
            </p>
          )}
        </FlatCard>
      )}

      {/* Bottom Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleBookmark(currentQuestion)}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark question'}
            className="h-10 px-3 rounded-[8px] border inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer"
            style={{
              backgroundColor: isBookmarked ? 'var(--splash-blue-tint)' : 'var(--surface)',
              borderColor: isBookmarked ? 'var(--splash-blue)' : 'var(--border-ink)',
              color: isBookmarked ? 'var(--splash-blue)' : 'var(--ink-primary)',
            }}
          >
            {isBookmarked ? (
              <BookmarkCheck className="h-4 w-4" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{isBookmarked ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFlags((prev) => ({
                ...prev,
                [currentQuestion.id]: !prev[currentQuestion.id],
              }))
            }
            aria-label={isFlagged ? 'Remove review flag' : 'Mark for review'}
            className="h-10 px-3 rounded-[8px] border inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer"
            style={{
              backgroundColor: isFlagged ? 'var(--splash-red-tint)' : 'var(--surface)',
              borderColor: isFlagged ? 'var(--splash-red)' : 'var(--border-ink)',
              color: isFlagged ? 'var(--splash-red)' : 'var(--ink-primary)',
            }}
          >
            <Flag className="h-4 w-4" />
            <span className="hidden sm:inline">{isFlagged ? 'Flagged' : 'Flag'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <FlatButton
            variant="outline"
            disabled={currentIndex <= 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </FlatButton>
          {currentIndex < questions.length - 1 ? (
            <FlatButton
              variant="primary"
              onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </FlatButton>
          ) : (
            <FlatButton variant="blue" onClick={handleSubmit}>
              Evaluate Set
            </FlatButton>
          )}
        </div>
      </div>

      {/* Simple image zoom lightbox */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.8)' }}
          onClick={() => setZoomedImage(null)}
        >
          <img
            src={zoomedImage}
            alt="Zoomed question figure"
            className="max-w-full max-h-full rounded-[8px] border"
            style={{ borderColor: '#FFFFFF' }}
          />
        </div>
      )}
    </div>
  );
}
