import { Trophy } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { EmptyState, ErrorState } from './StateCards.jsx';
import { ListSkeleton } from './Skeleton.jsx';

const RANK_STYLE = {
  1: 'border-amber-400/50 bg-amber-500/10',
  2: 'border-slate-300/40 bg-slate-400/10',
  3: 'border-orange-400/40 bg-orange-500/10',
};

export function LeaderboardPanel({ entries, isLoading, isError, error, onRetry }) {
  const user = useAuthStore((s) => s.user);

  if (isLoading) return <ListSkeleton rows={5} />;
  if (isError) return <ErrorState message={error?.message} onRetry={onRetry} />;

  if (!entries || entries.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="No leaderboard entries yet"
        description="Make a prediction for an upcoming over to claim the top spot."
      />
    );
  }

  const top3 = entries.slice(0, 3);
  const myEntry = user ? entries.find((e) => e.userId === user.id) : null;

  return (
    <div className="space-y-4">
      {/* Top 3 highlight */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {top3.map((entry) => (
          <div
            key={entry.userId}
            className={`rounded-xl border p-3 ${RANK_STYLE[entry.rank] || 'border-[#1e2a47] bg-[#0a1020]'}`}
          >
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="font-bold">#{entry.rank}</span>
              <span className="tabular-nums">{entry.accuracy}% acc</span>
            </div>
            <p className="mt-1 text-sm font-bold text-white truncate">{entry.name}</p>
            <p className="mt-0.5 text-lg font-extrabold text-white tabular-nums">
              {entry.totalPoints} <span className="text-xs font-normal text-slate-400">pts</span>
            </p>
          </div>
        ))}
      </div>

      {/* Full ranked table */}
      <div className="overflow-x-auto rounded-xl border border-[#1e2a47] bg-[#0a1020]">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400 border-b border-[#1e2a47]">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Rank</th>
              <th scope="col" className="px-3 py-2 font-medium">Fan</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Pts</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Exact</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Acc</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a243d]">
            {entries.map((entry) => {
              const isMe = user && entry.userId === user.id;
              return (
                <tr
                  key={entry.userId}
                  className={isMe ? 'bg-blue-500/15 text-white' : 'text-slate-200'}
                >
                  <td className="px-3 py-2.5 font-bold tabular-nums">#{entry.rank}</td>
                  <td className="px-3 py-2.5 font-medium truncate max-w-[140px]">
                    {entry.name}
                    {isMe && <span className="ml-1.5 text-[10px] text-blue-300">(You)</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                    {entry.totalPoints}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {entry.correctPredictions}/{entry.scoredPredictions}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{entry.accuracy}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {myEntry && myEntry.rank > 3 && (
        <p className="text-xs text-blue-200 text-center">
          You are ranked <strong>#{myEntry.rank}</strong> with{' '}
          <strong className="tabular-nums">{myEntry.totalPoints}</strong> points.
        </p>
      )}
    </div>
  );
}
