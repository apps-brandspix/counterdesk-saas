'use client';

import React from 'react';
import { RoleWorkspaceGuard } from './workspace-guard';

export function StaffWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleWorkspaceGuard expectedRole="staff" workspaceLabel="Staff Workspace">
      {children}
    </RoleWorkspaceGuard>
  );
}
