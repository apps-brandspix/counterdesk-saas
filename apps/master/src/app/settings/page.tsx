'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface PresetRow {
  id: string;
  key: string;
  label: string;
  practitioner_label: string;
  card_label: string;
  item_label: string;
  search_hint: string;
  card_prefix: string;
}

interface FlagRow {
  id: string;
  key: string;
  scope: 'global' | 'plan' | 'tenant';
  enabled: boolean;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: string;
  starts_at: string;
  ends_at: string;
}

export default function MasterSettingsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [tab, setTab] = useState<'presets' | 'flags' | 'announcements'>('presets');
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [flagKey, setFlagKey] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      const [p, f, a] = await Promise.all([
        authedFetch<{ items: PresetRow[] }>('/admin/v1/business-types'),
        authedFetch<{ items: FlagRow[] }>('/admin/v1/feature-flags'),
        authedFetch<{ items: AnnouncementRow[] }>('/admin/v1/announcements'),
      ]);
      setPresets(p.items);
      setFlags(f.items);
      setAnnouncements(a.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const role = me?.platform_user.role;

  const savePreset = async (p: PresetRow) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/business-types/${p.id}`, {
        method: 'PATCH',
        body: {
          label: p.label,
          practitioner_label: p.practitioner_label,
          card_label: p.card_label,
          item_label: p.item_label,
          search_hint: p.search_hint,
          card_prefix: p.card_prefix,
        },
      });
      setMessage(`Updated preset "${p.key}". Tenant apps will reflect changes on refresh.`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save preset');
    }
  };

  return (
    <MasterShell title="Platform settings">
      {message ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-2.5 text-xs text-[var(--cd-status-green-fg)]">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-2.5 text-xs text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div className="mb-4 flex gap-2 border-b border-[var(--cd-border)] pb-2">
        {(['presets', 'flags', 'announcements'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`min-h-[38px] rounded-md px-3 text-xs font-medium capitalize ${
              tab === t
                ? 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
                : 'text-[var(--cd-text-muted)]'
            }`}
          >
            {t === 'presets' ? 'Business types' : t === 'flags' ? 'Feature flags' : 'Announcements'}
          </button>
        ))}
      </div>

      {tab === 'presets' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {presets.map((p) => (
            <div
              key={p.id}
              className="flex flex-col gap-3 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold">{p.key}</span>
                <span className="font-mono text-[var(--cd-text-muted)]">{p.card_prefix}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Type label</label>
                  <input
                    aria-label={`${p.key} type label`}
                    value={p.label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)),
                      )
                    }
                    className="min-h-[36px] w-full rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">
                    Practitioner label
                  </label>
                  <input
                    aria-label={`${p.key} practitioner label`}
                    value={p.practitioner_label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) =>
                          x.id === p.id ? { ...x, practitioner_label: e.target.value } : x,
                        ),
                      )
                    }
                    className="min-h-[36px] w-full rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Card label</label>
                  <input
                    aria-label={`${p.key} card label`}
                    value={p.card_label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, card_label: e.target.value } : x)),
                      )
                    }
                    className="min-h-[36px] w-full rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Search hint</label>
                  <input
                    aria-label={`${p.key} search hint`}
                    value={p.search_hint}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, search_hint: e.target.value } : x)),
                      )
                    }
                    className="min-h-[36px] w-full rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2"
                  />
                </div>
              </div>
              {role && canPlatform(role, 'presets.manage') ? (
                <button
                  type="button"
                  onClick={() => void savePreset(p)}
                  className="min-h-[36px] self-start rounded-md bg-[var(--cd-accent)] px-3 font-medium text-white"
                >
                  Save preset
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {tab === 'flags' ? (
        <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-xs">
          {role && canPlatform(role, 'feature_flags.manage') ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void authedFetch('/admin/v1/feature-flags', {
                  method: 'PUT',
                  body: { key: flagKey, scope: 'global', enabled: true },
                })
                  .then(() => {
                    setFlagKey('');
                    setMessage('Feature flag enabled.');
                    return load();
                  })
                  .catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : 'Failed to update feature flag');
                  });
              }}
              className="mb-3 flex gap-2"
            >
              <input
                required
                value={flagKey}
                onChange={(e) => setFlagKey(e.target.value)}
                placeholder="Flag key (e.g. whatsapp_cloud_api)"
                className="min-h-[38px] flex-1 rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
              />
              <button
                type="submit"
                className="min-h-[38px] rounded bg-[var(--cd-accent)] px-3 font-medium text-white"
              >
                Enable globally
              </button>
            </form>
          ) : null}
          <ul className="divide-y divide-[var(--cd-border)]">
            {flags.map((f) => (
              <li key={f.id} className="flex items-center justify-between py-2">
                <span className="font-mono">
                  {f.key} ({f.scope})
                </span>
                <span>{f.enabled ? 'Enabled' : 'Disabled'}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tab === 'announcements' ? (
        <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-xs">
          {role && canPlatform(role, 'announcements.manage') ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const now = new Date();
                const end = new Date(now.getTime() + 7 * 86400 * 1000);
                void authedFetch('/admin/v1/announcements', {
                  method: 'POST',
                  body: {
                    title: annTitle,
                    body: annBody,
                    audience: 'all',
                    starts_at: now.toISOString(),
                    ends_at: end.toISOString(),
                  },
                })
                  .then(() => {
                    setAnnTitle('');
                    setAnnBody('');
                    setMessage('Announcement published.');
                    return load();
                  })
                  .catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : 'Failed to publish announcement');
                  });
              }}
              className="mb-4 flex flex-col gap-2"
            >
              <input
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement title"
                className="min-h-[38px] rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
              />
              <textarea
                required
                rows={2}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Announcement message"
                className="rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] p-2"
              />
              <button
                type="submit"
                className="min-h-[38px] self-start rounded bg-[var(--cd-accent)] px-4 font-medium text-white"
              >
                Publish announcement
              </button>
            </form>
          ) : null}
          <ul className="divide-y divide-[var(--cd-border)]">
            {announcements.map((a) => (
              <li key={a.id} className="py-2">
                <p className="font-semibold">{a.title}</p>
                <p className="text-[var(--cd-text-muted)]">{a.body}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </MasterShell>
  );
}
