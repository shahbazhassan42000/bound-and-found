import type { Metadata } from 'next';
import Link from 'next/link';
import type { HelpChatReader } from '@contract';
import { DeskChat } from '@/components/help/desk-chat';
import { read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'A reader’s question' };

export default async function ChatPage({
  params,
}: PageProps<'/manage/help/[id]'>) {
  const [me, { id }] = await Promise.all([requireStaff(), params]);
  const reader = await read<HelpChatReader>(
    `/api/manage/help/chats/${encodeURIComponent(id)}/reader`,
  );
  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pt-7 pb-6">
      <p className="text-[15px]">
        <Link href="/manage/help" className="link">
          All questions
        </Link>
      </p>
      <h1 className="mt-2 text-[30px] leading-tight">
        <Link
          href={`/manage/members/${reader.id}`}
          className="hover:text-burgundy"
        >
          <bdi>{reader.name}</bdi>
        </Link>
      </h1>
      <p className="mb-3 text-[15px]">
        <a href={`mailto:${reader.email}`} className="link break-all">
          {reader.email}
        </a>
      </p>
      <DeskChat chatId={Number(id)} me={{ id: me.id }} readerId={reader.id} />
    </div>
  );
}
