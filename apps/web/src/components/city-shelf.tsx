'use client';

import type { CityWithBooks } from '@contract';
import { useCity } from './city-picker';

const CLOTHS = ['burgundy', 'slate', 'mist', 'ink'] as const;
const HEIGHTS = [214, 190, 228, 202, 180];

/** Every city with books, as a spine on a shelf. More books, thicker spine. */
export function CityShelf({
  cities,
  city,
}: {
  cities: CityWithBooks[];
  city: string | null;
}) {
  const { busy, choose } = useCity(false);
  return (
    <ul className="flex flex-wrap justify-center gap-y-12">
      {cities.map(({ id, name, bookCount }, index) => (
        <li key={id} className="on-shelf px-[2px]">
          <button
            type="button"
            className="spine"
            data-cloth={CLOTHS[index % CLOTHS.length]}
            style={{
              width: 48 + Math.min(bookCount, 30) * 2,
              // Never shorter than the name printed down it.
              minHeight: Math.max(HEIGHTS[index % 5]!, 100 + name.length * 11),
            }}
            aria-pressed={name === city}
            aria-label={`${name}, ${bookCount === 1 ? '1 book' : `${bookCount} books`}`}
            disabled={busy}
            onClick={() => choose(name)}
          >
            <span className="spine-name">{name}</span>
            <span className="spine-label font-hand">{bookCount}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
