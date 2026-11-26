'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Profile } from './api';

export const PROFILE_KEY = ['me'] as const;

export function useProfile() {
  return useQuery({ queryKey: PROFILE_KEY, queryFn: () => api<{ profile: Profile | null }>('/api/me').then((r) => r.profile) });
}

export function useRefreshProfile() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: PROFILE_KEY });
}
