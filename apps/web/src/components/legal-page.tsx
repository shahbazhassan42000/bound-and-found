import Link from 'next/link';
import type { ReactNode } from 'react';

/** The day the privacy policy and the terms last changed. */
const CHANGED = { iso: '2026-12-22', text: '22 December 2026' };

const OTHER = {
  privacy: { href: '/terms', name: 'terms of service' },
  terms: { href: '/privacy', name: 'privacy policy' },
};

/** A page that anyone may read, signed in or not, and link to. */
export function LegalPage({
  title,
  summary,
  page,
  children,
}: {
  title: string;
  /** The whole page in a sentence or two, in plain words. */
  summary: ReactNode;
  page: keyof typeof OTHER;
  children: ReactNode;
}) {
  const other = OTHER[page];
  return (
    <article className="mx-auto w-full max-w-[700px] px-6 pt-11 pb-28">
      <h1 className="text-[34px] leading-tight md:text-[40px]">{title}</h1>
      <p className="mt-2 text-[15px] text-slate">
        Last changed on <time dateTime={CHANGED.iso}>{CHANGED.text}</time>
      </p>
      <p className="mt-7 font-hand text-[20px] leading-snug text-slate md:text-[22px]">
        {summary}
      </p>
      <div className="mt-4">{children}</div>
      <p className="mt-14 border-t border-mist pt-6 text-[17px] text-slate">
        Also read our{' '}
        <Link href={other.href} className="link">
          {other.name}
        </Link>
        .
      </p>
    </article>
  );
}

/** One part of the page, with a heading that can be linked to. */
export function Part({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-10 scroll-mt-6">
      <h2 id={id} className="text-[24px] leading-tight">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3 text-[17px] leading-relaxed">
        {children}
      </div>
    </section>
  );
}

export const Points = ({ children }: { children: ReactNode }) => (
  <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-burgundy">
    {children}
  </ul>
);

/** A link to a page on another site. */
export const Away = ({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) => (
  <a href={href} className="link" rel="noreferrer">
    {children}
  </a>
);
