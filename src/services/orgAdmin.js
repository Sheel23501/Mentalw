// Institution admin view client (step 5.4). Role 'org_admin'; the server scopes everything to the
// admin's own organisation and returns anonymised counts only.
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

export const getOrgOverview = () => call('GET', '/api/org/overview');
export const getOrgCounsellors = () => call('GET', '/api/org/counsellors').then((d) => d.counsellors);
export const decideOrgCounsellor = (uid, approve) => call('POST', `/api/org/counsellors/${uid}/decision`, { approve });
export const getOrgInvites = () => call('GET', '/api/org/invites').then((d) => d.invites);
export const createOrgInvite = (maxUses = 0, days = 30) => call('POST', '/api/org/invites', { maxUses, days });
export const credentialUrl = (path) => getDownloadURL(ref(storage, path));
