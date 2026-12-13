'use client';

import React from 'react';
import { OwnerWorkspaceLayout } from '../../components/workspaces/owner-layout';

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <OwnerWorkspaceLayout>{children}</OwnerWorkspaceLayout>;
}
