'use client';

import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import type { Problem } from '@/lib/client-api';

interface Labelled {
  label: string;
  hint?: ReactNode;
  /** The problem from the last try. Shown when it names this field. */
  problem?: Problem | null;
  name: string;
}

function useField({ hint, problem, name }: Omit<Labelled, 'label'>) {
  const id = useId();
  const error = problem?.fields[name];
  return {
    id,
    error,
    hintId: `${id}-hint`,
    errorId: `${id}-error`,
    described: {
      id,
      name,
      dir: 'auto',
      className: 'field',
      'aria-invalid': error ? true : undefined,
      'aria-describedby':
        [hint && `${id}-hint`, error && `${id}-error`]
          .filter(Boolean)
          .join(' ') || undefined,
    } as const,
  };
}

function Row({
  label,
  hint,
  field,
  children,
}: {
  label: string;
  hint?: ReactNode;
  field: ReturnType<typeof useField>;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="label" htmlFor={field.id}>
        {label}
      </label>
      {children}
      {hint && (
        <p id={field.hintId} className="hint">
          {hint}
        </p>
      )}
      {field.error && (
        <p id={field.errorId} className="problem mt-1.5">
          {field.error}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  problem,
  name,
  ...input
}: Labelled & ComponentProps<'input'>) {
  const field = useField({ hint, problem, name });
  return (
    <Row label={label} hint={hint} field={field}>
      <input {...field.described} {...input} />
    </Row>
  );
}

export function TextArea({
  label,
  hint,
  problem,
  name,
  ...input
}: Labelled & ComponentProps<'textarea'>) {
  const field = useField({ hint, problem, name });
  return (
    <Row label={label} hint={hint} field={field}>
      <textarea {...field.described} rows={3} {...input} />
    </Row>
  );
}

export function PasswordField({
  label,
  hint,
  problem,
  name,
  ...input
}: Labelled & ComponentProps<'input'>) {
  const field = useField({ hint, problem, name });
  const [shown, setShown] = useState(false);
  return (
    <Row label={label} hint={hint} field={field}>
      <span className="relative block">
        <input
          {...field.described}
          required
          maxLength={128}
          {...input}
          type={shown ? 'text' : 'password'}
          className="field pr-20"
        />
        <button
          type="button"
          className="link absolute inset-y-0 right-0 px-5 text-[15px]"
          aria-label={shown ? 'Hide the password' : 'Show the password'}
          onClick={() => setShown(!shown)}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </span>
    </Row>
  );
}

/** What went wrong, unless a field is already saying so. */
export function FormProblem({
  problem,
  className = '',
}: {
  problem: Problem | null;
  className?: string;
}) {
  if (!problem || Object.keys(problem.fields).length > 0) return null;
  return (
    <p role="alert" className={`problem ${className}`}>
      {problem.message}
    </p>
  );
}

/** One of a few answers, or one of several switches. */
export function ChoiceChip({
  children,
  ...input
}: ComponentProps<'input'> & { children: ReactNode }) {
  return (
    <label className="chip">
      <input type="radio" {...input} className="sr-only" />
      {children}
    </label>
  );
}

/** One thing to say yes to, with what it means. */
export const CheckBox = ({
  label,
  hint,
  ...input
}: ComponentProps<'input'> & { label: string; hint: string }) => (
  <label className="grid grid-cols-[26px_1fr] items-start gap-x-4">
    <input type="checkbox" {...input} className="mt-0.5 size-6" />
    <span>
      <span className="block font-hand text-[21px] leading-snug">{label}</span>
      <span className="mt-0.5 block text-[15px] text-slate">{hint}</span>
    </span>
  </label>
);

/** A quiet word that something worked. Read aloud when it appears. */
export const Saved = ({
  shown,
  children,
}: {
  shown: boolean;
  children: string;
}) => (
  <span role="status" className="font-hand text-[18px] text-burgundy">
    {shown && children}
  </span>
);
