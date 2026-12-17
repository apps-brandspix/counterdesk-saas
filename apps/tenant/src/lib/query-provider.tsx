'use client';

import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  useEffect(() => {
    const onRealtime = () => {
      void client.invalidateQueries();
    };
    window.addEventListener('counterdesk:realtime', onRealtime);
    return () => window.removeEventListener('counterdesk:realtime', onRealtime);
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
