import { API_URL } from './config.js';
import { useAuthStore } from '../store/authStore.js';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, { method = 'GET', body, token, signal } = {}) {
  const authToken = token !== undefined ? token : useAuthStore.getState().token;
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Unable to reach Krikbuzz Live server. Check your connection and retry.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errPayload = data?.error;
    const message =
      errPayload?.message ||
      (response.status === 401
        ? 'Please sign in to continue.'
        : response.status === 403
          ? 'You do not have permission for this action.'
          : `Request failed with status ${response.status}`);
    throw new ApiError(message, {
      status: response.status,
      code: errPayload?.code || 'HTTP_ERROR',
      details: errPayload?.details || null,
    });
  }

  return data;
}
