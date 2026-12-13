'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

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
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onClose]);

  if (!open) {
    return null;
  }

  const confirmClass =
    variant === 'danger'
      ? 'border border-[var(--cd-status-red-fg)] bg-[var(--cd-surface)] text-[var(--cd-status-red-fg)] hover:bg-[var(--cd-status-red-bg)]'
      : 'bg-[var(--cd-accent)] text-white hover:opacity-90';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 sm:max-w-lg sm:rounded-lg">
        <div className="mb-3 flex items-center justify-between border-b border-[var(--cd-border)] pb-3">
          <h2 className="text-base font-semibold text-[var(--cd-text)]">{title}</h2>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[var(--cd-text-muted)]">{description}</p>
          {children}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)]"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading || disabled}
              onClick={() => void onConfirm()}
              className={`min-h-[40px] rounded-md px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${confirmClass}`}
            >
              {loading ? 'Working...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
