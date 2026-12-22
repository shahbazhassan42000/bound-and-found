'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { askCityLater } from '@/lib/city';
import { isAtDesk } from '@/lib/paths';
import { type CityChoice, CityPicker } from './city-picker';
import { Dialog } from './dialog';

/**
 * The strip above everything that says which city's books are shown. Press it
 * to move. A visitor's first look at the front page opens it for them.
 */
export function CityBar({ asked, ...choice }: CityChoice & { asked: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [answered, setAnswered] = useState(asked);
  const firstVisit = !answered && pathname === '/';

  const close = () => {
    setOpen(false);
    setAnswered(true);
  };
  const notNow = () => {
    if (!choice.city) askCityLater();
    close();
  };

  // The desk looks after every city.
  if (isAtDesk(pathname)) return null;

  return (
    <>
      <button
        type="button"
        className="w-full bg-burgundy px-6 py-2 text-[15px] text-paper hover:bg-burgundy-dark focus-visible:-outline-offset-4 focus-visible:outline-paper"
        onClick={() => setOpen(true)}
      >
        {choice.city ? (
          <>
            You are in <bdi className="font-hand text-[17px]">{choice.city}</bdi>.{' '}
            <span className="underline underline-offset-[3px]">Change city</span>
          </>
        ) : (
          <span className="underline underline-offset-[3px]">
            Which city are you in?
          </span>
        )}
      </button>

      <Dialog
        open={open || firstVisit}
        onClose={notNow}
        title="Which city are you in?"
      >
        <p className="mt-2 mb-6 text-[17px] text-slate">
          Books are lent by hand, so you see the ones near you. You can change
          this at any time.
        </p>
        <CityPicker {...choice} onChosen={close} />
        <button type="button" className="link mt-5" onClick={notNow}>
          {choice.city ? 'Stay where I am' : 'Not now'}
        </button>
      </Dialog>
    </>
  );
}
