// Firestore security rules tests (step 1.8).
// Run: npm run test:rules   (starts the Firestore emulator, runs this file, stops it)
// Needs firebase-tools (npm i -g firebase-tools) and Java 11+.
//
// Users are signed in with role claims directly, the way the server sets them in step 1.6.
// Each test reads or writes one thing and asserts that the rules allow or deny it.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';

const PROJECT_ID = 'demo-trucare';

// uids
const PATIENT_A = 'patientA';
const PATIENT_B = 'patientB';
const DOCTOR_A = 'doctorA';
const DOCTOR_B = 'doctorB';
const ADMIN = 'admin1';
const NO_ROLE = 'noRoleUser'; // signed in, no role claim yet (e.g. before the backfill)
// Step 5.2: organisation members (the users above are independent: orgId null)
const DU_PATIENT = 'duPatient';
const DU_DOCTOR = 'duDoctor';
const IIT_PATIENT = 'iitPatient';
const IIT_DOCTOR = 'iitDoctor';

const CHAT_AB = `${DOCTOR_A}_${PATIENT_A}`;
const APPT = 'appt1';

let env;

const as = (uid, role) => env.authenticatedContext(uid, role ? { role } : {}).firestore();
const patientA = () => as(PATIENT_A, 'patient');
const patientB = () => as(PATIENT_B, 'patient');
const doctorA = () => as(DOCTOR_A, 'doctor');
const doctorB = () => as(DOCTOR_B, 'doctor');
const admin = () => as(ADMIN, 'admin');
const noRole = () => as(NO_ROLE);
const signedOut = () => env.unauthenticatedContext().firestore();
const withToken = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const inOrg = (uid, role, orgId) => withToken(uid, { role, orgId, ...(role === 'doctor' ? { status: 'approved' } : {}) });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

after(async () => {
  await env?.cleanup();
});

// Fresh seed data before every test, written with the rules switched off
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc(`userProfiles/${PATIENT_A}`).set({ role: 'patient', email: 'a@test.dev', displayName: 'Patient A', orgId: null });
    await db.doc(`userProfiles/${PATIENT_B}`).set({ role: 'patient', email: 'b@test.dev', displayName: 'Patient B', orgId: null });
    await db.doc(`userProfiles/${DOCTOR_A}`).set({ role: 'doctor', approvalStatus: 'pending', displayName: 'Dr A', orgId: null });
    await db.doc(`userProfiles/${DOCTOR_B}`).set({ role: 'doctor', approvalStatus: 'approved', displayName: 'Dr B', orgId: null });
    await db.doc(`userProfiles/${ADMIN}`).set({ role: 'admin', orgId: null });
    // Profile says doctor (written before step 1.6), but the token has no role claim
    await db.doc(`userProfiles/${NO_ROLE}`).set({ role: 'doctor', orgId: null });
    // Step 5.2: two organisations
    await db.doc(`userProfiles/${DU_PATIENT}`).set({ role: 'patient', displayName: 'DU Patient', orgId: 'du' });
    await db.doc(`userProfiles/${DU_DOCTOR}`).set({ role: 'doctor', approvalStatus: 'approved', displayName: 'Dr DU', orgId: 'du' });
    await db.doc(`userProfiles/${IIT_PATIENT}`).set({ role: 'patient', displayName: 'IIT Patient', orgId: 'iit' });
    await db.doc(`userProfiles/${IIT_DOCTOR}`).set({ role: 'doctor', approvalStatus: 'approved', displayName: 'Dr IIT', orgId: 'iit' });
    await db.doc(`counsellors/${DU_DOCTOR}/availability/weekly`).set({ timezone: 'Asia/Kolkata', sessionLength: 50, bufferMinutes: 0, days: {} });
    await db.doc('mental_health_test_results/du1').set({ userId: DU_PATIENT, score: 7 });
    await db.doc(`userProfiles/${PATIENT_A}/moods/2026-12-08`).set({ mood: 'Happy' });
    await db.doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).set({ source: 'ai_chat', risk: 'high', emotion: 'sadness' });

    await db.doc(`scheduledChats/${APPT}`).set({ patientId: PATIENT_A, doctorId: DOCTOR_A, status: 'Scheduled', date: '2026-12-10' });

    await db.doc(`chats/${CHAT_AB}`).set({ participants: [DOCTOR_A, PATIENT_A], lastMessage: '' });
    await db.doc(`chats/${CHAT_AB}/messages/m1`).set({ senderId: PATIENT_A, senderRole: 'patient', text: 'hello' });
    await db.doc(`chats/${APPT}`).set({ participants: [DOCTOR_A, PATIENT_A] });

    await db.doc('chat_reports/r1').set({ doctorId: DOCTOR_A, patientId: PATIENT_A, messages: [] });
    await db.doc('alerts/al1').set({ patientId: PATIENT_A, doctorId: DOCTOR_A, level: 'high', status: 'open', count: 1 });
    await db.doc('notifications/n1').set({ userId: PATIENT_A, type: 'session_reminder', title: 'Session in 1 hour', read: false });
    await db.doc('reviews/rv1').set({ appointmentId: 'rv1', patientId: PATIENT_A, doctorId: DOCTOR_A, rating: 4, comment: 'helpful' });
    await db.doc(`clientRecords/${DOCTOR_A}_${PATIENT_A}`).set({ doctorId: DOCTOR_A, patientId: PATIENT_A, goals: [{ id: 'g1', text: 'Sleep', status: 'active' }], safetyPlan: { warningSigns: 'x' } });
    await db.doc(`userProfiles/${PATIENT_A}/journal/j1`).set({ text: 'private thoughts', date: '2026-12-08', mood: 'Sad', sharedWith: DOCTOR_A });
    await db.doc('alerts/al2').set({ patientId: PATIENT_B, doctorId: null, level: 'high', status: 'open', count: 1 });
    await db.doc('orgs/du').set({ name: 'Delhi University', type: 'college', emailDomains: ['du.ac.in'], seats: 100, plan: 'basic', active: true, memberCount: 1 });
    await db.doc('orgs/du/inviteCodes/TRUAAAABBBB').set({ code: 'TRU-AAAA-BBBB', codeKey: 'TRUAAAABBBB', active: true, uses: 0, maxUses: 0 });
    await db.doc('orgs/iit').set({ name: 'IIT', type: 'college', emailDomains: ['iit.ac.in'], seats: 0, plan: 'trial', active: true, memberCount: 0 });

    await db.doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s1`).set({ note: 'private note' });
    await db.doc(`users/${PATIENT_A}/testResults/t1`).set({ score: 3, timestamp: 1 });
    await db.doc('mental_health_test_results/t1').set({ userId: PATIENT_A, score: 3 });
  });
});

describe('required cases (phase plan 1.8)', () => {
  test('patient A cannot read patient B', async () => {
    await assertFails(patientA().doc(`userProfiles/${PATIENT_B}`).get());
    await assertFails(patientA().doc(`userProfiles/${PATIENT_B}/moods/2026-12-08`).get());
  });

  test("doctor cannot read another doctor's notes", async () => {
    await assertFails(doctorB().doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s1`).get());
    await assertSucceeds(doctorA().doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s1`).get());
  });

  test('non-admin cannot approve counsellors', async () => {
    const approve = (db) => db.doc(`userProfiles/${DOCTOR_A}`).update({ approvalStatus: 'approved' });
    await assertFails(approve(doctorA())); // self-approval
    await assertFails(approve(doctorB())); // another doctor
    await assertFails(approve(patientA()));
    await assertFails(approve(noRole()));
    await assertSucceeds(approve(admin()));
  });
});

describe('userProfiles', () => {
  test('own profile: read and edit ordinary fields', async () => {
    await assertSucceeds(patientA().doc(`userProfiles/${PATIENT_A}`).get());
    await assertSucceeds(patientA().doc(`userProfiles/${PATIENT_A}`).set({ bio: 'hi', phone: '1' }, { merge: true }));
  });

  test('cannot change own role, approval status or role timestamp', async () => {
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}`).update({ role: 'doctor' }));
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}`).update({ approvalStatus: 'approved' }));
    await assertFails(doctorA().doc(`userProfiles/${DOCTOR_A}`).update({ roleUpdatedAt: 'now' }));
  });

  test('new profile may be created without role fields only', async () => {
    await assertSucceeds(as('newUser').doc('userProfiles/newUser').set({ displayName: 'New' }));
    await assertFails(as('newUser2').doc('userProfiles/newUser2').set({ displayName: 'New', role: 'doctor' }));
  });

  test("cannot write someone else's profile", async () => {
    await assertFails(patientA().doc(`userProfiles/${PATIENT_B}`).set({ bio: 'x' }, { merge: true }));
    await assertFails(doctorA().doc(`userProfiles/${PATIENT_A}`).set({ bio: 'x' }, { merge: true }));
  });

  test('approved counsellors are readable by any signed-in user of the same org (steps 3.8, 5.2)', async () => {
    await assertSucceeds(patientA().collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').where('orgId', '==', null).get());
    await assertSucceeds(patientA().doc(`userProfiles/${DOCTOR_B}`).get());
    await assertFails(signedOut().collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').where('orgId', '==', null).get());
    // without the org filter the query is refused (rules are not filters)
    await assertFails(patientA().collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').get());
  });

  test('pending counsellors are hidden from everyone but themselves and admins (step 3.8)', async () => {
    await assertFails(patientA().doc(`userProfiles/${DOCTOR_A}`).get());
    await assertFails(patientA().collection('userProfiles').where('role', '==', 'doctor').where('orgId', '==', null).get()); // must filter on approval
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_A}`).get());
    await assertSucceeds(doctorA().doc(`userProfiles/${DOCTOR_A}`).get());
    await assertSucceeds(admin().doc(`userProfiles/${DOCTOR_A}`).get());
    await assertSucceeds(admin().collection('userProfiles').where('role', '==', 'doctor').get());
  });

  test('patients are readable by doctors of the same org only', async () => {
    await assertSucceeds(doctorA().collection('userProfiles').where('role', '==', 'patient').where('orgId', '==', null).get());
    await assertSucceeds(doctorA().doc(`userProfiles/${PATIENT_B}`).get());
    await assertFails(patientA().collection('userProfiles').where('role', '==', 'patient').where('orgId', '==', null).get());
    await assertFails(doctorA().collection('userProfiles').where('role', '==', 'patient').get()); // no org filter
  });

  test('a doctor role in the profile without a claim grants nothing', async () => {
    await assertFails(noRole().collection('userProfiles').where('role', '==', 'patient').where('orgId', '==', null).get());
    await assertFails(noRole().doc(`userProfiles/${PATIENT_A}`).get());
  });

  test('profiles cannot be searched by email', async () => {
    await assertFails(patientA().collection('userProfiles').where('email', '==', 'b@test.dev').get());
  });

  test('admin can read any profile but not change a role', async () => {
    await assertSucceeds(admin().doc(`userProfiles/${PATIENT_B}`).get());
    await assertFails(admin().doc(`userProfiles/${DOCTOR_A}`).update({ role: 'patient' }));
  });

  test('moods are private to their owner', async () => {
    await assertSucceeds(patientA().doc(`userProfiles/${PATIENT_A}/moods/2026-12-09`).set({ mood: 'Calm' }));
    await assertFails(doctorA().doc(`userProfiles/${PATIENT_A}/moods/2026-12-08`).get());
    await assertFails(patientB().doc(`userProfiles/${PATIENT_A}/moods/2026-12-09`).set({ mood: 'Sad' }));
  });
});

describe('emotion scores (step 2.4)', () => {
  test('readable by their owner and admins only', async () => {
    await assertSucceeds(patientA().doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).get());
    await assertSucceeds(admin().collection(`userProfiles/${PATIENT_A}/emotionScores`).get());
    await assertFails(patientB().doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).get());
    await assertFails(doctorA().collection(`userProfiles/${PATIENT_A}/emotionScores`).get());
  });

  test('no client can write or change a score, not even its owner', async () => {
    await assertFails(patientA().collection(`userProfiles/${PATIENT_A}/emotionScores`).add({ risk: 'low' }));
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).update({ risk: 'low' }));
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).delete());
    await assertFails(admin().doc(`userProfiles/${PATIENT_A}/emotionScores/e1`).update({ risk: 'low' }));
  });

  test("a patient cannot remove the server's risk from their message", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      ctx.firestore().doc(`chats/${CHAT_AB}/messages/m1`).update({ risk: 'high', emotion: 'sadness' }));
    await assertFails(patientA().doc(`chats/${CHAT_AB}/messages/m1`).update({ risk: 'low' }));
    // ...or post a message that already claims a score (the server would treat it as scored)
    await assertFails(patientA().collection(`chats/${CHAT_AB}/messages`).add({ senderId: PATIENT_A, text: 'x', risk: 'low' }));
    await assertFails(patientA().collection(`chats/${CHAT_AB}/messages`).add({ senderId: PATIENT_A, text: 'x', scoredAt: 1 }));
    await assertSucceeds(patientA().collection(`chats/${CHAT_AB}/messages`).add({ senderId: PATIENT_A, text: 'x' }));
  });
});

describe('risk alerts (step 2.5)', () => {
  test("readable by the patient's counsellor and admins only, never by the patient", async () => {
    await assertSucceeds(doctorA().doc('alerts/al1').get());
    await assertSucceeds(doctorA().collection('alerts').where('doctorId', '==', DOCTOR_A).where('status', '==', 'open').get());
    await assertSucceeds(admin().collection('alerts').get());
    await assertFails(doctorB().doc('alerts/al1').get());
    await assertFails(doctorB().collection('alerts').where('status', '==', 'open').get());
    await assertFails(patientA().doc('alerts/al1').get());
    await assertFails(patientA().collection('alerts').where('patientId', '==', PATIENT_A).get());
  });

  test('an alert with no counsellor is for admins only', async () => {
    await assertFails(doctorA().doc('alerts/al2').get());
    await assertSucceeds(admin().doc('alerts/al2').get());
  });

  test('the counsellor marks it contacted, and changes nothing else', async () => {
    await assertSucceeds(doctorA().doc('alerts/al1').update({ status: 'contacted', contactedAt: 1, contactedBy: DOCTOR_A, updatedAt: 1 }));
    await assertFails(doctorA().doc('alerts/al1').update({ level: 'low' }));
    await assertFails(doctorA().doc('alerts/al1').update({ doctorId: DOCTOR_B }));
    await assertFails(doctorA().doc('alerts/al1').update({ status: 'deleted' }));
    await assertFails(doctorB().doc('alerts/al1').update({ status: 'contacted' }));
    await assertFails(patientA().doc('alerts/al1').update({ status: 'resolved' }));
  });

  test('no client creates or deletes alerts', async () => {
    await assertFails(patientA().collection('alerts').add({ patientId: PATIENT_A, doctorId: DOCTOR_A, status: 'open' }));
    await assertFails(doctorA().collection('alerts').add({ patientId: PATIENT_A, doctorId: DOCTOR_A, status: 'open' }));
    await assertFails(doctorA().doc('alerts/al1').delete());
    await assertFails(admin().doc('alerts/al1').delete());
  });
});

describe('notifications (step 3.6)', () => {
  test('a user reads only their own notifications', async () => {
    await assertSucceeds(patientA().doc('notifications/n1').get());
    await assertSucceeds(patientA().collection('notifications').where('userId', '==', PATIENT_A).where('read', '==', false).get());
    await assertFails(patientB().doc('notifications/n1').get());
    await assertFails(patientB().collection('notifications').where('read', '==', false).get());
    await assertFails(doctorA().doc('notifications/n1').get());
  });
  test('the owner may only mark it read', async () => {
    await assertSucceeds(patientA().doc('notifications/n1').update({ read: true, readAt: 1 }));
    await assertFails(patientA().doc('notifications/n1').update({ title: 'changed' }));
    await assertFails(patientA().doc('notifications/n1').update({ userId: PATIENT_B }));
    await assertFails(patientB().doc('notifications/n1').update({ read: true }));
  });
  test('no client creates or deletes notifications', async () => {
    await assertFails(patientA().collection('notifications').add({ userId: PATIENT_A, read: false }));
    await assertFails(doctorA().collection('notifications').add({ userId: PATIENT_A, read: false }));
    await assertFails(patientA().doc('notifications/n1').delete());
  });
});

describe('reviews and ratings (step 3.7)', () => {
  test('a review is readable by its patient, the counsellor and admins only', async () => {
    await assertSucceeds(patientA().doc('reviews/rv1').get());
    await assertSucceeds(doctorA().doc('reviews/rv1').get());
    await assertSucceeds(doctorA().collection('reviews').where('doctorId', '==', DOCTOR_A).get());
    await assertSucceeds(admin().doc('reviews/rv1').get());
    await assertFails(patientB().doc('reviews/rv1').get());
    await assertFails(doctorB().doc('reviews/rv1').get());
    await assertFails(patientB().collection('reviews').where('doctorId', '==', DOCTOR_A).get());
  });
  test('no client writes reviews', async () => {
    await assertFails(patientA().doc('reviews/new1').set({ appointmentId: 'new1', patientId: PATIENT_A, doctorId: DOCTOR_A, rating: 5 }));
    await assertFails(patientA().doc('reviews/rv1').update({ rating: 5 }));
    await assertFails(patientA().doc('reviews/rv1').delete());
  });
  test("a counsellor cannot set their own rating; other profile edits still work", async () => {
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ rating: 5 }));
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ ratingCount: 100, ratingSum: 500 }));
    await assertFails(patientA().doc(`userProfiles/${DOCTOR_B}`).update({ rating: 1 }));
    await assertSucceeds(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ bio: 'Hello' }));
  });
});

describe('counsellor verification (step 3.8)', () => {
  const file = { path: `credentials/${DOCTOR_A}/1-licence.pdf`, name: 'licence.pdf', contentType: 'application/pdf', size: 10, uploadedAt: '2026-12-08T10:00:00Z' };
  test('a counsellor records their own uploads; admins can read them', async () => {
    await assertSucceeds(doctorA().doc(`counsellorVerification/${DOCTOR_A}`).set({ files: [file], submittedAt: file.uploadedAt }));
    await assertSucceeds(doctorA().doc(`counsellorVerification/${DOCTOR_A}`).get());
    await assertSucceeds(admin().doc(`counsellorVerification/${DOCTOR_A}`).get());
    await assertFails(doctorB().doc(`counsellorVerification/${DOCTOR_A}`).get());
    await assertFails(patientA().doc(`counsellorVerification/${DOCTOR_A}`).get());
    await assertFails(doctorB().doc(`counsellorVerification/${DOCTOR_A}`).set({ files: [], submittedAt: 'x' }));
    await assertFails(patientA().doc(`counsellorVerification/${PATIENT_A}`).set({ files: [], submittedAt: 'x' }));
  });
  test('a counsellor cannot write the decision', async () => {
    await assertFails(doctorA().doc(`counsellorVerification/${DOCTOR_A}`).set({ files: [file], submittedAt: 'x', decision: 'approved' }));
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`counsellorVerification/${DOCTOR_A}`).set({ files: [file], submittedAt: 'x', decision: 'pending' }));
    await assertFails(doctorA().doc(`counsellorVerification/${DOCTOR_A}`).update({ decision: 'approved' }));
    await assertSucceeds(doctorA().doc(`counsellorVerification/${DOCTOR_A}`).update({ files: [file, file], submittedAt: 'y' }));
  });
});

describe('client records (step 3.9)', () => {
  const rec = `clientRecords/${DOCTOR_A}_${PATIENT_A}`;
  test('readable by the counsellor and the client (shared safety plan) only', async () => {
    await assertSucceeds(doctorA().doc(rec).get());
    await assertSucceeds(patientA().doc(rec).get());
    await assertSucceeds(patientA().collection('clientRecords').where('patientId', '==', PATIENT_A).get());
    await assertSucceeds(admin().doc(rec).get());
    await assertFails(doctorB().doc(rec).get());
    await assertFails(patientB().doc(rec).get());
    await assertFails(doctorB().collection('clientRecords').where('patientId', '==', PATIENT_A).get());
  });
  test('only the server writes them (it checks the counsellor works with the client)', async () => {
    await assertFails(doctorA().doc(rec).update({ goals: [] }));
    await assertFails(doctorB().doc(`clientRecords/${DOCTOR_B}_${PATIENT_A}`).set({ doctorId: DOCTOR_B, patientId: PATIENT_A, safetyPlan: {} }));
    await assertFails(patientA().doc(rec).update({ safetyPlan: {} }));
  });
  test("a counsellor still cannot read a client's moods directly", async () => {
    await assertFails(doctorA().doc(`userProfiles/${PATIENT_A}/moods/2026-12-08`).get());
  });
});

describe('journal (step 4.2)', () => {
  const j = (uid, id = 'j1') => `userProfiles/${uid}/journal/${id}`;
  const entry = { text: 'Felt better after a walk', date: '2026-12-08', mood: 'Okay', sharedWith: null };
  test('the patient creates, edits, shares and deletes their own entries', async () => {
    await assertSucceeds(patientA().doc(j(PATIENT_A, 'j2')).set(entry));
    await assertSucceeds(patientA().doc(j(PATIENT_A, 'j2')).update({ text: 'Edited', updatedAt: 'x' }));
    await assertSucceeds(patientA().doc(j(PATIENT_A, 'j2')).update({ sharedWith: DOCTOR_A, sharedAt: 'x' }));
    await assertSucceeds(patientA().collection(`userProfiles/${PATIENT_A}/journal`).get());
    await assertSucceeds(patientA().doc(j(PATIENT_A, 'j2')).delete());
  });
  test('other users are blocked, even the counsellor an entry is shared with', async () => {
    await assertFails(patientB().doc(j(PATIENT_A)).get());
    await assertFails(patientB().collection(`userProfiles/${PATIENT_A}/journal`).get());
    await assertFails(doctorA().doc(j(PATIENT_A)).get()); // shared with doctorA: only via the server's client record
    await assertFails(doctorA().collection(`userProfiles/${PATIENT_A}/journal`).where('sharedWith', '==', DOCTOR_A).get());
    await assertFails(admin().doc(j(PATIENT_A)).get());
    await assertFails(patientB().doc(j(PATIENT_A, 'x')).set(entry));
    await assertFails(doctorA().doc(j(PATIENT_A)).update({ text: 'changed' }));
    await assertFails(patientB().doc(j(PATIENT_A)).delete());
  });
  test('entries are type-checked', async () => {
    await assertFails(patientA().doc(j(PATIENT_A, 'bad1')).set({ ...entry, text: '' }));
    await assertFails(patientA().doc(j(PATIENT_A, 'bad2')).set({ ...entry, text: 'x'.repeat(5001) }));
    await assertFails(patientA().doc(j(PATIENT_A, 'bad3')).set({ ...entry, date: 'yesterday' }));
    await assertFails(patientA().doc(j(PATIENT_A, 'bad4')).set({ ...entry, mood: 'Ecstatic' }));
    await assertFails(patientA().doc(j(PATIENT_A, 'bad5')).set({ ...entry, extra: true }));
  });
});

describe("patient's own safety plan (step 4.4)", () => {
  const plan = (uid, id = 'current') => `userProfiles/${uid}/safetyPlan/${id}`;
  const data = { warningSigns: 'Not sleeping', copingStrategies: 'Walk', peopleToContact: 'Sister', professionalContacts: 'Tele-MANAS 14416', sharedWith: null };
  test('the patient saves, shares and reads their own plan', async () => {
    await assertSucceeds(patientA().doc(plan(PATIENT_A)).set(data));
    await assertSucceeds(patientA().doc(plan(PATIENT_A)).update({ sharedWith: DOCTOR_A, sharedAt: 'x', updatedAt: 'x' }));
    await assertSucceeds(patientA().doc(plan(PATIENT_A)).get());
  });
  test('nobody else can read or write it, including the counsellor it is shared with', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(plan(PATIENT_A)).set({ ...data, sharedWith: DOCTOR_A }));
    await assertFails(patientB().doc(plan(PATIENT_A)).get());
    await assertFails(doctorA().doc(plan(PATIENT_A)).get());
    await assertFails(doctorA().doc(plan(PATIENT_A)).update({ warningSigns: 'x' }));
    await assertFails(patientB().doc(plan(PATIENT_B, 'x')).set(data)); // wrong doc id
    await assertFails(patientA().doc(plan(PATIENT_A)).set({ ...data, warningSigns: 'x'.repeat(2001) }));
    await assertFails(patientA().doc(plan(PATIENT_A)).set({ ...data, notes: 'extra field' }));
  });
});

describe('organisations (step 5.1)', () => {
  const member = () => withToken(PATIENT_A, { role: 'patient', orgId: 'du' });
  const otherOrg = () => withToken(PATIENT_B, { role: 'patient', orgId: 'iit' });
  test('a member reads their own org; admins read any', async () => {
    await assertSucceeds(member().doc('orgs/du').get());
    await assertSucceeds(admin().doc('orgs/du').get());
    await assertSucceeds(admin().collection('orgs').get());
  });
  test('nobody reads another org, or any org without an orgId claim', async () => {
    await assertFails(otherOrg().doc('orgs/du').get());
    await assertFails(patientA().doc('orgs/du').get()); // no orgId claim
    await assertFails(doctorA().collection('orgs').get());
    await assertFails(signedOut().doc('orgs/du').get());
  });
  test('invite codes are never readable or writable by clients; orgs are server-written', async () => {
    await assertFails(member().doc('orgs/du/inviteCodes/TRUAAAABBBB').get());
    await assertFails(admin().collection('orgs/du/inviteCodes').get());
    await assertFails(member().collection('orgs/du/inviteCodes').add({ code: 'X', active: true }));
    await assertFails(admin().doc('orgs/du').update({ seats: 1000 }));
    await assertFails(member().doc('orgs/new').set({ name: 'Mine' }));
  });
  test('the orgId on a profile is server-only', async () => {
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}`).update({ orgId: 'du' }));
    await assertFails(patientA().doc(`userProfiles/${PATIENT_A}`).update({ orgJoinedAt: 'now' }));
  });
});

describe('cross-org access (step 5.2)', () => {
  const duPatient = () => inOrg(DU_PATIENT, 'patient', 'du');
  const duDoctor = () => inOrg(DU_DOCTOR, 'doctor', 'du');
  const iitPatient = () => inOrg(IIT_PATIENT, 'patient', 'iit');
  const iitDoctor = () => inOrg(IIT_DOCTOR, 'doctor', 'iit');
  const doctors = (db, orgId) => db.collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').where('orgId', '==', orgId);
  const patients = (db, orgId) => db.collection('userProfiles').where('role', '==', 'patient').where('orgId', '==', orgId);

  test('a member lists and reads counsellors of their own org only', async () => {
    const snap = await assertSucceeds(doctors(duPatient(), 'du').get());
    assert.deepEqual(snap.docs.map((d) => d.id), [DU_DOCTOR]);
    await assertSucceeds(duPatient().doc(`userProfiles/${DU_DOCTOR}`).get());
    await assertFails(duPatient().doc(`userProfiles/${IIT_DOCTOR}`).get());
    await assertFails(duPatient().doc(`userProfiles/${DOCTOR_B}`).get()); // independent counsellor
    await assertFails(doctors(duPatient(), 'iit').get());
    await assertFails(doctors(duPatient(), null).get());
    await assertFails(duPatient().collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').get());
  });

  test('independent users do not see org counsellors, and vice versa', async () => {
    await assertFails(patientA().doc(`userProfiles/${DU_DOCTOR}`).get());
    await assertFails(doctors(patientA(), 'du').get());
    await assertFails(iitPatient().doc(`userProfiles/${DU_DOCTOR}`).get());
  });

  test('a counsellor sees patients of their own org only', async () => {
    const snap = await assertSucceeds(patients(duDoctor(), 'du').get());
    assert.deepEqual(snap.docs.map((d) => d.id), [DU_PATIENT]);
    await assertFails(duDoctor().doc(`userProfiles/${IIT_PATIENT}`).get());
    await assertFails(duDoctor().doc(`userProfiles/${PATIENT_A}`).get());
    await assertFails(patients(duDoctor(), 'iit').get());
    await assertFails(patients(iitDoctor(), 'du').get());
    await assertFails(doctorA().doc(`userProfiles/${DU_PATIENT}`).get());
  });

  test("a counsellor's availability is readable inside their org only", async () => {
    await assertSucceeds(duPatient().doc(`counsellors/${DU_DOCTOR}/availability/weekly`).get());
    await assertSucceeds(duDoctor().doc(`counsellors/${DU_DOCTOR}/availability/weekly`).get());
    await assertFails(iitPatient().doc(`counsellors/${DU_DOCTOR}/availability/weekly`).get());
    await assertFails(patientA().doc(`counsellors/${DU_DOCTOR}/availability/weekly`).get());
    await assertSucceeds(admin().doc(`counsellors/${DU_DOCTOR}/availability/weekly`).get());
  });

  test('test results are readable by counsellors of the same org only', async () => {
    await assertSucceeds(duDoctor().collection('mental_health_test_results').where('userId', '==', DU_PATIENT).get());
    await assertFails(iitDoctor().collection('mental_health_test_results').where('userId', '==', DU_PATIENT).get());
    await assertFails(doctorA().collection('mental_health_test_results').where('userId', '==', DU_PATIENT).get());
    await assertSucceeds(duPatient().collection('mental_health_test_results').where('userId', '==', DU_PATIENT).get());
  });

  test('a profile without the orgId field is unreadable to others until the backfill runs', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc('userProfiles/legacyDoc').set({ role: 'doctor', approvalStatus: 'approved' }));
    await assertFails(patientA().doc('userProfiles/legacyDoc').get());
    await assertSucceeds(as('legacyDoc', 'doctor').doc('userProfiles/legacyDoc').get());
  });

  test('admins read across organisations', async () => {
    await assertSucceeds(admin().doc(`userProfiles/${DU_PATIENT}`).get());
    await assertSucceeds(admin().doc(`userProfiles/${IIT_DOCTOR}`).get());
    await assertSucceeds(admin().collection('userProfiles').where('role', '==', 'doctor').get());
  });
});

describe('AI chat history (step 4.6)', () => {
  const chat = (uid) => `userProfiles/${uid}/aiChats/chat12345`;
  test('the owner reads their chats and messages, newest chat first', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(chat(PATIENT_A)).set({ title: 'hi', updatedAt: 2 });
      await ctx.firestore().doc(`${chat(PATIENT_A)}/messages/m1`).set({ role: 'user', content: 'hi', createdAt: 1 });
    });
    await assertSucceeds(patientA().collection(`userProfiles/${PATIENT_A}/aiChats`).orderBy('updatedAt', 'desc').limit(1).get());
    await assertSucceeds(patientA().collection(`${chat(PATIENT_A)}/messages`).orderBy('createdAt').get());
  });
  test('only the server writes: the owner cannot add or change a message', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${chat(PATIENT_A)}/messages/m1`).set({ role: 'assistant', content: 'hello', createdAt: 1 }));
    await assertFails(patientA().collection(`${chat(PATIENT_A)}/messages`).add({ role: 'assistant', content: 'forged', createdAt: 2 }));
    await assertFails(patientA().doc(`${chat(PATIENT_A)}/messages/m1`).update({ content: 'edited' }));
    await assertFails(patientA().doc(chat(PATIENT_A)).set({ title: 'x' }));
    await assertSucceeds(patientA().doc(`${chat(PATIENT_A)}/messages/m1`).delete());
  });
  test('nobody else can read them, counsellors included', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${chat(PATIENT_A)}/messages/m1`).set({ role: 'user', content: 'private', createdAt: 1 }));
    await assertFails(patientB().doc(`${chat(PATIENT_A)}/messages/m1`).get());
    await assertFails(doctorA().collection(`${chat(PATIENT_A)}/messages`).get());
    await assertFails(doctorA().collection(`userProfiles/${PATIENT_A}/aiChats`).get());
    await assertFails(admin().collection(`${chat(PATIENT_A)}/messages`).get());
  });
});

describe('PHQ-9 / GAD-7 results (step 4.5)', () => {
  const col = (uid) => `users/${uid}/testResults`;
  const ts = new Date('2026-12-08T10:00:00Z');
  const phq = { testType: 'PHQ-9', answers: [1, 1, 2, 0, 0, 1, 0, 0, 0], score: 5, severity: 'Mild', timestamp: ts };
  test('the patient saves PHQ-9 and GAD-7 results and reads them back', async () => {
    await assertSucceeds(patientA().collection(col(PATIENT_A)).add(phq));
    await assertSucceeds(patientA().collection(col(PATIENT_A)).add({ testType: 'GAD-7', answers: [3, 3, 3, 3, 3, 3, 3], score: 21, severity: 'Severe', timestamp: ts }));
    await assertSucceeds(patientA().collection(col(PATIENT_A)).orderBy('timestamp').get());
  });
  test('malformed results are refused', async () => {
    const add = (d) => patientA().collection(col(PATIENT_A)).add(d);
    await assertFails(add({ ...phq, testType: 'BDI' }));
    await assertFails(add({ ...phq, answers: [1, 1] }));
    await assertFails(add({ ...phq, score: 28 }));
    await assertFails(add({ ...phq, testType: 'GAD-7', score: 22, answers: [3, 3, 3, 3, 3, 3, 3] }));
    await assertFails(add({ ...phq, timestamp: 'yesterday' }));
    await assertFails(add({ ...phq, sharedWith: DOCTOR_A }));
  });
  test('results cannot be edited, and nobody else can read or write them', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${col(PATIENT_A)}/r1`).set(phq));
    await assertFails(patientA().doc(`${col(PATIENT_A)}/r1`).update({ score: 0 }));
    await assertFails(doctorA().doc(`${col(PATIENT_A)}/r1`).get());
    await assertFails(patientB().collection(col(PATIENT_A)).get());
    await assertFails(patientB().collection(col(PATIENT_A)).add(phq));
    await assertSucceeds(patientA().doc(`${col(PATIENT_A)}/r1`).delete());
  });
});

describe('bookings only through the server (steps 3.1, 3.5)', () => {
  const appt = { patientId: PATIENT_A, doctorId: DOCTOR_A, status: 'Scheduled' };
  test('no client creates an appointment directly, verified or not', async () => {
    await assertFails(withToken(PATIENT_A, { role: 'patient', email_verified: false, firebase: { sign_in_provider: 'password' } }).collection('scheduledChats').add(appt));
    await assertFails(withToken(PATIENT_A, { role: 'patient', email_verified: true, firebase: { sign_in_provider: 'password' } }).collection('scheduledChats').add(appt));
    await assertFails(withToken(PATIENT_A, { role: 'patient', email_verified: true, firebase: { sign_in_provider: 'google.com' } }).collection('scheduledChats').add(appt));
    await assertFails(doctorA().collection('scheduledChats').add(appt));
  });
  test('a patient cannot cancel or move a booking directly (the server applies the 12-hour rule)', async () => {
    await assertFails(patientA().doc(`scheduledChats/${APPT}`).update({ status: 'Cancelled' }));
    await assertFails(patientA().doc(`scheduledChats/${APPT}`).update({ date: '2026-12-11' }));
  });
  test('slot locks are server-only', async () => {
    await assertFails(patientA().doc(`slotLocks/${DOCTOR_A}_1`).get());
    await assertFails(patientA().doc(`slotLocks/${DOCTOR_A}_1`).set({ appointmentId: 'x' }));
    await assertFails(admin().doc(`slotLocks/${DOCTOR_A}_1`).get());
  });
});

describe('structured counsellor profile (step 3.2)', () => {
  test('a counsellor saves specialisations and languages as arrays', async () => {
    await assertSucceeds(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({
      specialisations: ['Anxiety', 'Grief and loss'], languages: ['English', 'Hindi'], gender: 'Female', sessionLength: 50, bio: 'Hello',
      specialization: 'Anxiety, Grief and loss', about: 'Hello',
    }));
  });
  test('wrong types are refused', async () => {
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ specialisations: 'Anxiety' }));
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ languages: 'Hindi' }));
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ sessionLength: '50' }));
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ sessionLength: 5 }));
    await assertFails(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ bio: 'x'.repeat(2001) }));
  });
  test('old data in other fields does not block an unrelated update', async () => {
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`userProfiles/${DOCTOR_B}`).update({ bio: 'x'.repeat(5000), languages: 'Hindi' }));
    await assertSucceeds(doctorB().doc(`userProfiles/${DOCTOR_B}`).update({ phone: '123', updatedAt: 1 }));
  });
});

describe('counsellor availability (step 3.3)', () => {
  const av = { timezone: 'Asia/Kolkata', sessionLength: 50, bufferMinutes: 10, days: { mon: { enabled: true, start: '09:00', end: '17:00', breaks: [] } } };
  test('a counsellor writes their own weekly hours; any signed-in user reads them', async () => {
    await assertSucceeds(doctorA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).set(av));
    await assertSucceeds(patientA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).get());
    await assertFails(signedOut().doc(`counsellors/${DOCTOR_A}/availability/weekly`).get());
  });
  test("nobody else writes them, and bad shapes are refused", async () => {
    await assertFails(doctorB().doc(`counsellors/${DOCTOR_A}/availability/weekly`).set(av));
    await assertFails(patientA().doc(`counsellors/${PATIENT_A}/availability/weekly`).set(av));
    await assertFails(doctorA().doc(`counsellors/${DOCTOR_A}/availability/other`).set(av));
    await assertFails(doctorA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).set({ ...av, sessionLength: '50' }));
    await assertFails(doctorA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).set({ ...av, days: 'Mon-Fri' }));
    await assertSucceeds(doctorA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).set(av));
    await assertFails(doctorA().doc(`counsellors/${DOCTOR_A}/availability/weekly`).delete());
  });
});

describe('scheduledChats (appointments)', () => {
  test('clients cannot book directly, for themselves or others (server only since 3.5)', async () => {
    await assertFails(patientA().collection('scheduledChats').add({ patientId: PATIENT_A, doctorId: DOCTOR_B, status: 'Scheduled' }));
    await assertFails(patientA().collection('scheduledChats').add({ patientId: PATIENT_B, doctorId: DOCTOR_B, status: 'Scheduled' }));
  });

  test('readable by its patient and doctor only', async () => {
    await assertSucceeds(patientA().collection('scheduledChats').where('patientId', '==', PATIENT_A).get());
    await assertSucceeds(doctorA().collection('scheduledChats').where('doctorId', '==', DOCTOR_A).get());
    await assertFails(patientB().doc(`scheduledChats/${APPT}`).get());
    await assertFails(doctorB().doc(`scheduledChats/${APPT}`).get());
    await assertFails(doctorB().collection('scheduledChats').where('doctorId', '==', DOCTOR_A).get());
  });

  test('only its doctor changes the status, and nothing else', async () => {
    await assertSucceeds(doctorA().doc(`scheduledChats/${APPT}`).update({ status: 'Confirmed', updatedAt: 'now' }));
    await assertFails(doctorA().doc(`scheduledChats/${APPT}`).update({ date: '2027-01-01' }));
    await assertFails(patientA().doc(`scheduledChats/${APPT}`).update({ status: 'Confirmed' }));
    await assertFails(doctorB().doc(`scheduledChats/${APPT}`).update({ status: 'Cancelled' }));
    await assertFails(doctorA().doc(`scheduledChats/${APPT}`).delete());
  });
});

describe('chats and messages', () => {
  test('participants read the chat and its messages', async () => {
    await assertSucceeds(patientA().doc(`chats/${CHAT_AB}`).get());
    await assertSucceeds(doctorA().collection(`chats/${CHAT_AB}/messages`).orderBy('text').get());
    await assertSucceeds(doctorA().doc(`chats/${APPT}`).get()); // chat keyed by appointment id
  });

  test('non-participants cannot read or post', async () => {
    await assertFails(patientB().doc(`chats/${CHAT_AB}`).get());
    await assertFails(doctorB().collection(`chats/${CHAT_AB}/messages`).get());
    await assertFails(patientB().collection(`chats/${CHAT_AB}/messages`).add({ senderId: PATIENT_B, text: 'x' }));
    await assertFails(doctorB().doc(`chats/${APPT}`).get());
  });

  test('a chat that does not exist yet can be looked up, then created only with yourself in it', async () => {
    await assertSucceeds(patientB().doc(`chats/${DOCTOR_B}_${PATIENT_B}`).get());
    await assertSucceeds(patientB().doc(`chats/${DOCTOR_B}_${PATIENT_B}`).set({ participants: [DOCTOR_B, PATIENT_B] }));
    await assertFails(patientB().doc(`chats/${DOCTOR_A}_${PATIENT_A}x`).set({ participants: [DOCTOR_A, PATIENT_A] }));
  });

  test('messages are posted as yourself or as a system notice', async () => {
    const msgs = () => patientA().collection(`chats/${CHAT_AB}/messages`);
    await assertSucceeds(msgs().add({ senderId: PATIENT_A, senderRole: 'patient', text: 'hi' }));
    await assertSucceeds(msgs().add({ senderId: 'system', senderRole: 'system', text: 'call started' }));
    await assertFails(msgs().add({ senderId: DOCTOR_A, senderRole: 'doctor', text: 'impersonation' }));
  });

  test('messages cannot be edited or deleted', async () => {
    await assertFails(patientA().doc(`chats/${CHAT_AB}/messages/m1`).update({ text: 'edited' }));
    await assertFails(patientA().doc(`chats/${CHAT_AB}/messages/m1`).delete());
  });

  test('participants update chat metadata but not the participant list', async () => {
    await assertSucceeds(patientA().doc(`chats/${CHAT_AB}`).set({ lastMessage: 'hi', unreadCountDoctor: 1 }, { merge: true }));
    await assertFails(patientA().doc(`chats/${CHAT_AB}`).set({ participants: [PATIENT_A, PATIENT_B] }, { merge: true }));
  });
});

describe('chat_reports', () => {
  test('the writing doctor reads their own reports', async () => {
    await assertSucceeds(doctorA().collection('chat_reports').where('patientId', '==', PATIENT_A).where('doctorId', '==', DOCTOR_A).get());
  });

  test('other doctors and the patient cannot read them', async () => {
    await assertFails(doctorB().collection('chat_reports').where('patientId', '==', PATIENT_A).get());
    await assertFails(doctorB().doc('chat_reports/r1').get());
    await assertFails(patientA().doc('chat_reports/r1').get());
  });

  test('only a doctor writes a report, as themselves', async () => {
    await assertSucceeds(doctorA().collection('chat_reports').add({ doctorId: DOCTOR_A, patientId: PATIENT_A }));
    await assertFails(doctorA().collection('chat_reports').add({ doctorId: DOCTOR_B, patientId: PATIENT_A }));
    await assertFails(patientA().collection('chat_reports').add({ doctorId: PATIENT_A, patientId: PATIENT_A }));
  });

  test('admin reads all reports', async () => {
    await assertSucceeds(admin().collection('chat_reports').where('patientId', '==', PATIENT_A).get());
  });
});

describe('tests and session notes', () => {
  test('test results: owner writes and reads, doctors read, other patients cannot', async () => {
    await assertSucceeds(patientA().collection('mental_health_test_results').add({ userId: PATIENT_A, score: 5 }));
    await assertFails(patientA().collection('mental_health_test_results').add({ userId: PATIENT_B, score: 5 }));
    await assertSucceeds(patientA().collection('mental_health_test_results').where('userId', '==', PATIENT_A).get());
    await assertSucceeds(doctorA().collection('mental_health_test_results').where('userId', '==', PATIENT_A).get());
    await assertFails(patientB().collection('mental_health_test_results').where('userId', '==', PATIENT_A).get());
  });

  test('raw test answers are private to their owner', async () => {
    await assertSucceeds(patientA().collection('mental_health_tests').add({ userId: PATIENT_A, answers: [1] }));
    await assertFails(doctorA().collection('mental_health_tests').where('userId', '==', PATIENT_A).get());
  });

  test('users/{uid}/testResults is private to its owner', async () => {
    await assertSucceeds(patientA().collection(`users/${PATIENT_A}/testResults`).orderBy('timestamp').get());
    await assertFails(doctorA().collection(`users/${PATIENT_A}/testResults`).get());
  });

  test('session notes: only the doctor in the path, never the patient', async () => {
    await assertSucceeds(doctorA().doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s2`).set({ note: 'new' }));
    await assertFails(doctorB().doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s2`).set({ note: 'x' }));
    await assertFails(patientA().doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s1`).get());
    await assertFails(as(DOCTOR_A, 'patient').doc(`users/${DOCTOR_A}/patients/${PATIENT_A}/notes/s1`).get());
  });
});

describe('everything else is denied', () => {
  test('unknown collections', async () => {
    await assertFails(admin().doc('somethingNew/x').get());
    await assertFails(doctorA().doc('somethingNew/x').set({ a: 1 }));
  });
});
