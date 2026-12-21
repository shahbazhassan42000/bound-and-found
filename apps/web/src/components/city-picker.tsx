'use client';

import { usePathname, useRouter } from 'next/navigation';
import type { CityWithBooks } from '@contract';
import { rememberCity } from '@/lib/city';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Field, FormProblem } from './form';

export interface CityChoice {
  cities: CityWithBooks[];
  /** The city they are in now, if they have told us. */
  city: string | null;
  signedIn: boolean;
}

/** Saves a city for this person: on their account, or in a visitor's cookie. */
export function useCity(signedIn: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const action = useAction();

  const choose = (name: string) =>
    action.run(async () => {
      if (signedIn) await send('PUT', '/api/me/city', { city: name });
      rememberCity(name);
      // A book page or a third page of results belongs to the city they left.
      if (pathname.startsWith('/books')) router.push('/books');
      router.refresh();
    });

  return { ...action, choose };
}

export function CityPicker({
  cities,
  city,
  signedIn,
  onChosen,
}: CityChoice & { onChosen?: () => void }) {
  const { busy, problem, choose } = useCity(signedIn);

  const pick = async (name: string) => {
    if (await choose(name)) onChosen?.();
  };

  return (
    <div className="flex flex-col gap-7">
      {cities.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {cities.map(({ id, name, bookCount }) => (
            <li key={id}>
              <button
                type="button"
                className="chip"
                aria-pressed={name === city}
                disabled={busy}
                onClick={() => pick(name)}
              >
                <bdi>{name}</bdi>
                <span className="font-hand">
                  {bookCount}
                  <span className="sr-only">
                    {bookCount === 1 ? ' book' : ' books'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const typed = new FormData(event.currentTarget).get('city');
          void pick(String(typed).trim());
        }}
      >
        <Field
          label={cities.length > 0 ? 'Somewhere else?' : 'Your city'}
          name="city"
          required
          minLength={2}
          maxLength={60}
          autoComplete="address-level2"
          placeholder="Type your city"
          problem={problem}
        />
        <FormProblem problem={problem} />
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Use this city
        </button>
      </form>
    </div>
  );
}
