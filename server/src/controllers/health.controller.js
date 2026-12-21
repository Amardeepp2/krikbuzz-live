export function createHealthController({ healthService }) {
  return {
    async check(_req, res) {
      const { httpStatus, body } = await healthService.getHealth();
      return res.status(httpStatus).json(body);
    },
  };
}
