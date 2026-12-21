import Link from 'next/link';
import type { Me } from '@contract';
import { Bell } from './bell';
import { PinnedBook } from './icons';
import { NavLinks, type NavItem } from './nav-links';

const VISITOR: NavItem[] = [
  { href: '/sign-in', label: 'Sign in' },
  { href: '/sign-up', label: 'Join the club' },
];

const READER: NavItem[] = [
  { href: '/books', label: 'Books' },
  { href: '/profile', label: 'My profile' },
];

const STAFF: NavItem[] = [
  {
    href: '/manage/requests',
    label: 'Requests',
    also: ['/manage/loans', '/manage/history', '/manage/members'],
  },
  { href: '/manage/books', label: 'Books' },
  {
    href: '/manage/alerts',
    label: 'Settings',
    also: ['/manage/librarians', '/manage/sso', '/manage/account'],
  },
];

export function Header({ me }: { me: Me | null }) {
  const items = !me ? VISITOR : me.role === 'reader' ? READER : STAFF;
  return (
    <header className="w-full px-6 md:px-[41px]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b-2 border-burgundy pt-7 pb-4 md:gap-x-[42px]">
        <Link
          href="/"
          className="mr-auto flex items-center gap-2 text-[25px] leading-none text-burgundy md:text-[30px]"
        >
          <PinnedBook className="size-8 md:size-9" />
          Bound and Found
        </Link>
        {me && <Bell staff={me.role !== 'reader'} />}
        <div className={me ? 'w-full md:w-auto' : undefined}>
          <NavLinks items={items} label="Main" kind="links" />
        </div>
      </div>
    </header>
  );
}
