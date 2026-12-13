'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, X } from 'lucide-react';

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
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/15">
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
      className={`inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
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

export function SurfaceCard({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 shadow-[var(--cd-shadow-card)] ${className}`}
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
          {used} / {limit ?? 'âˆž'}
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
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] w-full overflow-y-auto rounded-t-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 shadow-xl focus:outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--cd-radius-lg)]"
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
