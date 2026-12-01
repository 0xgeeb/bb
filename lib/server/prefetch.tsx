import 'server-only';
import type { ReactNode } from 'react';
import { dehydrate, HydrationBoundary, QueryClient, type QueryKey } from '@tanstack/react-query';

export interface Prefetch {
  /** Same key the client's useQuery uses. */
  key: QueryKey;
  /** Same data the matching API route returns (it goes through JSON, like the API response would). */
  load: () => Promise<unknown>;
}

/**
 * Loads the page's data on the server and hands it to the client's React Query cache, so the page arrives filled in
 * instead of fetching after it loads. A query that fails here is simply left for the client to fetch.
 */
export async function Prefetched({ queries, children }: { queries: Prefetch[]; children: ReactNode }) {
  const qc = new QueryClient();
  await Promise.all(
    queries.map(async (q) => {
      try {
        const data = await q.load();
        if (data !== undefined) qc.setQueryData(q.key, JSON.parse(JSON.stringify(data)));
      } catch (e) {
        console.error('prefetch failed', q.key, e);
      }
    }),
  );
  return <HydrationBoundary state={dehydrate(qc)}>{children}</HydrationBoundary>;
}
