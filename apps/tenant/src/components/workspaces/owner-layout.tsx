'use client';

import React from 'react';
import { RoleWorkspaceGuard } from './workspace-guard';

export function OwnerWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleWorkspaceGuard expectedRole="owner" workspaceLabel="Owner Workspace">
      {children}
    </RoleWorkspaceGuard>
  );
}
