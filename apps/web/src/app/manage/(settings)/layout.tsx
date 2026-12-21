import type { ReactNode } from 'react';
import { NavLinks, type NavItem } from '@/components/nav-links';
import { requireStaff } from '@/lib/server-api';

const EVERYONE: NavItem[] = [
  { href: '/manage/alerts', label: 'Email alerts' },
  { href: '/manage/account', label: 'My profile' },
];
const ADMINS: NavItem[] = [
  { href: '/manage/librarians', label: 'Librarians' },
  { href: '/manage/sso', label: 'SAML sign-in' },
];

export default async function SettingsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const me = await requireStaff();
  return (
    <div className="mx-auto w-full max-w-[700px] px-6 pt-9 pb-28">
      <NavLinks
        kind="chips"
        label="Settings"
        items={me.role === 'admin' ? [...EVERYONE, ...ADMINS] : EVERYONE}
      />
      <div className="mt-12">{children}</div>
    </div>
  );
}
