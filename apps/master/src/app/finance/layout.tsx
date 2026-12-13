'use client';

import React from 'react';
import { FinanceWorkspaceLayout } from '../../components/workspaces/finance-layout';

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return <FinanceWorkspaceLayout>{children}</FinanceWorkspaceLayout>;
}
