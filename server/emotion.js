// Client for the Python emotion service (emotion_service/, step 2.3). Institutions only.
// POST /api/emotion/text in server.js proxies to EMOTION_SERVICE_URL/analyze through here.

const SERVICE_URL = (process.env.EMOTION_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env.EMOTION_TIMEOUT_MS) > 0 ? Number(process.env.EMOTION_TIMEOUT_MS) : 5000;
export const MAX_TEXT_CHARS = 2000; // same limit as the service (EMOTION_MAX_CHARS default)

export const emotionServiceUrl = () => SERVICE_URL;

export class EmotionServiceError extends Error {
  constructor(message, status = 503, code = 'EMOTION_UNAVAILABLE') {
    super(message);
    this.name = 'EmotionServiceError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Analyse one message. Resolves to the service's body:
 * { emotions, top, risk, keywords_hit, risk_reason, provider, model, latency_ms, model_error }
 */
export const analyzeText = async (text) => {
  let res;
  try {
    res = await fetch(`${SERVICE_URL}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const why = err?.name === 'TimeoutError' ? `no answer within ${TIMEOUT_MS} ms` : 'unreachable';
    throw new EmotionServiceError(`Emotion service ${why}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : `status ${res.status}`;
    // The service's own input errors are the caller's fault; anything else means it can't score
    if (res.status === 400) throw new EmotionServiceError(detail, 400, 'INVALID_TEXT');
    throw new EmotionServiceError(`Emotion service error: ${detail}`);
  }
  return data;
};

/** Startup check: one line for the server log. Never throws. */
export const describeEmotionService = async () => {
  try {
    const res = await fetch(`${SERVICE_URL}/health`, { signal: AbortSignal.timeout(2000) });
    const h = await res.json();
    return h.ready
      ? `🧠 Emotion service: ready at ${SERVICE_URL} (${h.provider}, ${h.model})`
      : `⚠️  Emotion service at ${SERVICE_URL} is up but not ready: ${h.error || 'loading'}`;
  } catch {
    return `⚠️  Emotion service not reachable at ${SERVICE_URL} — /api/emotion/text will return 503`;
  }
};
