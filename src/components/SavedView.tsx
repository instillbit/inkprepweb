import { useState } from 'react';
import { ChevronDown, ChevronUp, Play, Trash2 } from 'lucide-react';
import { splitExplanation } from '../lib/practiceUtils';
import type { ChunkSize, Question, SavedQuestionRecord } from '../types';
import { FlatBadge, FlatButton, FlatCard } from './UiPrimitives';

interface SavedViewProps {
  items: SavedQuestionRecord[];
  chunkSize: ChunkSize;
  onDelete: (questionId: string) => void;
  onPracticeMistakes: (questions: Question[]) => void;
}

export function SavedView({ items, chunkSize, onDelete, onPracticeMistakes }: SavedViewProps) {
  const [tab, setTab] = useState<'bookmark' | 'mistake'>('bookmark');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const bookmarks = items.filter((i) => i.type === 'bookmark');
  const mistakes = items.filter((i) => i.type === 'mistake');
  const activeList = tab === 'bookmark' ? bookmarks : mistakes;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight">Saved Bank</h1>
          <p
            className="mt-0.5 font-mono text-[11px] uppercase tabular-nums"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {bookmarks.length} Bookmarks · {mistakes.length} Mistakes
          </p>
        </div>

        {tab === 'mistake' && mistakes.length > 0 && (
          <FlatButton
            compact
            variant="red"
            onClick={() =>
              onPracticeMistakes(mistakes.slice(0, chunkSize).map((m) => m.questionData))
            }
          >
            <Play className="h-3 w-3 fill-current" />
            Practice Mistakes ({Math.min(mistakes.length, chunkSize)})
          </FlatButton>
        )}
      </div>

      {/* Segmented Tabs */}
      <div
        className="grid grid-cols-2 rounded-[10px] border p-1 gap-1"
        style={{
          backgroundColor: 'var(--surface-muted)',
          borderColor: 'var(--border-ink)',
        }}
      >
        {(
          [
            ['bookmark', `Bookmarks (${bookmarks.length})`],
            ['mistake', `Mistakes (${mistakes.length})`],
          ] as const
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="h-9 rounded-[7px] font-mono text-[11.5px] font-bold uppercase cursor-pointer border"
              style={{
                backgroundColor: active ? 'var(--surface)' : 'transparent',
                borderColor: active ? 'var(--border-ink)' : 'transparent',
                color: active
                  ? id === 'mistake'
                    ? 'var(--splash-red)'
                    : 'var(--splash-blue)'
                  : 'var(--ink-secondary)',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Saved List */}
      <div className="space-y-2.5">
        {activeList.map((rec) => {
          const isOpen = expandedId === rec.questionId;
          const q = rec.questionData;
          const { verdict, detail } = splitExplanation(q.explanation || '');

          return (
            <FlatCard key={rec.questionId} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <FlatBadge tone={rec.type === 'mistake' ? 'red' : 'blue'}>
                      {rec.subjectName}
                    </FlatBadge>
                    <span
                      className="font-mono text-[10.5px] truncate"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      {rec.topicName}
                    </span>
                  </div>
                  <p className="text-[14px] leading-relaxed line-clamp-3">
                    {isOpen ? q.question : rec.questionPreview}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDelete(rec.questionId)}
                  aria-label="Delete saved question"
                  className="p-1.5 rounded-[6px] border shrink-0 cursor-pointer"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[11px] font-bold" style={{ color: 'var(--splash-green)' }}>
                  Ans: {q.answerLetter || '—'}
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : rec.questionId)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase cursor-pointer"
                  style={{ color: 'var(--splash-blue)' }}
                >
                  {isOpen ? 'Hide' : 'Explanation'}
                  {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>

              {isOpen && (
                <div
                  className="rounded-[8px] border p-3 space-y-1.5"
                  style={{
                    backgroundColor: 'var(--surface-muted)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="text-[13px] font-semibold">
                    {q.answerLetter}. {q.answer}
                  </div>
                  {verdict && <p className="text-[13px] leading-relaxed">{verdict}</p>}
                  {detail && (
                    <p
                      className="text-[12.5px] leading-relaxed whitespace-pre-line"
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

        {activeList.length === 0 && (
          <FlatCard muted className="p-8 text-center">
            <p className="text-[14px] font-semibold">
              No {tab === 'bookmark' ? 'bookmarks' : 'mistakes'} saved yet
            </p>
            <p className="mt-1 text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
              {tab === 'bookmark'
                ? 'Tap Save during practice to keep important questions here.'
                : 'Wrong answers are saved automatically after evaluating a set.'}
            </p>
          </FlatCard>
        )}
      </div>
    </div>
  );
}
