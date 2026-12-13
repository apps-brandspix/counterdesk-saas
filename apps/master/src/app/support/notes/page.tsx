'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { SurfaceCard } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { useMasterAuth } from '../../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../../lib/master-routing';

interface BusinessOption {
  id: string;
  name: string;
  status: string;
}

interface TenantNote {
  id: string;
  body: string;
  author_name: string;
  created_at: string;
}

export default function SupportNotesPage() {
  const { me, authedFetch } = useMasterAuth();
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [notes, setNotes] = useState<TenantNote[]>([]);
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadBusinesses = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const res = await authedFetch<{ items: BusinessOption[] }>('/admin/v1/tenants?limit=100');
      setBusinesses(res.items);
      if (!selectedId && res.items[0]) {
        setSelectedId(res.items[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load businesses');
    }
  }, [me, selectedId, authedFetch]);

  const loadNotes = useCallback(async () => {
    if (!me || !selectedId) return;
    setError(null);
    try {
      const res = await authedFetch<{ notes: TenantNote[] }>(`/admin/v1/tenants/${selectedId}`);
      setNotes(res.notes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load support notes');
    }
  }, [me, selectedId, authedFetch]);

  useEffect(() => {
    void loadBusinesses();
  }, [loadBusinesses]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !body.trim()) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/tenants/${selectedId}/notes`, {
        method: 'POST',
        body: { body: body.trim() },
      });
      setBody('');
      setMessage('Support note saved.');
      await loadNotes();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save support note');
    } finally {
      setSaving(false);
    }
  };

  if (!me) return null;
  const links = getMasterWorkspaceLinks(me.platform_user.role);

  return (
    <MasterShell title="Support notes">
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="mb-4 rounded-md border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm text-[var(--cd-status-green-fg)]"
        >
          {message}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <SurfaceCard className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--cd-text)]">Add support note</h2>
            {selectedId ? (
              <Link
                href={`${links.tenants}/${selectedId}`}
                className="text-xs font-medium text-[var(--cd-accent-text)] underline"
              >
                Open business record
              </Link>
            ) : null}
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="support-note-tenant"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Business
              </label>
              <select
                id="support-note-tenant"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="support-note-body"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Internal note
              </label>
              <textarea
                id="support-note-body"
                rows={4}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Record troubleshooting steps, ticket context, or access follow-up..."
                className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] p-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving || !selectedId || !body.trim()}
              className="min-h-[42px] self-start rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)] disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save note'}
            </button>
          </form>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">
            Note history ({notes.length})
          </h2>
          {notes.length === 0 ? (
            <p className="text-sm text-[var(--cd-text-muted)]">
              No internal support notes for the selected business yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {notes.map((n) => (
                <li key={n.id} className="py-2.5">
                  <p className="text-sm text-[var(--cd-text)]">{n.body}</p>
                  <p className="mt-1 text-[var(--cd-text-muted)]">
                    {n.author_name} · {String(n.created_at).slice(0, 19).replace('T', ' ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SurfaceCard>
      </div>
    </MasterShell>
  );
}
