'use client';

import React from 'react';
import { SupportWorkspaceLayout } from '../../components/workspaces/support-layout';

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return <SupportWorkspaceLayout>{children}</SupportWorkspaceLayout>;
}
