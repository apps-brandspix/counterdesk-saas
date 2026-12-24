'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, RotateCcw, Smartphone } from 'lucide-react';
import {
  DEFAULT_THEME_PRESET,
  isValidThemePreset,
  type ThemePresetKey,
} from '@counterdesk/ui-tokens';
import { TEMPLATE_PLACEHOLDERS } from '@counterdesk/contracts/domain';
import { AppearanceSettingsCard, BrandsPixAttribution } from '@counterdesk/ui';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import { useInstall } from '../../components/install-provider';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  ForbiddenState,
  Input,
  LoadingRows,
  Select,
  SurfaceCard,
  TiltedLabelTag,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import i18n from '../../lib/i18n';

interface TemplateItem {
  key: 'confirm' | 'reminder' | 'status' | 'thanks';
  body: string;
  is_custom: boolean;
}

interface PresetOption {
  key: string;
  label: string;
}

export default function ShopPage() {
  const {
    me,
    authedFetch,
    refreshMe,
    theme,
    setTheme,
    accentTheme,
    previewAccentTheme,
  } = useAuth();
  const [name, setName] = useState('');
  const [presetKey, setPresetKey] = useState('repair');
  const [cardPrefix, setCardPrefix] = useState('RC');
  const [countryCode, setCountryCode] = useState('91');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [whatsappApp, setWhatsappApp] = useState<'whatsapp' | 'whatsapp_business'>('whatsapp');
  const [hideClinicNotes, setHideClinicNotes] = useState(false);
  const [themeKey, setThemeKey] = useState<ThemePresetKey>(accentTheme ?? DEFAULT_THEME_PRESET);
  const [version, setVersion] = useState(1);

  const [presets, setPresets] = useState<PresetOption[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [activeTplKey, setActiveTplKey] = useState<'confirm' | 'reminder' | 'status' | 'thanks'>('confirm');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearSampleOpen, setClearSampleOpen] = useState(false);
  const [clearingSample, setClearingSample] = useState(false);

  const { canInstall, isIosSafari, promptInstall } = useInstall();

  const loadShop = useCallback(async () => {
    if (!me) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (canTenant(me.role, 'settings.view')) {
        const [tenantRes, presetsRes] = await Promise.all([
          authedFetch<{
            name: string;
            business_type_key: string;
            card_prefix: string;
            country_code: string;
            theme_key?: string;
            version: number;
            settings: {
              phone?: string;
              address?: string;
              whatsapp_app?: 'whatsapp' | 'whatsapp_business';
              hide_clinic_notes?: boolean;
              theme_key?: string;
            };
          }>('/api/v1/tenant'),
          authedFetch<{ items: PresetOption[] }>('/api/v1/presets'),
        ]);
        setName(tenantRes.name);
        setPresetKey(tenantRes.business_type_key);
        setCardPrefix(tenantRes.card_prefix);
        setCountryCode(tenantRes.country_code);
        setPhone(tenantRes.settings?.phone ?? '');
        setAddress(tenantRes.settings?.address ?? '');
        setWhatsappApp(tenantRes.settings?.whatsapp_app ?? 'whatsapp');
        setHideClinicNotes(tenantRes.settings?.hide_clinic_notes === true);
        const rawTheme = tenantRes.theme_key ?? tenantRes.settings?.theme_key;
        const resolvedTheme = isValidThemePreset(rawTheme) ? rawTheme : DEFAULT_THEME_PRESET;
        setThemeKey(resolvedTheme);
        previewAccentTheme?.(resolvedTheme, { persist: true });
        setVersion(tenantRes.version);
        setPresets(presetsRes.items);
      }

      if (canTenant(me.role, 'templates.view')) {
        const tplRes = await authedFetch<{ items: TemplateItem[] }>('/api/v1/templates');
        setTemplates(tplRes.items);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch('/api/v1/tenant', {
        method: 'PATCH',
        ifMatch: version,
        body: {
          name,
          business_type_key: presetKey,
          card_prefix: cardPrefix,
          country_code: countryCode,
          theme_key: themeKey,
          settings: {
            phone,
            address,
            whatsapp_app: whatsappApp,
            hide_clinic_notes: hideClinicNotes,
            theme_key: themeKey,
          },
        },
      });
      previewAccentTheme?.(themeKey, { persist: true });
      await refreshMe();
      await loadShop();
      setMessage('Shop settings saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async (key: TemplateItem['key'], body: string) => {
    setError(null);
    try {
      await authedFetch(`/api/v1/templates/${key}`, {
        method: 'PUT',
        body: { body },
      });
      setMessage(`Template "${key}" updated.`);
      await loadShop();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update template');
    }
  };

  const handleResetTemplate = async (key: TemplateItem['key']) => {
    try {
      await authedFetch(`/api/v1/templates/${key}`, { method: 'DELETE' });
      setMessage(`Template "${key}" reset to default.`);
      await loadShop();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reset template');
    }
  };

  const handleExport = async () => {
    try {
      const data = await authedFetch<unknown>('/api/v1/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `servicecard-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  if (!me) {
    return null;
  }

  const role = me.role;

  if (!canTenant(role, 'settings.view')) {
    return (
      <AppShell title="Shop & workspace">
        <ForbiddenState
          message="Business settings are only available to the Shop Owner."
          action={
            <Link
              href="/today"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-semibold text-white"
            >
              Go to Today
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Shop & workspace">
      {message ? (
        <div className="mb-4 rounded-lg border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-2.5 text-sm text-[var(--cd-status-green-fg)]">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadShop()} />
        </div>
      ) : null}

      <SurfaceCard tone="dark" className="mb-6 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="mint">Workspace Configuration</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
            {name || me.active_tenant?.name || 'Your shop'}{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-soft)]">
              settings
            </span>
          </h2>
          <p className="mt-1 text-xs text-white/75">
            Business preset, card numbering prefix, WhatsApp templates, and data export.
          </p>
        </div>
        <span className="rounded-full bg-[var(--cd-accent-soft)] px-4 py-1.5 font-mono text-xs font-extrabold text-[var(--cd-accent-soft-fg)]">
          Prefix: {cardPrefix}-1001
        </span>
      </SurfaceCard>

      {loading ? (
        <LoadingRows count={3} />
      ) : (
        <div className="flex flex-col gap-5">
          {canTenant(role, 'settings.view') ? (
            <AppearanceSettingsCard
              themeMode={theme}
              onThemeModeChange={setTheme}
              selectedAccent={themeKey}
              canEditAccent={canTenant(role, 'settings.edit')}
              onSelectAccent={(nextPreset) => {
                setThemeKey(nextPreset);
                previewAccentTheme?.(nextPreset, { persist: false });
              }}
              footer={
                canTenant(role, 'settings.edit') ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cd-border)] pt-3">
                    <span className="text-xs text-[var(--cd-text-muted)]">
                      Previewing <strong>{themeKey.replace('_', ' ')}</strong> · click Save to
                      apply for everyone in this shop.
                    </span>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={saving}
                      onClick={() => void handleSaveShop({ preventDefault: () => undefined } as React.FormEvent)}
                    >
                      {saving ? 'Saving...' : 'Save theme & settings'}
                    </Button>
                  </div>
                ) : null
              }
            />
          ) : null}

          {canTenant(role, 'settings.view') ? (
            <SurfaceCard>
              <h2 className="mb-4 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Shop settings
              </h2>
              <form onSubmit={handleSaveShop} className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="shop-name"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Shop name
                  </label>
                  <Input
                    id="shop-name"
                    required
                    disabled={!canTenant(role, 'settings.edit')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="shop-business-type"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Business type
                  </label>
                  <Select
                    id="shop-business-type"
                    disabled={!canTenant(role, 'settings.edit')}
                    value={presetKey}
                    onChange={(e) => setPresetKey(e.target.value)}
                  >
                    {presets.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label
                    htmlFor="shop-card-prefix"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Card prefix
                  </label>
                  <Input
                    id="shop-card-prefix"
                    disabled={!canTenant(role, 'settings.edit')}
                    value={cardPrefix}
                    onChange={(e) => setCardPrefix(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="shop-phone"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Country code &amp; Shop phone
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="w-24 shrink-0">
                      <Input
                        aria-label="Country code"
                        disabled={!canTenant(role, 'settings.edit')}
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="font-mono text-center"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <Input
                        id="shop-phone"
                        aria-label="Shop phone"
                        disabled={!canTenant(role, 'settings.edit')}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="shop-address"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Address
                  </label>
                  <Input
                    id="shop-address"
                    disabled={!canTenant(role, 'settings.edit')}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
                {/* TODO(open-decision): F-01 WhatsApp app preference hidden on web until Joshua confirms Android intent vs hide */}
                {presetKey === 'clinic' ? (
                  <label className="flex items-center gap-2 self-end pb-2 text-xs text-[var(--cd-text)]">
                    <input
                      type="checkbox"
                      disabled={!canTenant(role, 'settings.edit')}
                      checked={hideClinicNotes}
                      onChange={(e) => setHideClinicNotes(e.target.checked)}
                      className="h-4 w-4 accent-[var(--cd-accent)]"
                    />
                    Hide issue/notes fields on clinic cards
                  </label>
                ) : null}
                {canTenant(role, 'settings.edit') ? (
                  <div className="sm:col-span-2">
                    <Button type="submit" variant="primary" withArrow disabled={saving}>
                      {saving ? 'Saving...' : 'Save settings'}
                    </Button>
                  </div>
                ) : null}
              </form>
            </SurfaceCard>
          ) : null}

          {canTenant(role, 'templates.view') ? (
            <SurfaceCard>
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                WhatsApp message templates
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--cd-text-muted)]">
                <span>Tap a placeholder to insert:</span>
                {TEMPLATE_PLACEHOLDERS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={!canTenant(role, 'templates.edit')}
                    onClick={() => {
                      const token = `{${p}}`;
                      setTemplates((prev) =>
                        prev.map((item, idx) =>
                          idx === 0 || item.key === activeTplKey
                            ? {
                                ...item,
                                body: item.body ? `${item.body} ${token}` : token,
                              }
                            : item,
                        ),
                      );
                    }}
                    className="min-h-[32px] rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-2.5 font-mono text-[11px] text-[var(--cd-text)] hover:border-[var(--cd-accent)]"
                  >
                    {`{${p}}`}
                  </button>
                ))}
              </div>
              <div className="mt-4 flex flex-col gap-4">
                {templates.map((tpl) => (
                  <div key={tpl.key} className="border-t border-[var(--cd-border)] pt-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold tracking-wide text-[var(--cd-text)]">
                        {i18n.t(`templates.${tpl.key}`, { defaultValue: tpl.key })}
                      </span>
                      {canTenant(role, 'templates.edit') && tpl.is_custom ? (
                        <button
                          type="button"
                          onClick={() => void handleResetTemplate(tpl.key)}
                          className="inline-flex items-center gap-1 text-xs text-[var(--cd-text-muted)] underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset to default
                        </button>
                      ) : null}
                    </div>
                    <textarea
                      aria-label={`${i18n.t(`templates.${tpl.key}`, { defaultValue: tpl.key })} WhatsApp template`}
                      rows={2}
                      disabled={!canTenant(role, 'templates.edit')}
                      value={tpl.body}
                      onFocus={() => setActiveTplKey(tpl.key)}
                      onChange={(e) =>
                        setTemplates((prev) =>
                          prev.map((p) => (p.key === tpl.key ? { ...p, body: e.target.value } : p)),
                        )
                      }
                      className="w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3 text-sm focus:border-[var(--cd-accent)] focus:outline-none"
                    />
                    {canTenant(role, 'templates.edit') ? (
                      <div className="mt-2">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => void handleSaveTemplate(tpl.key, tpl.body)}
                        >
                          Save {i18n.t(`templates.${tpl.key}`, { defaultValue: tpl.key })}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </SurfaceCard>
          ) : null}

          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">App &amp; data</h2>
              <p className="text-xs text-[var(--cd-text-muted)]">
                Install as an app, manage sample data, or export workspace records.
              </p>
              {isIosSafari ? (
                <p className="mt-1 text-xs text-[var(--cd-accent-text)]">
                  On iPhone/iPad: tap Share, then Add to Home Screen.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {canInstall ? (
                <Button
                  variant="secondary"
                  onClick={() => void promptInstall()}
                >
                  <Smartphone className="h-4 w-4" />
                  Install app
                </Button>
              ) : null}
              {canTenant(role, 'settings.edit') ? (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    setError(null);
                    setMessage(null);
                    try {
                      await authedFetch('/api/v1/shop/sample-data', { method: 'POST' });
                      setMessage('Sample data loaded.');
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Could not load sample data');
                    }
                  }}
                >
                  Load sample data
                </Button>
              ) : null}
              {canTenant(role, 'settings.edit') ? (
                <Button variant="secondary" onClick={() => setClearSampleOpen(true)}>
                  Remove sample data
                </Button>
              ) : null}
              {canTenant(role, 'data.export') ? (
                <Button variant="secondary" onClick={() => void handleExport()}>
                  <Download className="h-4 w-4" />
                  Export JSON
                </Button>
              ) : null}
            </div>
          </SurfaceCard>

          <BrandsPixAttribution variant="card" tone="auto" />
        </div>
      )}
      <ConfirmDialog
        open={clearSampleOpen}
        title="Clear sample data?"
        description="This permanently removes the seeded sample customers, appointments, and cards from this workspace."
        confirmLabel="Clear sample data"
        loading={clearingSample}
        onConfirm={async () => {
          setClearingSample(true);
          setError(null);
          setMessage(null);
          try {
            await authedFetch('/api/v1/shop/sample-data', { method: 'DELETE' });
            setMessage('Sample data removed.');
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Could not clear sample data');
          } finally {
            setClearingSample(false);
            setClearSampleOpen(false);
          }
        }}
        onClose={() => setClearSampleOpen(false)}
      />
    </AppShell>
  );
}
