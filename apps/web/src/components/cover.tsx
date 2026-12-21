const CLOTHS = ['slate', 'burgundy', 'ink'] as const;

interface Props {
  book: { id: number; title: string; author: string | null; coverUrl: string | null };
  /** Give it a width. The height follows. */
  className: string;
}

/**
 * A book's cover, or a plain cloth binding when there is no picture. The title
 * is always written beside it, so there is nothing here to read aloud.
 */
export function Cover({ book, className }: Props) {
  if (book.coverUrl) {
    return (
      <span className={`cover ${className}`}>
        <img src={book.coverUrl} alt="" loading="lazy" decoding="async" />
      </span>
    );
  }
  return (
    <span
      className={`cover cover-cloth ${className}`}
      data-cloth={CLOTHS[book.id % CLOTHS.length]}
      aria-hidden="true"
    >
      <span className="cover-stamping">
        <span className="line-clamp-6" dir="auto">
          {book.title}
        </span>
        <span className="truncate" dir="auto">
          {book.author}
        </span>
      </span>
    </span>
  );
}
