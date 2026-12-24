import type { Metadata } from 'next';
import type { ManagedFaq } from '@contract';
import { AnswerList } from '@/components/help/answer-list';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'What the bot knows' };

export default async function AnswersPage() {
  const answers = await read<ManagedFaq[]>('/api/manage/help/answers');
  return <AnswerList answers={answers} />;
}
