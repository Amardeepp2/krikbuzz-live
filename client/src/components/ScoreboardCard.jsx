import { BallBadge } from './BallBadge.jsx';
import { ConnectionStatus, LiveBadge } from './StatusBadge.jsx';

export function ScoreboardCard({ scoreboard, wsStatus, lastSeq }) {
  if (!scoreboard) return null;

  const isPaused = scoreboard.status === 'paused';
  const currentDeliveries = scoreboard.currentOver?.deliveries || [];

  return (
    <section
      className="pavilion-card rounded-2xl overflow-hidden"
      aria-label="Live scoreboard"
    >
      {/* Pavilion top trim bar */}
      <div className="bg-[#164232] text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#9b1c1c]">
        <div className="flex items-center gap-2.5 min-w-0">
          <LiveBadge paused={isPaused} />
          <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-100/90 truncate">
            {scoreboard.format} · Cycle #{scoreboard.cycleId} · Innings {scoreboard.innings}
          </span>
        </div>
        <ConnectionStatus status={wsStatus} lastSeq={lastSeq || scoreboard.lastSeq} />
      </div>

      <div className="p-4 sm:p-6">
        {/* Main score readout */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#9b1c1c]">
              {scoreboard.battingTeam}
            </p>
            <div className="mt-1 flex items-baseline gap-3" aria-live="polite" aria-atomic="true">
              <h1 className="font-editorial text-5xl sm:text-6xl font-bold tracking-tight text-[#164232] tabular-nums">
                {scoreboard.runs}/{scoreboard.wickets}
              </h1>
              <span className="text-lg sm:text-xl font-semibold text-[#5c635e] tabular-nums">
                ({scoreboard.overs} ov)
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#5c635e]">
              vs <span className="font-medium text-[#1c1f1d]">{scoreboard.bowlingTeam}</span>
              {' · '}Extras:{' '}
              <span className="font-semibold text-[#1c1f1d] tabular-nums">
                {scoreboard.extras?.total ?? 0}
              </span>
              {scoreboard.extras && (
                <span className="text-[#787f7a]">
                  {' '}
                  (WD {scoreboard.extras.wides}, NB {scoreboard.extras.noBalls}, B {scoreboard.extras.byes}, LB {scoreboard.extras.legByes})
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 sm:gap-2.5">
            <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] px-4 py-2 text-center min-w-[82px]">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">CRR</p>
              <p className="font-editorial text-xl font-bold text-[#164232] tabular-nums">
                {Number(scoreboard.runRate || 0).toFixed(2)}
              </p>
            </div>
            {scoreboard.innings === 2 && scoreboard.target !== null && (
              <>
                <div className="rounded-xl border border-[#f2c6c6] bg-[#fef2f2] px-4 py-2 text-center min-w-[82px]">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#9b1c1c]">Target</p>
                  <p className="font-editorial text-xl font-bold text-[#7f1d1d] tabular-nums">
                    {scoreboard.target}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2cb97] bg-[#fbf5e8] px-4 py-2 text-center min-w-[82px]">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7a5819]">RRR</p>
                  <p className="font-editorial text-xl font-bold text-[#7a5819] tabular-nums">
                    {Number(scoreboard.requiredRunRate || 0).toFixed(2)}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {scoreboard.innings === 2 && scoreboard.runsRequired !== null && (
          <p className="mb-4 text-xs font-medium text-[#7f1d1d] bg-[#fef2f2] border border-[#f2c6c6] rounded-lg px-3 py-2">
            {scoreboard.runsRequired === 0
              ? `${scoreboard.battingTeam} reached the target!`
              : `${scoreboard.battingTeam} require ${scoreboard.runsRequired} more run${scoreboard.runsRequired === 1 ? '' : 's'} from ${scoreboard.ballsRemaining} ball${scoreboard.ballsRemaining === 1 ? '' : 's'} to win.`}
          </p>
        )}

        {/* Seam-stitched divider */}
        <div className="seam-rule pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">On Strike</p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="font-semibold text-[#1c1f1d] truncate">
                {scoreboard.striker?.name || '-'} <span className="text-[#9b1c1c]">*</span>
              </p>
              <p className="text-sm font-bold text-[#164232] tabular-nums shrink-0">
                {scoreboard.striker?.runs ?? 0}
                <span className="text-xs font-normal text-[#5c635e]">
                  ({scoreboard.striker?.balls ?? 0})
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">Non-Striker</p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="font-semibold text-[#3f4641] truncate">{scoreboard.nonStriker?.name || '-'}</p>
              <p className="text-sm font-semibold text-[#3f4641] tabular-nums shrink-0">
                {scoreboard.nonStriker?.runs ?? 0}
                <span className="text-xs font-normal text-[#5c635e]">
                  ({scoreboard.nonStriker?.balls ?? 0})
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#e3ddd0] bg-[#f8f6f1] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c635e]">Bowler</p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="font-semibold text-[#1c1f1d] truncate">{scoreboard.bowler?.name || '-'}</p>
              <p className="text-sm font-bold text-[#9b1c1c] tabular-nums shrink-0">
                {scoreboard.bowler?.wickets ?? 0}/{scoreboard.bowler?.runs ?? 0}
                <span className="text-xs font-normal text-[#5c635e]">
                  {' '}({scoreboard.bowler?.overs ?? '0.0'})
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* This over chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-[#5c635e] uppercase tracking-[0.12em] mr-1">
            Over {scoreboard.currentOver?.over ?? 1}
          </span>
          {currentDeliveries.length === 0 ? (
            <span className="text-xs text-[#787f7a] italic">Waiting for the first delivery...</span>
          ) : (
            currentDeliveries.map((d) => <BallBadge key={d.seq} ball={d} size="sm" />)
          )}
        </div>
      </div>
    </section>
  );
}
