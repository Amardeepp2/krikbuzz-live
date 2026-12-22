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
    <div className="space-y-8 py-2 sm:py-6">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 live-dot" aria-hidden="true" />
            Always-Live Demo Match Centre
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Every ball live. <br />
            <span className="text-blue-400">Predict, chat, and ask the match.</span>
          </h1>

          <p className="max-w-xl text-sm sm:text-base text-slate-300 leading-relaxed">
            Real-time cricket scores persisted in PostgreSQL, delivered over WebSockets with race-free replay, over-by-over predictions, moderated fan chat, and strictly grounded match AI.
          </p>

          <div className="flex flex-wrap gap-3">
            <Link
              to={`/match/${DEFAULT_MATCH_ID}`}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 transition shadow-sm"
            >
              <Radio className="h-4 w-4" aria-hidden="true" />
              Watch Live Match
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {!user && (
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-xl border border-[#243255] bg-[#0e1526] px-5 py-3 text-sm font-semibold text-slate-100 hover:border-slate-500 transition"
              >
                Create Free Account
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
              className="block rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 hover:border-blue-500/60 transition shadow-xl group"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <LiveBadge paused={sb.status === 'paused'} />
                <span className="text-xs text-slate-400">
                  {sb.format} · Innings {sb.innings} · Seq #{sb.lastSeq}
                </span>
              </div>

              <p className="text-xs font-semibold uppercase tracking-wide text-blue-300">
                {sb.name}
              </p>

              <div className="mt-3 flex items-baseline justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-200">{sb.battingTeam}</p>
                  <p className="text-4xl font-extrabold text-white tabular-nums mt-0.5">
                    {sb.runs}/{sb.wickets}
                    <span className="ml-2 text-base font-semibold text-slate-400">
                      ({sb.overs} ov)
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] uppercase text-slate-400">Run Rate</p>
                  <p className="text-xl font-bold text-emerald-300 tabular-nums">
                    {Number(sb.runRate || 0).toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#1e2a47] flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Striker: <strong className="text-slate-200">{sb.striker?.name || '-'}</strong>
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-blue-400 group-hover:translate-x-0.5 transition">
                  Open Match Centre
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Platform features">
        {[
          {
            icon: Target,
            title: 'Over Predictions',
            desc: 'Pick 0–5, 6–10, or 11+ runs before each over locks. Score 10 for exact hits and climb the real-time leaderboard.',
          },
          {
            icon: MessageSquare,
            title: 'Live Fan Chat',
            desc: 'React to boundaries and wickets in real time with rate limits and two-layer abuse moderation.',
          },
          {
            icon: Bot,
            title: 'Grounded Match AI',
            desc: 'Ask about top scorers, run rate, wickets, or recent overs. Every figure is verified against live database facts.',
          },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 space-y-2">
            <Icon className="h-5 w-5 text-blue-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">{title}</h2>
            <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
