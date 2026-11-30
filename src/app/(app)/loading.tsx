/** Shown while a signed-in page loads its data. */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="bg-line/70 mb-6 h-8 w-56 rounded-lg" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-surface ring-line h-24 rounded-xl ring-1"
          />
        ))}
      </div>
      <div className="bg-surface ring-line mt-6 h-72 rounded-xl ring-1" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
