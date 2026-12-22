import Link from 'next/link';
import type { Role } from '@contract';

interface Props {
  role: Exclude<Role, 'reader'>;
  atDesk: boolean;
  className?: string;
  onSwitch?: () => void;
}

/** Takes a librarian from the desk to the shelves, as a reader, and back. */
export const SideSwitch = ({
  role,
  atDesk,
  className = '',
  onSwitch,
}: Props) => (
  <nav aria-label="Use the library as" className={`switch ${className}`}>
    <Link
      href="/manage/requests"
      aria-current={atDesk ? 'true' : undefined}
      onClick={onSwitch}
    >
      {role === 'admin' ? 'Admin' : 'Librarian'}
    </Link>
    <Link
      href="/books"
      aria-current={atDesk ? undefined : 'true'}
      onClick={onSwitch}
    >
      Reader
    </Link>
  </nav>
);
