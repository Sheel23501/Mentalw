// Saving emotion-service scores (step 2.4). Institutions only.
// Scores are written with the Admin SDK only: firestore.rules don't let clients write or
// change them, so a user can't lower their own risk.
//   - counsellor chat: fields added to chats/{chatId}/messages/{messageId}
//   - every scored message (both chats): userProfiles/{uid}/emotionScores/{id}, without the
//     message text (AI chat messages are not stored anywhere; team decision, step 2.4)

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, adminApisAvailable } from './firebaseAdmin.js';
import { analyzeText, EmotionServiceError, MAX_TEXT_CHARS } from './emotion.js';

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

/** Add a score to userProfiles/{uid}/emotionScores. Returns the new id. */
export const recordScore = async (uid, source, fields, extra = {}) => {
  const ref = await adminDb()
    .collection('userProfiles').doc(uid)
    .collection('emotionScores')
    .add({ source, ...fields, ...extra, createdAt: FieldValue.serverTimestamp() });
  return ref.id;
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
    return { fields, result: null, alreadyScored: true, chat };
  }
  const text = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (!text) throw new ScoreError('Message has no text to score', 400, 'INVALID_TEXT');

  const result = await scoreText(text);
  const fields = scoreFields(result);
  await msgRef.update({ ...fields, scoredAt: FieldValue.serverTimestamp() });
  const scoreId = await recordScore(uid, 'counsellor_chat', fields, { chatId, messageId });
  return { fields, result, alreadyScored: false, chat, scoreId };
};

/**
 * Score an AI-companion message and save the score (no text). Never throws: resolves to
 * null when the emotion service can't score, so the chat reply is never blocked by it.
 * @returns {Promise<{ fields, result, saved, scoreId } | null>}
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
  let scoreId = null;
  if (canSaveScores()) {
    try {
      scoreId = await recordScore(uid, 'ai_chat', fields);
    } catch (err) {
      console.error('Could not save AI chat score:', err?.message || err);
    }
  }
  return { fields, result, saved: Boolean(scoreId), scoreId };
};
