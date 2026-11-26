import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Instrument_Sans, Instrument_Serif } from 'next/font/google';
import { Header } from '@/components/Header';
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
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body className="min-h-dvh">
        <Providers cookies={cookies}>
          <Header />
          <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 sm:pt-16">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
