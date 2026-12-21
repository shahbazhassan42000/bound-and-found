import Link from 'next/link';
import type { ManagedRequest } from '@contract';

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
    <a href={`mailto:${reader.email}`} className="link text-[15px] break-all">
      {reader.email}
    </a>
  </>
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
