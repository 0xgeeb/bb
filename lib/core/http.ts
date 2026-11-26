export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: unknown;
}

export class HttpError extends Error {
  constructor(public status: number, public url: string, body: string) {
    super(`HTTP ${status} for ${url}: ${body.slice(0, 200)}`);
  }
}

export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const { timeoutMs = 15_000, retries = 2, headers = {}, method, body } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const err = new HttpError(res.status, url, await res.text().catch(() => ''));
        if (res.status < 500 && res.status !== 429) throw err;
        lastErr = err;
      } else {
        return (await res.json()) as T;
      }
    } catch (e) {
      if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
      lastErr = e;
    }
    await sleep(500 * 2 ** attempt);
  }
  throw lastErr;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run tasks with bounded concurrency and a minimum gap between starts. */
export async function throttled<T, R>(items: T[], fn: (item: T) => Promise<R>, { concurrency = 4, gapMs = 0 } = {}): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let lastStart = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      if (gapMs) {
        const wait = lastStart + gapMs - Date.now();
        lastStart = Math.max(Date.now(), lastStart + gapMs);
        if (wait > 0) await sleep(wait);
      }
      out[i] = await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return out;
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Process-wide limiter: at most `perMinute` starts per rolling minute,
 * evenly spaced. Shared by every caller of the same instance.
 */
export function rateLimiter(perMinute: number) {
  const gap = 60_000 / perMinute;
  let nextSlot = 0;
  return async function limit<T>(fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const slot = Math.max(now, nextSlot);
    nextSlot = slot + gap;
    if (slot > now) await sleep(slot - now);
    return fn();
  };
}

/** DexScreener allows 300 req/min on search and token endpoints; stay under it. */
export const dexscreenerLimit = rateLimiter(270);
