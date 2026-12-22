import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Radio, Target, MessageSquare, Bot } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';
import { LiveBadge } from '../components/StatusBadge.jsx';
import { ScoreboardSkeleton } from '../components/Skeleton.jsx';
import { ErrorState } from '../components/StateCards.jsx';
import { useAuthStore } from '../store/authStore.js';

export function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['scoreboard', DEFAULT_MATCH_ID],
    queryFn: () => matchApi.getScoreboard(DEFAULT_MATCH_ID),
    refetchInterval: 5000,
  });

  const sb = data?.scoreboard;

  return (
    <div className="space-y-10 py-3 sm:py-8">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f2c6c6] bg-[#fef2f2] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9b1c1c]">
            <span className="h-2 w-2 rounded-full bg-[#9b1c1c] live-dot" aria-hidden="true" />
            Always-Live Match Centre
          </div>

          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-[#164232] leading-[1.12]">
            Every ball recorded.{' '}
            <span className="text-[#9b1c1c]">Every over contested.</span>
          </h1>

          <p className="max-w-xl text-sm sm:text-base text-[#49514c] leading-relaxed">
            A real-time cricket broadcast centre styled on classic Test heritage — backed by persistent PostgreSQL scoring, race-free WebSocket replay, over predictions, moderated pavilion chat, and strictly grounded match statistics.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to={`/match/${DEFAULT_MATCH_ID}`}
              className="inline-flex items-center gap-2 rounded-xl bg-[#164232] px-5 py-3 text-sm font-semibold text-white hover:bg-[#103226] transition shadow-sm"
            >
              <Radio className="h-4 w-4 text-[#e7cfa0]" aria-hidden="true" />
              Open Match Centre
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {!user && (
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-xl border border-[#cfc7b6] bg-white px-5 py-3 text-sm font-semibold text-[#9b1c1c] hover:border-[#9b1c1c] hover:bg-[#fef2f2] transition"
              >
                Create Member Account
              </Link>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          {isLoading && <ScoreboardSkeleton />}
          {isError && (
            <ErrorState
              title="Live match unavailable"
              message={error.message}
              onRetry={refetch}
            />
          )}
          {sb && (
            <Link
              to={`/match/${DEFAULT_MATCH_ID}`}
              className="block pavilion-card rounded-2xl overflow-hidden hover:border-[#9b1c1c]/60 transition group"
            >
              <div className="bg-[#164232] text-white px-5 py-2.5 flex items-center justify-between gap-2 border-b-2 border-[#9b1c1c]">
                <LiveBadge paused={sb.status === 'paused'} />
                <span className="text-[11px] uppercase tracking-[0.12em] text-emerald-100/85 tabular-nums">
                  {sb.format} · Innings {sb.innings} · #{sb.lastSeq}
                </span>
              </div>

              <div className="p-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9b1c1c]">
                  {sb.name}
                </p>

                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#3f4641]">{sb.battingTeam}</p>
                    <p className="font-editorial text-4xl font-bold text-[#164232] tabular-nums mt-0.5">
                      {sb.runs}/{sb.wickets}
                      <span className="ml-2 font-sans text-base font-medium text-[#5c635e]">
                        ({sb.overs} ov)
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">
                      Run Rate
                    </p>
                    <p className="font-editorial text-2xl font-bold text-[#9b1c1c] tabular-nums">
                      {Number(sb.runRate || 0).toFixed(2)}
                    </p>
                  </div>
                </div>

                <div className="seam-rule mt-4 pt-3.5 flex items-center justify-between text-xs">
                  <span className="text-[#5c635e]">
                    At crease: <strong className="text-[#1c1f1d]">{sb.striker?.name || '-'}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#164232] group-hover:text-[#9b1c1c] group-hover:translate-x-0.5 transition">
                    Follow Ball-by-Ball
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </Link>
          )}
        </div>
      </section>

      <section className="seam-rule pt-8 grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Match centre features">
        {[
          {
            icon: Target,
            accent: 'text-[#9b1c1c] bg-[#fef2f2] border-[#f2c6c6]',
            title: 'Over Predictions',
            desc: 'Call 0–5, 6–10, or 11+ runs before each over locks. Earn 10 points for exact picks and climb the Honour Board.',
          },
          {
            icon: MessageSquare,
            accent: 'text-[#164232] bg-[#eef5f1] border-[#bfd7c9]',
            title: 'Pavilion Fan Chat',
            desc: 'React to boundaries and wickets live with per-user rate limiting and two-layer moderation.',
          },
          {
            icon: Bot,
            accent: 'text-[#7a5819] bg-[#fbf5e8] border-[#e2cb97]',
            title: 'Grounded Statistician',
            desc: 'Ask about top scorers, run rate, wickets, or recent overs. Every figure is verified from the official scorebook.',
          },
        ].map(({ icon: Icon, accent, title, desc }) => (
          <div key={title} className="pavilion-card rounded-2xl p-5 space-y-2.5">
            <span className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${accent}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-editorial text-base font-bold text-[#164232]">{title}</h2>
            <p className="text-xs text-[#5c635e] leading-relaxed">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
