import { useState } from 'react';
import { Play } from 'lucide-react';
import type { AppStats, ChunkSize } from '../types';
import { ChunkSizeToggle, FlatBadge, FlatButton, FlatCard } from './UiPrimitives';

interface PyqViewProps {
  stats: AppStats;
  chunkSize: ChunkSize;
  onChunkSizeChange: (size: ChunkSize) => void;
  onStartPyq: (params: {
    section: string;
    examYear: number | null;
    paper: string;
    chunkSize: ChunkSize;
  }) => void;
}

export function PyqView({ stats, chunkSize, onChunkSizeChange, onStartPyq }: PyqViewProps) {
  const [section, setSection] = useState<string>('all');
  const [examYear, setExamYear] = useState<number | null>(null);
  const [paper, setPaper] = useState<string>('all');

  const sectionOptions = ['all', ...stats.sections.filter((s) => s !== 'random')];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight">Previous Year Questions</h1>
          <p
            className="mt-0.5 font-mono text-[11px] uppercase tabular-nums"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {stats.examYears.length} Exam Years · Strict {chunkSize}-question chunks
          </p>
        </div>
        <ChunkSizeToggle value={chunkSize} onChange={onChunkSizeChange} />
      </div>

      <FlatCard className="p-5 space-y-5">
        <div>
          <div
            className="font-mono text-[10.5px] font-bold uppercase tracking-wide mb-2.5"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Exam Section
          </div>
          <div className="flex flex-wrap gap-2">
            {sectionOptions.map((sec) => {
              const active = section === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSection(sec)}
                  className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold uppercase cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--splash-blue-tint)' : 'var(--surface)',
                    borderColor: active ? 'var(--splash-blue)' : 'var(--border-ink)',
                    color: active ? 'var(--splash-blue)' : 'var(--ink-primary)',
                  }}
                >
                  {sec === 'all' ? 'ALL' : sec}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            className="font-mono text-[10.5px] font-bold uppercase tracking-wide mb-2.5"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Paper
          </div>
          <div className="flex flex-wrap gap-2">
            {['all', ...stats.papers].map((p) => {
              const active = paper === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPaper(p)}
                  className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--splash-blue-tint)' : 'var(--surface)',
                    borderColor: active ? 'var(--splash-blue)' : 'var(--border-subtle)',
                    color: active ? 'var(--splash-blue)' : 'var(--ink-primary)',
                  }}
                >
                  {p === 'all' ? 'All Papers' : p}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            className="font-mono text-[10.5px] font-bold uppercase tracking-wide mb-2.5"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Exam Year
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setExamYear(null)}
              className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold uppercase cursor-pointer"
              style={{
                backgroundColor: examYear === null ? 'var(--splash-red-tint)' : 'var(--surface)',
                borderColor: examYear === null ? 'var(--splash-red)' : 'var(--border-subtle)',
                color: examYear === null ? 'var(--splash-red)' : 'var(--ink-primary)',
              }}
            >
              All Years
            </button>
            {stats.examYears.map((yr) => {
              const active = examYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setExamYear(yr)}
                  className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold tabular-nums cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--splash-red-tint)' : 'var(--surface)',
                    borderColor: active ? 'var(--splash-red)' : 'var(--border-subtle)',
                    color: active ? 'var(--splash-red)' : 'var(--ink-primary)',
                  }}
                >
                  {yr}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <FlatBadge tone="red">{examYear ? `PYQ ${examYear}` : 'PYQ ALL YEARS'}</FlatBadge>
            {paper !== 'all' && <FlatBadge tone="mono">{paper}</FlatBadge>}
          </div>
          <FlatButton
            variant="blue"
            onClick={() => onStartPyq({ section, examYear, paper, chunkSize })}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Start PYQ Set ({chunkSize} Qs)
          </FlatButton>
        </div>
      </FlatCard>
    </div>
  );
}
