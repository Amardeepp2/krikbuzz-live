import { getPrismaClient } from '../config/prisma.js';
import {
  BALLS_PER_OVER,
  MAX_WICKETS,
  planNextDelivery,
} from '../simulator/scoring.js';
import { generateDeliveryOutcome, generateDeterministicCommentary } from '../simulator/generator.js';

export function createBallRepository(prisma = getPrismaClient()) {
  return {
    async findSinceSeq(matchId, since = 0, limit = 100) {
      return prisma.ball.findMany({
        where: {
          matchId,
          seq: { gt: since },
        },
        orderBy: {
          seq: 'asc',
        },
        take: limit,
      });
    },

    async findByCycle(matchId, cycleId) {
      return prisma.ball.findMany({
        where: {
          matchId,
          cycleId,
        },
        orderBy: {
          seq: 'asc',
        },
      });
    },

    async findLatestByMatch(matchId) {
      return prisma.ball.findFirst({
        where: { matchId },
        orderBy: { seq: 'desc' },
      });
    },

    async countByMatch(matchId) {
      return prisma.ball.count({
        where: { matchId },
      });
    },

    /**
     * Atomically generate/persist the next delivery for a match inside a single
     * PostgreSQL transaction using row-level locking (`FOR UPDATE`).
     *
     * Guarantees:
     * - Monotonic `seq` per match (never resets across cycle restarts)
     * - Zero race conditions even under concurrent callers
     * - `OverResult` upserted atomically when an over finishes
     * - Committed before any WebSocket broadcast occurs
     */
    async persistNextDelivery(matchId, options = {}) {
      const { outcome: providedOutcome = null, rng = Math.random, respectPaused = false } = options;

      return prisma.$transaction(async (tx) => {
        // Row-level lock on Match serializes sequence allocation and state transitions.
        const lockedRows = await tx.$queryRaw`
          SELECT * FROM "Match" WHERE "id" = ${matchId} FOR UPDATE
        `;
        const match = lockedRows[0];
        if (!match) {
          return null;
        }
        if (respectPaused && match.status === 'PAUSED') {
          return { skipped: true, reason: 'PAUSED', match };
        }

        const currentCycleBalls = await tx.ball.findMany({
          where: {
            matchId,
            cycleId: match.currentCycle,
          },
          orderBy: { seq: 'asc' },
        });

        const plan = planNextDelivery(match, currentCycleBalls);
        const outcome = providedOutcome || generateDeliveryOutcome(rng);
        const nextSeq = match.lastSeq + 1;
        const legalBallsInOverAfter = plan.legalBallsInOverSoFar + (outcome.isLegal ? 1 : 0);
        const legalBallsInInningsAfter =
          plan.legalBallsInInningsSoFar + (outcome.isLegal ? 1 : 0);
        const wicketsInInningsAfter = plan.priorWicketsInInnings + (outcome.wicket ? 1 : 0);
        const runsInInningsAfter = plan.priorRunsInInnings + outcome.totalRuns;

        const deliveryDraft = {
          matchId,
          seq: nextSeq,
          cycleId: plan.cycleId,
          innings: plan.innings,
          over: plan.over,
          ball: legalBallsInOverAfter,
          batter: plan.batter,
          nonStriker: plan.nonStriker,
          bowler: plan.bowler,
          batsmanRuns: outcome.batsmanRuns,
          extras: outcome.extras,
          totalRuns: outcome.totalRuns,
          extraType: outcome.extraType,
          isLegal: outcome.isLegal,
          wicket: outcome.wicket,
          wicketType: outcome.wicketType,
          dismissedBatter: outcome.wicket ? plan.batter : null,
        };

        deliveryDraft.commentary = generateDeterministicCommentary(deliveryDraft);

        const ball = await tx.ball.create({
          data: deliveryDraft,
        });

        const maxLegalBalls = plan.totalOvers * BALLS_PER_OVER;
        const chaseAchieved = plan.innings === 2 && plan.target !== null && runsInInningsAfter >= plan.target;
        const inningsEnded =
          wicketsInInningsAfter >= MAX_WICKETS ||
          legalBallsInInningsAfter >= maxLegalBalls ||
          chaseAchieved;
        const overCompleted =
          (outcome.isLegal && legalBallsInOverAfter === BALLS_PER_OVER) || inningsEnded;

        let overResult = null;
        if (overCompleted) {
          const priorCycleBallsForOver = plan.startedNewCycle
            ? []
            : currentCycleBalls.filter(
                (b) => b.innings === plan.innings && b.over === plan.over,
              );
          const overTotalRuns =
            priorCycleBallsForOver.reduce((sum, b) => sum + b.totalRuns, 0) + ball.totalRuns;

          overResult = await tx.overResult.upsert({
            where: {
              matchId_cycleId_innings_over: {
                matchId,
                cycleId: plan.cycleId,
                innings: plan.innings,
                over: plan.over,
              },
            },
            update: {
              totalRuns: overTotalRuns,
            },
            create: {
              matchId,
              cycleId: plan.cycleId,
              innings: plan.innings,
              over: plan.over,
              totalRuns: overTotalRuns,
            },
          });
        }

        // Keep currentCycle on innings 2 completion so readers see the completed cycle's
        // final scoreboard until the next delivery starts cycle + 1.
        let nextCurrentInnings = plan.innings;
        let nextCurrentOver = plan.over;

        if (inningsEnded && plan.innings === 1) {
          nextCurrentInnings = 2;
          nextCurrentOver = 0;
        }

        const updatedMatch = await tx.match.update({
          where: { id: matchId },
          data: {
            lastSeq: nextSeq,
            currentCycle: plan.cycleId,
            currentInnings: nextCurrentInnings,
            currentOver: nextCurrentOver,
          },
        });

        return {
          ball,
          match: updatedMatch,
          overCompleted,
          overResult,
          inningsEnded,
          startedNewCycle: plan.startedNewCycle,
        };
      }, {
        maxWait: 5000,
        timeout: 15000,
      });
    },
  };
}
