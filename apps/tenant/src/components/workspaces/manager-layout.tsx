'use client';

import React from 'react';
import { RoleWorkspaceGuard } from './workspace-guard';

export function ManagerWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleWorkspaceGuard expectedRole="manager" workspaceLabel="Manager Workspace">
      {children}
    </RoleWorkspaceGuard>
  );
}
