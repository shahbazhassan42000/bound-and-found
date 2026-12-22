import { RowsLoading } from '@/components/rows-loading';

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[748px] px-6 pt-10 pb-28">
      <RowsLoading label="Fetching their card" />
    </div>
  );
}
