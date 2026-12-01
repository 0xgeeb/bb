'use client';

import { useSyncExternalStore } from 'react';
import type { Profile } from './api';

/** A wallet just signed for belongs to another profile too: the user picks which one to keep. */
export interface ProfileConflict {
  ticket: string;
  current: Profile;
  other: Profile;
}

let conflict: ProfileConflict | null = null;
const subscribers = new Set<() => void>();

export function setProfileConflict(c: ProfileConflict | null) {
  conflict = c;
  subscribers.forEach((f) => f());
}

export function useProfileConflict(): ProfileConflict | null {
  return useSyncExternalStore(
    (f) => {
      subscribers.add(f);
      return () => subscribers.delete(f);
    },
    () => conflict,
    () => null,
  );
}
