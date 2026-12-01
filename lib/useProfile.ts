'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Profile } from './api';

export const PROFILE_KEY = ['me'] as const;

/**
 * Resume token kept in localStorage: signs the profile back in when the session cookie is gone (expired, cleared,
 * new browser session), so leaving the site doesn't log you out. Only "Sign out" removes it.
 */
const RESUME_KEY = 'bb:resume';

export function rememberProfile(resume: string | undefined) {
  if (resume) localStorage.setItem(RESUME_KEY, resume);
}

export function forgetProfile() {
  localStorage.removeItem(RESUME_KEY);
}

const hasResume = () => typeof localStorage !== 'undefined' && !!localStorage.getItem(RESUME_KEY);

async function loadProfile(): Promise<Profile | null> {
  const me = await api<{ profile: Profile | null; resume?: string }>('/api/me');
  if (me.profile) {
    rememberProfile(me.resume);
    return me.profile;
  }
  const token = localStorage.getItem(RESUME_KEY);
  if (!token) return null;
  const r = await api<{ profile: Profile | null; resume?: string }>('/api/auth/resume', { body: { token } }).catch(() => null);
  if (!r?.profile) {
    forgetProfile();
    return null;
  }
  rememberProfile(r.resume);
  return r.profile;
}

const noop = () => () => {};

export function useProfile() {
  const q = useQuery({ queryKey: PROFILE_KEY, queryFn: loadProfile });
  const remembered = useSyncExternalStore(noop, hasResume, () => false);
  // The server rendered the page signed out but this browser remembers a profile: resume it.
  const resuming = q.data === null && remembered;
  useEffect(() => {
    if (resuming && !q.isFetching) void q.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resuming]);
  // While resuming, report "still loading" so pages don't treat the visitor as signed out and redirect.
  return resuming ? { ...q, data: undefined } : q;
}

export function useRefreshProfile() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: PROFILE_KEY });
}
