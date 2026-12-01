import { Home } from '@/components/Home';
import { getPortfolio, portfolioHistory } from '@/lib/portfolio';
import { searchStocks } from '@/lib/market';
import { db } from '@/lib/server/db';
import { Prefetched } from '@/lib/server/prefetch';
import { currentProfileId } from '@/lib/server/session';

export default async function Page() {
  const profileId = await currentProfileId();
  return (
    <Prefetched
      queries={
        profileId
          ? [
              { key: ['portfolio'], load: () => getPortfolio(db(), profileId) },
              // PortfolioChart's default range.
              { key: ['portfolio-history', '1m'], load: async () => ({ points: await portfolioHistory(db(), profileId, '1m') }) },
            ]
          : [{ key: ['top', 8], load: async () => ({ results: await searchStocks(db(), '', 8) }) }]
      }
    >
      <Home signedIn={!!profileId} />
    </Prefetched>
  );
}
