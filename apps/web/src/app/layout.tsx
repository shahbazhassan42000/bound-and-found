import type { Metadata, Viewport } from 'next';
import { Itim, Jacques_Francois } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { CityBar } from '@/components/city-bar';
import { Header } from '@/components/header';
import { getCities, getMe } from '@/lib/server-api';
import './globals.css';

const jacques = Jacques_Francois({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-jacques',
});
const itim = Itim({
  weight: '400',
  subsets: ['latin', 'latin-ext'],
  variable: '--font-itim',
});

export const metadata: Metadata = {
  title: { default: 'Bound and Found', template: '%s | Bound and Found' },
  description:
    'A book club that lends. Borrow a book from someone in your own city, and bring it back by the date on the slip.',
};

export const viewport: Viewport = { themeColor: '#7a3b3b' };

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [me, jar] = await Promise.all([getMe(), cookies()]);
  const remembered = jar.get('city');
  // Librarians look after every city, so they are not in one.
  const showsCity = me?.role !== 'admin' && me?.role !== 'librarian';

  return (
    <html lang="en" className={`${jacques.variable} ${itim.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="skip-link">
          Skip to the page
        </a>
        {showsCity && (
          <CityBar
            cities={await getCities()}
            city={me ? (me.city?.name ?? null) : (remembered?.value || null)}
            asked={remembered !== undefined}
            signedIn={me !== null}
          />
        )}
        <Header me={me} />
        <main id="main" className="flex flex-1 flex-col overflow-x-clip">
          {children}
        </main>
      </body>
    </html>
  );
}
