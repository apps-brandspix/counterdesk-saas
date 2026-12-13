'use client';

import React from 'react';
import { SuperAdminWorkspaceLayout } from '../../components/workspaces/super-admin-layout';

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  return <SuperAdminWorkspaceLayout>{children}</SuperAdminWorkspaceLayout>;
}
