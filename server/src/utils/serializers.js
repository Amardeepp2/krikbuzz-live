/**
 * Serialize a User entity for API responses.
 * Explicitly allow-lists safe fields and lowercases role to match API contract.
 */
export function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: String(user.role).toLowerCase(),
  };
}

/**
 * Serialize a Match entity for API responses.
 */
export function serializeMatch(match, extras = {}) {
  return {
    id: match.id,
    name: match.name,
    format: match.format,
    teamA: match.teamA,
    teamB: match.teamB,
    totalOvers: match.totalOvers,
    status: String(match.status).toLowerCase(),
    currentCycle: match.currentCycle,
    currentInnings: match.currentInnings,
    currentOver: match.currentOver,
    lastSeq: match.lastSeq,
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
    ...extras,
  };
}

/**
 * Serialize a persisted Ball entity for replay/REST responses.
 */
export function serializeBall(ball) {
  return {
    id: ball.id,
    matchId: ball.matchId,
    seq: ball.seq,
    cycleId: ball.cycleId,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    batsmanRuns: ball.batsmanRuns,
    runs: ball.batsmanRuns,
    extras: ball.extras,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    commentary: ball.commentary,
    createdAt: ball.createdAt,
  };
}
