import type { Metadata } from 'next';
import Link from 'next/link';
import type { Faq } from '@contract';
import { ReaderChat } from '@/components/help/reader-chat';
import { getMe, read } from '@/lib/server-api';

export const metadata: Metadata = {
  title: 'Questions and answers',
  description:
    'How borrowing, returning and lending books works at Bound and Found, and where to ask anything else.',
};

/** For anyone. Joining is something people ask about before they have. */
export default async function HelpPage() {
  const [me, questions] = await Promise.all([
    getMe(),
    read<Faq[]>('/api/help/questions'),
  ]);
  return (
    <div className="mx-auto grid w-full max-w-[1120px] items-start gap-x-14 gap-y-12 px-6 pt-11 pb-28 lg:grid-cols-[1fr_420px]">
      <section aria-labelledby="questions">
        <h1 id="questions" className="text-[34px] leading-tight md:text-[40px]">
          Questions and answers
        </h1>
        <p className="mt-3 text-[17px] text-slate">
          What readers ask most.{' '}
          <a href="#chat" className="link lg:hidden">
            Ask something else
          </a>
        </p>
        <ul className="mt-7 divide-y divide-mist border-y border-mist">
          {questions.map(({ id, question, answer }) => (
            <li key={id}>
              <details className="group">
                <summary className="flex items-start justify-between gap-4 py-4 font-hand text-[20px] leading-snug marker:content-none hover:text-burgundy [&::-webkit-details-marker]:hidden">
                  <span dir="auto">{question}</span>
                  <span
                    aria-hidden="true"
                    className="text-[24px] leading-none text-burgundy group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p
                  dir="auto"
                  className="pr-9 pb-5 text-[17px] leading-relaxed whitespace-pre-line"
                >
                  {answer}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section
        id="chat"
        aria-labelledby="ask"
        className="scroll-mt-4 rounded-[20px] border border-burgundy p-5 lg:sticky lg:top-6"
      >
        <h2 id="ask" className="border-b border-mist pb-3 text-2xl">
          Ask us
        </h2>
        {me ? (
          <ReaderChat me={me} className="h-[min(600px,calc(100dvh-150px))]" />
        ) : (
          <div className="pt-4 text-[17px]">
            <p>
              Sign in to ask the help bot anything. If it does not know, a
              librarian will answer you.
            </p>
            <div className="split mt-6">
              <Link href="/sign-in?next=/help" className="btn btn-solid">
                Sign in
              </Link>
              <Link href="/sign-up" className="btn btn-outline">
                Join the club
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
