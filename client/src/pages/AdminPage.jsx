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
        <span className="text-[#3f4641] font-medium">{label}</span>
        <span className="font-bold text-[#164232] tabular-nums">
          {used} / {limit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-[#e9e3d7] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-[#9b1c1c]' : pct >= 70 ? 'bg-[#a67c2e]' : 'bg-[#164232]'}`}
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
          title="Pavilion Admin Access Required"
          description={
            user
              ? 'Your account does not have administrator permissions to control the simulator.'
              : 'Sign in with an administrator account to access simulator controls and telemetry.'
          }
          action={
            <Link
              to={user ? `/match/${DEFAULT_MATCH_ID}` : '/login'}
              className="rounded-lg bg-[#164232] px-4 py-2 text-xs font-semibold text-white hover:bg-[#103226] transition"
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
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#164232] flex items-center gap-2">
            <Shield className="h-6 w-6 text-[#9b1c1c]" aria-hidden="true" />
            Pavilion Console
          </h1>
          <p className="text-xs text-[#5c635e] mt-1">
            Monitor simulator health, PostgreSQL storage, daily AI quotas, and delivery flow.
          </p>
        </div>
        {sb && <LiveBadge paused={isPaused} />}
      </div>

      {(healthQuery.isLoading || scoreboardQuery.isLoading) && <ScoreboardSkeleton />}
      {healthQuery.isError && (
        <ErrorState title="Health check failed" message={healthQuery.error.message} onRetry={healthQuery.refetch} />
      )}

      <section className="pavilion-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-base font-bold text-[#164232] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#9b1c1c]" aria-hidden="true" />
              Simulator Controls ({DEFAULT_MATCH_ID})
            </h2>
            <p className="text-xs text-[#5c635e] mt-0.5 tabular-nums">
              Current Score: <strong className="text-[#1c1f1d]">{sb ? `${sb.runs}/${sb.wickets} (${sb.overs} ov)` : '—'}</strong>
              {' · '}Sequence: <strong className="text-[#9b1c1c]">#{sb?.lastSeq ?? 0}</strong>
              {' · '}Stalled:{' '}
              <strong className={health?.simulator?.stalled ? 'text-[#9b1c1c]' : 'text-[#164232]'}>
                {health?.simulator?.stalled ? 'Yes' : 'No'}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('start')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#164232] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#103226] disabled:opacity-50 transition"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start
            </button>
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('pause')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#a67c2e] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#8b6621] disabled:opacity-50 transition"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pause
            </button>
            <button
              type="button"
              disabled={simMutation.isPending}
              onClick={() => simMutation.mutate('resume')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9b1c1c] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7f1d1d] disabled:opacity-50 transition"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Resume
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="pavilion-card rounded-2xl p-5 space-y-4">
          <h2 className="font-editorial text-base font-bold text-[#164232] flex items-center gap-2">
            <Database className="h-4 w-4 text-[#9b1c1c]" aria-hidden="true" />
            PostgreSQL Storage
          </h2>
          {health?.storage ? (
            <QuotaBar
              label={`Database Size (${health.storage.withinLimit ? 'Healthy' : 'Near limit'})`}
              used={health.storage.dbSizeMb}
              limit={health.storage.limitMb}
            />
          ) : (
            <p className="text-xs text-[#5c635e]">Storage metrics unavailable.</p>
          )}
          <p className="text-xs text-[#5c635e]">
            Status: <strong className="text-[#164232]">{health?.database || 'unknown'}</strong> · Uptime:{' '}
            <strong className="text-[#1c1f1d] tabular-nums">{health?.uptime ?? 0}s</strong>
          </p>
        </section>

        <section className="pavilion-card rounded-2xl p-5 space-y-3">
          <h2 className="font-editorial text-base font-bold text-[#164232] flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#9b1c1c]" aria-hidden="true" />
            Daily AI Quotas ({health?.aiQuota?.day || 'UTC'})
          </h2>
          {health?.aiQuota ? (
            <div className="space-y-3">
              <QuotaBar label="Groq (primary)" used={health.aiQuota.providers?.groq ?? 0} limit={100} />
              <QuotaBar label="Gemini (failover)" used={health.aiQuota.providers?.gemini ?? 0} limit={20} />
              <QuotaBar label="Commentary (batched ×10)" used={health.aiQuota.features?.commentary ?? 0} limit={60} />
              <QuotaBar label="Ask the Statistician" used={health.aiQuota.features?.ask ?? 0} limit={20} />
              <QuotaBar label="Moderation (LLM layer)" used={health.aiQuota.features?.moderation ?? 0} limit={20} />
            </div>
          ) : (
            <p className="text-xs text-[#5c635e]">Quota metrics unavailable.</p>
          )}
        </section>
      </div>

      <section className="pavilion-card rounded-2xl p-5">
        <h2 className="font-editorial text-base font-bold text-[#164232] mb-3">
          Recent Simulator Deliveries
        </h2>
        {!sb?.recentDeliveries?.length ? (
          <p className="text-xs text-[#5c635e]">No recent deliveries yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {sb.recentDeliveries.slice(0, 9).map((d) => (
              <div
                key={d.seq}
                className="flex items-center gap-2.5 rounded-lg border border-[#e3ddd0] bg-[#f8f6f1] px-3 py-2 text-xs"
              >
                <BallBadge ball={d} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#164232] tabular-nums">
                    Seq #{d.seq} · {d.over}.{d.ball}
                  </p>
                  <p className="text-[11px] text-[#5c635e] truncate">{d.commentary}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
