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
          description="Track your total points, Honour Board rank, accuracy, and prediction ledger."
          action={
            <Link
              to="/login"
              className="rounded-lg bg-[#9b1c1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7f1d1d] transition"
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
      <section className="pavilion-card rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-[#164232]">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#164232] text-lg font-editorial font-bold text-[#e7cfa0]">
            {user.name?.charAt(0)?.toUpperCase() || 'F'}
          </div>
          <div>
            <h1 className="font-editorial text-xl font-bold text-[#164232]">{user.name}</h1>
            <p className="text-xs text-[#5c635e]">{user.email}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e2cb97] bg-[#fbf5e8] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#7a5819]">
          {user.role === 'admin' && <Shield className="h-3.5 w-3.5" aria-hidden="true" />}
          {user.role}
        </span>
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Prediction statistics">
        {[
          { label: 'Rank', value: standing ? `#${standing.rank}` : '—', icon: Trophy },
          { label: 'Points', value: standing ? standing.totalPoints : 0, icon: Target },
          { label: 'Exact Hits', value: standing ? standing.correctPredictions : 0, icon: Target },
          { label: 'Accuracy', value: standing ? `${standing.accuracy}%` : '0%', icon: Trophy },
        ].map(({ label, value }) => (
          <div key={label} className="pavilion-card rounded-xl p-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">{label}</p>
            <p className="mt-1 font-editorial text-2xl font-bold text-[#164232] tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <section className="pavilion-card rounded-2xl p-5">
        <h2 className="font-editorial text-base font-bold text-[#164232] mb-4">
          Prediction Ledger
        </h2>
        {isLoading && <ListSkeleton rows={4} />}
        {isError && <ErrorState message={error.message} onRetry={refetch} />}
        {!isLoading && !isError && predictions.length === 0 && (
          <EmptyState
            icon={Target}
            title="No predictions yet"
            description="Visit the Match Centre to call your first over."
            action={
              <Link
                to={`/match/${DEFAULT_MATCH_ID}`}
                className="rounded-lg bg-[#164232] px-4 py-2 text-xs font-semibold text-white hover:bg-[#103226] transition"
              >
                Open Match Centre
              </Link>
            }
          />
        )}
        {!isLoading && !isError && predictions.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#5c635e] border-b border-[#e3ddd0]">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-semibold">Over</th>
                  <th scope="col" className="py-2 px-3 font-semibold">Pick</th>
                  <th scope="col" className="py-2 px-3 font-semibold">Status</th>
                  <th scope="col" className="py-2 px-3 font-semibold text-right">Points</th>
                  <th scope="col" className="py-2 pl-3 font-semibold text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8dc]">
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#1c1f1d] tabular-nums">
                      C{p.cycleId} · Inn {p.innings} · Ov {p.over}
                    </td>
                    <td className="py-2.5 px-3 text-[#9b1c1c] font-bold">{p.bucket}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          p.status === 'scored'
                            ? 'bg-[#eef5f1] text-[#164232]'
                            : 'bg-[#fbf5e8] text-[#7a5819]'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[#164232]">
                      {p.status === 'scored' ? `+${p.points}` : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-[#5c635e] tabular-nums">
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
