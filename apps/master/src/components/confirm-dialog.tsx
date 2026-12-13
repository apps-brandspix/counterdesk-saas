'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Button, SurfaceCard } from '@counterdesk/ui';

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <SurfaceCard
        className="max-h-[90dvh] w-full overflow-y-auto rounded-b-none rounded-t-[24px] p-6 shadow-[var(--cd-shadow-float)] sm:max-w-lg sm:rounded-[24px]"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[var(--cd-border)] pb-3">
          <h2 className="font-heading text-lg font-semibold text-[var(--cd-text)]">{title}</h2>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--cd-text-muted)] transition hover:bg-[var(--cd-surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-[var(--cd-text-muted)]">{description}</p>
          {children}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={loading} onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={variant === 'danger' ? 'danger' : 'primary'}
              disabled={loading || disabled}
              onClick={() => void onConfirm()}
            >
              {loading ? 'Working...' : confirmLabel}
            </Button>
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
}
