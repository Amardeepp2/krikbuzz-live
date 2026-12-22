import { Radio, Sparkles } from 'lucide-react';
import { BallBadge } from './BallBadge.jsx';
import { EmptyState } from './StateCards.jsx';
import { ListSkeleton } from './Skeleton.jsx';
import { formatOverLabel } from '../utils/format.js';

export function BallFeed({ balls, isLoading }) {
  if (isLoading) {
    return <ListSkeleton rows={5} />;
  }

  if (!balls || balls.length === 0) {
    return (
      <EmptyState
        icon={Radio}
        title="Waiting for the next delivery"
        description="Ball-by-ball updates stream automatically as soon as the simulator commits a delivery."
      />
    );
  }

  return (
    <ol className="space-y-2.5" aria-label="Ball-by-ball commentary">
      {balls.map((ball, index) => {
        const isLatest = index === 0;
        const aiGenerated = ball.commentaryStatus === 'generated';
        return (
          <li
            key={ball.seq}
            className={`rounded-xl border p-3.5 transition ${
              isLatest
                ? 'border-blue-500/50 bg-blue-500/10 animate-ball-in'
                : 'border-[#1e2a47] bg-[#0a1020]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center gap-1 shrink-0">
                <BallBadge ball={ball} />
                <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                  {formatOverLabel(ball)}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-200 truncate">
                    {ball.bowler} to {ball.batter}
                  </p>
                  <div className="flex items-center gap-1.5">
                    {aiGenerated && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 border border-violet-400/30 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        AI
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 tabular-nums">#{ball.seq}</span>
                  </div>
                </div>
                <p className="mt-1 text-sm text-slate-100 leading-snug">
                  {ball.commentary || `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}.`}
                </p>
                {!ball.isLegal && (
                  <p className="mt-1 text-[11px] font-medium text-amber-300">
                    Extra delivery ({ball.extraType}) — does not count as a legal ball
                  </p>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
