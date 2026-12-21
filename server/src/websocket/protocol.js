/**
 * Format a committed Ball record into the canonical WebSocket "ball" message.
 * `publishedAt` is epoch ms stamped immediately before fan-out for latency measurement.
 */
export function formatBallEvent(ball, publishedAt = Date.now()) {
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    cycleId: ball.cycleId,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    runs: ball.batsmanRuns,
    batsmanRuns: ball.batsmanRuns,
    extras: ball.extras,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    commentary: ball.commentary,
    publishedAt,
  };
}

export function formatSyncComplete({ matchId, lastSeq, replayed }) {
  return {
    type: 'sync_complete',
    matchId,
    lastSeq,
    replayed,
  };
}

export function formatWsError(code, message) {
  return {
    type: 'error',
    code,
    message,
  };
}
