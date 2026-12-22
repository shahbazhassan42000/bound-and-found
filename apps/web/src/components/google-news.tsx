'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { FilledIn, GoogleDetail } from '@contract';
import { Problem, send } from '@/lib/client-api';
import type { FromGoogle } from '@/lib/google';

interface Props {
  /** What they have just been to Google for. Empty at any other time. */
  purpose: FromGoogle | '';
  path: string;
}

/** Fills in a profile once its owner is back from Google, and says with what. */
export function GoogleNews({ purpose, path }: Props) {
  const router = useRouter();
  const [news, setNews] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!purpose || started.current) return;
    started.current = true;
    void fillIn(purpose).then((result) => {
      setNews(result);
      // Loading the page again should not do this again.
      router.replace(path, { scroll: false });
      router.refresh();
    });
  }, [purpose, path, router]);

  const words = news ?? (purpose ? 'Looking in your Google account…' : null);
  return (
    <div role="status">
      {words && <p className="panel mb-8 text-center">{words}</p>}
    </div>
  );
}

const PARTS: Record<GoogleDetail, string> = {
  photo: 'your photo',
  phone: 'your phone number',
  address: 'your address',
  occupation: 'what you do',
  bio: 'your bio',
  gender: 'your gender',
  birthDate: 'your date of birth',
};
const list = new Intl.ListFormat('en-GB');

const CONNECTED =
  'Your Google account is connected. You can sign in with it from now on.';

async function fillIn(purpose: FromGoogle): Promise<string> {
  try {
    const { added } = await send<FilledIn>('POST', '/api/me/google/details');
    const what = list.format(added.map((part) => PARTS[part]));
    if (purpose === 'connected') {
      return what
        ? `Your Google account is connected, and we added ${what} from it.`
        : CONNECTED;
    }
    return what
      ? `We added ${what} from your Google account. Change anything that is not right.`
      : 'We found nothing new for your profile in your Google account.';
  } catch (error) {
    // The account is connected either way. The rest was only a bonus.
    if (purpose === 'connected') return CONNECTED;
    return error instanceof Problem
      ? error.message
      : 'We could not look in your Google account just now.';
  }
}
