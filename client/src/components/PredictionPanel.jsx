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
  { id: '6-10', label: '6–10 runs', hint: 'Balanced' },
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
      <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] p-5 text-center space-y-3">
        <Target className="h-7 w-7 text-[#9b1c1c] mx-auto" aria-hidden="true" />
        <h3 className="font-editorial text-base font-bold text-[#164232]">Predict the Next Over</h3>
        <p className="text-xs text-[#5c635e]">
          Sign in to call runs in Over {targetOver}. Exact: 10 pts · Adjacent: 3 pts.
        </p>
        <div className="flex justify-center gap-2">
          <Link
            to="/login"
            className="rounded-lg bg-[#9b1c1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7f1d1d] transition"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="rounded-lg border border-[#cfc7b6] bg-white px-4 py-2 text-xs font-semibold text-[#1c1f1d] hover:bg-[#f2eee6] transition"
          >
            Sign up
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-sm font-bold text-[#164232]">
              Call Innings {targetInnings}, Over {canTargetOver ? targetOver : '-'}
            </h3>
            <p className="text-xs text-[#5c635e]">
              Exact: <span className="text-[#164232] font-bold">10 pts</span> · Adjacent:{' '}
              <span className="text-[#7a5819] font-bold">3 pts</span> · Miss: 0 pts
            </p>
          </div>
          {isLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#d6cebe] px-2.5 py-0.5 text-[11px] font-semibold text-[#5c635e]">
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
                    ? 'border-[#9b1c1c] bg-[#9b1c1c] text-white shadow-xs'
                    : 'border-[#d6cebe] bg-white text-[#1c1f1d] hover:border-[#164232]'
                }`}
              >
                <div className="text-xs sm:text-sm font-bold">{b.label}</div>
                <div className={`text-[10px] mt-0.5 ${active ? 'text-red-100' : 'text-[#5c635e]'}`}>
                  {b.hint}
                </div>
              </button>
            );
          })}
        </fieldset>

        {existingForTarget ? (
          <p className="text-xs text-[#123326] bg-[#eef5f1] border border-[#bfd7c9] rounded-lg px-3 py-2">
            Your call for Over {targetOver}: <strong>{existingForTarget.bucket} runs</strong>. Scored automatically at over completion.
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
            className="w-full rounded-lg bg-[#164232] py-2.5 text-xs font-semibold text-white hover:bg-[#103226] disabled:opacity-50 transition"
          >
            {mutation.isPending
              ? 'Submitting...'
              : canTargetOver
                ? `Lock Prediction (${selectedBucket})`
                : 'Waiting for Next Cycle'}
          </button>
        )}

        {mutation.isError && (
          <p className="text-xs text-[#9b1c1c]" role="alert">
            {mutation.error.message}
          </p>
        )}
      </div>

      {myData?.standing && (
        <div className="flex items-center justify-between rounded-xl border border-[#e2cb97] bg-[#fbf5e8] px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#5c4314] font-semibold">
            <Trophy className="h-3.5 w-3.5 text-[#a67c2e]" aria-hidden="true" />
            Your Rank: <strong className="text-[#1c1f1d]">#{myData.standing.rank}</strong>
          </span>
          <span className="text-[#164232] font-bold tabular-nums">
            {myData.standing.totalPoints} pts ({myData.standing.accuracy}%)
          </span>
        </div>
      )}

      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5c635e] mb-2">
          Your Recent Predictions
        </h4>
        {isLoading && <ListSkeleton rows={3} />}
        {isError && <ErrorState message={error.message} onRetry={refetch} />}
        {!isLoading && !isError && (!myData?.predictions || myData.predictions.length === 0) && (
          <EmptyState
            icon={Target}
            title="No predictions yet"
            description="Lock in a bucket above to enter the Honour Board."
          />
        )}
        {!isLoading && !isError && myData?.predictions?.length > 0 && (
          <ul className="space-y-2">
            {myData.predictions.slice(0, 6).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[#e3ddd0] bg-white px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#1c1f1d]">
                    C{p.cycleId} · Inn {p.innings} · Ov {p.over}
                  </span>
                  <span className="ml-2 text-[#9b1c1c] font-semibold">{p.bucket}</span>
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`font-bold tabular-nums ${
                      p.points === 10
                        ? 'text-[#164232]'
                        : p.points === 3
                          ? 'text-[#a67c2e]'
                          : 'text-[#787f7a]'
                    }`}
                  >
                    +{p.points} pts
                  </span>
                ) : (
                  <span className="text-[#a67c2e] font-medium">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
