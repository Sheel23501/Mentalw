// Client wrapper for the server AI routes (step 1.4).
// Gemini itself runs in server/ai.js behind POST /api/ai/chat and /api/ai/analyze,
// so no API key is present in the browser bundle. Function names and return
// shapes are unchanged from the previous browser-side implementation.

import { auth } from '../config/firebase';
import { apiUrl, authHeaders as userAuthHeaders } from './api.js';

// Firebase ID token of the signed-in user; the server verifies it (step 1.5)
const authHeaders = () => userAuthHeaders(auth.currentUser);

// ============== CONVERSATION TRACKING (Stress-Based Escalation) ==============
// Kept client-side for now; replaced by rolling risk from the emotion service in step 2.5.
let stressHistory = [];

// Reset tracking (call when conversation starts fresh)
export const resetConversationTracking = () => {
  stressHistory = [];
};

// Get current escalation status (uses stress scores)
export const getEscalationStatus = () => {
  const avgStress = stressHistory.length > 0
    ? stressHistory.reduce((a, b) => a + b, 0) / stressHistory.length
    : 0;
  const lastScore = stressHistory.length > 0 ? stressHistory[stressHistory.length - 1] : 0;
  return {
    avgStress: Math.round(avgStress * 10) / 10,
    lastStressScore: lastScore,
    messageCount: stressHistory.length,
    shouldEscalate: avgStress >= 7 || lastScore >= 9,
  };
};

/**
 * Send the conversation to the server and get a companion reply.
 * @param {Array<{role:'user'|'assistant', content:string}>} messages
 * @param {{ skipEmotionAnalysis?: boolean }} options
 * @param {string|null} chatId when set, the server saves this exchange to the user's AI chat history (step 4.6)
 * @returns {Promise<{response, emotion, sentiment, stress_score, risk_level, needs_escalation, tip, escalated}>}
 */
export const getGeminiResponse = async (messages, options = {}, chatId = null) => {
  const res = await fetch(apiUrl('/api/ai/chat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ messages, options, ...(chatId ? { chatId } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `AI request failed: ${res.status}`);
    err.status = res.status;
    console.error('AI chat error:', err.message);
    throw err;
  }

  if (!options.skipEmotionAnalysis) {
    stressHistory.push(Number(data.stress_score) || 0);
    if (stressHistory.length > 10) stressHistory.shift();
  }
  return data;
};

/**
 * Analyze a full counsellor chat transcript. Returns null on any failure so the
 * doctor's end-of-chat flow is never blocked.
 * @param {Array<{senderRole:string, text:string}>} messages
 */
export const analyzeChatSession = async (messages) => {
  if (!messages || messages.length === 0) return null;
  try {
    const res = await fetch(apiUrl('/api/ai/analyze'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ messages: messages.map((m) => ({ senderRole: m.senderRole, text: m.text })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('analyzeChatSession failed:', data.error || res.status);
      return null;
    }
    return data.analysis ?? null;
  } catch (error) {
    console.error('analyzeChatSession failed:', error);
    return null;
  }
};
