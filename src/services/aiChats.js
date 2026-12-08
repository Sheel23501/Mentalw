// AI chat history (step 4.6): userProfiles/{uid}/aiChats/{chatId}/messages. The server writes it
// (POST /api/ai/chat with a chatId); the browser only reads it back.
import { collection, doc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../config/firebase';

/** A fresh random chat id (20 characters, generated locally, no network). */
export const newChatId = () => doc(collection(db, 'userProfiles')).id;

/**
 * The most recently used chat and its messages, oldest first, or null if there is none.
 * @returns {Promise<{ chatId: string, messages: { id, role, content, timestamp: Date, crisis: boolean }[] } | null>}
 */
export const loadLatestChat = async (uid) => {
  const chats = await getDocs(query(collection(db, 'userProfiles', uid, 'aiChats'), orderBy('updatedAt', 'desc'), limit(1)));
  if (chats.empty) return null;
  const chat = chats.docs[0];
  const msgs = await getDocs(query(collection(chat.ref, 'messages'), orderBy('createdAt', 'asc')));
  return {
    chatId: chat.id,
    messages: msgs.docs.map((d) => {
      const m = d.data();
      return { id: d.id, role: m.role, content: m.content, timestamp: m.createdAt?.toDate?.() || new Date(), crisis: Boolean(m.crisis) };
    }),
  };
};
