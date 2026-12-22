import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, Part, Points } from '@/components/legal-page';

export const metadata: Metadata = {
  title: 'Terms of service',
  description:
    'What Bound and Found asks of its members: how borrowing works, looking after books, and what librarians may do.',
};

export default function TermsOfService() {
  return (
    <LegalPage
      title="Terms of service"
      page="terms"
      summary="In short: look after what you borrow, bring it back by the date on your slip, and be good to owners, readers and librarians."
    >
      <Part id="the-club" title="The club">
        <p>
          Bound and Found is a book club whose members lend each other books.
          Its librarians run it from this site. By joining or using the site,
          you agree to these terms and to our{' '}
          <Link href="/privacy" className="link">
            privacy policy
          </Link>
          .
        </p>
      </Part>

      <Part id="your-account" title="Your account">
        <Points>
          <li>
            Use your own name and an email address that is yours, and keep your
            password to yourself.
          </li>
          <li>Confirm your email address before you borrow anything.</li>
          <li>
            Keep to one account. You are responsible for what is done with it.
          </li>
        </Points>
      </Part>

      <Part id="borrowing" title="Borrowing a book">
        <Points>
          <li>
            Asking for a book is a request, not a promise. Librarians decide who
            borrows it, and it usually goes to whoever asked first.
          </li>
          <li>
            When a librarian lends you a book, you collect it from its owner and
            return it to them by the date on your slip. Thirty days is usual.
          </li>
          <li>
            If you need longer, ask for more time before that date. A librarian
            may agree, choose another date, or say no.
          </li>
          <li>
            Once you have given it back, tell us with “I’ve given it back”. The
            book stays on loan to you until a librarian has checked with its
            owner.
          </li>
          <li>
            Look after it as the owner would. If it is lost or damaged, tell a
            librarian straight away.
          </li>
          <li>
            Late returns are noted on your member card, and librarians see them
            when you ask for your next book.
          </li>
        </Points>
      </Part>

      <Part id="owners" title="Owners">
        <p>
          Every book belongs to its owner, not to the club. Use an owner’s
          contact details only to arrange collecting and returning their book.
        </p>
        <p>
          You can offer a book of your own for the club to lend. Offer only
          books that are yours to lend. A librarian decides whether to put it on
          the shelf. It stays yours while it is lent, and once it is back with
          you, you can ask a librarian to take it off the shelves.
        </p>
      </Part>

      <Part id="good-member" title="Being a good member">
        <Points>
          <li>Be kind to owners, readers and librarians.</li>
          <li>
            Do not use the site to harass anyone, to collect other members’
            details, or to sell things.
          </li>
          <li>
            Do not try to get into accounts or parts of the site that are not
            yours, or to break or overload it.
          </li>
        </Points>
      </Part>

      <Part id="librarians" title="What librarians may do">
        <p>
          Librarians may decline a request, change a due date and take a book
          off the shelf. The admin may also put an account on hold or remove it,
          for example when books are not returned or these terms are broken.
        </p>
      </Part>

      <Part id="the-site" title="The site">
        <p>
          The site comes as it is. We do our best to keep it running and your
          information safe, but we cannot promise that it will always be
          available or free of mistakes.
        </p>
      </Part>

      <Part id="leaving" title="Leaving">
        <p>
          You can leave at any time. Return any book you have, then ask a
          librarian or reply to any email from us, and the admin will remove
          your account.
        </p>
      </Part>

      <Part id="changes" title="Changes to these terms">
        <p>
          We may change these terms. When we do, we change the date at the top
          of this page, and the new terms apply from then on.
        </p>
      </Part>

      <Part id="questions" title="Questions">
        <p>
          Ask a librarian, or reply to any email from the club. Replies reach
          the people who run it.
        </p>
      </Part>
    </LegalPage>
  );
}
