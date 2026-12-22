import { BallBadge } from './BallBadge.jsx';
import { ConnectionStatus, LiveBadge } from './StatusBadge.jsx';

export function ScoreboardCard({ scoreboard, wsStatus, lastSeq }) {
  if (!scoreboard) return null;

  const isPaused = scoreboard.status === 'paused';
  const currentDeliveries = scoreboard.currentOver?.deliveries || [];

  return (
    <section
      className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-4 sm:p-6 shadow-lg"
      aria-label="Live scoreboard"
    >
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <LiveBadge paused={isPaused} />
          <span className="text-xs font-medium text-slate-400 truncate">
            {scoreboard.format} · Cycle #{scoreboard.cycleId} · Innings {scoreboard.innings}
          </span>
        </div>
        <ConnectionStatus status={wsStatus} lastSeq={lastSeq || scoreboard.lastSeq} />
      </div>

      {/* Main score readout — screen-reader announces score updates politely */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1e2a47]">
        <div>
          <p className="text-sm font-semibold text-blue-300 uppercase tracking-wide">
            {scoreboard.battingTeam}
          </p>
          <div className="mt-1 flex items-baseline gap-3" aria-live="polite" aria-atomic="true">
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums">
              {scoreboard.runs}/{scoreboard.wickets}
            </h1>
            <span className="text-lg sm:text-xl font-semibold text-slate-300 tabular-nums">
              ({scoreboard.overs} ov)
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            vs {scoreboard.bowlingTeam} · Extras:{' '}
            <span className="text-slate-200 tabular-nums">{scoreboard.extras?.total ?? 0}</span>
            {scoreboard.extras && (
              <span className="text-slate-500">
                {' '}
                (WD {scoreboard.extras.wides}, NB {scoreboard.extras.noBalls}, B {scoreboard.extras.byes}, LB {scoreboard.extras.legByes})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 sm:gap-3">
          <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] px-3.5 py-2 text-center min-w-[78px]">
            <p className="text-[11px] uppercase tracking-wide text-slate-400">CRR</p>
            <p className="text-lg font-bold text-white tabular-nums">
              {Number(scoreboard.runRate || 0).toFixed(2)}
            </p>
          </div>
          {scoreboard.innings === 2 && scoreboard.target !== null && (
            <>
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-center min-w-[78px]">
                <p className="text-[11px] uppercase tracking-wide text-blue-300">Target</p>
                <p className="text-lg font-bold text-white tabular-nums">{scoreboard.target}</p>
              </div>
              <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] px-3.5 py-2 text-center min-w-[78px]">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">RRR</p>
                <p className="text-lg font-bold text-amber-300 tabular-nums">
                  {Number(scoreboard.requiredRunRate || 0).toFixed(2)}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {scoreboard.innings === 2 && scoreboard.runsRequired !== null && (
        <p className="mt-3 text-xs font-medium text-blue-200 bg-blue-500/10 border border-blue-500/20 rounded-lg px-3 py-2">
          {scoreboard.runsRequired === 0
            ? `${scoreboard.battingTeam} reached the target!`
            : `${scoreboard.battingTeam} need ${scoreboard.runsRequired} run${scoreboard.runsRequired === 1 ? '' : 's'} in ${scoreboard.ballsRemaining} ball${scoreboard.ballsRemaining === 1 ? '' : 's'} to win.`}
        </p>
      )}

      {/* Active crease & bowler */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] p-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-400">On Strike</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <p className="font-semibold text-white truncate">{scoreboard.striker?.name || '-'} *</p>
            <p className="text-sm font-bold text-emerald-300 tabular-nums shrink-0">
              {scoreboard.striker?.runs ?? 0}
              <span className="text-xs font-normal text-slate-400">
                ({scoreboard.striker?.balls ?? 0})
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] p-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-400">Non-Striker</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <p className="font-semibold text-slate-200 truncate">{scoreboard.nonStriker?.name || '-'}</p>
            <p className="text-sm font-semibold text-slate-300 tabular-nums shrink-0">
              {scoreboard.nonStriker?.runs ?? 0}
              <span className="text-xs font-normal text-slate-400">
                ({scoreboard.nonStriker?.balls ?? 0})
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#1e2a47] bg-[#0a1020] p-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-400">Bowler</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <p className="font-semibold text-white truncate">{scoreboard.bowler?.name || '-'}</p>
            <p className="text-sm font-bold text-blue-300 tabular-nums shrink-0">
              {scoreboard.bowler?.wickets ?? 0}/{scoreboard.bowler?.runs ?? 0}
              <span className="text-xs font-normal text-slate-400">
                {' '}({scoreboard.bowler?.overs ?? '0.0'})
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Current over chips */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">
          Over {scoreboard.currentOver?.over ?? 1}
        </span>
        {currentDeliveries.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery...</span>
        ) : (
          currentDeliveries.map((d) => <BallBadge key={d.seq} ball={d} size="sm" />)
        )}
      </div>
    </section>
  );
}
