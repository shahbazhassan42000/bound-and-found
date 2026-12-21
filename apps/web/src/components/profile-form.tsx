'use client';

import { useState } from 'react';
import type { Gender, Member, MyProfile } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { ChoiceChip, Field, FormProblem, TextArea } from './form';
import { PictureButton } from './picture-button';

export const GENDERS: Record<Gender, string> = {
  woman: 'Woman',
  man: 'Man',
  non_binary: 'Non-binary',
  other: 'Another gender',
};

interface Props {
  profile: MyProfile;
  /** Keeps the card above in step with what is on the form. */
  onType: (typed: Partial<Member>) => void;
  onSaved: (saved: MyProfile) => void;
  onLeave: () => void;
}

export function ProfileForm({ profile, onType, onSaved, onLeave }: Props) {
  const { busy, problem, submit } = useAction();
  const [photo, setPhoto] = useState<{ url: string | null; picture?: Blob }>({
    url: profile.photoUrl,
  });

  const changePhoto = (url: string | null, picture?: Blob) => {
    setPhoto({ url, picture });
    onType({ photoUrl: url });
  };

  return (
    <form
      className="mt-10 flex max-w-[560px] flex-col gap-7"
      onChange={(event) => onType(typedInto(event.currentTarget, profile))}
      onSubmit={submit(async (form) => {
        if (photo.picture) form.set('photo', photo.picture, 'photo.jpg');
        if (!photo.url) form.set('removePhoto', 'true');
        onSaved(await send<MyProfile>('PUT', '/api/me/profile', form));
      })}
    >
      <h2 ref={focusOnArrival} tabIndex={-1} className="text-[26px]">
        Edit my profile
      </h2>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <PictureButton
          onPicture={(picture, url) => changePhoto(url, picture)}
        >
          {photo.url ? 'Change my photo' : 'Add a photo'}
        </PictureButton>
        {photo.url && (
          <button
            type="button"
            className="link min-h-[44px] text-[17px]"
            onClick={() => changePhoto(null)}
          >
            Remove my photo
          </button>
        )}
      </div>
      <Field
        label="Full name"
        name="name"
        required
        minLength={2}
        maxLength={100}
        autoComplete="name"
        defaultValue={profile.name}
        problem={problem}
      />
      <Field
        label="Member tag (optional)"
        name="tag"
        maxLength={30}
        defaultValue={profile.tag ?? ''}
        hint="A few words shown beside your name, such as Night reader or Poetry shelf."
        problem={problem}
      />
      <TextArea
        label="Bio (optional)"
        name="bio"
        rows={4}
        maxLength={500}
        defaultValue={profile.bio ?? ''}
        hint="A few lines about yourself."
        problem={problem}
      />
      <Field
        label="What you like to read (optional)"
        name="reads"
        maxLength={200}
        defaultValue={profile.reads ?? ''}
        problem={problem}
      />
      <Field
        label="What you do (optional)"
        name="occupation"
        maxLength={80}
        autoComplete="organization-title"
        defaultValue={profile.occupation ?? ''}
        hint="Your work or your studies."
        problem={problem}
      />
      <Field
        label="Phone (optional)"
        name="phone"
        type="tel"
        maxLength={30}
        autoComplete="tel"
        defaultValue={profile.phone ?? ''}
        problem={problem}
      />
      <Field
        label="Address (optional)"
        name="address"
        maxLength={200}
        autoComplete="street-address"
        defaultValue={profile.address ?? ''}
        hint={
          profile.role === 'reader'
            ? 'Helps a librarian arrange how you get a book. To change your city, use the strip at the top of the page.'
            : 'Helps when a book has to be handed over.'
        }
        problem={problem}
      />

      <div className="card flex flex-col gap-6">
        <h3 className="text-[21px]">Only you can see these</h3>
        <fieldset>
          <legend className="label">Gender</legend>
          <div className="flex flex-wrap gap-3">
            {[...Object.entries(GENDERS), ['', 'Prefer not to say']].map(
              ([value, label]) => (
                <ChoiceChip
                  key={value}
                  name="gender"
                  value={value}
                  defaultChecked={value === (profile.gender ?? '')}
                >
                  {label}
                </ChoiceChip>
              ),
            )}
          </div>
        </fieldset>
        <Field
          label="Date of birth (optional)"
          name="birthDate"
          type="date"
          min="1900-01-01"
          max={clubDay()}
          autoComplete="bday"
          defaultValue={profile.birthDate ?? ''}
          hint="Your age is worked out from this."
          problem={problem}
        />
      </div>

      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Save my profile
        </button>
        <button type="button" className="btn btn-outline" onClick={onLeave}>
          Go back
        </button>
      </div>
    </form>
  );
}

/** Reads out the form's title, and starts the Tab key from the top of it. */
const focusOnArrival = (title: HTMLHeadingElement | null) => title?.focus();

function typedInto(form: HTMLFormElement, saved: Member): Partial<Member> {
  const values = new FormData(form);
  const words = (name: string) =>
    String(values.get(name) ?? '').trim() || null;
  return {
    name: words('name') ?? saved.name,
    tag: words('tag'),
    bio: words('bio'),
    reads: words('reads'),
    occupation: words('occupation'),
    phone: words('phone'),
    address: words('address'),
  };
}
