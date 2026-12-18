'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { Avatar, DockNav, ForbiddenState, IconButton, PillButton, SurfaceCard } from '@counterdesk/ui';
import { useMasterAuth } from '../lib/master-auth-context';
import {
  buildMasterLoginRedirectUrl,
  canAccessMasterRoute,
  getMasterHomeRoute,
} from '../lib/master-routing';
import { getMasterWorkspaceConfig } from './workspaces/master-nav';

interface MasterShellMeta {
  active: boolean;
  title: string;
  primaryAction?: React.ReactNode;
}

const MasterShellContext = createContext<React.Dispatch<
  React.SetStateAction<MasterShellMeta>
> | null>(null);

export function MasterShellProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, wakingUp, bootError, retryBootstrap, me } = useMasterAuth();
  const [meta, setMeta] = useState<MasterShellMeta>({ active: false, title: 'Master Console' });
  const isExcluded = pathname === '/' || pathname === '/login';

  useEffect(() => {
    if (!isExcluded && !loading && !me && !bootError) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildMasterLoginRedirectUrl(`${pathname}${search}`));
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
              <PillButton variant="burgundy" onClick={retryBootstrap}>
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
          <span>{wakingUp ? 'Waking up the server, please wait...' : 'Loading Master Console...'}</span>
          {wakingUp ? (
            <span className="text-xs opacity-80">
              First request after inactivity can take up to 60 seconds.
            </span>
          ) : null}
        </div>
      );
    }
  }

  if (pathname === '/login' || !meta.active) {
    return <MasterShellContext.Provider value={setMeta}>{children}</MasterShellContext.Provider>;
  }
  return (
    <MasterShellContext.Provider value={setMeta}>
      <MasterShellFrame title={meta.title} primaryAction={meta.primaryAction}>
        {children}
      </MasterShellFrame>
    </MasterShellContext.Provider>
  );
}

export function MasterShell({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const setMeta = useContext(MasterShellContext);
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
    <MasterShellFrame title={title} primaryAction={primaryAction}>
      {children}
    </MasterShellFrame>
  );
}

function MasterShellFrame({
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
  const { loading, wakingUp, bootError, retryBootstrap, me, theme, setTheme, logout } = useMasterAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  useEffect(() => {
    if (!loading && !me && !bootError) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildMasterLoginRedirectUrl(`${pathname}${search}`));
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
            <PillButton variant="burgundy" onClick={retryBootstrap}>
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
        <span>{wakingUp ? 'Waking up the server, please wait...' : 'Loading Master Console...'}</span>
        {wakingUp ? (
          <span className="text-xs opacity-80">
            First request after inactivity can take up to 60 seconds.
          </span>
        ) : null}
      </div>
    );
  }

  const role = me.platform_user.role;
  const config = getMasterWorkspaceConfig(role);
  const roleLabel = config.roleLabel;
  const navItems = config.nav;
  const routeAllowed = canAccessMasterRoute(role, pathname);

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
        <Link
          href={item.href}
          title={item.label}
          onClick={() => setDrawerOpen(false)}
          className={cls}
        >
          {content}
        </Link>
      ),
    };
  });

  const renderDock = (forceExpanded = false) => {
    const collapsed = forceExpanded ? false : railCollapsed;
    const labelClass = collapsed ? 'sr-only' : forceExpanded ? '' : 'sr-only lg:not-sr-only';
    return (
      <DockNav
        items={dockItems}
        collapsed={collapsed}
        ariaLabel="Master navigation"
        className={forceExpanded ? 'h-full w-72 rounded-r-[32px] rounded-l-none' : 'h-full'}
        header={
          <div className="flex items-center justify-between gap-2">
            <div className={`min-w-0 ${collapsed ? 'mx-auto' : 'mx-auto lg:mx-0'}`}>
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
                <div className={`min-w-0 ${labelClass}`}>
                  <p className="truncate font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
                    Counter Desk
                  </p>
                  <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">
                    {config.realmLabel} · {roleLabel}
                  </p>
                </div>
              </div>
            </div>
            {!forceExpanded ? (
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
            ) : null}
          </div>
        }
        footer={
          <div className="flex flex-col gap-1.5">
            <div className={`mb-1 flex items-center gap-2.5 px-1.5 py-1 ${labelClass}`}>
              <Avatar name={me.platform_user.name} size="sm" tone="blush" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {me.platform_user.name}
                </p>
                <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">{roleLabel}</p>
              </div>
            </div>
            <button
              type="button"
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className={`flex min-h-[46px] items-center gap-2.5 rounded-full px-3 text-xs font-medium text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                collapsed ? 'justify-center' : forceExpanded ? 'justify-start' : 'justify-center lg:justify-start'
              }`}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 shrink-0" />
              ) : (
                <Moon className="h-4 w-4 shrink-0" />
              )}
              <span className={labelClass}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
            <button
              type="button"
              title="Sign out"
              onClick={() => void logout().then(() => router.replace('/login'))}
              className={`flex min-h-[46px] items-center gap-2.5 rounded-full px-3 text-xs font-medium text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                collapsed ? 'justify-center' : forceExpanded ? 'justify-start' : 'justify-center lg:justify-start'
              }`}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className={labelClass}>Sign out</span>
            </button>
          </div>
        }
      />
    );
  };

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop / Tablet Floating Burgundy-Charcoal Dock */}
      <div className="hidden shrink-0 p-3 pr-0 sm:sticky sm:top-0 sm:flex sm:h-[100dvh] lg:p-4 lg:pr-0">
        {renderDock(false)}
      </div>

      {/* Mobile drawer (< 640px) */}
      {drawerOpen ? (
        <div
          id="master-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Master navigation drawer"
          className="fixed inset-0 z-50 flex sm:hidden"
        >
          <div>{renderDock(true)}</div>
          <button
            type="button"
            aria-label="Close menu"
            className="flex-1 bg-[#240C11]/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      ) : null}

      <main className="cd-animate-in mx-auto min-w-0 w-full max-w-[1480px] flex-1 px-4 py-5 sm:px-7">
        <header className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open menu"
                aria-expanded={drawerOpen}
                aria-controls="master-mobile-drawer"
                onClick={() => setDrawerOpen((v) => !v)}
                className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] shadow-[var(--cd-shadow-card)] sm:hidden"
              >
                {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-blush)] px-3 py-1 text-[11px] font-bold text-[#5C0E1D] dark:bg-[var(--cd-surface-tinted)] dark:text-[var(--cd-text)]">
                    <Sparkles className="h-3 w-3 text-[var(--cd-accent)]" aria-hidden="true" />
                    {config.realmLabel} · {roleLabel}
                  </span>
                </div>
                <h1 className="truncate font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tracking-tight text-[var(--cd-text)] sm:text-4xl">
                  {title}
                </h1>
              </div>
            </div>
            <IconButton
              label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="shrink-0 sm:hidden"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </IconButton>
          </div>
          {primaryAction ? (
            <div className="flex flex-wrap items-center gap-2">{primaryAction}</div>
          ) : null}
        </header>
        {routeAllowed ? (
          children
        ) : (
          <ForbiddenState
            message="Your platform role does not have permission to view this page."
            action={
              <Link
                href={getMasterHomeRoute(role)}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-burgundy)] px-5 text-sm font-semibold text-white"
              >
                Go to dashboard
              </Link>
            }
          />
        )}
      </main>
    </div>
  );
}
