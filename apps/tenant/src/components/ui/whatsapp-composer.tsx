'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Copy, MessageSquare } from 'lucide-react';
import { buildWaMeLink } from '@counterdesk/contracts/domain';
import { useAuth } from '../../lib/auth-context';
import { Button, ErrorBanner, ModalDialog } from './primitives';

export type TemplateKey = 'confirm' | 'reminder' | 'status' | 'thanks';

export function WhatsAppComposerModal({
  open,
  onClose,
  refType,
  refId,
  templateKey,
  phoneE164,
  onLogged,
}: {
  open: boolean;
  onClose: () => void;
  refType: 'appointment' | 'service_card';
  refId: string;
  templateKey: TemplateKey;
  phoneE164: string;
  onLogged?: () => void;
}) {
  const { authedFetch, me } = useAuth();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open || !refId) {
      return;
    }
    setLoading(true);
    setError(null);
    setCopied(false);
    setCopyNote(null);
    authedFetch<{ text: string; link: string }>('/api/v1/messages/render', {
      method: 'POST',
      body: { template_key: templateKey, ref_type: refType, ref_id: refId },
    })
      .then((res) => setText(res.text))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to render message'))
      .finally(() => setLoading(false));
  }, [open, refId, refType, templateKey, authedFetch]);

  const handleOpenWhatsApp = async () => {
    if (submitting) {
      return;
    }
    setError(null);
    const countryCode = me?.active_tenant?.country_code ?? '91';
    const link = buildWaMeLink(phoneE164, text, countryCode);

    // Open via real anchor click so noopener works without false pop-up-blocked errors
    // and iOS standalone PWA opens WhatsApp/Safari in the user gesture.
    const anchor = document.createElement('a');
    anchor.href = link;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setSubmitting(true);
    try {
      await authedFetch('/api/v1/messages/opened', {
        method: 'POST',
        body: {
          ref_type: refType,
          ref_id: refId,
          template_key: templateKey,
          body: text,
        },
      });
      onLogged?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Opened WhatsApp, failed to log event');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    setCopyNote(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      textareaRef.current?.focus();
      textareaRef.current?.select();
      setCopied(false);
      setCopyNote('Could not copy automatically. Text selected — copy manually.');
    }
  };

  return (
    <ModalDialog open={open} title="Message on WhatsApp" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error ? <ErrorBanner message={error} /> : null}
        {copyNote ? (
          <p role="status" className="text-xs text-[var(--cd-status-amber-fg)]">
            {copyNote}
          </p>
        ) : null}
        <div>
          <label
            htmlFor="wa-message-body"
            className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
          >
            Message preview (editable)
          </label>
          <textarea
            ref={textareaRef}
            id="wa-message-body"
            rows={5}
            value={loading ? 'Loading template...' : text}
            disabled={loading}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
          />
        </div>
        <p className="text-xs text-[var(--cd-text-muted)]">
          WhatsApp opens with the message ready. Press send there.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            withArrow
            disabled={loading || submitting || !text.trim()}
            onClick={handleOpenWhatsApp}
            className="flex-1"
          >
            <MessageSquare className="h-4 w-4" />
            Open in WhatsApp
          </Button>
          <Button type="button" variant="secondary" disabled={loading || !text} onClick={handleCopy}>
            <Copy className="h-4 w-4" />
            {copied ? 'Copied' : 'Copy text'}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
