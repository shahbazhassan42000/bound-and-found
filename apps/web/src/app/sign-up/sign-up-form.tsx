'use client';

import { Field, FormProblem, PasswordField } from '@/components/form';
import { rememberCity } from '@/lib/city';
import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

interface Props {
  next: string | null;
  /** The city they chose on their first visit. */
  city: string;
  cities: string[];
}

export function SignUpForm({ next, city, cities }: Props) {
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          '/api/auth/sign-up/email',
          Object.fromEntries(form),
        );
        rememberCity(String(form.get('city')).trim());
        await leaveFor(next ?? '/books');
      })}
    >
      <Field
        label="Full name"
        name="name"
        required
        minLength={2}
        maxLength={100}
        autoComplete="name"
        problem={problem}
      />
      <Field
        label="Email"
        name="email"
        type="email"
        required
        autoComplete="email"
        hint="We write to you here when a librarian answers and when a book is due."
        problem={problem}
      />
      <PasswordField
        label="Password"
        name="password"
        minLength={8}
        autoComplete="new-password"
        hint="At least 8 characters."
        problem={problem}
      />
      <Field
        label="The city you live in"
        name="city"
        required
        minLength={2}
        maxLength={60}
        list="cities"
        autoComplete="address-level2"
        defaultValue={city}
        hint="You will see the books in this city. If yours is not suggested, type it in."
        problem={problem}
      />
      <datalist id="cities">
        {cities.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <FormProblem problem={problem} />
      <button type="submit" className="btn btn-solid" disabled={busy}>
        Join the club
      </button>
    </form>
  );
}
