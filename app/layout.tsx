import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Instrument_Sans, Instrument_Serif } from 'next/font/google';
import { Header } from '@/components/Header';
import { getProfile } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { Prefetched } from '@/lib/server/prefetch';
import { currentProfileId } from '@/lib/server/session';
import { Providers } from './providers';
import './globals.css';

const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-instrument-sans' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--font-instrument-serif' });

export const metadata: Metadata = {
  title: 'bb',
  description: 'Every tokenized stock, on every chain, in one portfolio.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookies = (await headers()).get('cookie');
  const profileId = await currentProfileId();
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body className="min-h-dvh">
        <Providers cookies={cookies}>
          {/* The signed-in profile (header, page gates) arrives with the page. */}
          <Prefetched queries={[{ key: ['me'], load: async () => (profileId ? await getProfile(db(), profileId) : null) }]}>
            <Header />
            <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 sm:pt-16">{children}</main>
          </Prefetched>
        </Providers>
      </body>
    </html>
  );
}
