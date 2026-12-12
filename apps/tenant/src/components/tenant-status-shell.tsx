import { canTenant } from '@counterdesk/contracts/permissions';

export function TenantStatusShell() {
  const ownerCanBill = canTenant('owner', 'billing.manage');

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-[1200px] flex-col gap-6 px-4 py-8">
      <header className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text">Counter Desk</h1>
          <p className="text-sm text-muted">Tenant workspace application scaffold</p>
        </div>
        <span className="rounded-md border border-border bg-surface px-3 py-1 text-xs font-medium text-text">
          Phase 1 Ready
        </span>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-5">
          <h2 className="text-sm font-medium text-text">Contract &amp; Permissions</h2>
          <p className="mt-1 text-sm text-muted">
            Shared RBAC active: owner billing access = {ownerCanBill ? 'enabled' : 'disabled'}.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <h2 className="text-sm font-medium text-text">PWA &amp; Design System</h2>
          <p className="mt-1 text-sm text-muted">
            Light and dark theme tokens loaded from @counterdesk/ui-tokens.
          </p>
        </div>
      </section>
    </main>
  );
}
