'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Calendar,
  CreditCard,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { Avatar, DockNav, ForbiddenState, IconButton, ModalDialog, PillButton, SurfaceCard } from '@counterdesk/ui';
import { useAuth } from '../../lib/auth-context';
import { formatCount } from '../../lib/format';
import {
  buildLoginRedirectUrl,
  canAccessTenantRoute,
  getHomeRouteForRole,
  getWorkspaceLinks,
} from '../../lib/role-routing';
import { getTenantWorkspaceConfig } from '../workspaces/workspace-nav';

interface ShellMeta {
  active: boolean;
  title: string;
  primaryAction?: React.ReactNode;
}

const ShellContext = createContext<React.Dispatch<React.SetStateAction<ShellMeta>> | null>(null);

const SHELL_EXCLUDED_PREFIXES = [
  '/login',
  '/signin',
  '/setup',
  '/tenants',
  '/impersonate',
  '/offline',
  '/dev',
];

export function TenantShellProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, wakingUp, bootError, retryBootstrap, me } = useAuth();
  const [meta, setMeta] = useState<ShellMeta>({ active: false, title: 'Counter Desk' });
  const isExcluded =
    pathname === '/' ||
    SHELL_EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (!isExcluded && !loading && !me && !bootError) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildLoginRedirectUrl(`${pathname}${search}`));
    }
  }, [isExcluded, loading, me, bootError, pathname, router]);

  if (!isExcluded) {
    if (bootError) {
      return (
        <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6">
          <SurfaceCard className="w-full max-w-md space-y-4 p-6 text-center">
            <p className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
              Unable to restore your session
            </p>
            <p className="text-sm text-[var(--cd-text-muted)]">{bootError}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <PillButton variant="orange" onClick={retryBootstrap}>
                Retry
              </PillButton>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--cd-border)] px-4 text-xs font-semibold text-[var(--cd-text)]"
              >
                Sign in
              </Link>
            </div>
          </SurfaceCard>
        </main>
      );
    }

    if (loading || !me) {
      return (
        <div
          role="status"
          className="flex min-h-[100dvh] flex-col items-center justify-center gap-2 bg-[var(--cd-bg)] p-6 text-center text-sm font-medium text-[var(--cd-text-muted)]"
        >
          <span>{wakingUp ? 'Waking up the server, please wait...' : 'Loading workspace...'}</span>
          {wakingUp ? (
            <span className="text-xs opacity-80">
              First request after inactivity can take up to 60 seconds.
            </span>
          ) : null}
        </div>
      );
    }
  }

  if (isExcluded || !meta.active) {
    return <ShellContext.Provider value={setMeta}>{children}</ShellContext.Provider>;
  }

  return (
    <ShellContext.Provider value={setMeta}>
      <AppShellFrame title={meta.title} primaryAction={meta.primaryAction}>
        {children}
      </AppShellFrame>
    </ShellContext.Provider>
  );
}

export function AppShell({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const setMeta = useContext(ShellContext);
  useEffect(() => {
    if (!setMeta) {
      return;
    }
    setMeta({ active: true, title, primaryAction });
  }, [setMeta, title, primaryAction]);

  if (setMeta) {
    return <>{children}</>;
  }

  return (
    <AppShellFrame title={title} primaryAction={primaryAction}>
      {children}
    </AppShellFrame>
  );
}

function AppShellFrame({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, wakingUp, bootError, retryBootstrap, me, theme, setTheme, logout, exitImpersonation, switchTenant } = useAuth();
  const [online, setOnline] = useState(true);
  const [impRemaining, setImpRemaining] = useState<string | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !me?.session.is_read_only) {
      setImpRemaining(null);
      return;
    }
    const updateRemaining = () => {
      const expIso = window.sessionStorage.getItem('counterdesk_impersonation_expires');
      if (!expIso) {
        setImpRemaining('30m');
        return;
      }
      const diffMs = Math.max(0, new Date(expIso).getTime() - Date.now());
      const mins = Math.floor(diffMs / 60000);
      const secs = Math.floor((diffMs % 60000) / 1000);
      setImpRemaining(`${mins}m ${String(secs).padStart(2, '0')}s`);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [me?.session.is_read_only]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!loading && !me && !bootError) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildLoginRedirectUrl(`${pathname}${search}`));
    }
  }, [loading, me, bootError, pathname, router]);

  if (bootError) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6">
        <SurfaceCard className="w-full max-w-md space-y-4 p-6 text-center">
          <p className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
            Unable to restore your session
          </p>
          <p className="text-sm text-[var(--cd-text-muted)]">{bootError}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <PillButton variant="orange" onClick={retryBootstrap}>
              Retry
            </PillButton>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--cd-border)] px-4 text-xs font-semibold text-[var(--cd-text)]"
            >
              Sign in
            </Link>
          </div>
        </SurfaceCard>
      </main>
    );
  }

  if (loading || !me) {
    return (
      <div
        role="status"
        className="flex min-h-[100dvh] flex-col items-center justify-center gap-2 bg-[var(--cd-bg)] p-6 text-center text-sm font-medium text-[var(--cd-text-muted)]"
      >
        <span>{wakingUp ? 'Waking up the server, please wait...' : 'Loading workspace...'}</span>
        {wakingUp ? (
          <span className="text-xs opacity-80">
            First request after inactivity can take up to 60 seconds.
          </span>
        ) : null}
      </div>
    );
  }

  const role = me.role;
  const tenant = me.active_tenant;
  const limits = me.plan?.limits;
  const usage = me.usage;

  const limitWarnings: string[] = [];
  if (limits?.max_users && usage.users / limits.max_users >= 0.8) {
    limitWarnings.push(`Team ${usage.users}/${limits.max_users}`);
  }
  if (
    limits?.max_appointments_per_month &&
    usage.appointments_this_month / limits.max_appointments_per_month >= 0.8
  ) {
    limitWarnings.push(
      `Monthly appointments ${usage.appointments_this_month}/${limits.max_appointments_per_month}`,
    );
  }
  if (limits?.max_open_cards && usage.open_cards / limits.max_open_cards >= 0.8) {
    limitWarnings.push(`Open cards ${usage.open_cards}/${limits.max_open_cards}`);
  }

  const workspaceConfig = getTenantWorkspaceConfig(
    role,
    me.preset?.label,
    me.preset?.practitioner_label,
  );
  const links = getWorkspaceLinks(role);
  const navItems = workspaceConfig.desktopNav;
  const mobileNavItems = workspaceConfig.mobileNav;

  const trialDaysLeft = tenant?.trial_ends_at
    ? Math.max(
        0,
        Math.ceil((new Date(tenant.trial_ends_at).getTime() - Date.now()) / (86400 * 1000)),
      )
    : null;

  const canCreateAppt = canTenant(role, 'appointments.create') && !me.session.is_read_only;
  const canCreateCard =
    canTenant(role, 'cards.create') && canTenant(role, 'customers.view') && !me.session.is_read_only;
  const canQuickCreate = canCreateAppt || canCreateCard;

  const leftMobileNav = mobileNavItems.slice(0, 2);
  const rightMobileNav = canQuickCreate ? mobileNavItems.slice(2, 4) : mobileNavItems.slice(2, 5);
  const mobileAvatarHref =
    canTenant(role, 'settings.view') || canTenant(role, 'team.view')
      ? (mobileNavItems[4]?.href ?? links.settings)
      : links.today;
  const routeAllowed = canAccessTenantRoute(role, pathname);
  const labelVisClass = railCollapsed ? 'sr-only' : 'sr-only lg:not-sr-only';

  const dockItems = navItems.map((item) => {
    const Icon = item.icon;
    const active = item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
    return {
      key: item.href,
      label: item.label,
      icon: <Icon className="h-4 w-4" aria-hidden="true" />,
      active,
      renderLink: (cls: string, content: React.ReactNode) => (
        <Link href={item.href} title={item.label} className={cls}>
          {content}
        </Link>
      ),
    };
  });

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop / Tablet Floating Charcoal Dock (Ref 1 & 2) */}
      <div className="hidden shrink-0 p-3 pr-0 sm:sticky sm:top-0 sm:flex sm:h-[100dvh] lg:p-4 lg:pr-0">
        <DockNav
          items={dockItems}
          collapsed={railCollapsed}
          ariaLabel="Primary navigation"
          header={
            <div className="flex items-center justify-between gap-2">
              <div className={`min-w-0 ${railCollapsed ? 'mx-auto' : 'mx-auto lg:mx-0'}`}>
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[#f7f7f7] p-1.5 shadow-xs"
                  >
                    <Image
                      src="/counterdesk-mark.png"
                      alt=""
                      width={32}
                      height={32}
                      unoptimized
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <div className={`min-w-0 ${labelVisClass}`}>
                    <p className="truncate font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
                      {tenant?.name ?? 'Counter Desk'}
                    </p>
                    <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">
                      {workspaceConfig.badge}
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={() => setRailCollapsed((v) => !v)}
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] lg:inline-flex"
              >
                {railCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            </div>
          }
          footer={
            <div className="flex flex-col gap-1.5">
              {me.memberships.length > 1 ? (
                <div className={`mb-2 ${labelVisClass}`}>
                  <label
                    htmlFor="workspace-switcher"
                    className="mb-1 block text-[11px] font-medium text-[var(--cd-rail-muted)]"
                  >
                    Workspace
                  </label>
                  <select
                    id="workspace-switcher"
                    value={tenant?.id ?? ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const targetRole =
                        me.memberships.find((m) => m.tenant_id === nextId)?.role ?? role;
                      void switchTenant(nextId).then(() =>
                        router.replace(getHomeRouteForRole(targetRole)),
                      );
                    }}
                    className="min-h-[44px] w-full rounded-[16px] border border-white/15 bg-white/8 px-3 text-xs text-white"
                  >
                    {me.memberships.map((m) => (
                      <option key={m.tenant_id} value={m.tenant_id} className="text-black">
                        {m.tenant_name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className={`mb-1 flex items-center gap-2.5 px-1.5 py-1 ${labelVisClass}`}>
                <Avatar name={me.user.name} size="sm" tone="peach" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{me.user.name}</p>
                  <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">
                    {workspaceConfig.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className={`flex min-h-[46px] items-center gap-2.5 rounded-full px-3 text-xs font-medium text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                  railCollapsed ? 'justify-center' : 'justify-center lg:justify-start'
                }`}
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 shrink-0" />
                ) : (
                  <Moon className="h-4 w-4 shrink-0" />
                )}
                <span className={labelVisClass}>
                  {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                </span>
              </button>

              <button
                type="button"
                title="Sign out"
                onClick={() => void logout().then(() => router.replace('/login'))}
                className={`flex min-h-[46px] items-center gap-2.5 rounded-full px-3 text-xs font-medium text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                  railCollapsed ? 'justify-center' : 'justify-center lg:justify-start'
                }`}
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className={labelVisClass}>Sign out</span>
              </button>
            </div>
          }
        />
      </div>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-28 sm:pb-6">
        {/* Floating Pill Status Notifications */}
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-2 px-4 pt-3 sm:px-7">
          {me.session.is_read_only ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-status-amber-fg)]/30 bg-[var(--cd-status-amber-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--cd-status-amber-fg)] shadow-[var(--cd-shadow-card)]">
              <span>
                Support impersonation session active (read-only
                {impRemaining ? ` · ${impRemaining} left` : ''}). Writes are disabled.
              </span>
              <button
                type="button"
                onClick={() => {
                  exitImpersonation();
                  router.replace('/login');
                }}
                className="rounded-full border border-[var(--cd-status-amber-fg)] px-3 py-1 text-xs font-bold"
              >
                Exit impersonation
              </button>
            </div>
          ) : null}

          {tenant?.status === 'suspended' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-status-red-fg)]/30 bg-[var(--cd-status-red-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--cd-status-red-fg)] shadow-[var(--cd-shadow-card)]">
              <span>
                Workspace suspended — read-only mode. Contact support to reactivate.
              </span>
            </div>
          ) : null}

          {tenant?.status === 'past_due' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-status-amber-fg)]/30 bg-[var(--cd-status-amber-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--cd-status-amber-fg)] shadow-[var(--cd-shadow-card)]">
              <span>Payment past due — contact platform support to update your subscription.</span>
            </div>
          ) : null}

          {(tenant?.status === 'trial' && trialDaysLeft !== null) ||
          (limitWarnings.length > 0 && canTenant(role, 'settings.view')) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)]/95 px-4 py-2.5 text-xs shadow-[var(--cd-shadow-card)]">
              <div className="flex flex-wrap items-center gap-2">
                {tenant?.status === 'trial' && trialDaysLeft !== null ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-surface-sage)] px-3 py-1 font-semibold text-[#06301D] dark:text-[#8ee4a1]">
                    ✦ Trial · {formatCount(trialDaysLeft, 'day', 'days')} left
                  </span>
                ) : null}
                {limitWarnings.length > 0 && canTenant(role, 'settings.view') ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-status-amber-bg)] px-3 py-1 font-semibold text-[var(--cd-status-amber-fg)]">
                    Approaching limits: {limitWarnings.join(', ')}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {!online ? (
            <div className="rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-status-grey-bg)] px-4 py-2.5 text-xs font-medium text-[var(--cd-status-grey-fg)] shadow-[var(--cd-shadow-card)]">
              Offline — reconnect to load or save workspace records.
            </div>
          ) : null}
        </div>

        <main className="cd-animate-in mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-7 sm:py-6">
          <header className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-surface)] px-3 py-1 text-[11px] font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]">
                    <Sparkles className="h-3 w-3 text-[var(--cd-orange)]" aria-hidden="true" />
                    {tenant?.name ?? 'Counter Desk'}
                  </span>
                  <span className="hidden items-center gap-1 rounded-full bg-[var(--cd-surface-peach)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--cd-orange-text)] sm:inline-flex">
                    {workspaceConfig.subtitle}
                  </span>
                </div>
                <h1 className="truncate font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tracking-tight text-[var(--cd-text)] sm:text-4xl">
                  {title}
                </h1>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:hidden">
                <IconButton
                  label="Toggle theme"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </IconButton>
                <Link
                  href={mobileAvatarHref}
                  aria-label="Account and settings"
                  className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full shadow-[var(--cd-shadow-card)]"
                >
                  <Avatar name={me.user.name} tone="peach" />
                </Link>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
              <Link
                href={links.cards}
                className="hidden items-center gap-2 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 lg:inline-flex"
              >
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--cd-orange)] px-1.5 font-mono text-[11px] font-bold text-[#1D1F1E]">
                  {usage.open_cards}
                </span>
                <span>Open cards</span>
              </Link>
              {primaryAction}
            </div>
          </header>

          {routeAllowed ? (
            children
          ) : (
            <ForbiddenState
              message="Your current role does not have permission to view this page."
              action={
                <Link
                  href={getHomeRouteForRole(role)}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-semibold text-white"
                >
                  Go to Today
                </Link>
              }
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Charcoal Dock (< 640px) — Active Item = Orange Rounded Square (Ref 1/2) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-[30px] border border-white/12 bg-[var(--cd-rail-bg)] px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-[var(--cd-rail-fg)] shadow-[var(--cd-shadow-float)] sm:hidden"
      >
        {leftMobileNav.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] rounded-2xl"
            >
              <span
                className={`inline-flex h-9 w-11 items-center justify-center rounded-[14px] transition-all ${
                  active
                    ? 'bg-[var(--cd-orange)] text-[#1D1F1E] shadow-[0_6px_14px_rgba(255,106,43,0.45)]'
                    : 'text-[var(--cd-rail-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={active ? 'text-white' : 'text-[var(--cd-rail-muted)]'}>
                {item.label}
              </span>
            </Link>
          );
        })}

        {canQuickCreate ? (
          <button
            type="button"
            aria-label="Quick create"
            onClick={() => setQuickCreateOpen(true)}
            className="mx-1 inline-flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[18px] bg-[var(--cd-mint)] text-[#06301D] shadow-[0_10px_22px_rgba(183,232,192,0.35)] transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <Plus className="h-5 w-5 stroke-[2.6]" aria-hidden="true" />
          </button>
        ) : null}

        {rightMobileNav.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] rounded-2xl"
            >
              <span
                className={`inline-flex h-9 w-11 items-center justify-center rounded-[14px] transition-all ${
                  active
                    ? 'bg-[var(--cd-orange)] text-[#1D1F1E] shadow-[0_6px_14px_rgba(255,106,43,0.45)]'
                    : 'text-[var(--cd-rail-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={active ? 'text-white' : 'text-[var(--cd-rail-muted)]'}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      <ModalDialog
        open={quickCreateOpen}
        title="Quick create"
        onClose={() => setQuickCreateOpen(false)}
      >
        <div className="flex flex-col gap-3">
          {canCreateAppt ? (
            <Link
              href={`${links.appointments}?new=1`}
              onClick={() => setQuickCreateOpen(false)}
              className="flex min-h-[56px] items-center justify-between rounded-[22px] bg-[var(--cd-surface-tinted)] px-5 text-sm font-bold text-[var(--cd-text)] transition-transform hover:-translate-y-0.5"
            >
              <span className="flex items-center gap-3">
                <Calendar className="h-5 w-5 text-[var(--cd-accent-text)]" />
                New Appointment
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-forest)] shadow-xs">
                <Plus className="h-4 w-4" />
              </span>
            </Link>
          ) : null}
          {canCreateCard ? (
            <Link
              href={`${links.cards}?new=1`}
              onClick={() => setQuickCreateOpen(false)}
              className="flex min-h-[56px] items-center justify-between rounded-[22px] bg-[var(--cd-surface-peach)] px-5 text-sm font-bold text-[var(--cd-text)] transition-transform hover:-translate-y-0.5"
            >
              <span className="flex items-center gap-3">
                <CreditCard className="h-5 w-5 text-[var(--cd-orange-text)]" />
                New {me.preset?.card_label ?? 'Service Card'}
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-orange-text)] shadow-xs">
                <Plus className="h-4 w-4" />
              </span>
            </Link>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  );
}
