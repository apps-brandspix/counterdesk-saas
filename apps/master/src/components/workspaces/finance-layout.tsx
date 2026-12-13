'use client';

import React from 'react';
import { MasterWorkspaceGuard } from './master-workspace-guard';

export function FinanceWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <MasterWorkspaceGuard expectedRole="finance" workspaceLabel="Finance Workspace">
      {children}
    </MasterWorkspaceGuard>
  );
}
