'use client';

import Link from 'next/link';
import { useRef } from 'react';
import type { Me } from '@contract';
import { Portrait } from './portrait';
import { SideSwitch } from './side-switch';
import { SignOut } from './sign-out';

const ITEM = 'block w-full py-2 text-left text-[17px] hover:text-burgundy';

/** Their picture in the corner, and what is theirs behind it. */
export function ProfileMenu({ me, atDesk }: { me: Me; atDesk: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = () => panel.current?.hidePopover();
  const profile = atDesk ? '/manage/account' : '/profile';
  const items = [
    { href: profile, label: 'My profile' },
    ...(atDesk ? [] : [{ href: '/requests', label: 'My requests' }]),
    { href: `${profile}#account`, label: 'Account settings' },
  ];

  return (
    <>
      <button
        type="button"
        className="rounded-full"
        popoverTarget="profile-panel"
        aria-label={`Your account, ${me.name}`}
      >
        <Portrait person={me} className="avatar" />
      </button>
      <div
        ref={panel}
        id="profile-panel"
        popover="auto"
        className="drop w-[290px]"
      >
        <p className="text-xl leading-tight wrap-anywhere">
          <bdi>{me.name}</bdi>
        </p>
        <p className="mt-0.5 text-[15px] break-all text-slate">{me.email}</p>
        {me.role !== 'reader' && (
          <SideSwitch
            role={me.role}
            atDesk={atDesk}
            className="mt-4 sm:hidden"
            onSwitch={close}
          />
        )}
        <ul className="mt-3 border-t border-mist pt-2">
          {items.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className={ITEM} onClick={close}>
                {label}
              </Link>
            </li>
          ))}
          <li>
            <SignOut className={ITEM} />
          </li>
        </ul>
      </div>
    </>
  );
}
