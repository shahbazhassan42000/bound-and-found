import { RowsLoading } from '@/components/rows-loading';

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pt-11 pb-28">
      <RowsLoading label="Fetching your requests" />
    </div>
  );
}
