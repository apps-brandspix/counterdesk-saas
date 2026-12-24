'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import {
  DEFAULT_THEME_PRESET,
  isValidThemePreset,
  type ThemePresetKey,
} from '@counterdesk/ui-tokens';
import {
  AppearanceSettingsCard,
  Button,
  ErrorBanner,
  Input,
  LoadingRows,
  PillButton,
  StatusPill,
  SurfaceCard,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface BusinessTypeItem {
  _id: string;
  key: string;
  name: string;
  practitioner_label: string;
  card_label: string;
  search_hint: string;
  card_prefix: string;
}

interface FeatureFlagItem {
  _id: string;
  key: string;
  enabled: boolean;
  description?: string;
}

interface AnnouncementItem {
  _id: string;
  title: string;
  body: string;
  is_active: boolean;
  created_at: string;
}

export default function MasterPlatformPage() {
  const { me, authedFetch, theme, setTheme, accentTheme, previewAccentTheme } = useMasterAuth();
  const role = me?.platform_user.role;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [presets, setPresets] = useState<BusinessTypeItem[]>([]);
  const [flags, setFlags] = useState<FeatureFlagItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [themeKey, setThemeKey] = useState<ThemePresetKey>(accentTheme ?? DEFAULT_THEME_PRESET);
  const [masterOtpRequired, setMasterOtpRequired] = useState<boolean>(
    me?.security?.master_otp_required ?? true,
  );

  const [newFlagKey, setNewFlagKey] = useState('');
  const [newFlagDesc, setNewFlagDesc] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    if (!me || !role) return;
    setLoading(true);
    setError(null);
    try {
      const [bt, ff, ann, appRes, secRes] = await Promise.all([
        canPlatform(role, 'presets.view')
          ? authedFetch<{ items: BusinessTypeItem[] }>('/admin/v1/business-types')
          : Promise.resolve({ items: [] }),
        canPlatform(role, 'feature_flags.view')
          ? authedFetch<{ items: FeatureFlagItem[] }>('/admin/v1/feature-flags')
          : Promise.resolve({ items: [] }),
        canPlatform(role, 'announcements.view')
          ? authedFetch<{ items: AnnouncementItem[] }>('/admin/v1/announcements')
          : Promise.resolve({ items: [] }),
        canPlatform(role, 'presets.view')
          ? authedFetch<{ theme_key?: string }>('/admin/v1/appearance')
          : Promise.resolve({ theme_key: undefined }),
        canPlatform(role, 'platform_users.view')
          ? authedFetch<{ master_otp_required?: boolean }>('/admin/v1/security').catch(() => ({
              master_otp_required: true,
            }))
          : Promise.resolve({ master_otp_required: true }),
      ]);
      setPresets(bt.items);
      setFlags(ff.items);
      setAnnouncements(ann.items);
      if (typeof secRes.master_otp_required === 'boolean') {
        setMasterOtpRequired(secRes.master_otp_required);
      }
      if (isValidThemePreset(appRes.theme_key)) {
        setThemeKey(appRes.theme_key);
        previewAccentTheme?.(appRes.theme_key, { persist: true });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load platform config');
    } finally {
      setLoading(false);
    }
  }, [me, role, authedFetch, previewAccentTheme]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const canManagePresets = role ? canPlatform(role, 'presets.manage') : false;
  const canManageFlags = role ? canPlatform(role, 'feature_flags.manage') : false;
  const canManageAnn = role ? canPlatform(role, 'announcements.manage') : false;
  const canViewSecurity = role ? canPlatform(role, 'platform_users.view') : false;
  const canManageSecurity = role ? canPlatform(role, 'platform_users.manage') : false;

  const toggleMasterOtp = async (nextRequired: boolean) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await authedFetch<{ master_otp_required: boolean }>('/admin/v1/security', {
        method: 'PATCH',
        body: { master_otp_required: nextRequired },
      });
      setMasterOtpRequired(res.master_otp_required);
      setMessage(
        res.master_otp_required
          ? 'Master console OTP login turned ON globally.'
          : 'Master console OTP login turned OFF globally.',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update security policy');
    } finally {
      setBusy(false);
    }
  };

  const saveAppearance = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch('/admin/v1/appearance', {
        method: 'PATCH',
        body: { theme_key: themeKey },
      });
      previewAccentTheme?.(themeKey, { persist: true });
      setMessage('Master console appearance updated.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update appearance');
    } finally {
      setBusy(false);
    }
  };

  const savePreset = async (p: BusinessTypeItem) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/business-types/${p._id}`, {
        method: 'PATCH',
        body: {
          name: p.name,
          practitioner_label: p.practitioner_label,
          card_label: p.card_label,
          search_hint: p.search_hint,
        },
      });
      setMessage(`Updated preset "${p.key}".`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update preset');
    } finally {
      setBusy(false);
    }
  };

  const toggleFlag = async (flag: FeatureFlagItem) => {
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/feature-flags', {
        method: 'POST',
        body: { key: flag.key, enabled: !flag.enabled, description: flag.description },
      });
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to toggle feature flag');
    } finally {
      setBusy(false);
    }
  };

  const createFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/feature-flags', {
        method: 'POST',
        body: { key: newFlagKey.trim(), enabled: true, description: newFlagDesc.trim() },
      });
      setNewFlagKey('');
      setNewFlagDesc('');
      setMessage('Feature flag saved.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create feature flag');
    } finally {
      setBusy(false);
    }
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/announcements', {
        method: 'POST',
        body: { title: annTitle.trim(), body: annBody.trim(), is_active: true },
      });
      setAnnTitle('');
      setAnnBody('');
      setMessage('Announcement published.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to publish announcement');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MasterShell title="Platform Config">
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadAll()} />
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="mb-4 rounded-[20px] border border-[var(--cd-status-green-fg)]/30 bg-[var(--cd-status-green-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-green-fg)]"
        >
          {message}
        </div>
      ) : null}

      {loading ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          <AppearanceSettingsCard
            title="Master Console appearance & color theme"
            description="Choose the default palette shared across Master staff, and switch Light or Dark mode per theme."
            themeMode={theme}
            onThemeModeChange={setTheme}
            selectedAccent={themeKey}
            canEditAccent={canManagePresets}
            onSelectAccent={(nextPreset) => {
              setThemeKey(nextPreset);
              previewAccentTheme?.(nextPreset, { persist: false });
            }}
            footer={
              canManagePresets ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cd-border)] pt-3">
                  <span className="text-xs text-[var(--cd-text-muted)]">
                    Previewing <strong>{themeKey.replace('_', ' ')}</strong> · click Save to apply
                    across Master staff.
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void saveAppearance()}
                  >
                    {busy ? 'Saving...' : 'Save appearance'}
                  </Button>
                </div>
              ) : null
            }
          />

          {canViewSecurity ? (
            <SurfaceCard className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-[family-name:var(--cd-font-display)] text-base font-bold">
                    Master Sign-In OTP Policy
                  </h2>
                  <StatusPill tone={masterOtpRequired ? 'green' : 'amber'}>
                    {masterOtpRequired ? 'OTP required (Global)' : 'OTP off (Global)'}
                  </StatusPill>
                </div>
                <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                  Turn TOTP OTP verification ON or OFF for Master Console logins. You can also
                  override OTP per account in Team &amp; Audit.
                </p>
              </div>
              {canManageSecurity ? (
                <Button
                  type="button"
                  variant={masterOtpRequired ? 'secondary' : 'primary'}
                  disabled={busy}
                  aria-pressed={masterOtpRequired}
                  onClick={() => void toggleMasterOtp(!masterOtpRequired)}
                >
                  {masterOtpRequired ? 'Turn Master OTP OFF' : 'Turn Master OTP ON'}
                </Button>
              ) : null}
            </SurfaceCard>
          ) : null}

          <SurfaceCard>
            <h2 className="mb-4 font-[family-name:var(--cd-font-display)] text-lg font-bold">
              Business Presets
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              {presets.map((p, idx) => (
                <div
                  key={p._id}
                  className="flex flex-col gap-2.5 rounded-[20px] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold uppercase text-[var(--cd-accent-text)]">
                      {p.key} ({p.card_prefix})
                    </span>
                  </div>
                  <Input
                    aria-label={`${p.key} display name`}
                    disabled={!canManagePresets}
                    value={p.name}
                    onChange={(e) =>
                      setPresets((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                      )
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      aria-label={`${p.key} staff label`}
                      disabled={!canManagePresets}
                      value={p.practitioner_label}
                      onChange={(e) =>
                        setPresets((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, practitioner_label: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      aria-label={`${p.key} card label`}
                      disabled={!canManagePresets}
                      value={p.card_label}
                      onChange={(e) =>
                        setPresets((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, card_label: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  {canManagePresets ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void savePreset(p)}
                      className="self-end"
                    >
                      Save preset
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </SurfaceCard>

          <div className="grid gap-5 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-4">
              <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold">
                Feature Flags
              </h2>
              {canManageFlags ? (
                <form onSubmit={createFlag} className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Input
                      required
                      value={newFlagKey}
                      onChange={(e) => setNewFlagKey(e.target.value)}
                      placeholder="flag_key"
                      className="flex-1"
                    />
                    <PillButton type="submit" variant="burgundy" disabled={busy}>
                      Add
                    </PillButton>
                  </div>
                  <Input
                    value={newFlagDesc}
                    onChange={(e) => setNewFlagDesc(e.target.value)}
                    placeholder="Description (optional)"
                  />
                </form>
              ) : null}
              <ul className="divide-y divide-[var(--cd-border)] text-xs">
                {flags.map((f) => (
                  <li key={f._id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-mono font-bold">{f.key}</p>
                      {f.description ? (
                        <p className="text-[var(--cd-text-muted)]">{f.description}</p>
                      ) : null}
                    </div>
                    {canManageFlags ? (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void toggleFlag(f)}
                        className="min-h-[36px] px-3 text-xs"
                      >
                        {f.enabled ? 'Enabled' : 'Disabled'}
                      </Button>
                    ) : (
                      <StatusPill tone={f.enabled ? 'green' : 'grey'}>
                        {f.enabled ? 'enabled' : 'disabled'}
                      </StatusPill>
                    )}
                  </li>
                ))}
                {flags.length === 0 ? (
                  <li className="py-3 text-[var(--cd-text-muted)]">No feature flags set.</li>
                ) : null}
              </ul>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-4">
              <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold">
                Announcements
              </h2>
              {canManageAnn ? (
                <form onSubmit={createAnnouncement} className="flex flex-col gap-2">
                  <Input
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                  />
                  <Input
                    required
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    placeholder="Message for shop owners..."
                  />
                  <PillButton type="submit" variant="burgundy" disabled={busy}>
                    Publish announcement
                  </PillButton>
                </form>
              ) : null}
              <ul className="flex flex-col gap-2 text-xs">
                {announcements.map((a) => (
                  <li
                    key={a._id}
                    className="rounded-[16px] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3"
                  >
                    <p className="font-bold">{a.title}</p>
                    <p className="mt-0.5 text-[var(--cd-text-muted)]">{a.body}</p>
                    <p className="mt-1 text-[10px] text-[var(--cd-text-muted)]">
                      {String(a.created_at).slice(0, 16).replace('T', ' ')}
                    </p>
                  </li>
                ))}
                {announcements.length === 0 ? (
                  <li className="text-[var(--cd-text-muted)]">No announcements published yet.</li>
                ) : null}
              </ul>
            </SurfaceCard>
          </div>
        </div>
      )}
    </MasterShell>
  );
}
