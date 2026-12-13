'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MasterShell } from '../../../components/master-shell';
import { useMasterAuth } from '../../../lib/master-auth-context';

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

export default function SuperAdminPresetsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const res = await authedFetch<{ items: PresetRow[] }>('/admin/v1/business-types');
      setPresets(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load business presets');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (preset: PresetRow) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/business-types/${preset.id}`, {
        method: 'PATCH',
        body: {
          label: preset.label,
          practitioner_label: preset.practitioner_label,
          card_label: preset.card_label,
          item_label: preset.item_label,
          search_hint: preset.search_hint,
          card_prefix: preset.card_prefix,
        },
      });
      setMessage(`Updated business preset "${preset.key}".`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update preset');
    }
  };

  return (
    <MasterShell title="Business presets">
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

      <div className="grid gap-4">
        {presets.map((p) => (
          <div
            key={p.id}
            className="flex flex-col gap-3 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--cd-text)]">{p.label}</span>
              <span className="font-mono text-[var(--cd-text-muted)]">{p.key}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor={`preset-staff-${p.id}`}
                  className="mb-1 block text-[var(--cd-text-muted)]"
                >
                  Staff label
                </label>
                <input
                  id={`preset-staff-${p.id}`}
                  value={p.practitioner_label}
                  onChange={(e) =>
                    setPresets((prev) =>
                      prev.map((x) =>
                        x.id === p.id ? { ...x, practitioner_label: e.target.value } : x,
                      ),
                    )
                  }
                  className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5"
                />
              </div>
              <div>
                <label
                  htmlFor={`preset-card-${p.id}`}
                  className="mb-1 block text-[var(--cd-text-muted)]"
                >
                  Card label
                </label>
                <input
                  id={`preset-card-${p.id}`}
                  value={p.card_label}
                  onChange={(e) =>
                    setPresets((prev) =>
                      prev.map((x) => (x.id === p.id ? { ...x, card_label: e.target.value } : x)),
                    )
                  }
                  className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5"
                />
              </div>
              <div>
                <label
                  htmlFor={`preset-prefix-${p.id}`}
                  className="mb-1 block text-[var(--cd-text-muted)]"
                >
                  Card prefix
                </label>
                <input
                  id={`preset-prefix-${p.id}`}
                  value={p.card_prefix}
                  onChange={(e) =>
                    setPresets((prev) =>
                      prev.map((x) => (x.id === p.id ? { ...x, card_prefix: e.target.value } : x)),
                    )
                  }
                  className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSave(p)}
              className="min-h-[38px] self-start rounded-md bg-[var(--cd-accent)] px-4 font-medium text-white hover:bg-[var(--cd-accent-hover)]"
            >
              Save preset
            </button>
          </div>
        ))}
      </div>
    </MasterShell>
  );
}
