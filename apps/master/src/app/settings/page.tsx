'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { Button, FilterChipRail, Input, StatusPill, SurfaceCard } from '@counterdesk/ui';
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

      <div className="mb-5">
        <FilterChipRail
          ariaLabel="Platform settings section"
          value={tab}
          onChange={setTab}
          options={[
            { key: 'presets', label: 'Business types' },
            { key: 'flags', label: 'Feature flags' },
            { key: 'announcements', label: 'Announcements' },
          ]}
        />
      </div>

      {tab === 'presets' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {presets.map((p) => (
            <SurfaceCard key={p.id} className="flex flex-col gap-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-[var(--cd-text)]">{p.key}</span>
                <StatusPill tone="green">{p.card_prefix}</StatusPill>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Type label</label>
                  <Input
                    aria-label={`${p.key} type label`}
                    value={p.label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">
                    Practitioner label
                  </label>
                  <Input
                    aria-label={`${p.key} practitioner label`}
                    value={p.practitioner_label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) =>
                          x.id === p.id ? { ...x, practitioner_label: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Card label</label>
                  <Input
                    aria-label={`${p.key} card label`}
                    value={p.card_label}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, card_label: e.target.value } : x)),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--cd-text-muted)]">Search hint</label>
                  <Input
                    aria-label={`${p.key} search hint`}
                    value={p.search_hint}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, search_hint: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              </div>
              {role && canPlatform(role, 'presets.manage') ? (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => void savePreset(p)}
                  className="self-start"
                >
                  Save preset
                </Button>
              ) : null}
            </SurfaceCard>
          ))}
        </div>
      ) : null}

      {tab === 'flags' ? (
        <SurfaceCard className="text-xs">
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
              className="mb-4 flex flex-wrap gap-2"
            >
              <Input
                required
                value={flagKey}
                onChange={(e) => setFlagKey(e.target.value)}
                placeholder="Flag key (e.g. whatsapp_cloud_api)"
                className="flex-1"
              />
              <Button type="submit" variant="primary" withArrow>
                Enable globally
              </Button>
            </form>
          ) : null}
          <ul className="flex flex-col gap-2">
            {flags.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
              >
                <span className="font-mono font-medium">
                  {f.key} ({f.scope})
                </span>
                <StatusPill tone={f.enabled ? 'green' : 'grey'}>
                  {f.enabled ? 'Enabled' : 'Disabled'}
                </StatusPill>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      ) : null}

      {tab === 'announcements' ? (
        <SurfaceCard className="text-xs">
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
              className="mb-4 flex flex-col gap-2.5"
            >
              <Input
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement title"
              />
              <textarea
                required
                rows={2}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Announcement message"
                className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-3 text-sm"
              />
              <Button type="submit" variant="primary" withArrow className="self-start">
                Publish announcement
              </Button>
            </form>
          ) : null}
          <ul className="flex flex-col gap-2">
            {announcements.map((a) => (
              <li key={a.id} className="rounded-[16px] bg-[var(--cd-surface-muted)] p-3.5">
                <p className="font-semibold text-[var(--cd-text)]">{a.title}</p>
                <p className="mt-0.5 text-[var(--cd-text-muted)]">{a.body}</p>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      ) : null}
    </MasterShell>
  );
}
