'use client';

import React from 'react';
import { RoleWorkspaceGuard } from './workspace-guard';

export function PractitionerWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleWorkspaceGuard expectedRole="practitioner" workspaceLabel="Practitioner Workspace">
      {children}
    </RoleWorkspaceGuard>
  );
}
