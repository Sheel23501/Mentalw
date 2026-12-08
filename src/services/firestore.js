import { db } from '../config/firebase';
import { doc, setDoc, getDoc, updateDoc } from 'firebase/firestore';
import { collection, query, where, getDocs, addDoc, onSnapshot, orderBy, increment, serverTimestamp } from 'firebase/firestore';
import { writeBatch } from 'firebase/firestore';
import { summarizeAvailability, availableDays } from '../utils/availability';

// Role is not written here: the server sets it (claims + profile copy) in step 1.6.
export const saveUserProfile = async (user) => {
  if (!user) return;
  const userRef = doc(db, 'userProfiles', user.uid);
  const data = {
    email: user.email || '',
    phoneNumber: user.phoneNumber || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL || '',
    lastLogin: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    emailVerified: user.emailVerified || false,
    providerId: user.providerData[0]?.providerId || 'google.com',
    providerUid: user.providerData[0]?.uid || '',
  };
  await setDoc(userRef, data, { merge: true });
};

// isEmailRoleConflict was removed in step 1.7: the check now runs on the server
// (POST /api/auth/register), because the rules no longer allow searching other profiles.

// Approved counsellors only (step 3.8): pending ones are hidden from patients, and the rules
// refuse a doctor-list query that doesn't filter on approvalStatus.
// Step 5.2: and only the caller's organisation (orgId from AuthContext; null = independent users).
export const getAllDoctors = async (orgId = null) => {
  const q = query(collection(db, 'userProfiles'), where('role', '==', 'doctor'), where('approvalStatus', '==', 'approved'), where('orgId', '==', orgId || null));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

/** Patients of the counsellor's organisation (step 5.2). */
export const getAllPatients = async (orgId = null) => {
  const q = query(collection(db, 'userProfiles'), where('role', '==', 'patient'), where('orgId', '==', orgId || null));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const scheduleChat = async (chatData) => {
  // chatData should include doctorId, patientId, doctorName, patientName, date, time, etc.
  const ref = collection(db, 'scheduledChats');
  await addDoc(ref, chatData);
};

export const getScheduledChatsForDoctor = async (doctorId) => {
  const q = query(collection(db, 'scheduledChats'), where('doctorId', '==', doctorId));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const createOrGetChat = async (chatId, participants) => {
  const chatRef = doc(db, 'chats', chatId);
  const chatSnap = await getDoc(chatRef);
  if (!chatSnap.exists()) {
    await setDoc(chatRef, {
      participants,
      createdAt: new Date().toISOString(),
      lastMessage: '',
      lastTimestamp: null,
      unreadCountPatient: 0,
      unreadCountDoctor: 0,
    });
  }
  return chatRef;
};

// Returns the new message's id (used to score patient messages, step 2.4)
export const sendMessageToChat = async (chatId, messageData) => {
  const chatRef = doc(db, 'chats', chatId);
  const messagesRef = collection(chatRef, 'messages');
  const messageRef = await addDoc(messagesRef, messageData);
  // Optionally update lastMessage/lastTimestamp
  // Determine which unread count to increment
  const incrementField = messageData.senderRole === 'patient' ? 'unreadCountDoctor' : 'unreadCountPatient';

  await setDoc(chatRef, {
    lastMessage: messageData.text,
    lastTimestamp: messageData.timestamp,
    [incrementField]: increment(1), // Increment the unread count
  }, { merge: true });
  return messageRef.id;
};

export const getChatDocument = async (chatId) => {
  const chatRef = doc(db, 'chats', chatId);
  const chatSnap = await getDoc(chatRef);
  return chatSnap.exists() ? { id: chatSnap.id, ...chatSnap.data() } : null;
};

export const listenForChatMessages = (chatId, callback) => {
  const messagesRef = collection(db, 'chats', chatId, 'messages');
  const q = query(messagesRef, orderBy('timestamp', 'asc'));
  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    callback(messages);
  });
};

export const listenForChatDocChanges = (chatId, callback) => {
  const chatRef = doc(db, 'chats', chatId);
  return onSnapshot(chatRef, (docSnap) => {
    if (docSnap.exists()) {
      callback(docSnap.data());
    } else {
      callback(null);
    }
  });
};

export const resetUnreadCount = async (chatId, userId, userRole) => {
  const chatRef = doc(db, 'chats', chatId);
  let updateData = {};
  if (userRole === 'patient') {
    updateData.unreadCountPatient = 0;
  } else if (userRole === 'doctor') {
    updateData.unreadCountDoctor = 0;
  }
  if (Object.keys(updateData).length > 0) {
    await setDoc(chatRef, updateData, { merge: true });
  }
};

export const saveChatReport = async (reportData) => {
  try {
    const reportRef = await addDoc(collection(db, 'chat_reports'), {
      ...reportData,
      createdAt: new Date(),
    });
    console.log("Report saved with ID: ", reportRef.id);
    return reportRef.id;
  } catch (error) {
    console.error("Error saving chat report: ", error);
    throw error;
  }
};

// Save mental health test results for a user
export const saveMentalHealthTest = async (userId, answers, extraData = {}) => {
  try {
    const testRef = await addDoc(collection(db, 'mental_health_tests'), {
      userId,
      answers,
      ...extraData,
      createdAt: new Date(),
    });
    console.log("Mental health test saved with ID: ", testRef.id);
    return testRef.id;
  } catch (error) {
    console.error("Error saving mental health test: ", error);
    throw error;
  }
};

// Reports for one patient written by one doctor (step 1.7: doctors see only their own reports)
export const getChatReportsForPatient = async (patientId, doctorId) => {
  try {
    const reportsQuery = query(
      collection(db, 'chat_reports'),
      where('patientId', '==', patientId),
      where('doctorId', '==', doctorId)
    );
    const querySnapshot = await getDocs(reportsQuery);
    const reports = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    return reports;
  } catch (error) {
    console.error("Error fetching chat reports: ", error);
    throw error;
  }
};

// Update user's test status (e.g., hasCompletedTest)
export const updateUserTestStatus = async (userId, hasCompletedTest) => {
  if (!userId) return;
  const userRef = doc(db, 'userProfiles', userId);
  await setDoc(userRef, { hasCompletedTest }, { merge: true });
};

// Save a full mental health test attempt (answers, results, date, user info) in a new collection
export const saveMentalHealthTestResult = async (userId, testData) => {
  try {
    const testRef = await addDoc(collection(db, 'mental_health_test_results'), {
      userId,
      ...testData,
      createdAt: new Date(),
    });
    return testRef.id;
  } catch (error) {
    console.error("Error saving mental health test result: ", error);
    throw error;
  }
};

// Fetch all mental health test results for a user, ordered by date descending
export const getMentalHealthTestResultsForUser = async (userId) => {
  try {
    const resultsQuery = query(
      collection(db, 'mental_health_test_results'),
      where('userId', '==', userId)
    );
    const querySnapshot = await getDocs(resultsQuery);
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    console.error("Error fetching mental health test results: ", error);
    throw error;
  }
};

// Get scheduled appointments for a specific patient
export const getScheduledAppointmentsForPatient = async (patientId) => {
  const q = query(collection(db, 'scheduledChats'), where('patientId', '==', patientId));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

// Listen for real-time appointment updates for a doctor
export const listenForAppointmentsForDoctor = (doctorId, callback) => {
  const q = query(collection(db, 'scheduledChats'), where('doctorId', '==', doctorId));
  return onSnapshot(q, (snapshot) => {
    const appointments = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    callback(appointments);
  });
};

// Update appointment status (e.g., Confirmed, Cancelled, Completed)
export const updateAppointmentStatus = async (appointmentId, status) => {
  const appointmentRef = doc(db, 'scheduledChats', appointmentId);
  await updateDoc(appointmentRef, { status, updatedAt: new Date().toISOString() });
};

// ---------- risk alerts (step 2.5) ----------
// Written by the server when a patient's message is high risk; the counsellor only reads
// them and marks them contacted (firestore.rules).

/** Open alerts for this counsellor, newest first. Returns the unsubscribe function. */
export const listenForOpenAlerts = (doctorId, callback, onError) => {
  const q = query(collection(db, 'alerts'), where('doctorId', '==', doctorId), where('status', '==', 'open'));
  return onSnapshot(q, (snapshot) => {
    const alerts = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    alerts.sort((a, b) => (b.lastAt?.toMillis?.() ?? 0) - (a.lastAt?.toMillis?.() ?? 0));
    callback(alerts);
  }, onError);
};

export const markAlertContacted = async (alertId, doctorId) => {
  await updateDoc(doc(db, 'alerts', alertId), {
    status: 'contacted', contactedAt: serverTimestamp(), contactedBy: doctorId, updatedAt: serverTimestamp(),
  });
};

// Save or update today's mood for a user
export const saveUserMood = async (userId, date, mood) => {
  if (!userId || !date || !mood) return;
  const moodRef = doc(db, 'userProfiles', userId, 'moods', date);
  await setDoc(moodRef, {
    mood,
    timestamp: new Date().toISOString(),
  }, { merge: true });
};

// Get a user's profile data from userProfiles
export const getUserProfile = async (userId) => {
  if (!userId) return null;
  const userRef = doc(db, 'userProfiles', userId);
  const snap = await getDoc(userRef);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

// Update a user's profile fields in userProfiles (merge)
export const updateUserProfile = async (userId, data) => {
  if (!userId || !data) return;
  const userRef = doc(db, 'userProfiles', userId);
  await setDoc(userRef, { ...data, updatedAt: new Date().toISOString() }, { merge: true });
};

// ---------- counsellor availability (step 3.3) ----------
// counsellors/{doctorId}/availability/weekly holds the weekly hours; the profile keeps a
// summary (text, working days, session length) for doctor cards and filters.

export const getAvailability = async (doctorId) => {
  const snap = await getDoc(doc(db, 'counsellors', doctorId, 'availability', 'weekly'));
  return snap.exists() ? snap.data() : null;
};

export const saveAvailability = async (doctorId, availability) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'counsellors', doctorId, 'availability', 'weekly'), { ...availability, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'userProfiles', doctorId), {
    availabilitySummary: summarizeAvailability(availability),
    availableDays: availableDays(availability),
    sessionLength: availability.sessionLength,
    updatedAt: new Date().toISOString(),
  });
  await batch.commit();
};
