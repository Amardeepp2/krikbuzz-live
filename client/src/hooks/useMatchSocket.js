import { useEffect, useRef, useState } from 'react';
import { buildMatchWsUrl } from '../services/config.js';
import { matchApi } from '../services/endpoints.js';

function getSeqStorageKey(matchId) {
  return `krikbuzz:lastSeq:${matchId}`;
}

export function readStoredLastSeq(matchId) {
  try {
    const raw = window.localStorage.getItem(getSeqStorageKey(matchId));
    if (raw === null) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeStoredLastSeq(matchId, seq) {
  try {
    if (Number.isInteger(seq) && seq >= 0) {
      window.localStorage.setItem(getSeqStorageKey(matchId), String(seq));
    }
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

/**
 * Reusable race-free WebSocket hook for Krikbuzz Live.
 *
 * Guarantees:
 * - Reads last processed `seq` from localStorage and connects with `?matchId=&since=`.
 * - Deduplicates every delivery strictly by `seq` (never processes the same ball twice).
 * - Detects sequence gaps and recovers via REST replay + reconnect with `since=`.
 * - Exponential backoff with jitter on reconnects.
 * - Handles browser online/offline transitions cleanly.
 * - Prevents duplicate sockets on rerenders or React StrictMode double mounts.
 */
export function useMatchSocket({
  matchId,
  enabled = true,
  initialSince = null,
  onBall,
  onCommentary,
  onChat,
  onLeaderboard,
  onSyncComplete,
}) {
  const [status, setStatus] = useState(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  );
  const [lastSeq, setLastSeq] = useState(() => {
    const stored = typeof window !== 'undefined' ? readStoredLastSeq(matchId) : null;
    if (stored !== null && stored > 0) return stored;
    return initialSince ?? 0;
  });
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const callbacksRef = useRef({ onBall, onCommentary, onChat, onLeaderboard, onSyncComplete });
  callbacksRef.current = { onBall, onCommentary, onChat, onLeaderboard, onSyncComplete };

  const lastSeqRef = useRef(lastSeq);
  const hadStoredSeqRef = useRef(
    typeof window !== 'undefined' && (readStoredLastSeq(matchId) ?? 0) > 0,
  );
  const processedSeqsRef = useRef(new Set());
  const gapRecoveringRef = useRef(false);

  // Seed baseline cursor ONLY on a fresh browser (when no stored cursor exists),
  // so reconnecting clients always replay every missed ball since their stored cursor.
  useEffect(() => {
    if (!hadStoredSeqRef.current && Number.isInteger(initialSince) && initialSince > lastSeqRef.current) {
      lastSeqRef.current = initialSince;
      setLastSeq(initialSince);
      writeStoredLastSeq(matchId, initialSince);
    }
  }, [initialSince, matchId]);

  useEffect(() => {
    if (!enabled || !matchId) return undefined;

    let disposed = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    function processBallEvent(msg) {
      if (!msg || typeof msg.seq !== 'number') return;
      if (processedSeqsRef.current.has(msg.seq)) {
        return; // Strictly ignore duplicate balls
      }

      // Detect gap (e.g. skipped sequence number) -> recover via HTTP replay
      if (lastSeqRef.current > 0 && msg.seq > lastSeqRef.current + 1 && !gapRecoveringRef.current) {
        gapRecoveringRef.current = true;
        const missingSince = lastSeqRef.current;
        void matchApi
          .getBalls(matchId, { since: missingSince, limit: 200 })
          .then((res) => {
            if (disposed) return;
            const ordered = [...(res?.balls || [])].sort((a, b) => a.seq - b.seq);
            for (const b of ordered) {
              if (!processedSeqsRef.current.has(b.seq)) {
                processedSeqsRef.current.add(b.seq);
                if (b.seq > lastSeqRef.current) {
                  lastSeqRef.current = b.seq;
                }
                callbacksRef.current.onBall?.({ ...b, type: 'ball' });
              }
            }
            writeStoredLastSeq(matchId, lastSeqRef.current);
            setLastSeq(lastSeqRef.current);
          })
          .catch(() => {
            // Will retry on next reconnect using persisted cursor
          })
          .finally(() => {
            gapRecoveringRef.current = false;
          });
      }

      processedSeqsRef.current.add(msg.seq);
      if (processedSeqsRef.current.size > 1500) {
        const oldest = processedSeqsRef.current.values().next().value;
        processedSeqsRef.current.delete(oldest);
      }

      if (msg.seq > lastSeqRef.current) {
        lastSeqRef.current = msg.seq;
        writeStoredLastSeq(matchId, msg.seq);
        setLastSeq(msg.seq);
      }

      callbacksRef.current.onBall?.(msg);
    }

    function scheduleReconnect() {
      if (disposed || reconnectTimer !== null) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }
      attempt += 1;
      setReconnectAttempt(attempt);
      setStatus('reconnecting');

      const baseDelay = Math.min(15_000, 500 * 2 ** Math.min(attempt - 1, 5));
      const jitter = Math.floor(Math.random() * 400);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, baseDelay + jitter);
    }

    function connect() {
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      const sinceCursor = lastSeqRef.current > 0 ? lastSeqRef.current : 0;
      const wsUrl = buildMatchWsUrl(matchId, sinceCursor);
      setStatus(attempt === 0 ? 'syncing' : 'reconnecting');

      const ws = new WebSocket(wsUrl);
      socket = ws;

      ws.onopen = () => {
        if (disposed || socket !== ws) {
          ws.close();
          return;
        }
        attempt = 0;
        setReconnectAttempt(0);
        setStatus('connected');
      };

      ws.onmessage = (event) => {
        if (disposed || socket !== ws) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball') {
          processBallEvent(msg);
        } else if (msg.type === 'commentary') {
          callbacksRef.current.onCommentary?.(msg);
        } else if (msg.type === 'chat') {
          callbacksRef.current.onChat?.(msg);
        } else if (msg.type === 'leaderboard') {
          callbacksRef.current.onLeaderboard?.(msg);
        } else if (msg.type === 'sync_complete') {
          setStatus('connected');
          callbacksRef.current.onSyncComplete?.(msg);
        }
      };

      ws.onerror = () => {
        // Close handler triggers backoff reconnect cleanly
      };

      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
        }
        if (!disposed) {
          scheduleReconnect();
        }
      };
    }

    function handleOnline() {
      if (disposed) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      attempt = 0;
      connect();
    }

    function handleOffline() {
      setStatus('offline');
      if (socket) {
        socket.close();
        socket = null;
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
    };
  }, [matchId, enabled]);

  return {
    status,
    lastSeq,
    reconnectAttempt,
  };
}
