'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const base =
    'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50';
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
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[tone]}`}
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
      className={`rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 ${className}`}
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
    <SurfaceCard className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--cd-text-muted)]">
        {label}
      </p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
        {value}
      </p>
      {sublabel ? (
        <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">{sublabel}</p>
      ) : null}
    </SurfaceCard>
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
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]"
    >
      <span>{message}</span>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry} className="min-h-[36px] px-3 text-xs">
          Retry
        </Button>
      ) : null}
    </div>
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
      <h3 className="text-base font-semibold text-[var(--cd-text)]">{title}</h3>
      <p className="mt-1 text-sm text-[var(--cd-text-muted)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </SurfaceCard>
  );
}

export function ForbiddenState({ message }: { message?: string }) {
  return (
    <SurfaceCard className="py-8">
      <h2 className="text-base font-semibold text-[var(--cd-text)]">Access restricted</h2>
      <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
        {message ?? 'Your current role does not have permission to view this section.'}
      </p>
    </SurfaceCard>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 opacity-70"
        />
      ))}
    </div>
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
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 sm:max-w-lg sm:rounded-lg">
        <div className="mb-4 flex items-center justify-between border-b border-[var(--cd-border)] pb-3">
          <h2 className="text-base font-semibold text-[var(--cd-text)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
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
