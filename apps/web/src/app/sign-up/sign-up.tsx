'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SignInOptions } from '@contract';
import { CheckYourEmail } from '@/components/check-your-email';
import { Field, FormProblem, PasswordField } from '@/components/form';
import { NarrowPage } from '@/components/narrow-page';
import { WithGoogle, WithSaml } from '@/components/other-ways-in';
import { rememberCity } from '@/lib/city';
import { Problem, send } from '@/lib/client-api';
import { signInAgain, withQuery } from '@/lib/paths';
import { signIn } from '@/lib/sign-in';
import { useAction } from '@/lib/use-action';

interface Props {
  next: string | null;
  options: SignInOptions;
  /** The city they chose on their first visit. */
  city: string;
  cities: string[];
}

/** The form, then what to do about the email it sets off. */
export function SignUp({ next, options, city, cities }: Props) {
  const { busy, problem, submit } = useAction();
  const [typed, setTyped] = useState({
    name: '',
    email: '',
    password: '',
    city,
  });
  const [sent, setSent] = useState(false);

  const join = (form: typeof typed) =>
    send('POST', '/api/auth/sign-up/email', {
      ...form,
      callbackURL: signInAgain({ confirmed: 1, next }),
    });

  // Signing in sends the link again. If they have opened it somewhere else in
  // the meantime, it takes them in from here too.
  const sendAgain = () =>
    signIn(typed.email, typed.password, next).catch((error: unknown) => {
      // The address had an account before, with another password. What to do
      // about that is in the email.
      if (error instanceof Problem && error.status === 401) return join(typed);
      throw error;
    });

  if (sent) {
    return (
      <CheckYourEmail
        email={typed.email}
        onAgain={sendAgain}
        onBack={() => setSent(false)}
      />
    );
  }

  return (
    <NarrowPage
      title="Join the club"
      intro="It is free. Once you are in, you can see and ask for every book in your city."
    >
      <WithGoogle options={options} next={next}>
        Sign up with Google
      </WithGoogle>
      <form
        className="flex flex-col gap-6"
        onSubmit={submit(async (form) => {
          const text = (name: keyof typeof typed) => String(form.get(name));
          const filledIn = {
            name: text('name'),
            email: text('email').trim(),
            password: text('password'),
            city: text('city').trim(),
          };
          await join(filledIn);
          rememberCity(filledIn.city);
          setTyped(filledIn);
          setSent(true);
        })}
      >
        <Field
          label="Full name"
          name="name"
          required
          minLength={2}
          maxLength={100}
          autoComplete="name"
          defaultValue={typed.name}
          problem={problem}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={typed.email}
          hint="We send you a link to confirm it. After that, we write when a librarian answers and when a book is due."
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
          defaultValue={typed.city}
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
      <WithSaml options={options} next={next} />
      <p className="text-center text-[15px] text-slate">
        By joining, you agree to our{' '}
        <Link href="/terms" className="link">
          terms of service
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="link">
          privacy policy
        </Link>
        .
      </p>
      <p className="text-center text-[17px]">
        Already a member?{' '}
        <Link href={withQuery('/sign-in', { next })} className="link">
          Sign in
        </Link>
      </p>
    </NarrowPage>
  );
}
