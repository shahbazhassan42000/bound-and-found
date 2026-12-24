import Link from 'next/link';
import type { ManagedRequest } from '@contract';
import { TrustLabel } from './trust-label';

/** Who asked, and how to write to them. Their name opens their card. */
export const ReaderContact = ({
  reader,
}: {
  reader: ManagedRequest['reader'];
}) => (
  <>
    <Link href={`/manage/members/${reader.id}`} className="link">
      <bdi>{reader.name}</bdi>
    </Link>{' '}
    {reader.tag && (
      <>
        <bdi className="tag">{reader.tag}</bdi>{' '}
      </>
    )}
    <TrustLabel trust={reader.trust} />
    <a href={`mailto:${reader.email}`} className="link text-[15px] break-all">
      {reader.email}
    </a>
  </>
);

/** How many others asked to be told when it is back, if any did. */
export const WaitingForIt = ({
  watchers,
  className,
}: {
  watchers: number;
  className?: string;
}) =>
  watchers > 0 && (
    <p className={className}>
      {watchers === 1
        ? 'Another reader is waiting for it to come back.'
        : `${watchers} other readers are waiting for it to come back.`}
    </p>
  );

/** Whose book it is, and how to reach them. */
export const Owner = ({ book }: { book: ManagedRequest['book'] }) => (
  <>
    Belongs to <bdi>{book.ownerName}</bdi> in <bdi>{book.cityName}</bdi>
    {book.ownerContact && (
      <>
        , <bdi>{book.ownerContact}</bdi>
      </>
    )}
  </>
);
