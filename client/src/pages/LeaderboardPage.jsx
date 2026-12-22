import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { LeaderboardPanel } from '../components/LeaderboardPanel.jsx';
import { ConnectionStatus } from '../components/StatusBadge.jsx';

export function LeaderboardPage() {
  const [liveOverride, setLiveOverride] = useState(null);

  const query = useQuery({
    queryKey: ['leaderboard', DEFAULT_MATCH_ID],
    queryFn: () => matchApi.getLeaderboard(DEFAULT_MATCH_ID),
  });

  const handleLeaderboard = useCallback((evt) => {
    if (Array.isArray(evt?.leaderboard)) {
      setLiveOverride(evt.leaderboard);
    }
  }, []);

  const socket = useMatchSocket({
    matchId: DEFAULT_MATCH_ID,
    onLeaderboard: handleLeaderboard,
  });

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Trophy className="h-6 w-6 text-amber-400" aria-hidden="true" />
            Live Leaderboard
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Updated automatically in real time after every completed over.
          </p>
        </div>
        <ConnectionStatus status={socket.status} lastSeq={socket.lastSeq} />
      </div>

      <div className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-4 sm:p-6">
        <LeaderboardPanel
          entries={liveOverride ?? query.data?.leaderboard ?? []}
          isLoading={query.isLoading && !liveOverride}
          isError={query.isError && !liveOverride}
          error={query.error}
          onRetry={query.refetch}
        />
      </div>
    </div>
  );
}
