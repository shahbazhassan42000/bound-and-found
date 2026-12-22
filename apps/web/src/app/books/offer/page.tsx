import type { Metadata } from 'next';
import type { MyProfile } from '@contract';
import { NarrowPage } from '@/components/narrow-page';
import { getCities, read, requireSignedIn } from '@/lib/server-api';
import { OfferForm } from './offer-form';

export const metadata: Metadata = { title: 'Lend a book of yours' };

/** A reader asks the librarians to put a book of their own on the shelf. */
export default async function OfferPage() {
  const me = await requireSignedIn('/books/offer');
  const [profile, cities] = await Promise.all([
    read<MyProfile>('/api/me/profile'),
    getCities(),
  ]);
  return (
    <NarrowPage
      title="Lend a book of yours"
      intro="Tell the librarians about a book you would lend to other readers. One of them will put it on the shelf, and we will email you when they do."
    >
      <OfferForm
        city={me.city?.name ?? ''}
        contact={profile.phone ?? ''}
        cities={cities.map(({ name }) => name)}
      />
    </NarrowPage>
  );
}
