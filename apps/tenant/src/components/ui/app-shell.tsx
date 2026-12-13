'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Moon, Sun } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { IconButton } from '@counterdesk/ui';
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

  const isLightRail = role === 'manager' || role === 'staff';
  const sidebarClass =
    role === 'owner'
      ? 'hidden w-64 shrink-0 flex-col justify-between bg-[var(--cd-sidebar-bg)] p-4 text-[var(--cd-sidebar-fg)] min-[900px]:flex'
      : role === 'manager'
        ? 'hidden w-60 shrink-0 flex-col justify-between border-r border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-[var(--cd-text)] min-[900px]:flex'
        : role === 'staff'
          ? 'hidden w-56 shrink-0 flex-col justify-between border-r border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5 text-[var(--cd-text)] min-[900px]:flex'
          : 'hidden w-56 shrink-0 flex-col justify-between bg-[#10241C] p-3.5 text-[#ECFDF5] min-[900px]:flex';

  const headerBorderClass = isLightRail ? 'border-[var(--cd-border)]' : 'border-white/10';
  const mutedTextClass = isLightRail ? 'text-[var(--cd-text-muted)]' : 'text-[var(--cd-sidebar-muted)]';
  const titleTextClass = isLightRail ? 'text-[var(--cd-text)]' : 'text-[var(--cd-sidebar-fg)]';

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop Left Sidebar (>= 900px) */}
      <aside className={sidebarClass}>
        <div>
          <div className={`mb-5 border-b pb-3 ${headerBorderClass}`}>
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedTextClass}`}>
              {workspaceConfig.badge}
            </p>
            <p className={`mt-0.5 truncate font-[family-name:var(--cd-font-display)] text-sm font-semibold ${titleTextClass}`}>
              {tenant?.name ?? 'Counter Desk'}
            </p>
            <p className={`mt-0.5 text-xs ${mutedTextClass}`}>
              {me.user.name} · {workspaceConfig.subtitle}
            </p>
          </div>

          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const linkClass =
                role === 'owner'
                  ? `flex min-h-[48px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                        : 'text-[var(--cd-sidebar-muted)] hover:bg-white/10 hover:text-[var(--cd-sidebar-fg)]'
                    }`
                  : isLightRail
                    ? `flex min-h-[46px] items-center gap-3 rounded-[8px] px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--cd-accent-subtle)] font-semibold text-[var(--cd-accent-text)]'
                          : 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
                      }`
                    : `flex min-h-[46px] items-center gap-3 rounded-[8px] px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                          : 'text-[#B7D1C6] hover:bg-white/10 hover:text-white'
                      }`;

              return (
                <Link key={item.href} href={item.href} className={linkClass}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {me.memberships.length > 1 ? (
            <div className={`mt-5 border-t pt-4 ${headerBorderClass}`}>
              <label
                htmlFor="workspace-switcher"
                className={`mb-1 block text-xs ${mutedTextClass}`}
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
                className={`min-h-[48px] w-full rounded-[var(--cd-radius-md)] border px-3 text-xs ${
                  isLightRail
                    ? 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text)]'
                    : 'border-white/15 bg-white/5 text-[var(--cd-sidebar-fg)]'
                }`}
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

        <div className={`flex flex-col gap-1 border-t pt-3 ${headerBorderClass}`}>
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className={`flex min-h-[48px] items-center gap-2 rounded-[8px] px-3.5 text-xs ${
              isLightRail
                ? 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
                : 'text-[var(--cd-sidebar-muted)] hover:bg-white/10 hover:text-[var(--cd-sidebar-fg)]'
            }`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            onClick={() => void logout().then(() => router.replace('/login'))}
            className={`flex min-h-[48px] items-center gap-2 rounded-[8px] px-3.5 text-xs ${
              isLightRail
                ? 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
                : 'text-[var(--cd-sidebar-muted)] hover:bg-white/10 hover:text-[var(--cd-sidebar-fg)]'
            }`}
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 min-[900px]:pb-0">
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

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-5 sm:px-6">
          <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] pb-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--cd-text-muted)] min-[900px]:hidden">
                {tenant?.name}
              </p>
              <h1 className="truncate font-[family-name:var(--cd-font-display)] text-2xl font-bold tracking-tight text-[var(--cd-text)]">
                {title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {primaryAction}
              <IconButton
                label="Toggle theme"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="min-[900px]:hidden"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </IconButton>
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (< 900px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex bg-[var(--cd-sidebar-bg)] px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-[var(--cd-sidebar-fg)] shadow-lg min-[900px]:hidden"
      >
        {mobileNavItems.map((item) => {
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
                    : 'text-[var(--cd-sidebar-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className={active ? 'text-[var(--cd-sidebar-fg)]' : 'text-[var(--cd-sidebar-muted)]'}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
