import { eq } from 'drizzle-orm';
import { wallets } from '@/lib/db';
import { EVENTS_CHANNEL, type LiveEvent } from '@/lib/events';
import { db } from '@/lib/server/db';
import { onLiveEvent } from '@/lib/server/events';
import { currentProfileId } from '@/lib/server/session';

const HEARTBEAT_MS = 25_000;

/**
 * GET /api/stream — server-sent events.
 *   event: quotes    data: { symbols, at }   prices refreshed (everyone)
 *   event: alerts                            one of your price alerts fired
 *   event: activity                          new on-chain activity in one of your wallets
 * Answers 204 when live updates aren't available (no Redis), so the browser stops retrying and the page keeps polling.
 */
export async function GET(req: Request) {
  if (!process.env.REDIS_URL) return new Response(null, { status: 204 });
  const profileId = await currentProfileId();
  const walletIds = profileId ? new Set((await db().select({ id: wallets.id }).from(wallets).where(eq(wallets.profileId, profileId))).map((w) => w.id)) : new Set<number>();

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const unsubscribe = onLiveEvent((channel, message) => {
        if (channel !== EVENTS_CHANNEL) return send(`event: quotes\ndata: ${message}\n\n`);
        let ev: LiveEvent;
        try {
          ev = JSON.parse(message) as LiveEvent;
        } catch {
          return;
        }
        if (ev.type === 'alerts' && profileId && ev.profileIds.includes(profileId)) send('event: alerts\ndata: {}\n\n');
        if (ev.type === 'activity' && ev.walletIds.some((id) => walletIds.has(id))) send('event: activity\ndata: {}\n\n');
      });
      if (!unsubscribe) {
        controller.close();
        return;
      }
      const heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
      send('retry: 5000\n\n');
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' },
  });
}
