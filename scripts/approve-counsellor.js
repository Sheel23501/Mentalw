#!/usr/bin/env node
// Approve counsellors (step 3.8). TEMPORARY: the admin screen replaces this in step 5.3.
//   npm run approve-counsellor -- --list               pending counsellors and their uploaded credentials
//   npm run approve-counsellor -- <email-or-uid>       approve (they then appear to patients)
//   npm run approve-counsellor -- <email-or-uid> --pending   move back to pending (hidden again)
// Refuses to approve someone who has uploaded no credentials unless --without-credentials is given.
// Needs FIREBASE_SERVICE_ACCOUNT_PATH in .env (production) or the emulators.
// The counsellor sees the change after pressing "Check again" or signing in again.

import dotenv from 'dotenv';

dotenv.config(); // .env
dotenv.config({ path: '.env.local', override: false }); // same order as server.js

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const target = args.find((a) => !a.startsWith('--'));
if (!target && !flags.has('--list')) {
  console.error('Usage: npm run approve-counsellor -- --list | <email-or-uid> [--pending] [--without-credentials]');
  process.exit(1);
}

const { adminAuth, adminDb, describeAdmin } = await import('../server/firebaseAdmin.js');
const { setRole, isCredentialError } = await import('../server/roles.js');

console.log(describeAdmin());
try {
  if (flags.has('--list')) {
    const snap = await adminDb().collection('userProfiles').where('role', '==', 'doctor').get();
    const pending = snap.docs.filter((d) => d.get('approvalStatus') !== 'approved');
    if (!pending.length) console.log('No pending counsellors.');
    for (const d of pending) {
      const v = await adminDb().doc(`counsellorVerification/${d.id}`).get();
      const files = v.exists ? v.get('files') || [] : [];
      console.log(`- ${d.get('displayName') || '(no name)'} <${d.get('email') || d.id}> uid=${d.id} status=${d.get('approvalStatus') || 'none'} credentials=${files.length}${files.length ? ` (${files.map((f) => f.name).join(', ')})` : ''}`);
    }
    console.log('Credential files are in Firebase Storage under credentials/<uid>/ (open them in the Firebase console).');
    process.exit(0);
  }

  const user = target.includes('@') ? await adminAuth().getUserByEmail(target) : await adminAuth().getUser(target);
  if (user.customClaims?.role !== 'doctor') {
    console.error(`❌ ${user.email || user.uid} is not a counsellor (role: ${user.customClaims?.role || 'none'})`);
    process.exit(1);
  }
  const status = flags.has('--pending') ? 'pending' : 'approved';
  const verificationRef = adminDb().doc(`counsellorVerification/${user.uid}`);
  const verification = await verificationRef.get();
  const files = verification.exists ? verification.get('files') || [] : [];
  if (status === 'approved' && !files.length && !flags.has('--without-credentials')) {
    console.error(`❌ ${user.email || user.uid} has uploaded no credentials. Add --without-credentials to approve anyway.`);
    process.exit(1);
  }
  const { previous } = await setRole(user.uid, 'doctor', status);
  await verificationRef.set({ decision: status, decidedAt: new Date().toISOString(), decidedBy: 'scripts/approve-counsellor.js' }, { merge: true });
  console.log(`✅ ${user.email || user.uid} is now ${status} (was ${previous.status || 'none'}); credentials on file: ${files.length}`);
  process.exit(0);
} catch (err) {
  if (err?.code === 'auth/user-not-found') console.error(`❌ No user found for ${target}`);
  else if (isCredentialError(err)) console.error('❌ No Admin credentials: set FIREBASE_SERVICE_ACCOUNT_PATH, or run against the emulators.');
  else console.error('❌', err.message);
  process.exit(1);
}
