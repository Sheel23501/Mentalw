// Saving emotion-service scores (step 2.4). Institutions only.
// Scores are written with the Admin SDK only: firestore.rules don't let clients write or
// change them, so a user can't lower their own risk.
//   - counsellor chat: fields added to chats/{chatId}/messages/{messageId}
//   - every scored message (both chats): userProfiles/{uid}/emotionScores/{id}, without the
//     message text (the AI chat text itself is kept separately since step 4.6, server/aiChats.js)
//   - step 2.5: each score carries the rolling risk of the user's last 5 scores, and a high-risk
//     message raises an alert for the user's counsellor (server/riskAlerts.js)

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, adminApisAvailable } from './firebaseAdmin.js';
import { analyzeText, EmotionServiceError, MAX_TEXT_CHARS } from './emotion.js';
import { ROLLING_WINDOW, rollingRisk, raiseAlert, findCounsellor, chatCounsellor } from './riskAlerts.js';

export class ScoreError extends Error {
  constructor(message, status = 400, code = 'SCORE_FAILED') {
    super(message);
    this.name = 'ScoreError';
    this.status = status;
    this.code = code;
  }
}

let warnedNoAdmin = false;
/** Whether scores can be saved; warns once when Firebase admin access is missing. */
export const canSaveScores = () => {
  if (adminApisAvailable()) return true;
  if (!warnedNoAdmin) {
    console.warn('⚠️  Emotion scores are not saved: Firebase admin access is not configured (see .env.example)');
    warnedNoAdmin = true;
  }
  return false;
};

/** The fields saved for one score (no message text). */
export const scoreFields = (result) => ({
  emotion: result.top?.label ?? null,
  emotionScore: typeof result.top?.score === 'number' ? Math.round(result.top.score * 10000) / 10000 : null,
  risk: result.risk,
  keywords_hit: Array.isArray(result.keywords_hit) ? result.keywords_hit : [],
  riskReason: result.risk_reason || '',
  emotionModel: result.model || null,
});

/**
 * Add a score to userProfiles/{uid}/emotionScores with the rolling risk over the user's last
 * 5 scores (this one included). Returns { scoreId, rolling, recent } (recent: newest-first risks).
 */
export const recordScore = async (uid, source, fields, extra = {}) => {
  const scores = adminDb().collection('userProfiles').doc(uid).collection('emotionScores');
  const previous = await scores.orderBy('createdAt', 'desc').limit(ROLLING_WINDOW - 1).get();
  const recent = [fields.risk, ...previous.docs.map((d) => d.get('risk'))];
  const rolling = rollingRisk(recent);
  const ref = await scores.add({ source, ...fields, ...extra, rolling, createdAt: FieldValue.serverTimestamp() });
  return { scoreId: ref.id, rolling, recent };
};

/**
 * Save a score and, if the message is high risk, alert the user's counsellor. Alert failures
 * are logged, never thrown: the score is already saved and the user still gets their answer.
 * @param {{ doctorId?: string|null, chatId?: string, messageId?: string }} context doctorId
 *   undefined = look up the counsellor from the user's appointments
 */
const saveScoreAndAlert = async (uid, source, fields, context = {}) => {
  const { chatId, messageId } = context;
  const extra = chatId ? { chatId, messageId } : {};
  const { scoreId, rolling, recent } = await recordScore(uid, source, fields, extra);
  let alert = null;
  if (fields.risk === 'high') {
    try {
      const doctorId = context.doctorId !== undefined ? context.doctorId : await findCounsellor(uid);
      alert = await raiseAlert({ patientId: uid, doctorId, source, fields, rolling, recent, scoreId, chatId, messageId });
    } catch (err) {
      console.error('Could not raise risk alert:', err?.message || err);
    }
  }
  return { scoreId, rolling, alert };
};

const scoreText = (text) => analyzeText(text.slice(0, MAX_TEXT_CHARS)); // long messages: first 2000 chars

/**
 * Score a counsellor-chat message the caller wrote and save the result on it.
 * The text is read from Firestore, not taken from the request.
 * @returns {Promise<{ fields, result, alreadyScored, chat }>} result is the service body (null if already scored)
 * @throws ScoreError or EmotionServiceError
 */
export const scoreChatMessage = async (uid, chatId, messageId) => {
  if (!canSaveScores()) throw new ScoreError('Scores cannot be saved: Firebase admin access is not configured', 503, 'SCORING_UNAVAILABLE');
  const chatRef = adminDb().collection('chats').doc(chatId);
  const msgRef = chatRef.collection('messages').doc(messageId);
  const [chatSnap, msgSnap] = await Promise.all([chatRef.get(), msgRef.get()]);
  const participants = chatSnap.exists ? chatSnap.get('participants') || [] : [];
  const inChat = participants.includes(uid) || chatId.split('_').includes(uid);
  // Same answer for "not found" and "not yours", so ids can't be probed
  if (!msgSnap.exists || !inChat || msgSnap.get('senderId') !== uid) {
    throw new ScoreError('Message not found', 404, 'NOT_FOUND');
  }
  const chat = { id: chatId, participants };
  const msg = msgSnap.data();
  if (msg.risk) {
    const fields = { emotion: msg.emotion ?? null, emotionScore: msg.emotionScore ?? null, risk: msg.risk,
      keywords_hit: msg.keywords_hit || [], riskReason: msg.riskReason || '', emotionModel: msg.emotionModel || null };
    return { fields, result: null, alreadyScored: true, chat, rolling: null, alert: null };
  }
  const text = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (!text) throw new ScoreError('Message has no text to score', 400, 'INVALID_TEXT');

  const result = await scoreText(text);
  const fields = scoreFields(result);
  await msgRef.update({ ...fields, scoredAt: FieldValue.serverTimestamp() });
  const { scoreId, rolling, alert } = await saveScoreAndAlert(uid, 'counsellor_chat', fields,
    { chatId, messageId, doctorId: chatCounsellor(chat, uid) });
  return { fields, result, alreadyScored: false, chat, scoreId, rolling, alert };
};

/**
 * Score an AI-companion message and save the score (no text). Never throws: resolves to
 * null when the emotion service can't score, so the chat reply is never blocked by it.
 * @returns {Promise<{ fields, result, saved, scoreId, rolling, alert } | null>}
 */
export const scoreAiMessage = async (uid, text) => {
  let result;
  try {
    result = await scoreText(text);
  } catch (err) {
    if (err instanceof EmotionServiceError) {
      if (err.status !== 400) console.warn('emotion service (AI chat):', err.message);
    } else {
      console.error('AI chat scoring failed:', err?.message || err);
    }
    return null;
  }
  const fields = scoreFields(result);
  let saved = { scoreId: null, rolling: null, alert: null };
  if (canSaveScores()) {
    try {
      saved = await saveScoreAndAlert(uid, 'ai_chat', fields);
    } catch (err) {
      console.error('Could not save AI chat score:', err?.message || err);
    }
  }
  return { fields, result, saved: Boolean(saved.scoreId), ...saved };
};
