// Journal (step 4.2): userProfiles/{uid}/journal/{id}. Private to the patient; an entry can be
// shared with one counsellor (sharedWith), who sees it in the client record (server-checked).
import { addDoc, collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

export const MAX_JOURNAL_CHARS = 5000;
const col = (uid) => collection(db, 'userProfiles', uid, 'journal');
const now = () => new Date().toISOString();

/** Live list, newest first. Returns the unsubscribe function. */
export const listenJournal = (uid, onEntries, onError) =>
  onSnapshot(col(uid), (snap) => {
    const entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    entries.sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`));
    onEntries(entries);
  }, onError);

export const addJournalEntry = (uid, { text, date, mood = null }) =>
  addDoc(col(uid), { text, date, mood: mood || null, sharedWith: null, createdAt: now(), updatedAt: now() });

export const updateJournalEntry = (uid, id, { text, date, mood = null }) =>
  updateDoc(doc(db, 'userProfiles', uid, 'journal', id), { text, date, mood: mood || null, updatedAt: now() });

export const deleteJournalEntry = (uid, id) => deleteDoc(doc(db, 'userProfiles', uid, 'journal', id));

/** Share with a counsellor (their uid), or stop sharing (null). */
export const shareJournalEntry = (uid, id, doctorId) =>
  updateDoc(doc(db, 'userProfiles', uid, 'journal', id), { sharedWith: doctorId || null, sharedAt: doctorId ? now() : null });
