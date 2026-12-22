import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, Play, Pause, RotateCw, Database, Cpu, Activity } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';
import { useAuthStore } from '../store/authStore.js';
import { useToastStore } from '../store/toastStore.js';
import { EmptyState, ErrorState } from '../components/StateCards.jsx';
import { ScoreboardSkeleton } from '../components/Skeleton.jsx';
import { LiveBadge } from '../components/StatusBadge.jsx';
import { BallBadge } from '../components/BallBadge.jsx';

function QuotaBar({ label, used, limit }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-semibold text-white tabular-nums">
          {used} / {limit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-blue-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function AdminPage() {
  const { user } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);
  const queryClient = useQueryClient();

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => matchApi.health(),
    refetchInterval: 5000,
    enabled: user?.role === 'admin',
  });

  const scoreboardQuery = useQuery({
    queryKey: ['scoreboard', DEFAULT_MATCH_ID],
    queryFn: () => matchApi.getScoreboard(DEFAULT_MATCH_ID),
    refetchInterval: 3000,
    enabled: user?.role === 'admin',
  });

  const simMutation = useMutation({
    mutationFn: (action) => matchApi.simulate(DEFAULT_MATCH_ID, action),
    onSuccess: (res) => {
      pushToast({
        tone: 'success',
        title: `Simulator ${res.action}d`,
        message: `Match status is now ${res.match.status}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['health'] });
      void queryClient.invalidateQueries({ queryKey: ['scoreboard', DEFAULT_MATCH_ID] });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Action failed', message: err.message });
    },
  });

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto py-12">
        <EmptyState
          icon={Shield}
          title="Admin Access Required"
          description={
            user
              ? 'Your account does not have administrator permissions to control the simulator.'
              : 'Sign in with an administrator account to access simulator controls and system telemetry.'
          }
          action={
            <Link
              to={user ? `/match/${DEFAULT_MATCH_ID}` : '/login'}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition"
            >
              {user ? 'Back to Live Match' : 'Log in'}
            </Link>
          }
        />
      </div>
    );
  }

  const health = healthQuery.data;
  const sb = scoreboardQuery.data?.scoreboard;
  const isPaused = sb?.status === 'paused';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Shield className="h-6 w-6 text-blue-400" aria-hidden="true" />
            Admin Console
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Monitor simulator health, storage usage, daily AI quotas, and delivery flow.
          </p>
        </div>
        {sb && <LiveBadge paused={isPaused} />}
      </div>

      {(healthQuery.isLoading || scoreboardQuery.isLoading) && <ScoreboardSkeleton />}
      {healthQuery.isError && (
        <ErrorState title="Health check failed" message={healthQuery.error.message} onRetry={healthQuery.refetch} />
      )}

      {/* Simulator Controls */}
      <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Simulator Controls ({DEFAULT_MATCH_ID})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              Current Score: <strong className="text-white">{sb ? `${sb.runs}/${sb.wickets} (${sb.overs} ov)` : '—'}</strong>
              {' · '}Sequence: <strong className="text-blue-300">#{sb?.lastSeq ?? 0}</strong>
              {' · '}Stalled:{' '}
              <strong className={health?.simulator?.stalled ? 'text-red-400' : 'text-emerald-400'}>
                {health?.simulator?.stalled ? 'Yes' : 'No'}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('start')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start
            </button>
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('pause')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 transition"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pause
            </button>
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('resume')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Resume
            </button>
          </div>
        </div>
      </section>

      {/* Storage & AI Quotas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Database className="h-4 w-4 text-blue-400" aria-hidden="true" />
            PostgreSQL Storage
          </h2>
          {health?.storage ? (
            <QuotaBar
              label={`Database Size (${health.storage.withinLimit ? 'Healthy' : 'Near limit'})`}
              used={health.storage.dbSizeMb}
              limit={health.storage.limitMb}
            />
          ) : (
            <p className="text-xs text-slate-400">Storage metrics unavailable.</p>
          )}
          <p className="text-xs text-slate-400">
            Status: <strong className="text-emerald-300">{health?.database || 'unknown'}</strong> · Uptime:{' '}
            <strong className="text-white tabular-nums">{health?.uptime ?? 0}s</strong>
          </p>
        </section>

        <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-violet-400" aria-hidden="true" />
            Daily AI Quotas ({health?.aiQuota?.day || 'UTC'})
          </h2>
          {health?.aiQuota ? (
            <div className="space-y-3">
              <QuotaBar label="Groq (primary)" used={health.aiQuota.providers?.groq ?? 0} limit={100} />
              <QuotaBar label="Gemini (failover)" used={health.aiQuota.providers?.gemini ?? 0} limit={20} />
              <QuotaBar label="Commentary (batched x10)" used={health.aiQuota.features?.commentary ?? 0} limit={60} />
              <QuotaBar label="Ask the Match (open)" used={health.aiQuota.features?.ask ?? 0} limit={20} />
              <QuotaBar label="Moderation (LLM layer)" used={health.aiQuota.features?.moderation ?? 0} limit={20} />
            </div>
          ) : (
            <p className="text-xs text-slate-400">Quota metrics unavailable.</p>
          )}
        </section>
      </div>

      {/* Recent simulator events */}
      <section className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5">
        <h2 className="text-sm font-bold text-white mb-3">Recent Simulator Events</h2>
        {!sb?.recentDeliveries?.length ? (
          <p className="text-xs text-slate-400">No recent deliveries yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {sb.recentDeliveries.slice(0, 9).map((d) => (
              <div
                key={d.seq}
                className="flex items-center gap-2.5 rounded-lg border border-[#1e2a47] bg-[#0a1020] px-3 py-2 text-xs"
              >
                <BallBadge ball={d} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-200 tabular-nums">
                    Seq #{d.seq} · {d.over}.{d.ball}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{d.commentary}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
