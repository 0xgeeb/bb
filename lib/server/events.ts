import 'server-only';
import { Redis } from 'ioredis';
import { EVENTS_CHANNEL, QUOTES_CHANNEL } from '@/lib/events';

type Listener = (channel: string, message: string) => void;

const g = globalThis as unknown as { __bbEvents?: { redis: Redis; listeners: Set<Listener> } };

/**
 * Listens to the worker's Redis channels. One subscriber connection per server process (survives dev hot reloads),
 * shared by every open stream. Returns an unsubscribe function, or null when Redis isn't configured.
 */
export function onLiveEvent(fn: Listener): (() => void) | null {
  if (!process.env.REDIS_URL) return null;
  if (!g.__bbEvents) {
    const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
    const listeners = new Set<Listener>();
    redis.on('message', (channel: string, message: string) => listeners.forEach((l) => l(channel, message)));
    redis.on('error', (e) => console.error('live events redis', e.message));
    redis.subscribe(QUOTES_CHANNEL, EVENTS_CHANNEL).catch((e) => console.error('live events subscribe failed', e));
    g.__bbEvents = { redis, listeners };
  }
  const { listeners } = g.__bbEvents;
  listeners.add(fn);
  return () => listeners.delete(fn);
}
