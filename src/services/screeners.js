// PHQ-9 / GAD-7 results (step 4.5): users/{uid}/testResults/{id}, owner-only (firestore.rules).
import { addDoc, collection, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase';
import { scoreScreener } from '../config/screeners';

const col = (uid) => collection(db, 'users', uid, 'testResults');

/** Score and save a completed questionnaire. Returns { id, score, severity, selfHarm }. */
export const saveScreener = async (uid, testType, answers) => {
  const { score, severity, selfHarm } = scoreScreener(testType, answers);
  const ref = await addDoc(col(uid), { testType, answers, score, severity, timestamp: serverTimestamp() });
  return { id: ref.id, score, severity, selfHarm };
};

/** Live list, oldest first. Returns the unsubscribe function. */
export const listenScreeners = (uid, onResults, onError) =>
  onSnapshot(query(col(uid), orderBy('timestamp', 'asc')), (snap) => {
    onResults(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
  }, onError);
