import { getPrismaClient } from '../config/prisma.js';
import {
  calculatePredictionPoints,
  sortLeaderboardRows,
} from '../services/prediction.rules.js';
import { conflict, notFound } from '../utils/errors.js';

function isUniqueViolation(err) {
  return err && (err.code === 'P2002' || err?.message?.includes('Unique constraint'));
}

export function createPredictionRepository(prisma = getPrismaClient()) {
  return {
    /**
     * Atomically validate locking rules and create a prediction inside a transaction.
     * Row-locks the Match row to prevent race conditions with simulator over starts,
     * and relies on the PostgreSQL unique constraint for concurrent duplicate protection.
     */
    async createLockedPrediction({ userId, matchId, innings, over, bucket }) {
      try {
        return await prisma.$transaction(async (tx) => {
          const lockedRows = await tx.$queryRaw`
            SELECT * FROM "Match" WHERE "id" = ${matchId} FOR UPDATE
          `;
          const match = lockedRows[0];
          if (!match) {
            throw notFound(`Match "${matchId}" not found`);
          }

          if (over > match.totalOvers) {
            throw conflict(`Over ${over} exceeds match total overs (${match.totalOvers})`);
          }

          // Reject predictions for innings already completed
          if (innings < match.currentInnings) {
            throw conflict(`Innings ${innings} has already completed`);
          }

          // Check whether the target over already has any delivered balls or finished OverResult
          const [existingBall, existingOverResult] = await Promise.all([
            tx.ball.findFirst({
              where: {
                matchId,
                cycleId: match.currentCycle,
                innings,
                over,
              },
              select: { id: true },
            }),
            tx.overResult.findUnique({
              where: {
                matchId_cycleId_innings_over: {
                  matchId,
                  cycleId: match.currentCycle,
                  innings,
                  over,
                },
              },
              select: { id: true },
            }),
          ]);

          if (existingBall || existingOverResult) {
            throw conflict(`Prediction window is closed: over ${over} has already started`);
          }

          const prediction = await tx.prediction.create({
            data: {
              userId,
              matchId,
              cycleId: match.currentCycle,
              innings,
              over,
              bucket,
              status: 'PENDING',
            },
          });

          return prediction;
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw conflict('You have already submitted a prediction for this over');
        }
        throw err;
      }
    },

    /**
     * Idempotent transactional over scoring.
     * Row-locks the OverResult row; if `scoredAt` is already set, returns immediately
     * without modifying any prediction points.
     */
    async scoreCompletedOver({ matchId, cycleId, innings, over }) {
      return prisma.$transaction(async (tx) => {
        const lockedResults = await tx.$queryRaw`
          SELECT * FROM "OverResult"
          WHERE "matchId" = ${matchId}
            AND "cycleId" = ${cycleId}
            AND "innings" = ${innings}
            AND "over" = ${over}
          FOR UPDATE
        `;
        const overResult = lockedResults[0];
        if (!overResult) {
          return { scored: false, alreadyScored: false, reason: 'OVER_NOT_COMPLETE', awardedCount: 0 };
        }

        if (overResult.scoredAt !== null) {
          return {
            scored: false,
            alreadyScored: true,
            totalRuns: overResult.totalRuns,
            awardedCount: 0,
          };
        }

        const pendingPredictions = await tx.prediction.findMany({
          where: {
            matchId,
            cycleId,
            innings,
            over,
            status: 'PENDING',
          },
        });

        const now = new Date();
        let awardedCount = 0;

        for (const prediction of pendingPredictions) {
          const points = calculatePredictionPoints(prediction.bucket, overResult.totalRuns);
          const updated = await tx.prediction.updateMany({
            where: {
              id: prediction.id,
              status: 'PENDING',
            },
            data: {
              points,
              status: 'SCORED',
              scoredAt: now,
            },
          });
          awardedCount += updated.count;
        }

        await tx.overResult.update({
          where: { id: overResult.id },
          data: { scoredAt: now },
        });

        return {
          scored: true,
          alreadyScored: false,
          cycleId,
          innings,
          over,
          totalRuns: overResult.totalRuns,
          awardedCount,
        };
      });
    },

    /**
     * Single-query aggregation for the match leaderboard (no N+1 queries).
     */
    async getLeaderboard(matchId) {
      const rows = await prisma.$queryRaw`
        SELECT
          u."id" AS "userId",
          u."name" AS "name",
          COALESCE(SUM(CASE WHEN p."status" = 'SCORED' THEN COALESCE(p."points", 0) ELSE 0 END), 0)::int AS "totalPoints",
          COALESCE(SUM(CASE WHEN p."status" = 'SCORED' AND p."points" = 10 THEN 1 ELSE 0 END), 0)::int AS "correctPredictions",
          COUNT(p."id")::int AS "totalPredictions",
          COALESCE(SUM(CASE WHEN p."status" = 'SCORED' THEN 1 ELSE 0 END), 0)::int AS "scoredPredictions"
        FROM "Prediction" p
        INNER JOIN "User" u ON u."id" = p."userId"
        WHERE p."matchId" = ${matchId}
        GROUP BY u."id", u."name"
      `;

      const sorted = sortLeaderboardRows(rows);
      return sorted.map((row, idx) => {
        const accuracy =
          row.scoredPredictions > 0
            ? Math.round((row.correctPredictions / row.scoredPredictions) * 10000) / 100
            : 0;
        return {
          rank: idx + 1,
          userId: row.userId,
          name: row.name,
          totalPoints: Number(row.totalPoints),
          correctPredictions: Number(row.correctPredictions),
          totalPredictions: Number(row.totalPredictions),
          scoredPredictions: Number(row.scoredPredictions),
          accuracy,
        };
      });
    },

    async findByUserAndMatch(userId, matchId, limit = 50) {
      return prisma.prediction.findMany({
        where: { userId, matchId },
        orderBy: [{ createdAt: 'desc' }],
        take: limit,
      });
    },
  };
}
