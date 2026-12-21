export function createHealthService({ checkDatabase }) {
  return {
    async getHealth() {
      const dbResult = await checkDatabase();
      const healthy = Boolean(dbResult?.connected);

      return {
        httpStatus: healthy ? 200 : 503,
        body: {
          status: healthy ? 'ok' : 'error',
          database: healthy ? 'connected' : 'disconnected',
          uptime: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        },
      };
    },
  };
}
