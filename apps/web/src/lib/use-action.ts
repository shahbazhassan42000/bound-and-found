'use client';

import { type SubmitEvent, useState } from 'react';
import { Problem } from './client-api';

/** Runs something the API may refuse, and keeps hold of why it did. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  /** Resolves to whether it went through. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      return true;
    } catch (error) {
      setProblem(
        error instanceof Problem
          ? error
          : new Problem('Something went wrong. Try again in a moment.', 0),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** For a form. Hands over what was typed, then goes to any field at fault. */
  const submit =
    (action: (form: FormData) => Promise<unknown>) =>
    async (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      await run(() => action(new FormData(form)));
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
    };

  return { busy, problem, run, submit };
}
