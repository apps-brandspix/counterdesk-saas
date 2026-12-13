'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Plus, Search, X, Zap } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  withArrow = false,
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  withArrow?: boolean;
}) {
  const base =
    'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50';
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]',
    secondary:
      'border border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]',
    ghost: 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] hover:text-[var(--cd-text)]',
    danger:
      'border border-[var(--cd-status-red-fg)] bg-[var(--cd-surface)] text-[var(--cd-status-red-fg)] hover:bg-[var(--cd-status-red-bg)]',
  };

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props}>
      {children}
      {withArrow ? (
        <span
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${
            variant === 'primary'
              ? 'bg-white text-[var(--cd-accent)]'
              : 'bg-[var(--cd-text)] text-[var(--cd-surface)]'
          }`}
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </button>
  );
}

export function IconButton({
  label,
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-all hover:-translate-y-0.5 hover:bg-[var(--cd-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export type PillTone = 'green' | 'amber' | 'red' | 'blue' | 'grey';

export function StatusPill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  const styles: Record<PillTone, string> = {
    green: 'bg-[var(--cd-status-green-bg)] text-[var(--cd-status-green-fg)]',
    amber: 'bg-[var(--cd-status-amber-bg)] text-[var(--cd-status-amber-fg)]',
    red: 'bg-[var(--cd-status-red-bg)] text-[var(--cd-status-red-fg)]',
    blue: 'bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]',
    grey: 'bg-[var(--cd-status-grey-bg)] text-[var(--cd-status-grey-fg)]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export type SurfaceTone = 'default' | 'tinted' | 'sage' | 'warm' | 'dark';

export function SurfaceCard({
  tone = 'default',
  className = '',
  children,
}: {
  tone?: SurfaceTone;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<SurfaceTone, string> = {
    default:
      'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)]',
    tinted:
      'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface-tinted)] text-[var(--cd-text)]',
    sage: 'border-transparent bg-[var(--cd-surface-sage)] text-[var(--cd-text)]',
    warm: 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)]',
    dark: 'border-white/10 bg-[var(--cd-brand-deep,var(--cd-rail-bg))] text-[var(--cd-rail-fg)]',
  };
  return (
    <div
      className={`rounded-[var(--cd-radius-lg)] border p-5 shadow-[var(--cd-shadow-card)] ${tones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
}) {
  return (
    <SurfaceCard className="min-w-0 p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--cd-text-muted)]">
        {label}
      </p>
      <p className="mt-1.5 truncate font-[family-name:var(--cd-font-display)] text-2xl font-bold tabular-nums text-[var(--cd-text)] sm:text-3xl">
        {value}
      </p>
      {sublabel ? (
        <p className="mt-1 text-xs text-[var(--cd-text-muted)]">{sublabel}</p>
      ) : null}
    </SurfaceCard>
  );
}

export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    words.length === 0
      ? '?'
      : words.length === 1
        ? (words[0] ?? '').slice(0, 2).toUpperCase()
        : `${(words[0] ?? '')[0] ?? ''}${(words[1] ?? '')[0] ?? ''}`.toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--cd-accent-subtle)] text-xs font-semibold text-[var(--cd-accent-text)]"
    >
      {initials}
    </span>
  );
}

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3.5 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3.5 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Banner({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const styles: Record<'info' | 'warning' | 'danger' | 'success', string> = {
    info: 'border-[var(--cd-status-blue-fg)] bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]',
    warning:
      'border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] text-[var(--cd-status-amber-fg)]',
    danger:
      'border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] text-[var(--cd-status-red-fg)]',
    success:
      'border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] text-[var(--cd-status-green-fg)]',
  };
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--cd-radius-md)] border px-4 py-3 text-sm ${styles[tone]}`}
    >
      <div>{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Banner
      tone="danger"
      action={
        onRetry ? (
          <Button variant="secondary" onClick={onRetry} className="px-4 text-xs">
            Retry
          </Button>
        ) : undefined
      }
    >
      {message}
    </Banner>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <SurfaceCard className="py-10 text-left">
      <h3 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[var(--cd-text-muted)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </SurfaceCard>
  );
}

export function ForbiddenState({ message }: { message?: string }) {
  return (
    <SurfaceCard className="py-8">
      <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
        Access restricted
      </h2>
      <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
        {message ?? 'Your current role does not have permission to view this section.'}
      </p>
    </SurfaceCard>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div role="status" className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-16 animate-pulse rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 opacity-70"
        />
      ))}
    </div>
  );
}

export function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const toneClass =
    limit && used >= limit
      ? 'bg-[var(--cd-status-red-fg)]'
      : limit && pct >= 80
        ? 'bg-[var(--cd-status-amber-fg)]'
        : 'bg-[var(--cd-accent)]';
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--cd-text)]">{label}</span>
        <span className="font-mono tabular-nums text-[var(--cd-text-muted)]">
          {used} / {limit ?? '∞'}
        </span>
      </div>
      {limit ? (
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cd-border)]">
          <div className={`h-full rounded-full ${toneClass}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function SegmentedProgress({
  currentStep,
  totalSteps = 5,
}: {
  currentStep: number;
  totalSteps?: number;
}) {
  return (
    <div
      role="progressbar"
      aria-valuenow={currentStep}
      aria-valuemin={0}
      aria-valuemax={totalSteps}
      className="flex gap-1"
      aria-label={`Step ${currentStep} of ${totalSteps}`}
    >
      {Array.from({ length: totalSteps }).map((_, idx) => (
        <span
          key={idx}
          className={`h-1.5 flex-1 rounded-full ${
            idx < currentStep ? 'bg-[var(--cd-accent)]' : 'bg-[var(--cd-border)]'
          }`}
        />
      ))}
    </div>
  );
}

export function SyncStatusLine({
  status,
  pendingCount = 0,
}: {
  status: 'synced' | 'syncing' | 'offline';
  pendingCount?: number;
}) {
  const label =
    status === 'offline'
      ? `Offline${pendingCount > 0 ? ` (${pendingCount} waiting)` : ''}`
      : status === 'syncing'
        ? 'Syncing...'
        : 'Synced';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--cd-text-muted)]">
      <span
        className={`h-2 w-2 rounded-full ${
          status === 'offline'
            ? 'bg-[var(--cd-status-amber-fg)]'
            : status === 'syncing'
              ? 'bg-[var(--cd-status-blue-fg)]'
              : 'bg-[var(--cd-status-green-fg)]'
        }`}
      />
      {label}
    </span>
  );
}

export function ModalDialog({
  open,
  title,
  size = 'md',
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  size?: 'md' | 'lg';
  onClose: () => void;
  children: React.ReactNode;
}) {
  const maxWidthClass = size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] w-full overflow-y-auto rounded-t-[24px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[var(--cd-shadow-float)] focus:outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--cd-radius-lg)] sm:pb-5 ${maxWidthClass}`}
        >
          <div className="mb-4 flex items-center justify-between border-b border-[var(--cd-border)] pb-3">
            <Dialog.Title className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  disabled = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <ModalDialog open={open} title={title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-[var(--cd-text-muted)]">{description}</p>
        {children}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={loading} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant}
            disabled={loading || disabled}
            onClick={() => void onConfirm()}
          >
            {loading ? 'Working...' : confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

/**
 * Semi-circular segmented arc gauge inspired by the dashboard hero meter.
 */
export function RadialSegmentedGauge({
  value,
  max,
  displayValue,
  eyebrow,
  label,
  sublabel,
  segments = 11,
  tone = 'highlight',
  onDark = false,
}: {
  value: number;
  max: number;
  displayValue?: string | number;
  eyebrow?: string;
  label: string;
  sublabel?: string;
  segments?: number;
  tone?: 'accent' | 'highlight';
  onDark?: boolean;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const filledCount = Math.round((clamped / safeMax) * segments);
  const activeColor = tone === 'highlight' ? 'var(--cd-highlight)' : 'var(--cd-accent)';

  const cx = 120;
  const cy = 116;
  const rMid = 84;
  const totalSpanDeg = 196;
  const startOffset = -8;
  const stepDeg = totalSpanDeg / segments;

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={`${label}: ${displayValue ?? value} of ${max}`}
      className="relative mx-auto flex w-full max-w-[260px] flex-col items-center"
    >
      <svg viewBox="0 0 240 138" className="w-full overflow-visible" aria-hidden="true">
        {Array.from({ length: segments }).map((_, idx) => {
          const midDeg = startOffset + idx * stepDeg + stepDeg / 2;
          const angleRad = ((180 - midDeg) * Math.PI) / 180;
          const x = cx + rMid * Math.cos(angleRad);
          const y = cy - rMid * Math.sin(angleRad);
          const rotDeg = midDeg - 90;
          const active = idx < filledCount;
          return (
            <rect
              key={idx}
              x={x - 10}
              y={y - 17}
              width={20}
              height={34}
              rx={7}
              ry={7}
              transform={`rotate(${rotDeg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}
              fill={active ? activeColor : onDark ? 'rgba(255,255,255,0.12)' : 'var(--cd-surface-muted)'}
              stroke={active ? 'none' : onDark ? 'rgba(255,255,255,0.14)' : 'var(--cd-border)'}
              strokeWidth={active ? 0 : 1}
            />
          );
        })}
      </svg>
      <div className="-mt-16 flex flex-col items-center text-center">
        <span
          className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full ${
            onDark
              ? 'bg-white/15 text-[var(--cd-highlight)]'
              : tone === 'highlight'
                ? 'bg-[var(--cd-highlight-subtle)] text-[var(--cd-highlight-text)]'
                : 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
          }`}
        >
          <Zap className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        </span>
        {eyebrow ? (
          <span
            className={`text-xs font-medium ${
              onDark ? 'text-white/75' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            {eyebrow}
          </span>
        ) : null}
        <span
          className={`mt-0.5 font-[family-name:var(--cd-font-display)] text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
            onDark ? 'text-white' : 'text-[var(--cd-text)]'
          }`}
        >
          {displayValue ?? value}
        </span>
        <span
          className={`mt-1 text-xs font-semibold ${
            onDark
              ? 'text-[#fdba74]'
              : tone === 'highlight'
                ? 'text-[var(--cd-highlight-text)]'
                : 'text-[var(--cd-accent-text)]'
          }`}
        >
          {label}
        </span>
        {sublabel ? (
          <span
            className={`mt-0.5 text-[11px] ${
              onDark ? 'text-white/70' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Full-width subtle quick-add pill strip placed under hero metrics (202822.png).
 */
export function QuickActionBar({
  label,
  onClick,
  className = '',
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[18px] bg-[var(--cd-surface-muted)] px-4 text-sm font-semibold text-[var(--cd-text)] transition-all hover:bg-[var(--cd-accent-subtle)] hover:text-[var(--cd-accent-text)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${className}`}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

/**
 * Pill search input paired with optional circular trailing action buttons.
 */
export function PillSearchBar({
  value,
  onChange,
  placeholder,
  ariaLabel,
  actions,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cd-text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="min-h-[50px] w-full rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] pl-11 pr-4 text-sm text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-colors placeholder:text-[var(--cd-text-muted)] focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        />
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export interface FilterChipOption<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

/**
 * Touch-friendly horizontal filter rail: renders squircle icon tiles when icons are passed (202822.png),
 * or sleek floating pills otherwise.
 */
export function FilterChipRail<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Filter options',
}: {
  options: Array<FilterChipOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  const hasIcons = options.some((opt) => Boolean(opt.icon));

  if (hasIcons) {
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className="-mx-1 flex items-start gap-3 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.key)}
              className="group flex min-w-[68px] shrink-0 flex-col items-center gap-1.5 focus-visible:outline-none"
            >
              <span
                className={`relative inline-flex h-14 w-14 items-center justify-center rounded-[18px] border shadow-[var(--cd-shadow-card)] transition-all group-focus-visible:ring-2 group-focus-visible:ring-[var(--cd-focus-ring)] ${
                  active
                    ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-white shadow-md'
                    : 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)] group-hover:-translate-y-0.5'
                }`}
              >
                {opt.icon}
                {typeof opt.count === 'number' ? (
                  <span
                    className={`absolute -right-1.5 -top-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums shadow-sm ${
                      active
                        ? 'bg-[var(--cd-highlight)] text-[var(--cd-highlight-fg)]'
                        : 'bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]'
                    }`}
                  >
                    {opt.count}
                  </span>
                ) : null}
              </span>
              <span
                className={`max-w-[78px] truncate text-[11px] font-medium ${
                  active ? 'font-semibold text-[var(--cd-text)]' : 'text-[var(--cd-text-muted)]'
                }`}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-medium shadow-[var(--cd-shadow-card)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
              active
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                : 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text-muted)] hover:-translate-y-0.5 hover:text-[var(--cd-text)]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]'
                }`}
              >
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Split-pane layout pairing a dark-emerald specification sidebar with light detail content.
 */
export function SplitSpecPanel({
  spec,
  children,
}: {
  spec: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_1fr] xl:grid-cols-[380px_1fr]">
      <div className="lg:sticky lg:top-6 lg:self-start">{spec}</div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </div>
  );
}
