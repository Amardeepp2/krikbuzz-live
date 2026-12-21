import { describe, expect, it } from 'vitest';
import {
  calculatePredictionPoints,
  getBucketForRuns,
  sortLeaderboardRows,
} from '../../src/services/prediction.rules.js';

describe('Prediction rules and leaderboard sorting', () => {
  it('maps over run totals to the exact bucket', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(24)).toBe('11+');
  });

  it('awards 10 exact, 3 adjacent, and 0 non-adjacent points', () => {
    expect(calculatePredictionPoints('0-5', 3)).toBe(10);
    expect(calculatePredictionPoints('0-5', 8)).toBe(3);
    expect(calculatePredictionPoints('0-5', 14)).toBe(0);

    expect(calculatePredictionPoints('6-10', 4)).toBe(3);
    expect(calculatePredictionPoints('6-10', 7)).toBe(10);
    expect(calculatePredictionPoints('6-10', 12)).toBe(3);

    expect(calculatePredictionPoints('11+', 2)).toBe(0);
    expect(calculatePredictionPoints('11+', 10)).toBe(3);
    expect(calculatePredictionPoints('11+', 15)).toBe(10);
  });

  it('sorts leaderboard by points desc, correct desc, then deterministic tie-breaker', () => {
    const sorted = sortLeaderboardRows([
      { userId: 'u3', name: 'Charlie', totalPoints: 13, correctPredictions: 1 },
      { userId: 'u2', name: 'Alice', totalPoints: 20, correctPredictions: 2 },
      { userId: 'u1', name: 'Bob', totalPoints: 13, correctPredictions: 1 },
      { userId: 'u4', name: 'Zara', totalPoints: 13, correctPredictions: 0 },
    ]);

    expect(sorted.map((r) => r.userId)).toEqual(['u2', 'u1', 'u3', 'u4']);
  });
});
