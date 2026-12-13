'use client';

import React from 'react';
import { MasterWorkspaceGuard } from './master-workspace-guard';

export function SuperAdminWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <MasterWorkspaceGuard expectedRole="super_admin" workspaceLabel="Super Admin Workspace">
      {children}
    </MasterWorkspaceGuard>
  );
}
