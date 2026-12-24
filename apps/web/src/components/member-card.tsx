import type { ReactNode } from 'react';
import type { Member, ReturnRecord, Role, Trust } from '@contract';
import { days, monthDate } from '@/lib/dates';
import { CAME_BACK, PUT_RIGHT, TRUST } from '@/lib/trust';
import { Portrait } from './portrait';

export const ROLES: Record<Role, string> = {
  admin: 'Admin',
  librarian: 'Librarian',
  reader: 'Reader',
};

interface Props {
  member: Member;
  /** Their name is a heading. This is which. */
  heading: 'h1' | 'h2';
}

/** Someone's membership card. It holds exactly what librarians may see. */
export function MemberCard({ member, heading: Name }: Props) {
  const { name, tag, bio, phone, email, returns } = member;
  return (
    <article className="membership">
      <p className="membership-top">
        <span>{ROLES[member.role]}</span>{' '}
        <span>In the club since {monthDate(member.joinedAt)}</span>
      </p>
      <div className="grid grid-cols-[84px_1fr] items-start gap-x-5 gap-y-4 p-5 sm:grid-cols-[120px_1fr] sm:gap-x-7">
        <div className="sm:row-span-2">
          <Portrait person={member} className="portrait" />
        </div>
        <div>
          <Name className="text-[28px] leading-tight wrap-anywhere">
            <bdi>{name}</bdi>
          </Name>
          {tag && <bdi className="tag mt-2">{tag}</bdi>}
        </div>
        <div className="col-span-2 sm:col-span-1">
          {bio && (
            <p
              dir="auto"
              className="mb-3 text-[18px] wrap-anywhere whitespace-pre-line"
            >
              {bio}
            </p>
          )}
          <dl>
            <Fact name="City">{member.cityName}</Fact>
            <Fact name="Likes to read">{member.reads}</Fact>
            <Fact name="Work">{member.occupation}</Fact>
            <Fact name="Phone">
              {phone && (
                <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>
              )}
            </Fact>
            <Fact name="Address">{member.address}</Fact>
            <Fact name="Email">
              <a href={`mailto:${email}`}>{email}</a>
            </Fact>
            <Fact name="Standing">
              <Standing {...member.trust} />
            </Fact>
            <Fact name="Lends">
              {member.booksLent > 0 &&
                (member.booksLent === 1
                  ? '1 book of their own'
                  : `${member.booksLent} books of their own`)}
            </Fact>
            <Fact name="Returns">
              {returns.returned + returns.overdue + returns.lost > 0 && (
                <Returns {...returns} />
              )}
            </Fact>
          </dl>
        </div>
      </div>
    </article>
  );
}

/** Points come from how books came back, and from lending books of their own. */
function Standing({ level, points }: Trust) {
  return (
    <>
      {level === 'low' ? (
        <span className="label-late">{TRUST.low}</span>
      ) : (
        TRUST[level]
      )}
      {level !== 'new' && `, ${points} ${points === 1 ? 'point' : 'points'}`}
    </>
  );
}

/** How they have done with the books they borrowed, and which came back late. */
function Returns({
  returned,
  late,
  overdue,
  lateReturns,
  good,
  lost,
  remarks,
}: ReturnRecord) {
  const older = late - lateReturns.length;
  return (
    <>
      {overdue > 0 && (
        <p>
          <span className="label-late">
            {overdue === 1
              ? '1 book overdue now'
              : `${overdue} books overdue now`}
          </span>
        </p>
      )}
      {returned > 0 && <p>{inWords(returned, late)}</p>}
      {late > 0 && (
        <ul className="mb-1 text-[16px] leading-snug text-slate">
          {lateReturns.map(({ requestId, title, daysLate, returnedAt }) => (
            <li key={requestId} className="mt-1">
              <bdi>{title}</bdi>, {days(daysLate)} late in{' '}
              {monthDate(returnedAt)}
            </li>
          ))}
          {older > 0 && <li className="mt-1">and {older} before that</li>}
        </ul>
      )}
      {good > 0 && (
        <p>
          {good} {CAME_BACK.good}
        </p>
      )}
      {lost > 0 && (
        <p>
          <span className="label-late">
            {lost === 1 ? '1 book lost' : `${lost} books lost`}
          </span>
        </p>
      )}
      {remarks.length > 0 && (
        <ul className="mb-1 text-[16px] leading-snug text-slate">
          {remarks.map(({ requestId, title, condition, note, settled, returnedAt }) => (
            <li key={requestId} className="mt-1">
              <bdi>{title}</bdi>, {CAME_BACK[condition]} in{' '}
              {monthDate(returnedAt)}
              {note && (
                <>
                  : “<bdi>{note}</bdi>”
                </>
              )}
              {settled && `. Put right: ${PUT_RIGHT[settled.as]}`}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function inWords(returned: number, late: number) {
  if (returned === 1) return `1 book returned, ${late ? 'late' : 'on time'}`;
  const how =
    late === 0
      ? 'all on time'
      : late === returned
        ? 'all late'
        : `${late} late`;
  return `${returned} books returned, ${how}`;
}

/** One ruled line of the card, left out when there is nothing to put on it. */
const Fact = ({ name, children }: { name: string; children: ReactNode }) =>
  children && (
    <div className="grid grid-cols-[104px_1fr] items-baseline gap-x-4 border-b border-slate/30 py-1.5">
      <dt className="text-[15px] text-slate">{name}</dt>
      <dd dir="auto" className="font-hand text-[18px] wrap-anywhere">
        {children}
      </dd>
    </div>
  );
