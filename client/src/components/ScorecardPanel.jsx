import { EmptyState } from './StateCards.jsx';
import { ClipboardList } from 'lucide-react';

export function ScorecardPanel({ scoreboard }) {
  if (!scoreboard) return null;
  const batters = scoreboard.battingCard || [];
  const bowlers = scoreboard.bowlingCard || [];

  if (batters.length === 0 && bowlers.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No deliveries bowled yet"
        description="Batting and bowling figures appear here as soon as the match begins."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Batting card */}
      <div className="overflow-x-auto rounded-xl border border-[#1e2a47] bg-[#0a1020]">
        <table className="w-full text-left text-xs">
          <caption className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-blue-300 border-b border-[#1e2a47]">
            Batting — {scoreboard.battingTeam}
          </caption>
          <thead className="text-slate-400 border-b border-[#1e2a47]">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Batter</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">R</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">B</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">4s</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">6s</th>
              <th scope="col" className="px-4 py-2 font-medium text-right">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a243d]">
            {batters.map((b) => (
              <tr key={b.name} className={b.out ? 'text-slate-400' : 'text-slate-100'}>
                <td className="px-4 py-2.5">
                  <div className="font-medium">
                    {b.name}
                    {!b.out && b.name === scoreboard.striker?.name && (
                      <span className="ml-1 text-emerald-400">*</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {b.out ? b.dismissal || 'out' : 'not out'}
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right font-bold tabular-nums">{b.runs}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.balls}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.fours}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.sixes}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {Number(b.strikeRate || 0).toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bowling card */}
      <div className="overflow-x-auto rounded-xl border border-[#1e2a47] bg-[#0a1020]">
        <table className="w-full text-left text-xs">
          <caption className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-blue-300 border-b border-[#1e2a47]">
            Bowling — {scoreboard.bowlingTeam}
          </caption>
          <thead className="text-slate-400 border-b border-[#1e2a47]">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Bowler</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">O</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">R</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">W</th>
              <th scope="col" className="px-2 py-2 font-medium text-right">WD</th>
              <th scope="col" className="px-4 py-2 font-medium text-right">ECON</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a243d]">
            {bowlers.map((bw) => (
              <tr key={bw.name} className="text-slate-100">
                <td className="px-4 py-2.5 font-medium">{bw.name}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{bw.overs}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{bw.runs}</td>
                <td className="px-2 py-2.5 text-right font-bold text-blue-300 tabular-nums">
                  {bw.wickets}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{bw.wides}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {Number(bw.economy || 0).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
