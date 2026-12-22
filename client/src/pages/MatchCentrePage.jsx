import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, Target, ClipboardList, Trophy, MessageSquare, Bot } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { useToastStore } from '../store/toastStore.js';
import { ScoreboardCard } from '../components/ScoreboardCard.jsx';
import { ScoreboardSkeleton } from '../components/Skeleton.jsx';
import { ErrorState } from '../components/StateCards.jsx';
import { BallFeed } from '../components/BallFeed.jsx';
import { ScorecardPanel } from '../components/ScorecardPanel.jsx';
import { PredictionPanel } from '../components/PredictionPanel.jsx';
import { LeaderboardPanel } from '../components/LeaderboardPanel.jsx';
import { ChatPanel } from '../components/ChatPanel.jsx';
import { AskMatchPanel } from '../components/AskMatchPanel.jsx';

const SIDE_TABS = [
  { id: 'predict', label: 'Predict', Icon: Target },
  { id: 'chat', label: 'Chat', Icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', Icon: Bot },
  { id: 'leaderboard', label: 'Ranks', Icon: Trophy },
  { id: 'scorecard', label: 'Card', Icon: ClipboardList },
];

const MOBILE_TABS = [
  { id: 'commentary', label: 'Balls', Icon: Radio },
  ...SIDE_TABS,
];

export function MatchCentrePage() {
  const { id } = useParams();
  const matchId = id || DEFAULT_MATCH_ID;
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  const [desktopTab, setDesktopTab] = useState('predict');
  const [mobileTab, setMobileTab] = useState('commentary');
  const [balls, setBalls] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboardOverride, setLeaderboardOverride] = useState(null);

  const scoreboardQuery = useQuery({
    queryKey: ['scoreboard', matchId],
    queryFn: () => matchApi.getScoreboard(matchId),
  });

  const chatQuery = useQuery({
    queryKey: ['chat', matchId],
    queryFn: () => matchApi.getChat(matchId, { limit: 50 }),
  });

  const leaderboardQuery = useQuery({
    queryKey: ['leaderboard', matchId],
    queryFn: () => matchApi.getLeaderboard(matchId),
  });

  // Seed initial ball list from authoritative scoreboard's recent deliveries (no fake data)
  useEffect(() => {
    const initial = scoreboardQuery.data?.scoreboard?.recentDeliveries;
    if (!initial || initial.length === 0) return;
    setBalls((prev) => {
      const bySeq = new Map();
      for (const b of prev) bySeq.set(b.seq, b);
      for (const b of initial) {
        if (!bySeq.has(b.seq)) bySeq.set(b.seq, b);
      }
      return [...bySeq.values()].sort((a, b) => b.seq - a.seq).slice(0, 60);
    });
  }, [scoreboardQuery.data?.scoreboard?.recentDeliveries]);

  useEffect(() => {
    if (chatQuery.data?.messages) {
      setChatMessages((prev) => {
        const byId = new Map();
        for (const m of chatQuery.data.messages) byId.set(m.id, m);
        for (const m of prev) byId.set(m.id, m);
        return [...byId.values()].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
      });
    }
  }, [chatQuery.data?.messages]);

  const handleBall = useCallback(
    (ball) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) {
          return prev; // Deduplicate strictly by seq
        }
        return [ball, ...prev].sort((a, b) => b.seq - a.seq).slice(0, 60);
      });

      if (ball.wicket) {
        pushToast({
          tone: 'info',
          title: `WICKET! ${ball.batter}`,
          message: ball.commentary || 'Wicket fallen!',
          durationMs: 3500,
        });
      }

      // Refresh authoritative server-cached scoreboard immediately
      void queryClient.invalidateQueries({ queryKey: ['scoreboard', matchId] });
    },
    [matchId, pushToast, queryClient],
  );

  const handleCommentary = useCallback((evt) => {
    setBalls((prev) =>
      prev.map((b) =>
        b.seq === evt.seq || (evt.ballId && b.id === evt.ballId)
          ? { ...b, commentary: evt.text, commentaryStatus: evt.status }
          : b,
      ),
    );
  }, []);

  const handleChat = useCallback((evt) => {
    const incoming = evt?.message;
    if (!incoming?.id) return;
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === incoming.id)) return prev;
      return [...prev, incoming];
    });
  }, []);

  const handleLeaderboard = useCallback(
    (evt) => {
      if (Array.isArray(evt?.leaderboard)) {
        setLeaderboardOverride(evt.leaderboard);
      }
      void queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
    },
    [matchId, queryClient],
  );

  const handleSyncComplete = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['scoreboard', matchId] });
  }, [matchId, queryClient]);

  const initialSeq = scoreboardQuery.data?.scoreboard?.lastSeq ?? null;
  const socket = useMatchSocket({
    matchId,
    enabled: scoreboardQuery.isSuccess,
    initialSince: initialSeq,
    onBall: handleBall,
    onCommentary: handleCommentary,
    onChat: handleChat,
    onLeaderboard: handleLeaderboard,
    onSyncComplete: handleSyncComplete,
  });

  const scoreboard = scoreboardQuery.data?.scoreboard || null;
  const leaderboardEntries = leaderboardOverride ?? leaderboardQuery.data?.leaderboard ?? [];

  function renderPanel(tabId) {
    switch (tabId) {
      case 'commentary':
        return <BallFeed balls={balls} isLoading={scoreboardQuery.isLoading} />;
      case 'predict':
        return <PredictionPanel matchId={matchId} scoreboard={scoreboard} />;
      case 'chat':
        return (
          <ChatPanel
            matchId={matchId}
            messages={chatMessages}
            isLoading={chatQuery.isLoading}
            isError={chatQuery.isError}
            error={chatQuery.error}
            onRetry={chatQuery.refetch}
            onNewMessage={(msg) =>
              setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
            }
          />
        );
      case 'ask':
        return <AskMatchPanel matchId={matchId} />;
      case 'leaderboard':
        return (
          <LeaderboardPanel
            entries={leaderboardEntries}
            isLoading={leaderboardQuery.isLoading && !leaderboardOverride}
            isError={leaderboardQuery.isError && !leaderboardOverride}
            error={leaderboardQuery.error}
            onRetry={leaderboardQuery.refetch}
          />
        );
      case 'scorecard':
        return <ScorecardPanel scoreboard={scoreboard} />;
      default:
        return null;
    }
  }

  return (
    <div className="space-y-5">
      {/* Live Scoreboard */}
      {scoreboardQuery.isLoading && <ScoreboardSkeleton />}
      {scoreboardQuery.isError && (
        <ErrorState
          title="Could not load live match"
          message={scoreboardQuery.error.message}
          onRetry={scoreboardQuery.refetch}
        />
      )}
      {scoreboard && (
        <ScoreboardCard
          scoreboard={scoreboard}
          wsStatus={socket.status}
          lastSeq={socket.lastSeq}
        />
      )}

      {/* Mobile tab strip */}
      <div className="lg:hidden">
        <div
          className="flex gap-1 overflow-x-auto kb-scroll rounded-xl border border-[#1e2a47] bg-[#0e1526] p-1"
          role="tablist"
          aria-label="Match centre sections"
        >
          {MOBILE_TABS.map(({ id: tabId, label, Icon }) => {
            const active = mobileTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileTab(tabId)}
                className={`flex-1 min-w-[66px] inline-flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
                  active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-4" role="tabpanel">
          {renderPanel(mobileTab)}
        </div>
      </div>

      {/* Desktop split layout: Ball feed + Interactive panel */}
      <div className="hidden lg:grid lg:grid-cols-12 gap-5 items-start">
        <section
          className="lg:col-span-7 rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-5"
          aria-label="Ball-by-ball commentary feed"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200 flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Ball-by-Ball Commentary
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{balls.length} recent balls</span>
          </div>
          <div className="max-h-[560px] overflow-y-auto kb-scroll pr-1">
            <BallFeed balls={balls} isLoading={scoreboardQuery.isLoading} />
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-4">
          <div
            className="grid grid-cols-5 gap-1 rounded-xl border border-[#1e2a47] bg-[#0a1020] p-1 mb-4"
            role="tablist"
            aria-label="Interactive match tools"
          >
            {SIDE_TABS.map(({ id: tabId, label, Icon }) => {
              const active = desktopTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDesktopTab(tabId)}
                  className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-lg py-2 text-[11px] font-semibold transition ${
                    active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <div role="tabpanel">{renderPanel(desktopTab)}</div>
        </section>
      </div>
    </div>
  );
}
