'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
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
import { Avatar, IconButton, ModalDialog } from '@counterdesk/ui';
import { useAuth } from '../../lib/auth-context';
import { formatCount } from '../../lib/format';
import { getHomeRouteForRole, getWorkspaceLinks } from '../../lib/role-routing';
import { getTenantWorkspaceConfig } from '../workspaces/workspace-nav';

interface ShellMeta {
  active: boolean;
  title: string;
  primaryAction?: React.ReactNode;
}

const ShellContext = createContext<React.Dispatch<React.SetStateAction<ShellMeta>> | null>(null);

const SHELL_EXCLUDED_PREFIXES = ['/login', '/signin', '/setup', '/tenants', '/impersonate', '/offline', '/dev'];

export function TenantShellProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [meta, setMeta] = useState<ShellMeta>({ active: false, title: 'Counter Desk' });
  const isExcluded = SHELL_EXCLUDED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );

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
  const { loading, me, theme, setTheme, logout, exitImpersonation, switchTenant } = useAuth();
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
    if (!loading && !me) {
      router.replace('/login');
    }
  }, [loading, me, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
        Loading workspace...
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
  const mobileAvatarHref = mobileNavItems[4]?.href ?? links.profile;

  const railWidthClass = railCollapsed
    ? 'sm:w-[76px]'
    : 'sm:w-[76px] lg:w-64 min-[1440px]:w-[272px]';
  const labelVisClass = railCollapsed ? 'sr-only' : 'sr-only lg:not-sr-only';

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Tablet Slim Rail (640px-1023px) & Laptop/PC Collapsible Sidebar (>= 1024px) */}
      <aside
        className={`hidden shrink-0 flex-col justify-between border-r border-[var(--cd-rail-border)] bg-[var(--cd-rail-bg)] bg-[radial-gradient(circle_at_top_left,rgba(14,122,88,0.28),transparent_55%)] p-3 text-[var(--cd-rail-fg)] transition-[width] duration-200 sm:sticky sm:top-0 sm:flex sm:h-[100dvh] lg:p-4 ${railWidthClass}`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--cd-rail-border)] pb-3">
            <div className={`min-w-0 ${railCollapsed ? 'mx-auto' : 'mx-auto lg:mx-0'}`}>
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[var(--cd-accent)] font-[family-name:var(--cd-font-display)] text-sm font-bold text-white"
                >
                  {(tenant?.name ?? 'CD').slice(0, 2).toUpperCase()}
                </span>
                <div className={`min-w-0 ${labelVisClass}`}>
                  <p className="truncate font-[family-name:var(--cd-font-display)] text-sm font-semibold text-[var(--cd-rail-fg)]">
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
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)] lg:inline-flex"
            >
              {railCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex flex-1 flex-col gap-1 overflow-y-auto pr-0.5"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const linkClass = `flex min-h-[48px] items-center justify-center gap-3 rounded-full px-3 text-sm font-medium transition-all ${
                railCollapsed ? '' : 'lg:justify-start lg:px-4'
              } ${
                active
                  ? 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)] shadow-[0_6px_18px_rgba(14,122,88,0.38)]'
                  : 'text-[var(--cd-rail-muted)] hover:bg-white/10 hover:text-[var(--cd-rail-fg)]'
              }`;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  className={linkClass}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className={`truncate ${labelVisClass}`}>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {me.memberships.length > 1 ? (
            <div className={`mt-4 border-t border-[var(--cd-rail-border)] pt-3 ${labelVisClass}`}>
              <label
                htmlFor="workspace-switcher"
                className="mb-1 block text-xs text-[var(--cd-rail-muted)]"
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
                className="min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-white/15 bg-white/5 px-3 text-xs text-[var(--cd-rail-fg)]"
              >
                {me.memberships.map((m) => (
                  <option key={m.tenant_id} value={m.tenant_id} className="text-black">
                    {m.tenant_name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-1 border-t border-[var(--cd-rail-border)] pt-3">
          <div
            className={`mb-1 flex items-center gap-2.5 px-2 py-1 ${labelVisClass}`}
          >
            <Avatar name={me.user.name} />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--cd-rail-fg)]">
                {me.user.name}
              </p>
              <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">
                {workspaceConfig.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-full px-3 text-xs text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)] ${
              railCollapsed ? '' : 'lg:justify-start lg:px-4'
            }`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            <span className={labelVisClass}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            title="Sign out"
            onClick={() => void logout().then(() => router.replace('/login'))}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-full px-3 text-xs text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)] ${
              railCollapsed ? '' : 'lg:justify-start lg:px-4'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={labelVisClass}>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-28 sm:pb-0">
        {/* Status Banners */}
        {me.session.is_read_only ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-2 text-xs font-medium text-[var(--cd-status-amber-fg)]">
            <span>
              Support impersonation session active (read-only{impRemaining ? ` · ${impRemaining} left` : ''}). Writes are disabled.
            </span>
            <button
              type="button"
              onClick={() => {
                exitImpersonation();
                router.replace('/login');
              }}
              className="rounded border border-[var(--cd-status-amber-fg)] px-2.5 py-1 text-xs font-semibold"
            >
              Exit impersonation
            </button>
          </div>
        ) : null}

        {tenant?.status === 'suspended' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-2.5 text-xs font-medium text-[var(--cd-status-red-fg)]">
            <span>
              Workspace suspended — read-only mode. Owner can export data or reactivate billing.
            </span>
            {canTenant(role, 'billing.manage') ? (
              <Link href={links.billing} className="underline">
                Go to Billing
              </Link>
            ) : null}
          </div>
        ) : null}

        {tenant?.status === 'past_due' ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-2 text-xs font-medium text-[var(--cd-status-amber-fg)]">
            <span>Payment failed — retrying. Update payment method to avoid suspension.</span>
            {canTenant(role, 'billing.manage') ? (
              <Link href={links.billing} className="underline">
                Billing
              </Link>
            ) : null}
          </div>
        ) : null}

        {tenant?.status === 'trial' && trialDaysLeft !== null ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] bg-[var(--cd-status-blue-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-blue-fg)]">
            <span>
              Growth trial: {formatCount(trialDaysLeft, 'day', 'days')} left
            </span>
            {canTenant(role, 'billing.view') ? (
              <Link href={links.billing} className="font-medium underline">
                Choose plan
              </Link>
            ) : null}
          </div>
        ) : null}

        {limitWarnings.length > 0 && canTenant(role, 'reports.view') ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] bg-[var(--cd-status-amber-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-amber-fg)]">
            <span>Approaching plan limits: {limitWarnings.join(', ')}</span>
            {canTenant(role, 'billing.view') ? (
              <Link href={links.billing} className="font-medium underline">
                Upgrade
              </Link>
            ) : null}
          </div>
        ) : null}

        {!online ? (
          <div className="border-b border-[var(--cd-border)] bg-[var(--cd-status-grey-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-grey-fg)]">
            Offline — reconnect to load or save workspace records.
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-6 min-[1600px]:max-w-[1560px]">
          <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-2 sm:hidden">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]">
                  <Sparkles className="h-3 w-3 text-[var(--cd-highlight)]" aria-hidden="true" />
                  {tenant?.name ?? 'Counter Desk'}
                </span>
              </div>
              <h1 className="truncate font-[family-name:var(--cd-font-display)] text-2xl font-bold tracking-tight text-[var(--cd-text)] sm:text-[30px]">
                {title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={links.cards}
                className="hidden items-center gap-2 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-3.5 py-2 text-xs font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 sm:inline-flex"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--cd-highlight)] font-mono text-[10px] font-bold text-[var(--cd-highlight-fg)]">
                  {usage.open_cards}
                </span>
                <span>Open cards</span>
              </Link>
              {primaryAction}
              <IconButton
                label="Toggle theme"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="sm:hidden"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </IconButton>
              <Link
                href={mobileAvatarHref}
                aria-label="Account and settings"
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full shadow-[var(--cd-shadow-card)] sm:hidden"
              >
                <Avatar name={me.user.name} />
              </Link>
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile Floating Pill Bottom Dock (< 640px) with Center Coral Quick-Create (202822.png) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-[28px] border border-white/10 bg-[var(--cd-rail-bg)] px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-[var(--cd-rail-fg)] shadow-[var(--cd-shadow-float)] sm:hidden"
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
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
            >
              <span
                className={`inline-flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                  active
                    ? 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                    : 'text-[var(--cd-rail-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className={active ? 'text-[var(--cd-rail-fg)]' : 'text-[var(--cd-rail-muted)]'}>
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
            className="mx-1 inline-flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[16px] bg-[var(--cd-highlight)] text-[var(--cd-highlight-fg)] shadow-[0_8px_20px_rgba(255,139,86,0.45)] transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="h-5 w-5 stroke-[2.5]" />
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
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
            >
              <span
                className={`inline-flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                  active
                    ? 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                    : 'text-[var(--cd-rail-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className={active ? 'text-[var(--cd-rail-fg)]' : 'text-[var(--cd-rail-muted)]'}>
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
              className="flex min-h-[52px] items-center justify-between rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] px-4 text-sm font-semibold text-[var(--cd-text)] transition-colors hover:border-[var(--cd-accent)]"
            >
              <span className="flex items-center gap-3">
                <Calendar className="h-5 w-5 text-[var(--cd-accent-text)]" />
                New Appointment
              </span>
              <Plus className="h-4 w-4 text-[var(--cd-accent-text)]" />
            </Link>
          ) : null}
          {canCreateCard ? (
            <Link
              href={`${links.cards}?new=1`}
              onClick={() => setQuickCreateOpen(false)}
              className="flex min-h-[52px] items-center justify-between rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-warm)] px-4 text-sm font-semibold text-[var(--cd-text)] transition-colors hover:border-[var(--cd-accent)]"
            >
              <span className="flex items-center gap-3">
                <CreditCard className="h-5 w-5 text-[var(--cd-accent-text)]" />
                New {me.preset?.card_label ?? 'Service Card'}
              </span>
              <Plus className="h-4 w-4 text-[var(--cd-accent-text)]" />
            </Link>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  );
}
