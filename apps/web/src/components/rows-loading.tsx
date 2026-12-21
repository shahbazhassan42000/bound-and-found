/** Stands in for a list while it is fetched. */
export function RowsLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label}>
      <div className="ghost h-10 w-64" />
      <div className="mt-8 flex flex-col gap-5">
        {[1, 2, 3].map((row) => (
          <div key={row} className="ghost h-36 w-full" />
        ))}
      </div>
    </div>
  );
}
