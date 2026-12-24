import type { ReactNode } from 'react';
import type { RequestCounts } from '@contract';
import { NavLinks } from '@/components/nav-links';
import { read, requireStaff } from '@/lib/server-api';

export default async function DeskLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireStaff();
  const counts = await read<RequestCounts>('/api/manage/requests/counts');
  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-9 pb-28">
      <NavLinks
        kind="chips"
        label="Requests"
        items={[
          {
            href: '/manage/requests',
            label: 'To answer',
            count: counts.pending + counts.offers + counts.disputes,
          },
          {
            href: '/manage/loans',
            label: 'On loan',
            count: counts.lent,
            late: counts.overdue,
          },
          { href: '/manage/history', label: 'History' },
        ]}
      />
      <div className="mt-12">{children}</div>
    </div>
  );
}
