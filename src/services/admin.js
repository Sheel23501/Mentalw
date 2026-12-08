// Platform admin panel client (step 5.3). All calls require the admin role; the server enforces it.
import { auth, storage } from '../config/firebase';
import { ref, getDownloadURL } from 'firebase/storage';
import { apiUrl, authHeaders } from './api.js';

const call = async (method, path, body) => {
  const res = await fetch(apiUrl(path), {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders(auth.currentUser)) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; e.code = data.code; throw e; }
  return data;
};

export const getOverview = () => call('GET', '/api/admin/overview');
export const getPendingCounsellors = () => call('GET', '/api/admin/counsellors/pending').then((d) => d.counsellors);
export const decideCounsellor = (uid, approve) => call('POST', `/api/admin/counsellors/${uid}/decision`, { approve });
export const getUsers = (params = {}) => {
  const q = new URLSearchParams();
  if (params.role) q.set('role', params.role);
  if (params.orgId !== undefined) q.set('orgId', params.orgId || '');
  if (params.search) q.set('search', params.search);
  const s = q.toString();
  return call('GET', `/api/admin/users${s ? `?${s}` : ''}`).then((d) => d.users);
};
export const changeUserRole = (uid, role) => call('POST', `/api/admin/users/${uid}/role`, { role });
export const setUserDisabled = (uid, disabled) => call('POST', `/api/admin/users/${uid}/disabled`, { disabled });
export const getBookings = () => call('GET', '/api/admin/bookings').then((d) => d.bookings);
export const getReviews = () => call('GET', '/api/admin/reviews').then((d) => d.reviews);
export const hideReview = (id) => call('POST', `/api/admin/reviews/${id}/hide`);

/** A temporary download URL for a stored credential file; admins may read credentials/ (storage.rules). */
export const credentialUrl = (path) => getDownloadURL(ref(storage, path));
