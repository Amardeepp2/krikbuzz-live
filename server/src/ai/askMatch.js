import { buildScoreboard } from '../simulator/scoring.js';

export const REFUSAL_MESSAGE =
  "I don't have enough verified match data to answer that question.";

export const GREETING_MESSAGE =
  "Hello! I'm the Krikbuzz Live Match Statistician. Ask me about the current score, top scorer, top bowler, current batters, run rate, wickets, overs, previous over, last delivery, or a summary of the match.";

const COMMON_INTENTS = new Set([
  'greeting',
  'top_scorer',
  'top_bowler',
  'previous_over',
  'last_delivery',
  'target_required',
  'current_batter',
  'current_bowler',
  'run_rate',
  'wickets',
  'overs',
  'current_score',
]);

/**
 * Detect question intent:
 * - Greetings / help -> 'greeting' (0 AI calls)
 * - Unsupported external/future/speculative topics -> 'unsupported' (0 AI calls)
 * - Common stats intents -> answered deterministically from DB/cache (0 AI calls)
 * - Other match-scoped questions -> 'open_match' (uses AI with max 20/day cap)
 */
export function detectQuestionIntent(question) {
  const q = String(question || '').trim().toLowerCase();

  // Friendly greeting / thanks / identity / help (0 AI calls)
  if (/^(hi+|hlo+|hello+|hey+|helo+|yo+|hola|namaste|sup|good (morning|afternoon|evening)|help|what can you do|who are you|thanks?|thank you)\W*$/.test(q)) {
    return 'greeting';
  }

  // Strictly refuse external, future, speculative, or unrelated non-cricket prompts (0 AI calls)
  if (
    /\b(weather|rain|forecast|injury|injured|salary|contract|net worth|ipl|world cup|history|record|career|who will win|predict|next season|coach|umpire name|pitch report|married|age|height|birth|joke|poem|story|python|javascript|code|recipe|movie|politics|president|stock|crypto|bitcoin|homework|essay)\b/.test(
      q,
    )
  ) {
    return 'unsupported';
  }

  if (/\b(top scorer|highest scorer|most runs|leading scorer|best batter|who scored the most|leading run)\b/.test(q)) {
    return 'top_scorer';
  }
  if (/\b(most wickets|top bowler|leading wicket|best bowler|who took the most wickets)\b/.test(q)) {
    return 'top_bowler';
  }
  if (/\b(previous over|last over|runs in the last over|runs were scored in the previous over)\b/.test(q)) {
    return 'previous_over';
  }
  if (/\b(previous delivery|last ball|last delivery|what happened on the last|latest ball)\b/.test(q)) {
    return 'last_delivery';
  }
  if (/\b(how many runs.*required|runs needed|target|need to win|required to win|chase|chasing)\b/.test(q)) {
    return 'target_required';
  }
  if (/\b(who('?s| is) bowling|current bowler|bowler bowling|bowling right now)\b/.test(q)) {
    return 'current_bowler';
  }
  if (/\b(current batter|current batsman|striker|on strike|how many runs has the current|who('?s| is) batting|batting right now|batters? at the crease)\b/.test(q)) {
    return 'current_batter';
  }
  if (/\b(run rate|crr|scoring rate)\b/.test(q)) {
    return 'run_rate';
  }
  if (/\b(how many wickets|wickets have fallen|wickets down|^wickets\W*$)\b/.test(q)) {
    return 'wickets';
  }
  if (/\b(how many overs|overs completed|overs bowled|what over)\b/.test(q)) {
    return 'overs';
  }
  if (/\b(current score|what is the score|score right now|live score|match score|^score\W*$|score\?|how is the match|what'?s the score|what'?s happening|whats happening|match status|match update)\b/.test(q)) {
    return 'current_score';
  }

  // Broader match-scoped questions (including stats, players, boundaries, dismissals) -> grounded AI (capped)
  if (
    /\b(summary|summarize|recap|overview|match|game|partnership|economy|boundary|boundaries|four|fours|six|sixes|extra|extras|wide|wides|noball|no ball|bye|legbye|dot|batter|batters|batsman|batsmen|bowler|bowlers|compare|innings|momentum|strike rate|batting|bowling|runs?|playing|team|teams|out|dismissed|wickets?|best|worst|lead|ahead|behind|score|stats?|doing|played|performing|mumbai|chennai|mavericks|challengers)\b/.test(
      q,
    )
  ) {
    return 'open_match';
  }

  return 'unsupported';
}

export function buildVerifiedMatchFacts(match, cycleBalls) {
  const board = buildScoreboard(match, cycleBalls);

  const allBatters = [
    ...(board.inningsBreakdown[1]?.battingCard || []),
    ...(board.inningsBreakdown[2]?.battingCard || []),
  ];
  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;

  const allBowlers = [
    ...(board.inningsBreakdown[1]?.bowlingCard || []),
    ...(board.inningsBreakdown[2]?.bowlingCard || []),
  ];
  const topBowler =
    [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

  const currentOverTotals = board.inningsBreakdown[board.innings]?.overTotals || [];
  const completedOvers = currentOverTotals.filter((o) => o.completed);
  const previousOver = completedOvers.length > 0 ? completedOvers[completedOvers.length - 1] : null;
  const lastDelivery = board.recentDeliveries[0] || null;

  return {
    matchId: board.matchId,
    name: board.name,
    innings: board.innings,
    battingTeam: board.battingTeam,
    bowlingTeam: board.bowlingTeam,
    runs: board.runs,
    wickets: board.wickets,
    legalBalls: board.legalBalls,
    overs: board.overs,
    runRate: board.runRate,
    extras: board.extras.total,
    target: board.target,
    runsRequired: board.runsRequired,
    ballsRemaining: board.ballsRemaining,
    striker: board.striker,
    nonStriker: board.nonStriker,
    bowler: board.bowler,
    topScorer,
    topBowler,
    battingCard: allBatters.map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
      out: b.out,
      dismissal: b.dismissal,
    })),
    bowlingCard: allBowlers.map((bw) => ({
      name: bw.name,
      overs: bw.overs,
      runs: bw.runs,
      wickets: bw.wickets,
      wides: bw.wides,
      noBalls: bw.noBalls,
      economy: bw.economy,
    })),
    previousOver,
    lastDelivery,
    totalDeliveriesInCycle: cycleBalls.length,
  };
}

export function extractAllowedNumbers(value, set = new Set()) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    set.add(String(value));
    if (Number.isInteger(value)) set.add(`${value}.0`);
    return set;
  }
  if (typeof value === 'string') {
    const nums = value.match(/\d+(?:\.\d+)?/g);
    if (nums) {
      for (const n of nums) {
        set.add(n);
        if (n.includes('.')) {
          const [a, b] = n.split('.');
          set.add(a);
          set.add(b);
        }
      }
    }
    return set;
  }
  if (Array.isArray(value)) {
    for (const item of value) extractAllowedNumbers(item, set);
    return set;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) extractAllowedNumbers(item, set);
  }
  return set;
}

export function validateNumericClaims(answer, allowedNumbers) {
  const tokens = String(answer || '').match(/\d+(?:\.\d+)?/g);
  if (!tokens) return true;

  for (const token of tokens) {
    if (allowedNumbers.has(token)) continue;
    if (allowedNumbers.has(`${token}.0`)) continue;
    return false;
  }
  return true;
}

export function buildDeterministicAnswer(intent, facts) {
  if (facts.totalDeliveriesInCycle === 0) {
    return REFUSAL_MESSAGE;
  }

  switch (intent) {
    case 'greeting':
      return GREETING_MESSAGE;
    case 'top_scorer':
      if (!facts.topScorer) return REFUSAL_MESSAGE;
      return `${facts.topScorer.name} is the top scorer with ${facts.topScorer.runs} runs off ${facts.topScorer.balls} balls.`;
    case 'top_bowler':
      if (!facts.topBowler) return REFUSAL_MESSAGE;
      return `${facts.topBowler.name} has taken the most wickets with ${facts.topBowler.wickets} wicket${facts.topBowler.wickets === 1 ? '' : 's'} for ${facts.topBowler.runs} runs.`;
    case 'current_batter':
      return `${facts.striker.name} (${facts.striker.runs} off ${facts.striker.balls}) is on strike with ${facts.nonStriker.name} (${facts.nonStriker.runs} off ${facts.nonStriker.balls}) at the other end.`;
    case 'current_bowler':
      return `${facts.bowler.name} is currently bowling with figures of ${facts.bowler.wickets}/${facts.bowler.runs} in ${facts.bowler.overs} overs.`;
    case 'wickets':
      return `${facts.battingTeam} have lost ${facts.wickets} wicket${facts.wickets === 1 ? '' : 's'}.`;
    case 'run_rate':
      return `The current run rate is ${facts.runRate}.`;
    case 'overs':
      return `${facts.overs} overs have been completed in innings ${facts.innings}.`;
    case 'previous_over':
      if (!facts.previousOver) return REFUSAL_MESSAGE;
      return `${facts.previousOver.totalRuns} runs were scored in over ${facts.previousOver.over}.`;
    case 'last_delivery':
      if (!facts.lastDelivery) return REFUSAL_MESSAGE;
      return `On delivery ${facts.lastDelivery.over}.${facts.lastDelivery.ball}, ${facts.lastDelivery.commentary || `${facts.lastDelivery.totalRuns} runs scored.`}`;
    case 'target_required':
      if (facts.innings !== 2 || facts.runsRequired === null) {
        return `This is innings 1 (${facts.battingTeam} ${facts.runs}/${facts.wickets}); no target has been set yet.`;
      }
      return `${facts.battingTeam} need ${facts.runsRequired} more run${facts.runsRequired === 1 ? '' : 's'} from ${facts.ballsRemaining} ball${facts.ballsRemaining === 1 ? '' : 's'} to reach the target of ${facts.target}.`;
    case 'current_score':
      return `${facts.battingTeam} are ${facts.runs}/${facts.wickets} in ${facts.overs} overs (run rate ${facts.runRate}).`;
    default:
      return REFUSAL_MESSAGE;
  }
}

export function createAskMatchService({
  matchRepository,
  ballRepository,
  matchCache = null,
  aiProvider = null,
}) {
  return {
    async ask({ matchId, question }) {
      let match;
      let cycleBalls;

      if (matchCache) {
        const cached = await matchCache.getMatchState(matchId);
        if (!cached) return null;
        match = cached.match;
        cycleBalls = cached.cycleBalls;
      } else {
        match = await matchRepository.findById(matchId);
        if (!match) return null;
        cycleBalls = await ballRepository.findByCycle(matchId, match.currentCycle);
      }

      const intent = detectQuestionIntent(question);
      if (intent === 'greeting') {
        return {
          answer: GREETING_MESSAGE,
          grounded: true,
          source: 'deterministic',
          intent,
        };
      }
      if (intent === 'unsupported') {
        return {
          answer: REFUSAL_MESSAGE,
          grounded: true,
          source: 'refusal',
          intent,
        };
      }

      const facts = buildVerifiedMatchFacts(match, cycleBalls);
      if (facts.totalDeliveriesInCycle === 0) {
        return {
          answer: REFUSAL_MESSAGE,
          grounded: true,
          source: 'refusal',
          intent,
        };
      }

      // Common stats questions ALWAYS resolve deterministically with ZERO AI calls!
      if (COMMON_INTENTS.has(intent)) {
        const answer = buildDeterministicAnswer(intent, facts);
        return {
          answer,
          grounded: true,
          source: answer === REFUSAL_MESSAGE ? 'refusal' : 'deterministic',
          intent,
        };
      }

      // Open match-analytical questions use AI (max 20/day across providers).
      if (!aiProvider?.isConfigured) {
        return {
          answer: REFUSAL_MESSAGE,
          grounded: true,
          source: 'refusal',
          intent,
        };
      }

      const allowedNumbers = extractAllowedNumbers(facts);
      try {
        const llmAnswer = await aiProvider.generateText({
          feature: 'ask',
          systemPrompt:
            'You are Krikbuzz Live match assistant. Answer in 1 concise sentence using ONLY the provided JSON match facts. ' +
            'Never invent statistics, players, injuries, records, or numbers not present in the facts. ' +
            `If the facts cannot answer the question, respond with exactly: "${REFUSAL_MESSAGE}"`,
          userPrompt: `Question: ${question}\nVerified facts: ${JSON.stringify(facts)}`,
          temperature: 0,
          maxTokens: 256,
        });

        if (!llmAnswer || !validateNumericClaims(llmAnswer, allowedNumbers)) {
          return {
            answer: REFUSAL_MESSAGE,
            grounded: true,
            source: 'refusal',
            intent,
            hallucinationBlocked: Boolean(llmAnswer),
          };
        }

        return {
          answer: llmAnswer,
          grounded: true,
          source: 'llm_verified',
          intent,
        };
      } catch {
        // Daily quota exhausted or both providers failed -> safe refusal!
        return {
          answer: REFUSAL_MESSAGE,
          grounded: true,
          source: 'refusal',
          intent,
        };
      }
    },
  };
}
