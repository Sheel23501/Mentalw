// Shared helpers for calls to the TruCare Node server (steps 1.5-1.6).
// Every /api route needs the signed-in user's Firebase ID token.

const env = import.meta.env || {};
const API_BASE_URL = (env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export const apiUrl = (path) => `${API_BASE_URL}${path}`;

/** Authorization header for a Firebase user (empty when signed out or the token can't be read). */
export const authHeaders = async (user) => {
  if (!user) return {};
  try {
    return { Authorization: `Bearer ${await user.getIdToken()}` };
  } catch (err) {
    console.error('Could not get sign-in token:', err?.code || err);
    return {};
  }
};
