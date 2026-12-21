import { getInningsTeams } from './rosters.js';

export const BALLS_PER_OVER = 6;
export const MAX_WICKETS = 10;

function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Format overs strictly from legal ball count.
 * Examples: 0 -> "0.0", 30 -> "5.0", 33 -> "5.3", 36 -> "6.0".
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(legalBalls || 0));
  const completedOvers = Math.floor(safeBalls / BALLS_PER_OVER);
  const remainingBalls = safeBalls % BALLS_PER_OVER;
  return `${completedOvers}.${remainingBalls}`;
}

/**
 * Calculate run rate: totalRuns / (legalBalls / 6).
 * Returns 0 safely when legalBalls is 0.
 */
export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return round2((totalRuns * BALLS_PER_OVER) / legalBalls);
}

/**
 * Normalize a raw delivery outcome into authoritative cricket accounting fields.
 */
export function normalizeDeliveryOutcome(raw) {
  const type = raw.type;

  switch (type) {
    case 'dot':
      return {
        batsmanRuns: 0,
        extras: 0,
        totalRuns: 0,
        extraType: null,
        isLegal: true,
        wicket: false,
        wicketType: null,
      };
    case 'run': {
      const runs = raw.runs ?? 0;
      return {
        batsmanRuns: runs,
        extras: 0,
        totalRuns: runs,
        extraType: null,
        isLegal: true,
        wicket: false,
        wicketType: null,
      };
    }
    case 'wide': {
      const extras = Math.max(1, raw.extras ?? 1);
      return {
        batsmanRuns: 0,
        extras,
        totalRuns: extras,
        extraType: 'wide',
        isLegal: false,
        wicket: false,
        wicketType: null,
      };
    }
    case 'noball': {
      const batsmanRuns = Math.max(0, raw.batsmanRuns ?? 0);
      const extras = Math.max(1, raw.extras ?? 1);
      return {
        batsmanRuns,
        extras,
        totalRuns: batsmanRuns + extras,
        extraType: 'noball',
        isLegal: false,
        wicket: false,
        wicketType: null,
      };
    }
    case 'bye': {
      const extras = Math.max(1, raw.extras ?? 1);
      return {
        batsmanRuns: 0,
        extras,
        totalRuns: extras,
        extraType: 'bye',
        isLegal: true,
        wicket: false,
        wicketType: null,
      };
    }
    case 'legbye': {
      const extras = Math.max(1, raw.extras ?? 1);
      return {
        batsmanRuns: 0,
        extras,
        totalRuns: extras,
        extraType: 'legbye',
        isLegal: true,
        wicket: false,
        wicketType: null,
      };
    }
    case 'wicket':
      return {
        batsmanRuns: 0,
        extras: 0,
        totalRuns: 0,
        extraType: null,
        isLegal: true,
        wicket: true,
        wicketType: raw.wicketType || 'caught',
      };
    default:
      throw new Error(`Unsupported delivery outcome type: ${type}`);
  }
}

function createEmptyBatterStats(name) {
  return {
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    out: false,
    dismissal: null,
  };
}

function createEmptyBowlerStats(name) {
  return {
    name,
    legalBalls: 0,
    overs: '0.0',
    runs: 0,
    wickets: 0,
    wides: 0,
    noBalls: 0,
    economy: 0,
  };
}

function getOrInitBatter(map, name) {
  if (!map.has(name)) {
    map.set(name, createEmptyBatterStats(name));
  }
  return map.get(name);
}

function getOrInitBowler(map, name) {
  if (!map.has(name)) {
    map.set(name, createEmptyBowlerStats(name));
  }
  return map.get(name);
}

function applyBallToInningsStats(state, ball) {
  const { batting } = state.teams;
  const batter = getOrInitBatter(state.batters, ball.batter);
  const bowler = getOrInitBowler(state.bowlers, ball.bowler);

  // Ensure non-striker appears on scorecard if already at the crease
  if (ball.nonStriker) {
    getOrInitBatter(state.batters, ball.nonStriker);
  }

  state.totalRuns += ball.totalRuns;

  if (ball.extraType === 'wide') {
    state.extras.wides += ball.extras;
    state.extras.total += ball.extras;
    bowler.wides += 1;
    bowler.runs += ball.totalRuns;
  } else if (ball.extraType === 'noball') {
    state.extras.noBalls += ball.extras;
    state.extras.total += ball.extras;
    batter.balls += 1;
    batter.runs += ball.batsmanRuns;
    if (ball.batsmanRuns === 4) batter.fours += 1;
    if (ball.batsmanRuns === 6) batter.sixes += 1;
    bowler.noBalls += 1;
    bowler.runs += ball.totalRuns;
  } else if (ball.extraType === 'bye') {
    state.extras.byes += ball.extras;
    state.extras.total += ball.extras;
    batter.balls += 1;
    // Byes do not count against bowler runs conceded
  } else if (ball.extraType === 'legbye') {
    state.extras.legByes += ball.extras;
    state.extras.total += ball.extras;
    batter.balls += 1;
    // Leg byes do not count against bowler runs conceded
  } else {
    batter.balls += 1;
    batter.runs += ball.batsmanRuns;
    if (ball.batsmanRuns === 4) batter.fours += 1;
    if (ball.batsmanRuns === 6) batter.sixes += 1;
    bowler.runs += ball.totalRuns;
  }

  if (ball.isLegal) {
    state.legalBalls += 1;
    bowler.legalBalls += 1;
  }

  if (ball.wicket) {
    state.wickets += 1;
    const dismissedName = ball.dismissedBatter || ball.batter;
    const dismissed = getOrInitBatter(state.batters, dismissedName);
    dismissed.out = true;
    dismissed.dismissal = ball.wicketType || 'out';
    if (ball.wicketType !== 'run out') {
      bowler.wickets += 1;
    }
  }

  // Track over totals
  const overKey = ball.over;
  if (!state.oversMap.has(overKey)) {
    state.oversMap.set(overKey, {
      innings: ball.innings,
      over: ball.over,
      totalRuns: 0,
      legalBalls: 0,
      wickets: 0,
      deliveries: [],
      completed: false,
    });
  }
  const overEntry = state.oversMap.get(overKey);
  overEntry.totalRuns += ball.totalRuns;
  if (ball.isLegal) overEntry.legalBalls += 1;
  if (ball.wicket) overEntry.wickets += 1;
  overEntry.deliveries.push({
    seq: ball.seq,
    over: ball.over,
    ball: ball.ball,
    totalRuns: ball.totalRuns,
    batsmanRuns: ball.batsmanRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
  });
  if (overEntry.legalBalls >= BALLS_PER_OVER) {
    overEntry.completed = true;
  }

  // Update active crease & bowler tracking for next delivery
  state.striker = ball.batter;
  state.nonStriker = ball.nonStriker || state.nonStriker;
  state.bowler = ball.bowler;

  const swapForOddRuns =
    ball.extraType === 'bye' || ball.extraType === 'legbye'
      ? ball.extras % 2 === 1
      : ball.extraType === 'wide'
        ? (ball.extras - 1) % 2 === 1
        : ball.batsmanRuns % 2 === 1;

  if (ball.wicket) {
    const dismissedName = ball.dismissedBatter || ball.batter;
    const incoming = batting.batters[state.nextBatterIdx] || `Batter ${state.nextBatterIdx + 1}`;
    state.nextBatterIdx += 1;
    if (dismissedName === state.striker) {
      state.striker = incoming;
    } else if (dismissedName === state.nonStriker) {
      state.nonStriker = incoming;
    }
  } else if (swapForOddRuns) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  }

  // End-of-over strike rotation & bowler rotation
  if (ball.isLegal && state.legalBalls % BALLS_PER_OVER === 0) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
    state.bowlerIdx = (state.bowlerIdx + 1) % state.teams.bowling.bowlers.length;
    state.bowler = state.teams.bowling.bowlers[state.bowlerIdx];
  }
}

function createInningsState(match, innings) {
  const teams = getInningsTeams(match, innings);
  return {
    innings,
    teams,
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    batters: new Map(),
    bowlers: new Map(),
    oversMap: new Map(),
    striker: teams.batting.batters[0],
    nonStriker: teams.batting.batters[1],
    nextBatterIdx: 2,
    bowlerIdx: 0,
    bowler: teams.bowling.bowlers[0],
  };
}

function isInningsComplete(state, totalOvers, target = null) {
  const maxLegalBalls = totalOvers * BALLS_PER_OVER;
  if (state.wickets >= MAX_WICKETS) return true;
  if (state.legalBalls >= maxLegalBalls) return true;
  if (target !== null && state.totalRuns >= target) return true;
  return false;
}

function finalizeInningsSummary(state, totalOvers, target = null) {
  const battingCard = [...state.batters.values()].map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? round2((b.runs * 100) / b.balls) : 0,
  }));

  const bowlingCard = [...state.bowlers.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: calculateRunRate(bw.runs, bw.legalBalls),
  }));

  const overTotals = [...state.oversMap.values()].sort((a, b) => a.over - b.over);
  const completed = isInningsComplete(state, totalOvers, target);
  const currentOverNumber =
    state.legalBalls === 0 && overTotals.length === 0
      ? 1
      : completed
        ? Math.ceil(state.legalBalls / BALLS_PER_OVER) || 1
        : Math.floor(state.legalBalls / BALLS_PER_OVER) + 1;

  const currentOverEntry = state.oversMap.get(currentOverNumber) || {
    innings: state.innings,
    over: currentOverNumber,
    totalRuns: 0,
    legalBalls: 0,
    wickets: 0,
    deliveries: [],
    completed: false,
  };

  return {
    innings: state.innings,
    battingTeam: state.teams.batting.name,
    bowlingTeam: state.teams.bowling.name,
    runs: state.totalRuns,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: formatOvers(state.legalBalls),
    runRate: calculateRunRate(state.totalRuns, state.legalBalls),
    extras: { ...state.extras },
    striker: state.striker,
    nonStriker: state.nonStriker,
    bowler: state.bowler,
    completed,
    currentOver: currentOverEntry,
    battingCard,
    bowlingCard,
    overTotals,
  };
}

/**
 * Reconstruct the complete, authoritative match state & scoreboard solely from
 * persisted Ball rows for the current cycle.
 */
export function buildScoreboard(match, cycleBalls = []) {
  const totalOvers = match.totalOvers || 20;
  const sorted = [...cycleBalls].sort((a, b) => a.seq - b.seq);

  const innings1 = createInningsState(match, 1);
  const innings2 = createInningsState(match, 2);

  for (const ball of sorted) {
    if (ball.innings === 1) {
      applyBallToInningsStats(innings1, ball);
    } else if (ball.innings === 2) {
      applyBallToInningsStats(innings2, ball);
    }
  }

  const innings1Done = isInningsComplete(innings1, totalOvers, null);
  const target = innings1Done ? innings1.totalRuns + 1 : null;
  const innings2Done = innings1Done && isInningsComplete(innings2, totalOvers, target);

  const summary1 = finalizeInningsSummary(innings1, totalOvers, null);
  const summary2 = finalizeInningsSummary(innings2, totalOvers, target);

  const activeInningsNumber = innings1Done ? 2 : 1;
  const active = activeInningsNumber === 1 ? summary1 : summary2;
  const maxLegalBalls = totalOvers * BALLS_PER_OVER;
  const ballsRemaining = Math.max(0, maxLegalBalls - active.legalBalls);
  const runsRequired =
    activeInningsNumber === 2 && target !== null ? Math.max(0, target - active.runs) : null;
  const requiredRunRate =
    runsRequired !== null && ballsRemaining > 0
      ? round2((runsRequired * BALLS_PER_OVER) / ballsRemaining)
      : 0;

  const recentDeliveries = sorted.slice(-12).reverse().map((ball) => ({
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batter: ball.batter,
    bowler: ball.bowler,
    batsmanRuns: ball.batsmanRuns,
    extras: ball.extras,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    commentary: ball.commentary,
  }));

  const strikerStats = active.battingCard.find((b) => b.name === active.striker) || createEmptyBatterStats(active.striker);
  const nonStrikerStats = active.battingCard.find((b) => b.name === active.nonStriker) || createEmptyBatterStats(active.nonStriker);
  const bowlerStats = active.bowlingCard.find((b) => b.name === active.bowler) || createEmptyBowlerStats(active.bowler);

  return {
    matchId: match.id,
    name: match.name,
    format: match.format,
    status: String(match.status).toLowerCase(),
    cycleId: match.currentCycle,
    totalOvers,
    lastSeq: match.lastSeq,
    innings: activeInningsNumber,
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    extras: active.extras,
    target,
    runsRequired,
    ballsRemaining: activeInningsNumber === 2 ? ballsRemaining : null,
    requiredRunRate: activeInningsNumber === 2 ? requiredRunRate : null,
    striker: strikerStats,
    nonStriker: nonStrikerStats,
    bowler: bowlerStats,
    currentOver: active.currentOver,
    recentDeliveries,
    battingCard: active.battingCard,
    bowlingCard: active.bowlingCard,
    inningsBreakdown: {
      1: summary1,
      2: innings1Done ? summary2 : null,
    },
    cycleComplete: innings2Done,
  };
}

/**
 * Determine the exact context (cycleId, innings, over, ball, batter, nonStriker,
 * bowler) for the very next delivery from persisted state.
 * Handles innings transitions and infinite cycle restarts seamlessly.
 */
export function planNextDelivery(match, currentCycleBalls = []) {
  const totalOvers = match.totalOvers || 20;
  const board = buildScoreboard(match, currentCycleBalls);

  let cycleId = match.currentCycle;
  let innings = board.innings;
  let targetBoard = board;
  let priorRunsInInnings = 0;

  if (board.cycleComplete) {
    cycleId = match.currentCycle + 1;
    innings = 1;
    priorRunsInInnings = 0;
    const freshInnings1 = finalizeInningsSummary(createInningsState(match, 1), totalOvers, null);
    targetBoard = {
      ...board,
      innings: 1,
      legalBalls: 0,
      wickets: 0,
      striker: createEmptyBatterStats(freshInnings1.striker),
      nonStriker: createEmptyBatterStats(freshInnings1.nonStriker),
      bowler: createEmptyBowlerStats(freshInnings1.bowler),
    };
  } else {
    const activeSummary = board.inningsBreakdown[innings];
    priorRunsInInnings = activeSummary.runs;
    targetBoard = {
      ...board,
      legalBalls: activeSummary.legalBalls,
      wickets: activeSummary.wickets,
      striker: { name: activeSummary.striker },
      nonStriker: { name: activeSummary.nonStriker },
      bowler: { name: activeSummary.bowler },
    };
  }

  const legalBallsCompleted = targetBoard.legalBalls;
  const over = Math.floor(legalBallsCompleted / BALLS_PER_OVER) + 1;
  const legalBallsInOverSoFar = legalBallsCompleted % BALLS_PER_OVER;

  return {
    cycleId,
    innings,
    over,
    legalBallsInOverSoFar,
    legalBallsInInningsSoFar: legalBallsCompleted,
    batter: targetBoard.striker.name,
    nonStriker: targetBoard.nonStriker.name,
    bowler: targetBoard.bowler.name,
    priorInningsRuns: innings === 2 ? board.inningsBreakdown[1].runs : null,
    target: innings === 2 ? board.inningsBreakdown[1].runs + 1 : null,
    totalOvers,
    priorRunsInInnings,
    priorWicketsInInnings: targetBoard.wickets,
    startedNewCycle: board.cycleComplete,
  };
}
