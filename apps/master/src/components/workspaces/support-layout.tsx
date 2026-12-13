'use client';

import React from 'react';
import { MasterWorkspaceGuard } from './master-workspace-guard';

export function SupportWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <MasterWorkspaceGuard expectedRole="support" workspaceLabel="Support Workspace">
      {children}
    </MasterWorkspaceGuard>
  );
}
