'use client';

import React, { useEffect, useState } from 'react';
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
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !refId) {
      return;
    }
    setLoading(true);
    setError(null);
    setCopied(false);
    authedFetch<{ text: string; link: string }>('/api/v1/messages/render', {
      method: 'POST',
      body: { template_key: templateKey, ref_type: refType, ref_id: refId },
    })
      .then((res) => setText(res.text))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to render message'))
      .finally(() => setLoading(false));
  }, [open, refId, refType, templateKey, authedFetch]);

  const handleOpenWhatsApp = async () => {
    const countryCode = me?.active_tenant?.country_code ?? '91';
    const link = buildWaMeLink(phoneE164, text, countryCode);
    const openedWin = window.open(link, '_blank', 'noopener,noreferrer');
    if (!openedWin) {
      setError('Pop-up blocked by browser. Use Copy text or allow pop-ups.');
      return;
    }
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
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };

  return (
    <ModalDialog open={open} title="Message on WhatsApp" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error ? <ErrorBanner message={error} /> : null}
        <div>
          <label
            htmlFor="wa-message-body"
            className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
          >
            Message preview (editable)
          </label>
          <textarea
            id="wa-message-body"
            rows={5}
            value={loading ? 'Loading template...' : text}
            disabled={loading}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
          />
        </div>
        <p className="text-xs text-[var(--cd-text-muted)]">
          WhatsApp opens with the message ready. Press send there.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={loading || !text.trim()}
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
