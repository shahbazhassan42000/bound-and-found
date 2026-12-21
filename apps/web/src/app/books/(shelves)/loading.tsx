const HEIGHTS = [190, 172, 200, 182, 194, 168, 188, 178, 198, 174];

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Fetching the books"
      className="w-full px-6 pt-11 pb-28 md:px-[83px]"
    >
      <div className="ghost mx-auto h-12 w-64" />
      <div className="ghost mx-auto mt-7 h-11 w-full max-w-[560px]" />
      <div className="shelves mt-[107px]">
        {HEIGHTS.map((height) => (
          <div key={height}>
            <div className="on-shelf">
              <div className="ghost w-[128px]" style={{ height }} />
            </div>
            <div className="ghost mx-auto mt-4 h-5 w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}
