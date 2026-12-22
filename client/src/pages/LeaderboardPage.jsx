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
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#164232] flex items-center gap-2">
            <Trophy className="h-6 w-6 text-[#a67c2e]" aria-hidden="true" />
            Honour Board
          </h1>
          <p className="text-xs text-[#5c635e] mt-1">
            Updated automatically after every completed over.
          </p>
        </div>
        <ConnectionStatus status={socket.status} lastSeq={socket.lastSeq} />
      </div>

      <div className="pavilion-card rounded-2xl p-4 sm:p-6">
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
