// AI chat history (step 4.6): userProfiles/{uid}/aiChats/{chatId} + /messages/{id}.
// Written here with the Admin SDK only, after the companion replies (POST /api/ai/chat), so a
// client cannot put words in the AI's mouth. The owner reads (and may delete) their own chats;
// nobody else can (firestore.rules). This reverses the 2.4 "AI chat text is not stored" decision,
// as the plan's step 4.6 asks. Institutions only.
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';

export const CHAT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isChatId = (v) => typeof v === 'string' && CHAT_ID_RE.test(v);
const TITLE_CHARS = 60;

/** First line of the opening message, shortened, as the chat's title. */
export const chatTitle = (text) => {
  const line = String(text || '').trim().split('\n')[0];
  return line.length > TITLE_CHARS ? `${line.slice(0, TITLE_CHARS - 1).trimEnd()}…` : line;
};

/**
 * Save one exchange (the user's message and the companion's reply) in a single batch.
 * @param {string} uid
 * @param {string} chatId client-chosen id (checked with isChatId)
 * @param {{ userText: string, reply: string, crisis?: boolean, now?: number }} exchange
 */
export const saveExchange = async (uid, chatId, { userText, reply, crisis = false, now = Date.now() }) => {
  const chatRef = adminDb().collection('userProfiles').doc(uid).collection('aiChats').doc(chatId);
  const existing = await chatRef.get();
  const batch = adminDb().batch();
  batch.set(chatRef, {
    ...(existing.exists ? {} : { createdAt: Timestamp.fromMillis(now), title: chatTitle(userText) }),
    updatedAt: Timestamp.fromMillis(now + 1),
    messageCount: FieldValue.increment(2),
  }, { merge: true });
  const messages = chatRef.collection('messages');
  batch.set(messages.doc(), { role: 'user', content: userText, createdAt: Timestamp.fromMillis(now) });
  batch.set(messages.doc(), { role: 'assistant', content: reply, crisis: Boolean(crisis), createdAt: Timestamp.fromMillis(now + 1) });
  await batch.commit();
};
