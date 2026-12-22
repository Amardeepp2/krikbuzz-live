export function SkeletonBlock({ className = '' }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-slate-800/70 ${className}`}
      aria-hidden="true"
    />
  );
}

export function ScoreboardSkeleton() {
  return (
    <div className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 space-y-4" aria-busy="true" aria-label="Loading scoreboard">
      <div className="flex justify-between items-center">
        <SkeletonBlock className="h-5 w-44" />
        <SkeletonBlock className="h-6 w-20 rounded-full" />
      </div>
      <div className="flex items-end gap-4">
        <SkeletonBlock className="h-12 w-36" />
        <SkeletonBlock className="h-6 w-24" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <SkeletonBlock className="h-14 w-full" />
        <SkeletonBlock className="h-14 w-full" />
        <SkeletonBlock className="h-14 w-full col-span-2 sm:col-span-1" />
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, idx) => (
        <SkeletonBlock key={idx} className="h-14 w-full" />
      ))}
    </div>
  );
}
