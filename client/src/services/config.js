export const DEFAULT_MATCH_ID = 'demo';

function trimTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

export const API_URL = trimTrailingSlash(
  import.meta.env.VITE_API_URL || 'http://localhost:3001/api',
);

export function getWsBaseUrl() {
  const configured = trimTrailingSlash(import.meta.env.VITE_WS_URL);
  if (configured) {
    return configured;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function buildMatchWsUrl(matchId, since = null) {
  const base = getWsBaseUrl();
  const params = new URLSearchParams({ matchId });
  if (since !== null && since !== undefined && Number.isInteger(since) && since >= 0) {
    params.set('since', String(since));
  }
  return `${base}?${params.toString()}`;
}
