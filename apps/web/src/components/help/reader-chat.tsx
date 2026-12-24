'use client';

import type { Me } from '@contract';
import { Chat } from './chat';

/** A reader's own chat: the bot first, and librarians when it does not know. */
export const ReaderChat = ({
  me,
  className,
}: {
  me: Pick<Me, 'id'>;
  className?: string;
}) => (
  <Chat
    base="/api/help/chat"
    me={me}
    className={className}
    empty={
      <div className="text-[17px] leading-snug">
        <p className="font-hand text-[21px]">What would you like to know?</p>
        <p className="mt-2 text-slate">
          Ask in your own words, or record a voice note. The help bot answers
          straight away. If it does not know, a librarian will answer you here.
        </p>
      </div>
    }
  />
);
