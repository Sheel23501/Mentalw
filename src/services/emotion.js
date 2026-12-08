// Client for POST /api/emotion/text (step 2.3): emotion scores and risk for one message,
// from the emotion service via the Node server. Institutions only; never used by the NGO app.
import { auth } from '../config/firebase';
import { apiUrl, authHeaders } from './api.js';

/**
 * @param {string} text one user message
 * @returns {Promise<{emotions: {label: string, score: number}[], top: object|null, risk: 'low'|'medium'|'high',
 *   keywords_hit: string[], risk_reason: string, model_error: string|null}>}
 * @throws Error with .status and .code (e.g. 503 EMOTION_UNAVAILABLE) — callers should treat
 *   scoring as optional and never block sending a message on it.
 */
export const analyzeEmotion = async (text) => {
  const res = await fetch(apiUrl('/api/emotion/text'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders(auth.currentUser)) },
    body: JSON.stringify({ text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Emotion analysis failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
};
