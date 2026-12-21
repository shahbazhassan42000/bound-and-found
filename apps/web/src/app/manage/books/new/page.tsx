import type { Metadata } from 'next';
import Link from 'next/link';
import { getCities, requireStaff } from '@/lib/server-api';
import { AddBooks } from './add-books';

export const metadata: Metadata = { title: 'Add a book' };

export default async function NewBookPage() {
  await requireStaff();
  const cities = await getCities();
  return (
    <div className="mx-auto w-full max-w-[640px] px-6 pt-10 pb-28">
      <Link href="/manage/books" className="link text-[17px]">
        Back to all books
      </Link>
      <h1 className="mt-6 text-[34px]">Add a book</h1>
      <div className="mt-8">
        <AddBooks cities={cities.map(({ name }) => name)} />
      </div>
    </div>
  );
}
