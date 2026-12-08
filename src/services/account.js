// Client for data export and deletion (step 5.6). Both act on the signed-in user only; the
// server reads the uid from the ID token, never from the client.
import { auth } from '../config/firebase';
import { apiUrl, authHeaders } from './api.js';

const headers = () => authHeaders(auth.currentUser);

/** Download the signed-in user's data as a JSON file. Returns the number of bytes saved. */
export const downloadMyData = async () => {
  const res = await fetch(apiUrl('/api/me/export'), { headers: await headers() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Export failed: ${res.status}`);
  }
  const text = await res.text();
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'trucare-my-data.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return text.length;
};

/** Delete the signed-in user's account and all their data. The caller should sign out after. */
export const deleteMyAccount = async () => {
  const res = await fetch(apiUrl('/api/me'), { method: 'DELETE', headers: await headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Deletion failed: ${res.status}`);
  return data.deleted || {};
};
