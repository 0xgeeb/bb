import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IssuerFacts } from '@/components/IssuerFacts';
import { TickerTable } from '@/components/TickerTable';
import { ISSUER_KEYS, ISSUERS, type IssuerKey } from '@/lib/core/issuers';
import { issuerColor } from '@/lib/display';
import { issuerOverview, issuerTickers } from '@/lib/market/issuers';
import { db } from '@/lib/server/db';

type Params = { params: Promise<{ issuer: string }> };

const isIssuer = (k: string): k is IssuerKey => (ISSUER_KEYS as readonly string[]).includes(k);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { issuer } = await params;
  return { title: `${isIssuer(issuer) ? ISSUERS[issuer].name : 'Issuer'} · bb` };
}

export default async function IssuerPage({ params }: Params) {
  const { issuer } = await params;
  if (!isIssuer(issuer)) notFound();
  const [overview, tickers] = await Promise.all([issuerOverview(db()), issuerTickers(db(), issuer)]);
  const o = overview.find((x) => x.key === issuer)!;

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <Link href="/issuers" className="text-sm text-muted hover:text-ink">
          All issuers
        </Link>
        <h1 className="flex items-center gap-3 font-serif text-5xl tracking-tight">
          <span className="size-4 rounded-full" style={{ background: issuerColor(issuer) }} aria-hidden />
          {o.info.name}
        </h1>
        <p className="text-lg text-muted">
          {o.deployments ? `${o.stocks.toLocaleString('en-US')} stocks, ${o.deployments.toLocaleString('en-US')} tokens.` : 'Not in bb’s registry yet.'} {o.info.profile.tokenType}.
        </p>
      </header>
      <IssuerFacts o={o} />
      {tickers.length > 0 && <TickerTable issuer={issuer} tickers={tickers} />}
    </div>
  );
}
