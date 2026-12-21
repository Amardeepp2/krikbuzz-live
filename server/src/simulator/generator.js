import { normalizeDeliveryOutcome } from './scoring.js';

/**
 * Weighted realistic T20 delivery probability table (cumulative weights sum to 100).
 * Ensures a believable mix of dots, rotation, boundaries, extras, and wickets.
 */
const OUTCOME_WEIGHTS = [
  { weight: 32, make: () => ({ type: 'dot' }) },
  { weight: 29, make: () => ({ type: 'run', runs: 1 }) },
  { weight: 9, make: () => ({ type: 'run', runs: 2 }) },
  { weight: 2, make: () => ({ type: 'run', runs: 3 }) },
  { weight: 10, make: () => ({ type: 'run', runs: 4 }) },
  { weight: 4, make: () => ({ type: 'run', runs: 6 }) },
  { weight: 4, make: () => ({ type: 'wide', extras: 1 }) },
  { weight: 2, make: (rng) => ({ type: 'noball', batsmanRuns: rng() < 0.35 ? 1 : 0, extras: 1 }) },
  { weight: 1.5, make: (rng) => ({ type: 'bye', extras: rng() < 0.75 ? 1 : 2 }) },
  { weight: 2.5, make: (rng) => ({ type: 'legbye', extras: rng() < 0.8 ? 1 : 2 }) },
  {
    weight: 4,
    make: (rng) => {
      const types = ['caught', 'bowled', 'lbw', 'run out', 'stumped'];
      const idx = Math.min(types.length - 1, Math.floor(rng() * types.length));
      return { type: 'wicket', wicketType: types[idx] };
    },
  },
];

const TOTAL_WEIGHT = OUTCOME_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);

/**
 * Deterministic factual single-ball commentary grounded ONLY in delivery fields.
 */
export function generateDeterministicCommentary(delivery) {
  if (delivery.wicket) {
    return `WICKET! ${delivery.batter} is out (${delivery.wicketType || 'out'}).`;
  }
  if (delivery.extraType === 'wide') {
    return `Wide ball. ${delivery.extras} extra run${delivery.extras === 1 ? '' : 's'} added.`;
  }
  if (delivery.extraType === 'noball') {
    if (delivery.batsmanRuns > 0) {
      return `No-ball! ${delivery.batsmanRuns} off the bat plus ${delivery.extras} extra.`;
    }
    return `No-ball! ${delivery.extras} extra run awarded.`;
  }
  if (delivery.extraType === 'bye') {
    return `${delivery.extras} bye${delivery.extras === 1 ? '' : 's'} taken.`;
  }
  if (delivery.extraType === 'legbye') {
    return `${delivery.extras} leg bye${delivery.extras === 1 ? '' : 's'} taken.`;
  }
  if (delivery.batsmanRuns === 6) {
    return `SIX! ${delivery.batter} sends it sailing over the rope.`;
  }
  if (delivery.batsmanRuns === 4) {
    return `FOUR! ${delivery.batter} finds the boundary.`;
  }
  if (delivery.batsmanRuns === 0) {
    return `Dot ball from ${delivery.bowler}.`;
  }
  return `${delivery.batsmanRuns} run${delivery.batsmanRuns === 1 ? '' : 's'} scored by ${delivery.batter}.`;
}

/**
 * Sample a weighted delivery outcome using the provided RNG (injectable for tests).
 */
export function generateDeliveryOutcome(rng = Math.random) {
  const roll = rng() * TOTAL_WEIGHT;
  let cumulative = 0;

  for (const entry of OUTCOME_WEIGHTS) {
    cumulative += entry.weight;
    if (roll < cumulative) {
      return normalizeDeliveryOutcome(entry.make(rng));
    }
  }

  return normalizeDeliveryOutcome({ type: 'dot' });
}
