import { apiRequest } from './api.js';

export const authApi = {
  signup: (payload) => apiRequest('/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/auth/login', { method: 'POST', body: payload }),
  me: (token) => apiRequest('/auth/me', { token }),
};

export const matchApi = {
  health: () => apiRequest('/health'),
  listMatches: () => apiRequest('/matches'),
  getMatch: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}`),
  getScoreboard: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}/scoreboard`),
  getBalls: (matchId, { since = 0, limit = 100 } = {}) =>
    apiRequest(
      `/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(since)}&limit=${encodeURIComponent(limit)}`,
    ),
  simulate: (matchId, action) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: { action },
    }),
  getLeaderboard: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}/leaderboard`),
  getMyPredictions: (matchId) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/predictions/me`),
  submitPrediction: (matchId, payload) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: payload,
    }),
  getChat: (matchId, { limit = 50, before } = {}) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', before);
    return apiRequest(`/matches/${encodeURIComponent(matchId)}/chat?${params.toString()}`);
  },
  postChat: (matchId, text) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: { text },
    }),
  askMatch: (matchId, question) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),
};
