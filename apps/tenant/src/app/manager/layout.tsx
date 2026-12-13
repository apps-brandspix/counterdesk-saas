'use client';

import React from 'react';
import { ManagerWorkspaceLayout } from '../../components/workspaces/manager-layout';

export default function ManagerLayout({ children }: { children: React.ReactNode }) {
  return <ManagerWorkspaceLayout>{children}</ManagerWorkspaceLayout>;
}
