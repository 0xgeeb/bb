import { getStock } from '@/lib/market';
import { getPortfolio } from '@/lib/portfolio';
import { db } from '@/lib/server/db';
import { Prefetched, type Prefetch } from '@/lib/server/prefetch';
import { currentProfileId } from '@/lib/server/session';
import { StockView } from './StockView';

export default async function StockPage({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  const profileId = await currentProfileId();
  const queries: Prefetch[] = [{ key: ['stock', symbol], load: async () => (await getStock(db(), symbol)) ?? undefined }];
  // The trade panel's sell list comes from the portfolio.
  if (profileId) queries.push({ key: ['portfolio'], load: () => getPortfolio(db(), profileId) });
  return (
    <Prefetched queries={queries}>
      <StockView symbol={symbol} />
    </Prefetched>
  );
}
