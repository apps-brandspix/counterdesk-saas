'use client';

import React from 'react';
import { StaffWorkspaceLayout } from '../../components/workspaces/staff-layout';

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <StaffWorkspaceLayout>{children}</StaffWorkspaceLayout>;
}
