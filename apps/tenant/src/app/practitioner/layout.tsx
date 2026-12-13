'use client';

import React from 'react';
import { PractitionerWorkspaceLayout } from '../../components/workspaces/practitioner-layout';

export default function PractitionerLayout({ children }: { children: React.ReactNode }) {
  return <PractitionerWorkspaceLayout>{children}</PractitionerWorkspaceLayout>;
}
