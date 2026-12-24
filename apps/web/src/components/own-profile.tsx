'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Member, MyProfile } from '@contract';
import { birthday } from '@/lib/dates';
import { goToGoogle } from '@/lib/google';
import { Saved } from './form';
import { GoogleButton } from './google-button';
import { MemberCard } from './member-card';
import { GENDERS, ProfileForm } from './profile-form';

interface Props {
  profile: MyProfile;
  heading: 'h1' | 'h2';
  /** Null if the club has not set up signing in with Google. */
  google: {
    /** The page this is on, to come back to. */
    path: string;
    /** What to ask Google for. */
    scopes: string[];
    connected: boolean;
  } | null;
}

/** Someone's own card, and the form that fills it in as they type. */
export function OwnProfile({ profile: fromPage, heading, google }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState(fromPage);
  /** What they have typed so far. Null while the form is closed. */
  const [draft, setDraft] = useState<Partial<Member> | null>(null);
  const [closed, setClosed] = useState<'saved' | 'unchanged' | null>(null);

  // The page sends it again after other changes, such as moving city.
  const [lastFromPage, setLastFromPage] = useState(fromPage);
  if (lastFromPage !== fromPage) {
    setLastFromPage(fromPage);
    setProfile(fromPage);
  }

  const close = (how: 'saved' | 'unchanged') => {
    setDraft(null);
    setClosed(how);
  };

  const { photoUrl, tag, bio, reads, gender, birthDate, age } = profile;
  const isBare = !photoUrl && !tag && !bio && !reads;
  const googleCouldAdd = [
    photoUrl,
    bio,
    gender,
    birthDate,
    profile.phone,
    profile.address,
    profile.occupation,
  ].includes(null);

  return (
    <div>
      <MemberCard member={{ ...profile, ...draft }} heading={heading} />
      <p className="hint">
        {profile.role === 'reader'
          ? 'Librarians see this card when you ask for a book.'
          : 'The other librarians can see this card.'}
        {isBare &&
          !draft &&
          ' Add a photo, a member tag or a few words about yourself.'}
      </p>
      <p className="hint">
        Your standing goes up when you bring books back on time and in good
        condition, and when you{' '}
        <Link href="/books/offer" className="link">
          lend a book of your own
        </Link>
        . It goes down when a book is late, damaged or lost. If you repair or
        replace a book, or a remark is not right, tell a librarian.
        {profile.trust.level === 'low' &&
          ' While it is low, you can ask for one book at a time, for up to 14 days.'}
      </p>
      {draft ? (
        <ProfileForm
          profile={profile}
          onType={(typed) => setDraft((before) => ({ ...before, ...typed }))}
          onSaved={(saved) => {
            setProfile(saved);
            close('saved');
            router.refresh();
          }}
          onLeave={() => close('unchanged')}
        />
      ) : (
        <>
          {(gender || birthDate) && (
            <div className="mt-6 text-[17px]">
              <p className="label">Only you can see</p>
              <dl className="flex flex-wrap gap-x-9 gap-y-1">
                {gender && <Fact name="Gender" value={GENDERS[gender]} />}
                {birthDate && (
                  <Fact name="Date of birth" value={birthday(birthDate)} />
                )}
                {age !== null && <Fact name="Age" value={age} />}
              </dl>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-4">
            <button
              type="button"
              className="btn btn-solid"
              // Back to where they were, once the form has gone.
              autoFocus={closed !== null}
              onClick={() => {
                setDraft({});
                setClosed(null);
              }}
            >
              Edit my profile
            </button>
            {google && googleCouldAdd && (
              <GoogleButton
                onGo={() => goToGoogle(google.path, 'details', google.scopes)}
              >
                Fill it in from Google
              </GoogleButton>
            )}
          </div>
          {google && googleCouldAdd && (
            <p className="hint">
              Google asks what you would like to share, such as your phone
              number or date of birth. We only add what is missing here.
              {!google.connected &&
                ' It also connects your Google account, so you can sign in with it.'}
            </p>
          )}
        </>
      )}
      <p className="mt-2">
        <Saved shown={closed === 'saved'}>Your profile is saved</Saved>
      </p>
    </div>
  );
}

const Fact = ({ name, value }: { name: string; value: string | number }) => (
  <div className="flex gap-2">
    <dt className="text-slate">{name}</dt>
    <dd>{value}</dd>
  </div>
);
