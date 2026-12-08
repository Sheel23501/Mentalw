// Client for the booking API in server.js (steps 3.4, 3.5). Institutions only.
import { auth } from '../config/firebase';
import { apiUrl, authHeaders } from './api.js';

const call = async (method, path, body) => {
  const res = await fetch(apiUrl(path), {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders(auth.currentUser)) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
};

/** Free-slot counts for the next 7 days: { [doctorId]: number } (step 3.4). */
export const getFreeThisWeek = async () => (await call('GET', '/api/counsellors/free-this-week')).counts;
