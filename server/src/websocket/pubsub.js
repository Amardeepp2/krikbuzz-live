/**
 * Pub/Sub adapter interface for distributing committed match events.
 *
 * Default implementation is an in-process emitter for single-instance deployment.
 * Replace with a Redis Pub/Sub adapter implementing the same interface
 * (`publish`, `subscribe`, `unsubscribe`, `close`) for multi-instance fan-out.
 * PostgreSQL remains the authoritative source of truth for replay.
 */
export function createLocalPubSub() {
  const channels = new Map();

  return {
    publish(channel, message) {
      const listeners = channels.get(channel);
      if (!listeners || listeners.size === 0) {
        return;
      }
      for (const listener of listeners) {
        listener(message);
      }
    },

    subscribe(channel, listener) {
      if (!channels.has(channel)) {
        channels.set(channel, new Set());
      }
      channels.get(channel).add(listener);
    },

    unsubscribe(channel, listener) {
      const listeners = channels.get(channel);
      if (!listeners) return;
      listeners.delete(listener);
      if (listeners.size === 0) {
        channels.delete(channel);
      }
    },

    async close() {
      channels.clear();
    },
  };
}
