import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import type { ChunkSize } from '../types';

interface FlatCardProps {
  children: ReactNode;
  className?: string;
  muted?: boolean;
  onClick?: () => void;
}

export function FlatCard({ children, className = '', muted = false, onClick }: FlatCardProps) {
  const baseClass = `rounded-[10px] border transition-colors ${
    onClick ? 'cursor-pointer text-left w-full active:opacity-90' : ''
  } ${className}`;

  const style = {
    backgroundColor: muted ? 'var(--surface-muted)' : 'var(--surface)',
    borderColor: 'var(--border-ink)',
  };

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass} style={style}>
        {children}
      </button>
    );
  }

  return (
    <div className={baseClass} style={style}>
      {children}
    </div>
  );
}

export type ButtonVariant = 'primary' | 'outline' | 'blue' | 'green' | 'red';

interface FlatButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  compact?: boolean;
}

export function FlatButton({
  variant = 'outline',
  compact = false,
  className = '',
  disabled,
  children,
  ...rest
}: FlatButtonProps) {
  const styles: Record<ButtonVariant, { bg: string; color: string; border: string }> = {
    primary: {
      bg: 'var(--ink-primary)',
      color: 'var(--bg)',
      border: 'var(--ink-primary)',
    },
    outline: {
      bg: 'var(--surface)',
      color: 'var(--ink-primary)',
      border: 'var(--border-ink)',
    },
    blue: {
      bg: 'var(--splash-blue)',
      color: '#FFFFFF',
      border: 'var(--splash-blue)',
    },
    green: {
      bg: 'var(--splash-green)',
      color: '#FFFFFF',
      border: 'var(--splash-green)',
    },
    red: {
      bg: 'var(--splash-red)',
      color: '#FFFFFF',
      border: 'var(--splash-red)',
    },
  };

  const s = styles[variant];
  return (
    <button
      type="button"
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] font-semibold whitespace-nowrap shrink-0 transition-opacity border cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:opacity-85 ${
        compact ? 'h-8 px-3 text-[12px]' : 'h-10 px-4 text-[13.5px]'
      } ${className}`}
      style={{
        backgroundColor: s.bg,
        color: s.color,
        borderColor: s.border,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export type BadgeTone = 'mono' | 'blue' | 'green' | 'red';

export function FlatBadge({
  tone = 'mono',
  children,
  className = '',
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  const tones: Record<BadgeTone, { bg: string; color: string; border: string }> = {
    mono: {
      bg: 'var(--surface-muted)',
      color: 'var(--ink-secondary)',
      border: 'var(--border-subtle)',
    },
    blue: {
      bg: 'var(--splash-blue-tint)',
      color: 'var(--splash-blue)',
      border: 'var(--splash-blue)',
    },
    green: {
      bg: 'var(--splash-green-tint)',
      color: 'var(--splash-green)',
      border: 'var(--splash-green)',
    },
    red: {
      bg: 'var(--splash-red-tint)',
      color: 'var(--splash-red)',
      border: 'var(--splash-red)',
    },
  };

  const t = tones[tone];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[6px] border font-mono text-[10.5px] font-bold uppercase tracking-wide whitespace-nowrap shrink-0 ${className}`}
      style={{
        backgroundColor: t.bg,
        color: t.color,
        borderColor: t.border,
      }}
    >
      {children}
    </span>
  );
}

export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong';

interface OptionTileProps {
  letter: string;
  text: string;
  state: OptionState;
  disabled?: boolean;
  onClick: () => void;
}

export function OptionTile({ letter, text, state, disabled, onClick }: OptionTileProps) {
  const palette: Record<
    OptionState,
    { bg: string; border: string; boxBg: string; boxColor: string; boxBorder: string }
  > = {
    idle: {
      bg: 'var(--surface)',
      border: 'var(--border-subtle)',
      boxBg: 'var(--surface-muted)',
      boxColor: 'var(--ink-primary)',
      boxBorder: 'var(--border-subtle)',
    },
    selected: {
      bg: 'var(--splash-blue-tint)',
      border: 'var(--splash-blue)',
      boxBg: 'var(--splash-blue)',
      boxColor: '#FFFFFF',
      boxBorder: 'var(--splash-blue)',
    },
    correct: {
      bg: 'var(--splash-green-tint)',
      border: 'var(--splash-green)',
      boxBg: 'var(--splash-green)',
      boxColor: '#FFFFFF',
      boxBorder: 'var(--splash-green)',
    },
    wrong: {
      bg: 'var(--splash-red-tint)',
      border: 'var(--splash-red)',
      boxBg: 'var(--splash-red)',
      boxColor: '#FFFFFF',
      boxBorder: 'var(--splash-red)',
    },
  };

  const p = palette[state];

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full flex items-start gap-3 p-3.5 rounded-[10px] border text-left transition-colors cursor-pointer disabled:cursor-default"
      style={{
        backgroundColor: p.bg,
        borderColor: p.border,
        color: 'var(--ink-primary)',
      }}
    >
      <span
        className="w-7 h-7 rounded-[6px] border flex items-center justify-center font-mono text-[12px] font-bold shrink-0 mt-0.5"
        style={{
          backgroundColor: p.boxBg,
          color: p.boxColor,
          borderColor: p.boxBorder,
        }}
      >
        {state === 'correct' ? (
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        ) : state === 'wrong' ? (
          <X className="h-3.5 w-3.5 stroke-[2.5]" />
        ) : (
          letter
        )}
      </span>
      <span className="flex-1 text-[14.5px] leading-[1.5] whitespace-pre-line">{text}</span>
    </button>
  );
}

export function ChunkSizeToggle({
  value,
  onChange,
}: {
  value: ChunkSize;
  onChange: (size: ChunkSize) => void;
}) {
  return (
    <div
      className="inline-flex rounded-[8px] border p-0.5 shrink-0"
      style={{
        backgroundColor: 'var(--surface-muted)',
        borderColor: 'var(--border-ink)',
      }}
      role="group"
      aria-label="Questions per page"
    >
      {([10, 15] as ChunkSize[]).map((size) => {
        const active = value === size;
        return (
          <button
            key={size}
            type="button"
            onClick={() => onChange(size)}
            className="px-2.5 h-7 rounded-[6px] font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
            style={{
              backgroundColor: active ? 'var(--surface)' : 'transparent',
              color: active ? 'var(--splash-blue)' : 'var(--ink-secondary)',
              border: active ? '1px solid var(--splash-blue)' : '1px solid transparent',
            }}
          >
            {size} Qs
          </button>
        );
      })}
    </div>
  );
}
