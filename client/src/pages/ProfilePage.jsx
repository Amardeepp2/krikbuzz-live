import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { User, Trophy, Target, Shield } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';
import { useAuthStore } from '../store/authStore.js';
import { EmptyState, ErrorState } from '../components/StateCards.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import { formatTime } from '../utils/format.js';

export function ProfilePage() {
  const { user, token } = useAuthStore();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-predictions', DEFAULT_MATCH_ID],
    queryFn: () => matchApi.getMyPredictions(DEFAULT_MATCH_ID),
    enabled: Boolean(token),
  });

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-12">
        <EmptyState
          icon={User}
          title="Sign in to view your profile"
          description="Track your total points, leaderboard rank, accuracy, and prediction history."
          action={
            <Link
              to="/login"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition"
            >
              Log in
            </Link>
          }
        />
      </div>
    );
  }

  const standing = data?.standing;
  const predictions = data?.predictions || [];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Identity card */}
      <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/20 border border-blue-500/40 text-lg font-extrabold text-blue-300">
            {user.name?.charAt(0)?.toUpperCase() || 'F'}
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">{user.name}</h1>
            <p className="text-xs text-slate-400">{user.email}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold uppercase text-blue-300">
          {user.role === 'admin' && <Shield className="h-3.5 w-3.5" aria-hidden="true" />}
          {user.role}
        </span>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Prediction statistics">
        {[
          { label: 'Rank', value: standing ? `#${standing.rank}` : '—', icon: Trophy },
          { label: 'Points', value: standing ? standing.totalPoints : 0, icon: Target },
          { label: 'Exact Hits', value: standing ? standing.correctPredictions : 0, icon: Target },
          { label: 'Accuracy', value: standing ? `${standing.accuracy}%` : '0%', icon: Trophy },
        ].map(({ label, value }) => (
          <div key={label} className="rounded-xl border border-[#1e2a47] bg-[#0e1526] p-4">
            <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-extrabold text-white tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      {/* Prediction history */}
      <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200 mb-4">
          Prediction History
        </h2>
        {isLoading && <ListSkeleton rows={4} />}
        {isError && <ErrorState message={error.message} onRetry={refetch} />}
        {!isLoading && !isError && predictions.length === 0 && (
          <EmptyState
            icon={Target}
            title="No predictions yet"
            description="Head to the live match centre to predict your first over."
            action={
              <Link
                to={`/match/${DEFAULT_MATCH_ID}`}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition"
              >
                Watch Live Match
              </Link>
            }
          />
        )}
        {!isLoading && !isError && predictions.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-[#1e2a47]">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Over</th>
                  <th scope="col" className="py-2 px-3 font-medium">Pick</th>
                  <th scope="col" className="py-2 px-3 font-medium">Status</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">Points</th>
                  <th scope="col" className="py-2 pl-3 font-medium text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a243d]">
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-200 tabular-nums">
                      C{p.cycleId} · Inn {p.innings} · Ov {p.over}
                    </td>
                    <td className="py-2.5 px-3 text-blue-300 font-semibold">{p.bucket}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          p.status === 'scored'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums text-white">
                      {p.status === 'scored' ? `+${p.points}` : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-slate-400 tabular-nums">
                      {formatTime(p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
