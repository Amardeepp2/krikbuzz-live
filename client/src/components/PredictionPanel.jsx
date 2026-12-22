import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Target, Trophy } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { useAuthStore } from '../store/authStore.js';
import { useToastStore } from '../store/toastStore.js';
import { EmptyState, ErrorState } from './StateCards.jsx';
import { ListSkeleton } from './Skeleton.jsx';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { id: '6-10', label: '6–10 runs', hint: 'Balanced over' },
  { id: '11+', label: '11+ runs', hint: 'Big over' },
];

export function PredictionPanel({ matchId, scoreboard }) {
  const { user, token } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);
  const queryClient = useQueryClient();
  const [selectedBucket, setSelectedBucket] = useState('6-10');

  const currentInnings = scoreboard?.innings ?? 1;
  const currentOverNumber = scoreboard?.currentOver?.over ?? 1;
  const currentOverStarted = (scoreboard?.currentOver?.deliveries?.length ?? 0) > 0;
  const totalOvers = scoreboard?.totalOvers ?? 20;

  // Target the next unstarted over cleanly
  const targetInnings =
    currentOverStarted && currentOverNumber >= totalOvers && currentInnings === 1
      ? 2
      : currentInnings;
  const targetOver =
    targetInnings !== currentInnings
      ? 1
      : currentOverStarted
        ? currentOverNumber + 1
        : currentOverNumber;
  const canTargetOver = targetOver <= totalOvers;

  const {
    data: myData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['my-predictions', matchId],
    queryFn: () => matchApi.getMyPredictions(matchId),
    enabled: Boolean(token),
  });

  const existingForTarget = (myData?.predictions || []).find(
    (p) =>
      p.cycleId === scoreboard?.cycleId &&
      p.innings === targetInnings &&
      p.over === targetOver,
  );

  const mutation = useMutation({
    mutationFn: (payload) => matchApi.submitPrediction(matchId, payload),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: 'Prediction locked in',
        message: `Innings ${targetInnings}, Over ${targetOver}: ${selectedBucket} runs.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
      void queryClient.invalidateQueries({ queryKey: ['leaderboard', matchId] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Prediction rejected',
        message: err.message,
      });
    },
  });

  const isLocked = !canTargetOver || Boolean(existingForTarget);

  if (!user) {
    return (
      <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] p-5 text-center space-y-3">
        <Target className="h-7 w-7 text-blue-400 mx-auto" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-white">Predict the Next Over</h3>
        <p className="text-xs text-slate-400">
          Sign in to predict runs in Over {targetOver}. Exact: 10 pts · Adjacent: 3 pts.
        </p>
        <div className="flex justify-center gap-2">
          <Link
            to="/login"
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
          >
            Sign up
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Predict Innings {targetInnings}, Over {canTargetOver ? targetOver : '-'}
            </h3>
            <p className="text-xs text-slate-400">
              Exact: <span className="text-emerald-300 font-semibold">10 pts</span> · Adjacent:{' '}
              <span className="text-blue-300 font-semibold">3 pts</span> · Miss: 0 pts
            </p>
          </div>
          {isLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 border border-slate-700 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {existingForTarget ? 'Submitted' : 'Locked'}
            </span>
          )}
        </div>

        <fieldset disabled={isLocked || mutation.isPending} className="grid grid-cols-3 gap-2">
          <legend className="sr-only">Select predicted runs bucket</legend>
          {BUCKETS.map((b) => {
            const active = selectedBucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedBucket(b.id)}
                className={`rounded-xl border p-2.5 text-center transition disabled:opacity-50 ${
                  active
                    ? 'border-blue-500 bg-blue-500/20 text-white'
                    : 'border-[#243255] bg-[#0e1526] text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="text-xs sm:text-sm font-bold">{b.label}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{b.hint}</div>
              </button>
            );
          })}
        </fieldset>

        {existingForTarget ? (
          <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
            Your prediction for Over {targetOver}: <strong>{existingForTarget.bucket} runs</strong>. Results post automatically when the over completes.
          </p>
        ) : (
          <button
            type="button"
            disabled={isLocked || mutation.isPending}
            onClick={() =>
              mutation.mutate({
                innings: targetInnings,
                over: targetOver,
                bucket: selectedBucket,
              })
            }
            className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition"
          >
            {mutation.isPending
              ? 'Submitting...'
              : canTargetOver
                ? `Submit Prediction (${selectedBucket})`
                : 'Waiting for Next Cycle'}
          </button>
        )}

        {mutation.isError && (
          <p className="text-xs text-red-300" role="alert">
            {mutation.error.message}
          </p>
        )}
      </div>

      {/* Standing summary */}
      {myData?.standing && (
        <div className="flex items-center justify-between rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 text-blue-200 font-medium">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Your Rank: <strong className="text-white">#{myData.standing.rank}</strong>
          </span>
          <span className="text-white font-bold tabular-nums">
            {myData.standing.totalPoints} pts ({myData.standing.accuracy}%)
          </span>
        </div>
      )}

      {/* Recent history */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
          Your Recent Predictions
        </h4>
        {isLoading && <ListSkeleton rows={3} />}
        {isError && <ErrorState message={error.message} onRetry={refetch} />}
        {!isLoading && !isError && (!myData?.predictions || myData.predictions.length === 0) && (
          <EmptyState
            icon={Target}
            title="No predictions yet"
            description="Submit a bucket above to appear on the live leaderboard."
          />
        )}
        {!isLoading && !isError && myData?.predictions?.length > 0 && (
          <ul className="space-y-2">
            {myData.predictions.slice(0, 6).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[#1e2a47] bg-[#0a1020] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-200">
                    C{p.cycleId} · Inn {p.innings} · Ov {p.over}
                  </span>
                  <span className="ml-2 text-blue-300 font-medium">{p.bucket}</span>
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`font-bold tabular-nums ${
                      p.points === 10
                        ? 'text-emerald-400'
                        : p.points === 3
                          ? 'text-blue-300'
                          : 'text-slate-500'
                    }`}
                  >
                    +{p.points} pts
                  </span>
                ) : (
                  <span className="text-amber-300">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
