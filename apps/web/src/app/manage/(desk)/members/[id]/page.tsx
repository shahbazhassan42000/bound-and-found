import type { Metadata } from 'next';
import type { Member } from '@contract';
import { MemberCard } from '@/components/member-card';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Member' };

/** Who is asking for a book, or who else works here. */
export default async function MemberPage({
  params,
}: PageProps<'/manage/members/[id]'>) {
  const { id } = await params;
  const member = await read<Member>(
    `/api/manage/members/${encodeURIComponent(id)}`,
  );
  return (
    <div className="mx-auto max-w-[700px]">
      <MemberCard member={member} heading="h1" />
    </div>
  );
}
