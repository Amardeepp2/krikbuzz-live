export const PREDICTION_BUCKETS = Object.freeze(['0-5', '6-10', '11+']);

export const PREDICTION_POINTS = Object.freeze({
  EXACT: 10,
  ADJACENT: 3,
  MISS: 0,
});

export function getBucketForRuns(totalRuns) {
  if (totalRuns <= 5) return '0-5';
  if (totalRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Score a prediction bucket against actual total runs in the completed over.
 * Bucket order: 0-5 (0), 6-10 (1), 11+ (2).
 * - Exact match: 10 points
 * - Adjacent bucket: 3 points
 * - Non-adjacent bucket: 0 points
 */
export function calculatePredictionPoints(predictedBucket, actualRuns) {
  const predictedIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  if (predictedIdx === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualBucket = getBucketForRuns(actualRuns);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);

  if (distance === 0) return PREDICTION_POINTS.EXACT;
  if (distance === 1) return PREDICTION_POINTS.ADJACENT;
  return PREDICTION_POINTS.MISS;
}

export function sortLeaderboardRows(rows) {
  return [...rows].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.correctPredictions !== a.correctPredictions) {
      return b.correctPredictions - a.correctPredictions;
    }
    const nameCmp = String(a.name).localeCompare(String(b.name));
    if (nameCmp !== 0) return nameCmp;
    return String(a.userId).localeCompare(String(b.userId));
  });
}
