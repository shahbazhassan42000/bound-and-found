import type { Problem } from '@/lib/client-api';
import { CheckBox, Field } from './form';

interface Props {
  owner?: {
    ownerName: string;
    ownerContact: string | null;
    city: { name: string };
  };
  borrowDays: number;
  trustedOnly: boolean;
  cities: string[];
  problem: Problem | null;
}

/** Whose copy of a book it is, where they live, and for how long they lend it. */
export const OwnerFields = ({
  owner,
  borrowDays,
  trustedOnly,
  cities,
  problem,
}: Props) => (
  <>
    <Field
      label="Owner’s name"
      name="ownerName"
      required
      maxLength={120}
      defaultValue={owner?.ownerName}
      problem={problem}
    />
    <Field
      label="How to reach the owner (optional)"
      name="ownerContact"
      maxLength={160}
      defaultValue={owner?.ownerContact ?? ''}
      hint="A phone number or an email. Only librarians, and the reader who has the book, can see it."
      problem={problem}
    />
    <Field
      label="City the owner lives in"
      name="city"
      required
      minLength={2}
      maxLength={60}
      list="book-cities"
      defaultValue={owner?.city.name}
      hint="Readers in this city will see the book. A new city is added when you save."
      problem={problem}
    />
    <datalist id="book-cities">
      {cities.map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
    <Field
      label="Days it can be borrowed for"
      name="borrowDays"
      type="number"
      inputMode="numeric"
      required
      min={1}
      max={365}
      defaultValue={borrowDays}
      hint="Thirty is usual. Allow longer for a thick book."
      problem={problem}
    />
    <TrustedOnly defaultChecked={trustedOnly} />
  </>
);

/** For a book its owner would hate to lose. The offer form asks this too. */
export const TrustedOnly = ({
  defaultChecked,
}: {
  defaultChecked?: boolean;
}) => (
  <CheckBox
    name="trustedOnly"
    defaultChecked={defaultChecked}
    label="Lend it to trusted readers only"
    hint="Only readers with 10 points or more can ask for it. They earn them by bringing books back on time and in good condition, and by lending their own."
  />
);

/** An offer has the same facts, by other names. */
export const ownerFromOffer = (offer: {
  reader: { name: string };
  contact: string | null;
  city: string;
}) => ({
  ownerName: offer.reader.name,
  ownerContact: offer.contact,
  city: { name: offer.city },
});
