import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { CityWithBooks } from '@contract';
import { CityShelf } from '@/components/city-shelf';
import { DateSlip } from '@/components/date-slip';
import { homeFor } from '@/lib/paths';
import { getCities, getMe } from '@/lib/server-api';

const A_DAY = 86_400_000;

/** A link in the burgundy footer, where the usual burgundy outline would vanish. */
const ON_BURGUNDY =
  'underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-paper';

const STEPS = [
  {
    name: 'Ask',
    text: 'Find a book in your city and ask for it. Thirty days is usual, and you can ask for longer if it is a thick one.',
  },
  {
    name: 'Collect',
    text: 'A librarian says yes and puts you in touch with the owner, so you can pick it up.',
  },
  {
    name: 'Return',
    text: 'Bring it back by the date on your slip. We email you a few days before, so nobody has to chase.',
  },
];

export default async function FrontPage() {
  const me = await getMe();
  if (me) redirect(homeFor(me.role));

  const [cities, jar] = await Promise.all([getCities(), cookies()]);
  const city = jar.get('city')?.value || null;

  return (
    <>
      <section className="flex flex-col items-center px-6 pt-12 pb-14 text-center md:pt-16">
        <h1 className="max-w-[17ch] text-[40px] leading-[1.12] md:text-[56px]">
          Your next book is already in your city
        </h1>
        <p className="mt-6 max-w-[34em] font-hand text-[20px] leading-snug text-slate md:text-[22px]">
          Bound and Found is a book club that lends. Ask for a book, collect it
          from its owner nearby, and bring it back by the date on the slip.
        </p>
        <div className="split mt-9 justify-center">
          <Link href="/sign-up" className="btn btn-solid">
            Join the club
          </Link>
          <Link href="/sign-in" className="btn btn-outline">
            Sign in
          </Link>
        </div>
      </section>

      <section
        aria-label="Cities with books"
        className="flex flex-col items-center px-6 pt-4 pb-24 text-center"
      >
        {cities.length > 0 ? (
          <CityShelf cities={cities} city={city} />
        ) : (
          <EmptyShelf />
        )}
        <p className="mt-9 text-[17px] text-slate">{caption(cities, city)}</p>
      </section>

      <section className="mx-auto grid w-full max-w-[1000px] items-center gap-x-20 gap-y-14 px-6 pb-28 md:grid-cols-[1fr_auto]">
        <div>
          <h2 className="text-[30px]">How borrowing works</h2>
          <ol className="mt-7 flex flex-col gap-7">
            {STEPS.map(({ name, text }, index) => (
              <li key={name} className="grid grid-cols-[44px_1fr]">
                <span
                  aria-hidden="true"
                  className="font-hand text-[34px] leading-none text-burgundy"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-[22px] leading-tight">{name}</h3>
                  <p className="mt-1.5 max-w-[52ch] text-[17px] text-slate">
                    {text}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <figure className="flex flex-col items-center gap-5 justify-self-center md:rotate-2">
          <Slip />
          <figcaption className="max-w-[24ch] text-center text-[17px] text-slate">
            Borrow a book today and this is your date.
          </figcaption>
        </figure>
      </section>

      <footer className="mt-auto rounded-t-[40px] bg-burgundy px-6 py-14 text-center text-paper">
        <blockquote className="mx-auto max-w-[38em] font-hand text-[21px] leading-snug md:text-[24px]">
          <p>
            Never lend books, for no one ever returns them; the only books I
            have in my library are books that other folk have lent me.
          </p>
          <footer className="mt-3 text-[18px]">Anatole France</footer>
        </blockquote>
        <p className="mt-8 text-[17px]">That is why we send reminders.</p>
        <nav
          aria-label="Policies"
          className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-2 text-[16px]"
        >
          <Link href="/privacy" className={ON_BURGUNDY}>
            Privacy policy
          </Link>
          <Link href="/terms" className={ON_BURGUNDY}>
            Terms of service
          </Link>
        </nav>
      </footer>
    </>
  );
}

function Slip() {
  const today = new Date();
  const daysFromNow = (days: number) =>
    new Date(today.getTime() + days * A_DAY);
  return (
    <DateSlip
      dueAt={daysFromNow(30)}
      earlier={[daysFromNow(-71), daysFromNow(-33), daysFromNow(-4)]}
    />
  );
}

function caption(cities: CityWithBooks[], city: string | null): string {
  if (cities.length === 0) {
    return 'The first books are being shelved now. Join, and you will see them as they arrive in your city.';
  }
  if (!city) {
    return 'Every spine is a city, and the thicker it is, the more books it has. Which one is yours?';
  }
  const count = cities.find(({ name }) => name === city)?.bookCount ?? 0;
  if (count === 0) {
    return `No books in ${city} yet. Join, and you will see them as they arrive.`;
  }
  return count === 1
    ? `One book to borrow in ${city}. Join to see it.`
    : `${count} books to borrow in ${city}. Join to see them.`;
}

const UNTITLED = [
  { cloth: 'burgundy', width: 58, height: 206 },
  { cloth: 'slate', width: 44, height: 182 },
  { cloth: 'mist', width: 50, height: 222 },
  { cloth: 'ink', width: 38, height: 196 },
  { cloth: 'burgundy', width: 46, height: 174 },
  { cloth: 'slate', width: 64, height: 214 },
];

/** Before any book has been added. Spines waiting for their titles. */
function EmptyShelf() {
  return (
    <div className="flex" aria-hidden="true">
      {UNTITLED.map(({ cloth, width, height }) => (
        <div key={height} className="on-shelf px-[2px]">
          <div className="spine" data-cloth={cloth} style={{ width, height }} />
        </div>
      ))}
    </div>
  );
}
