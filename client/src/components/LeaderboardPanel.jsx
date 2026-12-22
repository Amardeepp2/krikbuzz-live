import { Trophy } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { EmptyState, ErrorState } from './StateCards.jsx';
import { ListSkeleton } from './Skeleton.jsx';

const RANK_STYLE = {
  1: 'border-[#d4b060] bg-[#fbf5e8]',
  2: 'border-[#c5dad0] bg-[#eef5f1]',
  3: 'border-[#e6c4c4] bg-[#fef2f2]',
};

export function LeaderboardPanel({ entries, isLoading, isError, error, onRetry }) {
  const user = useAuthStore((s) => s.user);

  if (isLoading) return <ListSkeleton rows={5} />;
  if (isError) return <ErrorState message={error?.message} onRetry={onRetry} />;

  if (!entries || entries.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="Honour Board is empty"
        description="Predict an upcoming over to claim the top place."
      />
    );
  }

  const top3 = entries.slice(0, 3);
  const myEntry = user ? entries.find((e) => e.userId === user.id) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {top3.map((entry) => (
          <div
            key={entry.userId}
            className={`rounded-xl border p-3 ${RANK_STYLE[entry.rank] || 'border-[#e3ddd0] bg-[#f8f6f1]'}`}
          >
            <div className="flex items-center justify-between text-xs text-[#5c635e]">
              <span className="font-bold text-[#164232]">#{entry.rank}</span>
              <span className="tabular-nums">{entry.accuracy}% acc</span>
            </div>
            <p className="mt-1 font-editorial text-sm font-bold text-[#1c1f1d] truncate">{entry.name}</p>
            <p className="mt-0.5 font-editorial text-xl font-bold text-[#9b1c1c] tabular-nums">
              {entry.totalPoints} <span className="font-sans text-xs font-medium text-[#5c635e]">pts</span>
            </p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#e3ddd0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="text-[#5c635e] bg-[#f8f6f1] border-b border-[#e3ddd0]">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">Rank</th>
              <th scope="col" className="px-3 py-2 font-semibold">Member</th>
              <th scope="col" className="px-3 py-2 font-semibold text-right">Pts</th>
              <th scope="col" className="px-3 py-2 font-semibold text-right">Exact</th>
              <th scope="col" className="px-3 py-2 font-semibold text-right">Acc</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ede8dc]">
            {entries.map((entry) => {
              const isMe = user && entry.userId === user.id;
              return (
                <tr
                  key={entry.userId}
                  className={isMe ? 'bg-[#eef5f1] text-[#123326]' : 'text-[#1c1f1d]'}
                >
                  <td className="px-3 py-2.5 font-bold tabular-nums text-[#164232]">#{entry.rank}</td>
                  <td className="px-3 py-2.5 font-semibold truncate max-w-[140px]">
                    {entry.name}
                    {isMe && <span className="ml-1.5 text-[10px] font-bold text-[#9b1c1c]">(You)</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#9b1c1c]">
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
        <p className="text-xs text-[#5c635e] text-center">
          You are ranked <strong className="text-[#164232]">#{myEntry.rank}</strong> with{' '}
          <strong className="tabular-nums text-[#9b1c1c]">{myEntry.totalPoints}</strong> points.
        </p>
      )}
    </div>
  );
}
