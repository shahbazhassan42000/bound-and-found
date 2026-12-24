'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Me } from '@contract';
import { homeFor, isAtDesk } from '@/lib/paths';
import { Bell } from './bell';
import { PinnedBook } from './icons';
import { NavLinks, type NavItem } from './nav-links';
import { ProfileMenu } from './profile-menu';
import { SideSwitch } from './side-switch';

const VISITOR: NavItem[] = [
  { href: '/help', label: 'Help' },
  { href: '/sign-in', label: 'Sign in' },
  { href: '/sign-up', label: 'Join the club' },
];

const READER: NavItem[] = [
  { href: '/books', label: 'Books' },
  { href: '/requests', label: 'My requests' },
  { href: '/help', label: 'Help' },
];

const DESK: (NavItem & { adminOnly?: boolean })[] = [
  {
    href: '/manage/requests',
    label: 'Requests',
    also: ['/manage/loans', '/manage/history'],
  },
  { href: '/manage/help', label: 'Questions' },
  { href: '/manage/books', label: 'Books' },
  { href: '/manage/readers', label: 'Readers', also: ['/manage/members'] },
  { href: '/manage/users', label: 'Users', adminOnly: true },
  {
    href: '/manage/alerts',
    label: 'Settings',
    also: ['/manage/librarians', '/manage/sso', '/manage/account'],
  },
];

export function Header({ me }: { me: Me | null }) {
  const pathname = usePathname();
  const staff = me !== null && me.role !== 'reader';
  const atDesk = staff && isAtDesk(pathname);
  const items = !me
    ? VISITOR
    : atDesk
      ? DESK.filter(({ adminOnly }) => !adminOnly || me.role === 'admin')
      : READER;

  return (
    <header className="w-full px-6 md:px-[41px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b-2 border-burgundy pt-7 pb-4 md:gap-x-9">
        <Link
          href={me ? homeFor(atDesk ? me.role : 'reader') : '/'}
          className="mr-auto flex items-center gap-2 text-[22px] leading-none text-burgundy sm:text-[25px] md:text-[30px]"
        >
          <PinnedBook className="size-8 md:size-9" />
          Bound and Found
        </Link>
        {/* The links have a line to themselves until there is room beside the
            name. Librarians have more of them. */}
        <div
          className={
            staff
              ? 'order-last w-full xl:order-none xl:w-auto'
              : me
                ? 'order-last w-full md:order-none md:w-auto'
                : undefined
          }
        >
          <NavLinks items={items} label="Main" kind="links" />
        </div>
        {staff && (
          <SideSwitch
            role={me.role === 'admin' ? 'admin' : 'librarian'}
            atDesk={atDesk}
            className="max-sm:hidden"
          />
        )}
        {me && (
          <div className="corner flex items-center gap-3">
            {/* A different bell on each side, so neither shows the other's. */}
            <Bell key={atDesk ? 'desk' : 'reader'} atDesk={atDesk} />
            <ProfileMenu me={me} atDesk={atDesk} />
          </div>
        )}
      </div>
    </header>
  );
}
