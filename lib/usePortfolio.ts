'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { PortfolioResult } from '@/lib/portfolio/service';
import { api } from './api';
import { pollEvery, useLiveConnected } from './useLive';

export type { PortfolioResult };

export function usePortfolio(enabled: boolean) {
  const qc = useQueryClient();
  const [forcing, setForcing] = useState(false);
  const live = useLiveConnected();
  const query = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => api<PortfolioResult>('/api/portfolio'),
    enabled,
    // Poll quickly while the server is rescanning in the background.
    refetchInterval: (q) => (q.state.data?.refreshing ? 3_000 : pollEvery(live, 30_000)),
  });

  async function refresh() {
    setForcing(true);
    try {
      qc.setQueryData(['portfolio'], await api<PortfolioResult>('/api/portfolio?refresh=1'));
    } finally {
      setForcing(false);
    }
  }

  return { ...query, refresh, forcing };
}
