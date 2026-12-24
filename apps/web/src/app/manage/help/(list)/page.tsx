import type { Metadata } from 'next';
import { ChatList } from '@/components/help/chat-list';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Questions' };

/** Every reader's chat. Those waiting for a librarian come first. */
export default async function QuestionsPage() {
  const me = await requireStaff();
  return <ChatList me={{ id: me.id }} />;
}
