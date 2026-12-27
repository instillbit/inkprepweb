import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Search, X } from 'lucide-react';
import type {
  AppStats,
  ChunkSize,
  DataSourceMode,
  SubjectTaxonomy,
  TopicSummary,
} from '../types';
import { ChunkSizeToggle, FlatBadge, FlatCard } from './UiPrimitives';

interface ExploreViewProps {
  subjects: SubjectTaxonomy[];
  stats: AppStats;
  dataSource: DataSourceMode;
  loading: boolean;
  chunkSize: ChunkSize;
  onChunkSizeChange: (size: ChunkSize) => void;
  onStartTopic: (subject: SubjectTaxonomy, topic: TopicSummary) => void;
}

export function ExploreView({
  subjects,
  stats,
  dataSource,
  loading,
  chunkSize,
  onChunkSizeChange,
  onStartTopic,
}: ExploreViewProps) {
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [selectedSubjectSlug, setSelectedSubjectSlug] = useState<string | null>(null);

  const sectionChips = useMemo(() => {
    const list = ['all', ...stats.sections.filter((s) => s !== 'random')];
    return [...new Set(list)];
  }, [stats.sections]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.subjectSlug === selectedSubjectSlug) || null,
    [subjects, selectedSubjectSlug]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      if (sectionFilter !== 'all' && !s.sections.includes(sectionFilter)) return false;
      if (!normalizedQuery) return true;
      if (s.subjectName.toLowerCase().includes(normalizedQuery)) return true;
      return s.topics.some((t) => t.topicName.toLowerCase().includes(normalizedQuery));
    });
  }, [subjects, sectionFilter, normalizedQuery]);

  const matchingTopics = useMemo(() => {
    if (!selectedSubject) return [];
    if (!normalizedQuery) return selectedSubject.topics;
    return selectedSubject.topics.filter(
      (t) =>
        t.topicName.toLowerCase().includes(normalizedQuery) ||
        t.topicSlug.toLowerCase().includes(normalizedQuery)
    );
  }, [selectedSubject, normalizedQuery]);

  const globalTopicHits = useMemo(() => {
    if (!normalizedQuery || selectedSubject) return [];
    const hits: Array<{ subject: SubjectTaxonomy; topic: TopicSummary }> = [];
    for (const s of subjects) {
      if (sectionFilter !== 'all' && !s.sections.includes(sectionFilter)) continue;
      for (const t of s.topics) {
        if (t.topicName.toLowerCase().includes(normalizedQuery)) {
          hits.push({ subject: s, topic: t });
          if (hits.length >= 25) return hits;
        }
      }
    }
    return hits;
  }, [subjects, sectionFilter, normalizedQuery, selectedSubject]);

  if (selectedSubject) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedSubjectSlug(null);
              setQuery('');
            }}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <ArrowLeft className="h-4 w-4" />
            All Subjects
          </button>
          <ChunkSizeToggle value={chunkSize} onChange={onChunkSizeChange} />
        </div>

        <FlatCard className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[20px] font-extrabold tracking-tight">
                {selectedSubject.subjectName}
              </h2>
              <p
                className="mt-1 font-mono text-[11.5px] tabular-nums uppercase"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {selectedSubject.topicCount} Topics · {selectedSubject.totalQuestions.toLocaleString()} Qs
                {selectedSubject.pyqCount > 0 ? ` · ${selectedSubject.pyqCount} PYQ` : ''}
              </p>
            </div>
            {selectedSubject.pyqCount > 0 && <FlatBadge tone="red">PYQ</FlatBadge>}
          </div>
        </FlatCard>

        <div className="relative">
          <Search
            className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--ink-secondary)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${selectedSubject.topicCount} topics...`}
            className="w-full h-10 pl-10 pr-9 rounded-[10px] border text-[13.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-ink)',
              color: 'var(--ink-primary)',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-2">
          {matchingTopics.map((topic) => (
            <FlatCard
              key={topic.topicSlug}
              onClick={() => onStartTopic(selectedSubject, topic)}
              className="px-4 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold truncate">{topic.topicName}</div>
                <div
                  className="mt-0.5 font-mono text-[11px] tabular-nums uppercase flex items-center gap-2"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <span>{topic.questionCount} Qs</span>
                  {topic.pyqCount > 0 && (
                    <span style={{ color: 'var(--splash-red)' }}>· {topic.pyqCount} PYQ</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="font-mono text-[11px] font-bold"
                  style={{ color: 'var(--splash-blue)' }}
                >
                  {chunkSize} Qs
                </span>
                <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-secondary)' }} />
              </div>
            </FlatCard>
          ))}
          {matchingTopics.length === 0 && (
            <FlatCard muted className="p-8 text-center">
              <p className="text-[13.5px]" style={{ color: 'var(--ink-secondary)' }}>
                No topics match &ldquo;{query}&rdquo;.
              </p>
            </FlatCard>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight">Explore Subjects</h1>
          <p
            className="mt-0.5 font-mono text-[11px] tabular-nums uppercase"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {stats.totalQuestions.toLocaleString()} Qs · {subjects.length} Subjects ·{' '}
            {dataSource === 'firestore' ? 'Firestore Live' : 'Local Synced'}
          </p>
        </div>
        <ChunkSizeToggle value={chunkSize} onChange={onChunkSizeChange} />
      </div>

      {/* Section Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {sectionChips.map((sec) => {
          const active = sectionFilter === sec;
          return (
            <button
              key={sec}
              type="button"
              onClick={() => setSectionFilter(sec)}
              className="h-8 px-3 rounded-[8px] border font-mono text-[11px] font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors"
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

      {/* Instant In-Memory Search (0 extra DB reads) */}
      <div className="relative">
        <Search
          className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--ink-secondary)' }}
        />
        <label htmlFor="explore-search" className="sr-only">
          Search subjects and topics
        </label>
        <input
          id="explore-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search subjects or topics (0 extra reads)..."
          className="w-full h-10 pl-10 pr-9 rounded-[10px] border text-[13.5px] focus:outline-none"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border-ink)',
            color: 'var(--ink-primary)',
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Direct Topic Hits while Searching */}
      {globalTopicHits.length > 0 && (
        <div className="space-y-2">
          <div
            className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Matching Topics ({globalTopicHits.length})
          </div>
          <div className="space-y-1.5">
            {globalTopicHits.map(({ subject, topic }) => (
              <FlatCard
                key={`${subject.subjectSlug}-${topic.topicSlug}`}
                onClick={() => onStartTopic(subject, topic)}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold truncate">{topic.topicName}</div>
                  <div
                    className="font-mono text-[11px] uppercase tabular-nums"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    {subject.subjectName} · {topic.questionCount} Qs
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              </FlatCard>
            ))}
          </div>
        </div>
      )}

      {/* Subject Grid */}
      {loading && subjects.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <FlatCard key={idx} className="p-4 animate-pulse">
              <div className="h-4 w-36 rounded" style={{ backgroundColor: 'var(--surface-muted)' }} />
              <div className="mt-2 h-3 w-28 rounded" style={{ backgroundColor: 'var(--surface-muted)' }} />
            </FlatCard>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredSubjects.map((subject) => (
            <FlatCard
              key={subject.subjectSlug}
              onClick={() => {
                setSelectedSubjectSlug(subject.subjectSlug);
                setQuery('');
              }}
              className="p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-bold truncate">{subject.subjectName}</span>
                  {subject.pyqCount > 0 && <FlatBadge tone="red">PYQ</FlatBadge>}
                </div>
                <div
                  className="mt-1 font-mono text-[11px] uppercase tabular-nums"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {subject.topicCount} Topics · {subject.totalQuestions.toLocaleString()} Qs
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} />
            </FlatCard>
          ))}
        </div>
      )}
    </div>
  );
}
