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
        description="Batting and bowling figures appear as soon as the innings begins."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Batting card */}
      <div className="overflow-x-auto rounded-xl border border-[#e3ddd0] bg-white">
        <table className="w-full text-left text-xs">
          <caption className="px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-[0.14em] text-white bg-[#164232]">
            Batting — {scoreboard.battingTeam}
          </caption>
          <thead className="text-[#5c635e] bg-[#f8f6f1] border-b border-[#e3ddd0]">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">Batter</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">R</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">B</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">4s</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">6s</th>
              <th scope="col" className="px-4 py-2 font-semibold text-right">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ede8dc]">
            {batters.map((b) => (
              <tr key={b.name} className={b.out ? 'text-[#5c635e]' : 'text-[#1c1f1d] bg-[#fcfbf8]'}>
                <td className="px-4 py-2.5">
                  <div className="font-semibold">
                    {b.name}
                    {!b.out && b.name === scoreboard.striker?.name && (
                      <span className="ml-1 text-[#9b1c1c]">*</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#787f7a] italic">
                    {b.out ? b.dismissal || 'out' : 'not out'}
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right font-bold tabular-nums text-[#164232]">{b.runs}</td>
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
      <div className="overflow-x-auto rounded-xl border border-[#e3ddd0] bg-white">
        <table className="w-full text-left text-xs">
          <caption className="px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-[0.14em] text-white bg-[#9b1c1c]">
            Bowling — {scoreboard.bowlingTeam}
          </caption>
          <thead className="text-[#5c635e] bg-[#f8f6f1] border-b border-[#e3ddd0]">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">Bowler</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">O</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">R</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">W</th>
              <th scope="col" className="px-2 py-2 font-semibold text-right">WD</th>
              <th scope="col" className="px-4 py-2 font-semibold text-right">ECON</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ede8dc]">
            {bowlers.map((bw) => (
              <tr key={bw.name} className="text-[#1c1f1d]">
                <td className="px-4 py-2.5 font-semibold">{bw.name}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{bw.overs}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{bw.runs}</td>
                <td className="px-2 py-2.5 text-right font-bold text-[#9b1c1c] tabular-nums">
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
