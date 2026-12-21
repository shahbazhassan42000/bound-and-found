import type { ReactNode } from 'react';
import type { Member, Role } from '@contract';
import { monthDate } from '@/lib/dates';

const ROLES: Record<Role, string> = {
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
  const { name, photoUrl, tag, bio, phone, email } = member;
  return (
    <article className="membership">
      <p className="membership-top">
        <span>{ROLES[member.role]}</span>{' '}
        <span>In the club since {monthDate(member.joinedAt)}</span>
      </p>
      <div className="grid grid-cols-[84px_1fr] items-start gap-x-5 gap-y-4 p-5 sm:grid-cols-[120px_1fr] sm:gap-x-7">
        <div className="sm:row-span-2">
          {photoUrl ? (
            <img src={photoUrl} alt="" className="portrait" />
          ) : (
            <span className="portrait" aria-hidden="true">
              {[...name][0]}
            </span>
          )}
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
          </dl>
        </div>
      </div>
    </article>
  );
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
