'use client';

import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { canPlatform } from '@counterdesk/contracts/permissions';

interface ModuleRow {
  module: string;
  realm: string;
  status: string;
}

const columnHelper = createColumnHelper<ModuleRow>();

const columns = [
  columnHelper.accessor('module', { header: 'Module' }),
  columnHelper.accessor('realm', { header: 'Auth Realm' }),
  columnHelper.accessor('status', { header: 'Phase 1 State' }),
];

const INITIAL_MODULES: ModuleRow[] = [
  { module: 'Master Overview & Tenants', realm: 'platform_staff', status: 'Scaffolded' },
  { module: 'Plans & Billing', realm: 'platform_staff', status: 'Planned (Phase 6/7)' },
  { module: 'Audit Log & Impersonation', realm: 'platform_staff', status: 'Planned (Phase 7)' },
];

export function MasterOverviewShell() {
  const canSuspend = canPlatform('super_admin', 'tenants.suspend');
  const table = useReactTable({
    data: INITIAL_MODULES,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex min-h-[100dvh]">
      <aside className="hidden w-60 flex-col border-r border-border bg-sidebar p-4 text-sidebar-fg md:flex">
        <div className="mb-6">
          <p className="text-sm font-semibold">Counter Desk</p>
          <p className="text-xs text-sidebar-muted">Master dashboard</p>
        </div>
        <nav className="flex flex-col gap-1 text-sm">
          <span className="rounded-md bg-accent px-3 py-2 font-medium text-white">Overview</span>
          <span className="px-3 py-2 text-sidebar-muted">Tenants</span>
          <span className="px-3 py-2 text-sidebar-muted">Plans &amp; pricing</span>
          <span className="px-3 py-2 text-sidebar-muted">Billing</span>
          <span className="px-3 py-2 text-sidebar-muted">Audit log</span>
        </nav>
      </aside>

      <main className="flex-1 px-6 py-8">
        <header className="mb-6 flex items-center justify-between border-b border-border pb-4">
          <div>
            <h1 className="text-xl font-semibold text-text">Master Administration</h1>
            <p className="text-sm text-muted">
              Isolated platform origin · Super admin suspend capability:{' '}
              {canSuspend ? 'enabled' : 'disabled'}
            </p>
          </div>
          <span className="rounded-md border border-border bg-surface px-3 py-1 text-xs font-medium text-text">
            Phase 1 Ready
          </span>
        </header>

        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id} className="border-b border-border">
                  {headerGroup.headers.map((header) => (
                    <th key={header.id} className="px-4 py-3 font-medium text-muted">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-b-0">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 text-text">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
