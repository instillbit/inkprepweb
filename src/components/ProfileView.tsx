import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  LogIn,
  LogOut,
  Square,
  Upload,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  getQuotaUpgradeUrl,
  signInWithGooglePopup,
  signOutUser,
} from '../lib/firebase';
import {
  loadSyncProgress,
  syncQuestionsBatchToFirestore,
  syncTaxonomyAndStatsToFirestore,
} from '../lib/dataRepo';
import type {
  AppStats,
  ChunkAttempt,
  ChunkSize,
  DataSourceMode,
  SyncProgress,
  ThemeMode,
  UserPreferences,
} from '../types';
import { ChunkSizeToggle, FlatBadge, FlatButton, FlatCard } from './UiPrimitives';

interface ProfileViewProps {
  user: FirebaseUser | null;
  authReady: boolean;
  preferences: UserPreferences;
  attempts: ChunkAttempt[];
  stats: AppStats;
  dataSource: DataSourceMode;
  onUpdatePreferences: (next: UserPreferences) => void;
  onSyncedRefresh: () => void;
}

const THEME_PREVIEWS: Array<{
  mode: ThemeMode;
  label: string;
  bg: string;
  surface: string;
  border: string;
  dot: string;
}> = [
  {
    mode: 'light',
    label: 'Light',
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    border: '#111111',
    dot: '#1D4ED8',
  },
  {
    mode: 'beige',
    label: 'Beige',
    bg: '#F4EDE0',
    surface: '#FBF7EE',
    border: '#231F1A',
    dot: '#1E40AF',
  },
  {
    mode: 'dark',
    label: 'Dark',
    bg: '#121212',
    surface: '#1C1C1E',
    border: '#E5E5E0',
    dot: '#60A5FA',
  },
];

export function ProfileView({
  user,
  authReady,
  preferences,
  attempts,
  stats,
  dataSource,
  onUpdatePreferences,
  onSyncedRefresh,
}: ProfileViewProps) {
  const isAdmin = Boolean(user?.email === ADMIN_EMAIL && user?.emailVerified);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [batchSize, setBatchSize] = useState<number>(1000);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [quotaLink, setQuotaLink] = useState<string | null>(null);
  const stopRef = useRef(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadSyncProgress()
      .then((p) => {
        if (p) setSyncProgress(p);
      })
      .catch(() => {});
  }, [isAdmin]);

  const totalSolved = attempts.reduce((acc, a) => acc + a.correctCount + a.wrongCount, 0);
  const totalCorrect = attempts.reduce((acc, a) => acc + a.correctCount, 0);
  const accuracyPct = totalSolved > 0 ? Math.round((totalCorrect / totalSolved) * 100) : 0;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Sign-in cancelled.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncTaxonomy = async () => {
    setSyncBusy(true);
    setSyncMsg(null);
    setQuotaLink(null);
    try {
      const res = await syncTaxonomyAndStatsToFirestore();
      setSyncProgress((prev) => ({
        uploadedCount: prev?.uploadedCount || 0,
        totalAvailable: res.totalAvailable,
        taxonomySynced: true,
      }));
      setSyncMsg(`Synced ${res.subjectsWritten} subjects and app_stats to Firestore.`);
      onSyncedRefresh();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Failed to sync taxonomy.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSyncBatch = async () => {
    stopRef.current = false;
    setSyncBusy(true);
    setSyncMsg(null);
    setQuotaLink(null);
    try {
      const res = await syncQuestionsBatchToFirestore(
        batchSize,
        ({ uploadedCount, total, writtenThisRun }) => {
          setSyncProgress({ uploadedCount, totalAvailable: total, taxonomySynced: true });
          setSyncMsg(`Uploading... ${writtenThisRun.toLocaleString()} written this run (${uploadedCount.toLocaleString()} / ${total.toLocaleString()} total).`);
        },
        () => stopRef.current
      );
      setSyncProgress({
        uploadedCount: res.uploadedCount,
        totalAvailable: res.total,
        taxonomySynced: true,
      });
      if (res.quotaHit) {
        setSyncMsg(
          `Firestore daily free-tier write quota reached after ${res.writtenThisRun.toLocaleString()} docs. Progress saved at ${res.uploadedCount.toLocaleString()} / ${res.total.toLocaleString()}—resets midnight Pacific.`
        );
        setQuotaLink(getQuotaUpgradeUrl());
      } else if (res.stopped) {
        setSyncMsg(
          `Paused safely. Progress saved at ${res.uploadedCount.toLocaleString()} / ${res.total.toLocaleString()}.`
        );
      } else {
        setSyncMsg(
          `Synced ${res.writtenThisRun.toLocaleString()} questions. Total in Firestore: ${res.uploadedCount.toLocaleString()} / ${res.total.toLocaleString()}.`
        );
      }
      onSyncedRefresh();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Sync interrupted.');
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      {/* 1. Account Card */}
      <FlatCard className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div
              className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Account
            </div>
            <div className="mt-1 text-[16px] font-extrabold truncate">
              {!authReady
                ? 'Checking session...'
                : user
                ? user.displayName || user.email || 'Signed in'
                : 'Guest Mode (Local Storage)'}
            </div>
            <div className="text-[12.5px] truncate" style={{ color: 'var(--ink-secondary)' }}>
              {user
                ? `${user.email} · Synced to Cloud Firestore`
                : 'Sign in with Google to sync bookmarks, mistakes, themes & attempts across devices.'}
            </div>
          </div>

          {user ? (
            <FlatButton compact variant="outline" disabled={authBusy} onClick={handleSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </FlatButton>
          ) : (
            <FlatButton variant="blue" disabled={authBusy || !authReady} onClick={handleSignIn}>
              <LogIn className="h-3.5 w-3.5" />
              Sign in with Google
            </FlatButton>
          )}
        </div>
        {authMsg && (
          <p className="text-[12px]" style={{ color: 'var(--splash-red)' }}>
            {authMsg}
          </p>
        )}
      </FlatCard>

      {/* 2. 3-Theme Switcher Card (Exact Section 4.2 tokens) */}
      <FlatCard className="p-5 space-y-3">
        <div
          className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
          style={{ color: 'var(--ink-secondary)' }}
        >
          Theme (Flat Ink-on-Paper)
        </div>
        <div className="grid grid-cols-3 gap-3">
          {THEME_PREVIEWS.map((t) => {
            const active = preferences.theme === t.mode;
            return (
              <button
                key={t.mode}
                type="button"
                onClick={() => onUpdatePreferences({ ...preferences, theme: t.mode })}
                className="rounded-[10px] border p-3 text-left cursor-pointer transition-colors"
                style={{
                  backgroundColor: t.bg,
                  borderColor: active ? 'var(--splash-blue)' : t.border,
                  borderWidth: active ? '2px' : '1px',
                }}
              >
                <div
                  className="rounded-[6px] border p-2 flex items-center justify-between"
                  style={{ backgroundColor: t.surface, borderColor: t.border }}
                >
                  <span
                    className="w-2.5 h-2.5 inline-block rounded-[2px]"
                    style={{ backgroundColor: t.dot }}
                  />
                  {active && (
                    <Check
                      className="h-3 w-3 stroke-[3]"
                      style={{ color: t.dot }}
                    />
                  )}
                </div>
                <div
                  className="mt-2 font-mono text-[11px] font-bold uppercase"
                  style={{ color: t.mode === 'dark' ? '#F4F4F2' : '#111111' }}
                >
                  {t.label}
                </div>
              </button>
            );
          })}
        </div>
      </FlatCard>

      {/* 3. Practice Settings */}
      <FlatCard className="p-5 space-y-4">
        <div
          className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
          style={{ color: 'var(--ink-secondary)' }}
        >
          Practice Settings
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[14px] font-semibold">Questions Per Page</div>
            <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              Fetch strictly 10 or 15 questions per cursor batch
            </div>
          </div>
          <ChunkSizeToggle
            value={preferences.chunkSize}
            onChange={(size: ChunkSize) =>
              onUpdatePreferences({ ...preferences, chunkSize: size })
            }
          />
        </div>

        <div
          className="pt-3 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="text-[14px] font-semibold">UPSC Negative Marking</div>
            <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              +2.0 correct, −0.66 wrong (matches Prelims)
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.negativeMarking}
            onClick={() =>
              onUpdatePreferences({
                ...preferences,
                negativeMarking: !preferences.negativeMarking,
              })
            }
            className="w-12 h-7 rounded-full border p-0.5 cursor-pointer flex items-center transition-colors shrink-0"
            style={{
              backgroundColor: preferences.negativeMarking
                ? 'var(--splash-blue)'
                : 'var(--surface-muted)',
              borderColor: preferences.negativeMarking
                ? 'var(--splash-blue)'
                : 'var(--border-ink)',
              justifyContent: preferences.negativeMarking ? 'flex-end' : 'flex-start',
            }}
          >
            <span
              className="w-5 h-5 rounded-full block"
              style={{ backgroundColor: '#FFFFFF' }}
            />
          </button>
        </div>
      </FlatCard>

      {/* 4. Progress & Recent Attempts */}
      <FlatCard className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div
            className="font-mono text-[10.5px] font-bold uppercase tracking-wide"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Practice Progress
          </div>
          <FlatBadge tone="blue">
            {attempts.length} {attempts.length === 1 ? 'Set' : 'Sets'}
          </FlatBadge>
        </div>

        <div
          className="grid grid-cols-2 border rounded-[8px] divide-x"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="py-3 text-center">
            <div className="font-mono text-[22px] font-extrabold tabular-nums">{totalSolved}</div>
            <div
              className="font-mono text-[10px] font-bold uppercase"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Attempted
            </div>
          </div>
          <div className="py-3 text-center">
            <div
              className="font-mono text-[22px] font-extrabold tabular-nums"
              style={{ color: accuracyPct >= 70 ? 'var(--splash-green)' : 'var(--ink-primary)' }}
            >
              {accuracyPct}%
            </div>
            <div
              className="font-mono text-[10px] font-bold uppercase"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Accuracy
            </div>
          </div>
        </div>

        {attempts.length > 0 ? (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {attempts.slice(0, 6).map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold truncate">{a.topicName}</div>
                  <div
                    className="font-mono text-[10.5px] tabular-nums"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    {a.correctCount}✓ · {a.wrongCount}✕ · {a.skippedCount} skipped
                  </div>
                </div>
                <span className="font-mono text-[12px] font-bold tabular-nums shrink-0">
                  {Number.isInteger(a.score) ? a.score : a.score.toFixed(2)}/{a.maxScore.toFixed(0)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
            Evaluate a 10 or 15-question set to start tracking your score history.
          </p>
        )}
      </FlatCard>

      {/* 5. Firestore Sync & Export Hub */}
      <FlatCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4" style={{ color: 'var(--splash-blue)' }} />
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide">
              Cloud Firestore Sync &amp; Exports
            </span>
          </div>
          <FlatBadge tone={dataSource === 'firestore' ? 'green' : 'mono'}>
            Active: {dataSource === 'firestore' ? 'Firestore' : 'Local API'}
          </FlatBadge>
        </div>

        <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
          Cleaned dataset ready: <strong>{stats.totalQuestions.toLocaleString()}</strong> unique questions
          (crawler metadata stripped, <code className="font-mono text-[11px]">randBucket</code> added, exact{' '}
          <code className="font-mono text-[11px]">topicSlug</code> casing preserved). Firestore free tier caps daily writes at 40k write units/day—sync in resumable batches below or download the cleaned file for Blaze bulk upload.
        </p>

        {isAdmin ? (
          <div
            className="rounded-[8px] border p-4 space-y-3"
            style={{
              backgroundColor: 'var(--surface-muted)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[11.5px] font-bold tabular-nums">
                Synced: {(syncProgress?.uploadedCount || 0).toLocaleString()} /{' '}
                {(syncProgress?.totalAvailable || stats.totalQuestions).toLocaleString()}
              </div>
              <select
                aria-label="Sync batch size"
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                disabled={syncBusy}
                className="h-8 px-2 rounded-[6px] border font-mono text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--ink-primary)',
                }}
              >
                <option value={200}>Batch: 200 docs</option>
                <option value={1000}>Batch: 1,000 docs</option>
                <option value={5000}>Batch: 5,000 docs</option>
                <option value={15000}>Batch: 15,000 docs</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <FlatButton
                compact
                variant="outline"
                disabled={syncBusy}
                onClick={() => void handleSyncTaxonomy()}
              >
                Sync Taxonomy (18 docs)
              </FlatButton>
              <FlatButton
                compact
                variant="blue"
                disabled={syncBusy}
                onClick={() => void handleSyncBatch()}
              >
                <Upload className="h-3.5 w-3.5" />
                {syncProgress?.uploadedCount ? 'Resume Questions Sync' : 'Sync Questions Batch'}
              </FlatButton>
              {syncBusy && (
                <FlatButton
                  compact
                  variant="red"
                  onClick={() => {
                    stopRef.current = true;
                  }}
                >
                  <Square className="h-3 w-3 fill-current" />
                  Pause
                </FlatButton>
              )}
            </div>

            {syncMsg && (
              <p className="text-[12px] font-mono" style={{ color: 'var(--ink-primary)' }}>
                {syncMsg}
              </p>
            )}
            {quotaLink && (
              <a
                href={quotaLink}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-[12px] font-semibold underline"
                style={{ color: 'var(--splash-blue)' }}
              >
                Open Firebase Billing / Quota Console
              </a>
            )}
          </div>
        ) : (
          <p className="text-[12px] font-mono" style={{ color: 'var(--ink-secondary)' }}>
            Sign in with admin account ({ADMIN_EMAIL}) to run live Firestore batch sync.
          </p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
          {[
            ['Firestore JSONL', '/api/export/firestore-jsonl'],
            ['Taxonomy JSON', '/api/export/taxonomy'],
            ['Firestore Indexes', '/api/export/indexes'],
            ['Full Raw JSONL', '/api/export/jsonl?subject=all'],
            ['SQL Dump', '/api/export/sql?subject=all'],
            ['CSV Export', '/api/export/csv?subject=all'],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              download
              className="h-9 px-3 rounded-[8px] border inline-flex items-center justify-center gap-1.5 font-mono text-[11px] font-bold whitespace-nowrap transition-colors"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-ink)',
                color: 'var(--ink-primary)',
              }}
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </a>
          ))}
        </div>
      </FlatCard>
    </div>
  );
}
