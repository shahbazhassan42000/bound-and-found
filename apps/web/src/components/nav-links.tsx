'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem {
  href: string;
  label: string;
  /** Other addresses that count as being on this page. */
  also?: string[];
  /** Not on this page when at an address below it. */
  exact?: boolean;
  count?: number;
  /** How many of those are overdue. */
  late?: number;
}

interface Props {
  items: NavItem[];
  label: string;
  /** The header's plain links, or the chips that split a section. */
  kind: 'links' | 'chips';
}

export function NavLinks({ items, label, kind }: Props) {
  const pathname = usePathname();
  const isHere = ({ href, also = [], exact }: NavItem) =>
    [href, ...also].some(
      (path) =>
        pathname === path || (!exact && pathname.startsWith(`${path}/`)),
    );

  return (
    <nav
      aria-label={label}
      className={
        kind === 'chips'
          ? 'flex flex-wrap justify-center gap-x-[18px] gap-y-3'
          : 'flex flex-wrap gap-x-6 gap-y-1 text-base md:gap-x-[42px] md:text-[17px]'
      }
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isHere(item) ? 'page' : undefined}
          className={
            kind === 'chips'
              ? 'chip'
              : 'py-1 text-slate underline-offset-[6px] hover:text-burgundy aria-[current=page]:text-burgundy aria-[current=page]:underline'
          }
        >
          {item.label}
          {Boolean(item.count) && (
            <span className="font-hand text-[17px]">{item.count}</span>
          )}
          {Boolean(item.late) && (
            <span className="label-late">{item.late} overdue</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
