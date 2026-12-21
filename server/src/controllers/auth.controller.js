export function createAuthController({ authService }) {
  return {
    async signup(req, res) {
      const result = await authService.signup(req.validated.body);
      return res.status(201).json(result);
    },

    async login(req, res) {
      const result = await authService.login(req.validated.body);
      return res.status(200).json(result);
    },

    async me(req, res) {
      const user = await authService.getProfile(req.user.id);
      return res.status(200).json({ user });
    },
  };
}
