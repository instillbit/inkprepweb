import {
  ArrowLeft,
  Bookmark,
  Grid2x2,
  History,
  Sparkles,
  User,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { FEATURE_FLAGS, type ActiveRoute, type AppTab } from '../types';

interface TopBarProps {
  route: ActiveRoute;
  title?: string;
  user: FirebaseUser | null;
  onBack?: () => void;
  onOpenProfile: () => void;
  rightSlot?: React.ReactNode;
}

export function TopBar({
  route,
  title,
  user,
  onBack,
  onOpenProfile,
  rightSlot,
}: TopBarProps) {
  const isRoot = route === 'explore' || route === 'pyq' || route === 'saved';
  const initials = (() => {
    const label = user?.displayName || user?.email || '';
    if (!label) return null;
    const parts = label.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return label.slice(0, 2).toUpperCase();
  })();

  return (
    <header
      className="sticky top-0 z-30 h-[60px] w-full border-b"
      style={{
        backgroundColor: 'var(--bg)',
        borderColor: 'var(--border-ink)',
      }}
    >
      <div className="h-full max-w-[960px] mx-auto px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {isRoot ? (
            <div className="flex items-center gap-1.5 select-none">
              <span
                className="text-[19px] font-extrabold tracking-[-0.04em]"
                style={{ color: 'var(--ink-primary)' }}
              >
                INKPREP
              </span>
              <span
                className="w-[6px] h-[6px] inline-block mt-2"
                style={{ backgroundColor: 'var(--splash-blue)' }}
                aria-hidden="true"
              />
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={onBack}
                aria-label="Go back"
                className="w-9 h-9 rounded-[8px] border flex items-center justify-center shrink-0 cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--ink-primary)',
                }}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h1
                className="text-[15px] font-extrabold tracking-tight truncate"
                style={{ color: 'var(--ink-primary)' }}
              >
                {title || 'INKPREP'}
              </h1>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rightSlot}
          {isRoot && (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Open Profile and Settings"
              className="w-[38px] h-[38px] rounded-[10px] border flex items-center justify-center font-mono text-[12px] font-bold cursor-pointer"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-ink)',
                color: 'var(--ink-primary)',
              }}
            >
              {initials || <User className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

interface BottomNavProps {
  activeTab: AppTab;
  savedCount: number;
  onSelectTab: (tab: AppTab) => void;
  onGenAiTap: () => void;
}

export function BottomNav({ activeTab, savedCount, onSelectTab, onGenAiTap }: BottomNavProps) {
  const slots: Array<{
    id: AppTab | 'genai';
    label: string;
    icon: typeof Grid2x2;
    disabled?: boolean;
  }> = [
    { id: 'explore', label: 'Explore', icon: Grid2x2 },
    { id: 'pyq', label: 'PYQs', icon: History },
    { id: 'genai', label: 'Gen AI', icon: Sparkles, disabled: !FEATURE_FLAGS.GEN_AI_ENABLED },
    { id: 'saved', label: 'Saved', icon: Bookmark },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-30 h-[68px] border-t"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: 'var(--border-ink)',
      }}
    >
      <div className="h-full max-w-[960px] mx-auto px-2 grid grid-cols-4 items-center gap-1">
        {slots.map((slot) => {
          const Icon = slot.icon;
          const isActive = slot.id === activeTab;
          const isGenAiLocked = slot.id === 'genai' && slot.disabled;

          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => {
                if (isGenAiLocked) {
                  onGenAiTap();
                } else if (slot.id !== 'genai') {
                  onSelectTab(slot.id);
                }
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-[52px] rounded-[10px] border transition-colors cursor-pointer ${
                isGenAiLocked ? 'opacity-50' : ''
              }`}
              style={{
                backgroundColor: isActive ? 'var(--splash-blue-tint)' : 'transparent',
                borderColor: isActive ? 'var(--splash-blue)' : 'transparent',
                color: isActive ? 'var(--splash-blue)' : 'var(--ink-secondary)',
              }}
            >
              <div className="relative">
                <Icon className="h-[18px] w-[18px]" />
                {isGenAiLocked && (
                  <span
                    className="absolute -top-2 -right-6 px-1 rounded-[4px] border font-mono text-[8px] font-bold leading-[12px]"
                    style={{
                      backgroundColor: 'var(--splash-blue-tint)',
                      borderColor: 'var(--splash-blue)',
                      color: 'var(--splash-blue)',
                    }}
                  >
                    SOON
                  </span>
                )}
                {slot.id === 'saved' && savedCount > 0 && !isActive && (
                  <span
                    className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full font-mono text-[9px] font-bold flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--splash-red)',
                      color: '#FFFFFF',
                    }}
                  >
                    {savedCount > 99 ? '99' : savedCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold leading-tight">{slot.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
