import type { ReactNode } from 'react';
import { NavLinks } from '@/components/nav-links';
import { requireStaff } from '@/lib/server-api';

export default async function HelpDeskLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireStaff();
  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-9 pb-28">
      <NavLinks
        kind="chips"
        label="Questions"
        items={[
          { href: '/manage/help', label: 'Chats', exact: true },
          { href: '/manage/help/answers', label: 'What the bot knows' },
        ]}
      />
      <div className="mt-12">{children}</div>
    </div>
  );
}
