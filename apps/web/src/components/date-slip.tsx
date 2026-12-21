import { stampDate } from '@/lib/dates';

interface Props {
  dueAt: string | Date;
  overdue?: boolean;
  /** Dates stamped by earlier borrowers. Only for show. */
  earlier?: Date[];
}

/** The slip inside a library book, stamped with the day it is due back. */
export function DateSlip({ dueAt, overdue = false, earlier = [] }: Props) {
  return (
    <div className="slip">
      <p className="slip-title">Date due</p>
      <div className="slip-lines">
        {earlier.map((date) => (
          <p key={date.toISOString()} className="stamp-old" aria-hidden="true">
            {stampDate(date)}
          </p>
        ))}
        <p>
          <time
            dateTime={new Date(dueAt).toISOString()}
            className={overdue ? 'stamp stamp-late' : 'stamp'}
          >
            {stampDate(dueAt)}
          </time>
        </p>
      </div>
    </div>
  );
}

export const OverdueLabel = () => (
  <span className="label-late">Overdue return</span>
);
