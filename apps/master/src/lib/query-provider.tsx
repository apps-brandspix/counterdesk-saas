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
    const onAuthCleared = () => {
      client.clear();
    };
    window.addEventListener('counterdesk:realtime', onRealtime);
    window.addEventListener('counterdesk:auth-cleared', onAuthCleared);
    return () => {
      window.removeEventListener('counterdesk:realtime', onRealtime);
      window.removeEventListener('counterdesk:auth-cleared', onAuthCleared);
    };
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
