import { WebSocket, WebSocketServer } from 'ws';
import { logger } from '../config/logger.js';
import { createLocalPubSub } from './pubsub.js';
import { formatBallEvent, formatSyncComplete, formatWsError } from './protocol.js';

const MATCH_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const REPLAY_PAGE_SIZE = 500;
const DEFAULT_HEARTBEAT_MS = 30_000;
const DEFAULT_MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure limit

function channelForMatch(matchId) {
  return `match:${matchId}:events`;
}

function parseConnectionParams(rawUrl) {
  const url = new URL(rawUrl || '/ws', 'http://localhost');
  const matchId = url.searchParams.get('matchId')?.trim() || '';
  if (!MATCH_ID_RE.test(matchId)) {
    return { error: 'Invalid or missing matchId query parameter' };
  }

  const sinceRaw = url.searchParams.get('since');
  if (sinceRaw === null || sinceRaw === '') {
    return { matchId, since: null };
  }

  if (!/^\d+$/.test(sinceRaw)) {
    return { error: 'Query parameter "since" must be a non-negative integer' };
  }

  const since = Number.parseInt(sinceRaw, 10);
  if (!Number.isSafeInteger(since) || since < 0) {
    return { error: 'Query parameter "since" must be a non-negative integer' };
  }

  return { matchId, since };
}

/**
 * Real-time WebSocket Hub with race-free replay-to-live catch-up.
 *
 * Guarantees:
 * - Subscribers are registered in the match room BEFORE querying historical rows.
 * - Live events arriving during replay are buffered and deduplicated by `seq`.
 * - Every ball event is serialized ONCE per match broadcast (minimal CPU overhead).
 * - Slow clients exceeding `maxBufferedBytes` are disconnected without blocking others.
 * - Heartbeat ping/pong cleans up stale connections.
 * - Match rooms are strictly isolated.
 */
export function createWebSocketHub({
  server,
  ballRepository,
  pubsub = createLocalPubSub(),
  path = '/ws',
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_MS,
  maxBufferedBytes = DEFAULT_MAX_BUFFERED_BYTES,
  // Optional test hook to deterministically hold replay open while live events arrive.
  beforeReplayQuery = null,
}) {
  const wss = new WebSocketServer({ server, path });
  const rooms = new Map(); // matchId -> Set<Subscriber>
  const roomHandlers = new Map(); // matchId -> pubsub listener

  function safeSendRaw(sub, raw) {
    if (sub.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    if (sub.ws.bufferedAmount > maxBufferedBytes) {
      logger.warn('Disconnecting slow WebSocket client due to backpressure', {
        matchId: sub.matchId,
        bufferedAmount: sub.ws.bufferedAmount,
      });
      sub.ws.close(1013, 'Slow consumer backpressure limit exceeded');
      return false;
    }
    sub.ws.send(raw);
    return true;
  }

  function deliverLiveMessage(sub, message) {
    const seq = typeof message.seq === 'number' ? message.seq : null;

    if (sub.state === 'catching_up') {
      sub.buffer.push(message);
      return;
    }

    if (message.type === 'ball' && seq !== null) {
      if (sub.lastSentSeq !== null && seq <= sub.lastSentSeq) {
        return; // Deduplicate strictly by monotonic sequence number
      }
      if (safeSendRaw(sub, message.raw)) {
        sub.lastSentSeq = seq;
      }
      return;
    }

    safeSendRaw(sub, message.raw);
  }

  function ensureRoomSubscribed(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
      const handler = (message) => {
        const subscribers = rooms.get(matchId);
        if (!subscribers) return;
        for (const sub of subscribers) {
          deliverLiveMessage(sub, message);
        }
      };
      roomHandlers.set(matchId, handler);
      pubsub.subscribe(channelForMatch(matchId), handler);
    }
    return rooms.get(matchId);
  }

  function unregisterSubscriber(sub) {
    const subscribers = rooms.get(sub.matchId);
    if (!subscribers) return;
    subscribers.delete(sub);
    if (subscribers.size === 0) {
      rooms.delete(sub.matchId);
      const handler = roomHandlers.get(sub.matchId);
      if (handler) {
        pubsub.unsubscribe(channelForMatch(sub.matchId), handler);
        roomHandlers.delete(sub.matchId);
      }
    }
  }

  async function catchUpSubscriber(sub, since) {
    let cursor = since;
    let replayedCount = 0;

    try {
      if (beforeReplayQuery) {
        await beforeReplayQuery({ matchId: sub.matchId, since });
      }

      // Step 5 & 6: Fetch all committed balls with seq > since in ascending order.
      while (sub.ws.readyState === WebSocket.OPEN) {
        const page = await ballRepository.findSinceSeq(sub.matchId, cursor, REPLAY_PAGE_SIZE);
        if (!page || page.length === 0) {
          break;
        }

        for (const ball of page) {
          if (sub.ws.readyState !== WebSocket.OPEN) return;
          if (sub.lastSentSeq !== null && ball.seq <= sub.lastSentSeq) {
            continue;
          }
          const raw = JSON.stringify(formatBallEvent(ball));
          if (!safeSendRaw(sub, raw)) return;
          sub.lastSentSeq = ball.seq;
          cursor = ball.seq;
          replayedCount += 1;
        }

        if (page.length < REPLAY_PAGE_SIZE) {
          break;
        }
      }

      // Step 7 & 8: Drain buffered live events in ascending sequence order, deduplicating.
      while (sub.buffer.length > 0 && sub.ws.readyState === WebSocket.OPEN) {
        const batch = sub.buffer.splice(0, sub.buffer.length);
        batch.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

        for (const msg of batch) {
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            if (sub.lastSentSeq !== null && msg.seq <= sub.lastSentSeq) {
              continue; // Already delivered during historical replay
            }
            if (!safeSendRaw(sub, msg.raw)) return;
            sub.lastSentSeq = msg.seq;
          } else {
            if (!safeSendRaw(sub, msg.raw)) return;
          }
        }
      }

      if (sub.ws.readyState !== WebSocket.OPEN) return;

      // Step 9: Transition atomically to live mode.
      sub.state = 'live';
      safeSendRaw(
        sub,
        JSON.stringify(
          formatSyncComplete({
            matchId: sub.matchId,
            lastSeq: sub.lastSentSeq ?? since,
            replayed: replayedCount,
          }),
        ),
      );

      logger.info('WebSocket replay completed', {
        matchId: sub.matchId,
        since,
        replayed: replayedCount,
        lastSeq: sub.lastSentSeq ?? since,
      });
    } catch (err) {
      logger.error('WebSocket replay failed', {
        matchId: sub.matchId,
        since,
        message: err?.message,
      });
      if (sub.ws.readyState === WebSocket.OPEN) {
        safeSendRaw(sub, JSON.stringify(formatWsError('REPLAY_FAILED', 'Unable to replay missed events')));
        sub.ws.close(1011, 'Replay failed');
      }
    }
  }

  wss.on('connection', (ws, req) => {
    const parsed = parseConnectionParams(req.url);
    if (parsed.error) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(formatWsError('INVALID_REQUEST', parsed.error)));
      }
      ws.close(1008, parsed.error);
      return;
    }

    const { matchId, since } = parsed;
    const isCatchingUp = since !== null;

    // Step 2 & 3: Register immediately in match room BEFORE any async replay query.
    const sub = {
      ws,
      matchId,
      state: isCatchingUp ? 'catching_up' : 'live',
      lastSentSeq: since,
      buffer: [],
      isAlive: true,
    };

    const room = ensureRoomSubscribed(matchId);
    room.add(sub);

    logger.info('WebSocket client connected', {
      matchId,
      since,
      roomSize: room.size,
    });

    ws.on('pong', () => {
      sub.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg?.type === 'ping' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', time: Date.now() }));
        }
      } catch {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(formatWsError('MALFORMED_MESSAGE', 'Expected valid JSON payload')));
        }
      }
    });

    const cleanup = () => {
      unregisterSubscriber(sub);
      logger.info('WebSocket client disconnected', {
        matchId,
        roomSize: rooms.get(matchId)?.size || 0,
      });
    };

    ws.on('close', cleanup);
    ws.on('error', (err) => {
      logger.warn('WebSocket client error', { matchId, message: err?.message });
      cleanup();
    });

    if (isCatchingUp) {
      void catchUpSubscriber(sub, since);
    }
  });

  // Heartbeat loop cleans up unresponsive sockets.
  const heartbeatTimer = setInterval(() => {
    for (const subscribers of rooms.values()) {
      for (const sub of subscribers) {
        if (!sub.isAlive) {
          sub.ws.terminate();
          continue;
        }
        sub.isAlive = false;
        if (sub.ws.readyState === WebSocket.OPEN) {
          sub.ws.ping();
        }
      }
    }
  }, heartbeatIntervalMs);
  heartbeatTimer.unref?.();

  return {
    /**
     * Broadcast a committed ball delivery ONCE per match instance.
     */
    publishBall(ball, publishedAt = Date.now()) {
      const event = formatBallEvent(ball, publishedAt);
      const raw = JSON.stringify(event);
      pubsub.publish(channelForMatch(ball.matchId), {
        type: 'ball',
        seq: ball.seq,
        raw,
      });
      return event;
    },

    /**
     * Broadcast a non-ball event (e.g., commentary, chat, leaderboard updates in Stages 4–5).
     */
    publishEvent(matchId, payload) {
      const raw = JSON.stringify(payload);
      pubsub.publish(channelForMatch(matchId), {
        type: payload.type || 'event',
        seq: null,
        raw,
      });
    },

    getConnectionCount(matchId) {
      if (matchId) {
        return rooms.get(matchId)?.size || 0;
      }
      let total = 0;
      for (const set of rooms.values()) {
        total += set.size;
      }
      return total;
    },

    async close() {
      clearInterval(heartbeatTimer);
      for (const client of wss.clients) {
        client.terminate();
      }
      rooms.clear();
      roomHandlers.clear();
      await pubsub.close();
      await new Promise((resolve) => wss.close(resolve));
    },
  };
}
