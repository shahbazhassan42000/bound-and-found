import type { Metadata } from 'next';
import Link from 'next/link';
import type { Page, UserAccount } from '@contract';
import { AccountStanding } from '@/components/account-standing';
import { ConfirmButton } from '@/components/confirm-button';
import { ROLES } from '@/components/member-card';
import { Pager, pageOf } from '@/components/pager';
import { Portrait } from '@/components/portrait';
import { Search } from '@/components/search';
import { fullDate } from '@/lib/dates';
import { oneOf, single, withQuery } from '@/lib/paths';
import { getCities, read, requireAdmin } from '@/lib/server-api';
import { AddReader, SendPasswordLink } from './password-links';

export const metadata: Metadata = { title: 'Users' };

const PER_PAGE = 30;
const SHOW = {
  readers: 'Readers',
  librarians: 'Librarians',
  on_hold: 'On hold',
  not_joined: 'Not joined yet',
};

/** Everyone with an account, and what an admin can do about each. */
export default async function UsersPage({
  searchParams,
}: PageProps<'/manage/users'>) {
  await requireAdmin();
  const query = await searchParams;
  const q = single(query.q).slice(0, 100);
  const show = oneOf(SHOW, single(query.show));
  const page = pageOf(single(query.page));
  const [{ items, total }, cities] = await Promise.all([
    read<Page<UserAccount>>(withQuery('/api/manage/users', { q, show, page })),
    getCities(),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-11 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[34px]">Users</h1>
        <AddReader cities={cities.map(({ name }) => name)} />
      </div>
      <p className="mt-2 text-[17px] text-slate">
        Everyone with an account. Add librarians under{' '}
        <Link href="/manage/librarians" className="link">
          Settings
        </Link>
        .
      </p>
      <div className="mt-8">
        <Search
          path="/manage/users"
          prompt="Search by a name or an email"
          q={q}
          filter={{ name: 'show', value: show, choices: SHOW }}
        />
      </div>
      {total === 0 && (
        <p className="mt-16 text-center text-[20px]">Nobody like that</p>
      )}
      <ul className="mt-10 divide-y divide-mist">
        {items.map((person) => (
          <User key={person.id} person={person} />
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) => withQuery('/manage/users', { q, show, page: next })}
      />
    </div>
  );
}

function User({ person }: { person: UserAccount }) {
  const { tag, role, cityName, booksOut } = person;
  return (
    <li className="grid grid-cols-[52px_1fr] items-start gap-x-5 gap-y-3 py-5 text-[17px] md:grid-cols-[52px_1fr_auto]">
      <Portrait person={person} className="avatar w-[52px] text-[20px]" />
      <div>
        <h2 className="text-[21px] leading-snug wrap-anywhere">
          <Link href={`/manage/members/${person.id}`} className="link">
            <bdi>{person.name}</bdi>
          </Link>{' '}
          {tag && <bdi className="tag">{tag}</bdi>}
        </h2>
        <p className="break-all text-slate">{person.email}</p>
        <p className="text-slate">
          {ROLES[role]}
          {cityName && (
            <>
              {' '}
              in <bdi>{cityName}</bdi>
            </>
          )}
          , since {fullDate(person.joinedAt)}
        </p>
        <AccountStanding status={person.status} />
        {booksOut > 0 && role !== 'admin' && (
          <p className="text-slate">
            Has {booksOut === 1 ? 'a book' : `${booksOut} books`}. You can
            remove them once {booksOut === 1 ? 'it is' : 'they are'} back.
          </p>
        )}
      </div>
      {role !== 'admin' && (
        <div className="col-start-2 flex flex-wrap items-baseline gap-x-5 gap-y-2 md:col-start-3 md:max-w-[300px] md:justify-end">
          <Actions person={person} />
        </div>
      )}
    </li>
  );
}

function Actions({ person }: { person: UserAccount }) {
  const { name, status, booksOut } = person;
  const path = `/api/manage/users/${person.id}`;
  return (
    <>
      {status === 'on_hold' ? (
        <ConfirmButton
          label="Let back in"
          question={`Let ${name} back in?`}
          yes="Let them back in"
          no="Not yet"
          method="POST"
          path={`${path}/release`}
        >
          They can sign in and borrow books again. We do not email them about
          it.
        </ConfirmButton>
      ) : (
        <>
          <SendPasswordLink person={person} />
          <ConfirmButton
            label="Put on hold"
            question={`Put ${name} on hold?`}
            yes="Put them on hold"
            no="Go back"
            method="POST"
            path={`${path}/hold`}
          >
            They are signed out, and cannot sign in until you let them back in.
            Requests they are waiting on are declined, and books they have stay
            theirs to return. We do not email them about it.
          </ConfirmButton>
        </>
      )}
      {booksOut === 0 && (
        <ConfirmButton
          label="Remove"
          question={`Remove ${name} from the club?`}
          yes="Remove them"
          no="Keep them"
          method="DELETE"
          path={path}
        >
          This deletes their account, their profile and their requests, and
          cannot be undone. The history of a book they borrowed stays, without
          their name. We do not email them about it.
        </ConfirmButton>
      )}
    </>
  );
}
