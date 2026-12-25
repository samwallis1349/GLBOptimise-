// Same-origin API client. The session lives in an HttpOnly cookie the page
// cannot read; no tokens or passwords are ever kept in JS storage.

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function call(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...opts,
      headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
    });
  } catch (e) {
    throw new ApiError('Network error — check your connection', 0);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) throw new ApiError(body?.error || `HTTP ${res.status}`, res.status, body);
  return body;
}

export const api = {
  session: () => call('/api/session'),
  login: (password, remember) => call('/api/login', { method: 'POST', body: JSON.stringify({ password, remember: !!remember }) }),
  logout: () => call('/api/logout', { method: 'POST', body: '{}' }),
  dashboard: (period, site, force) =>
    call(`/api/dashboard?period=${encodeURIComponent(period)}&site=${encodeURIComponent(site)}${force ? '&force=1' : ''}`),
};
