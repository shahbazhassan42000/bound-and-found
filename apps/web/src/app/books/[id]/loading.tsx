export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Fetching the book"
      className="mx-auto w-full max-w-[1000px] px-6 pt-10 pb-28"
    >
      <div className="ghost h-6 w-40" />
      <div className="mt-8 grid items-start gap-x-16 gap-y-12 md:grid-cols-[260px_1fr]">
        <div className="on-shelf">
          <div className="ghost h-[315px] w-[210px]" />
        </div>
        <div>
          <div className="ghost h-12 w-4/5" />
          <div className="ghost mt-4 h-6 w-2/5" />
          <div className="ghost mt-10 h-40 w-full" />
        </div>
      </div>
    </div>
  );
}
