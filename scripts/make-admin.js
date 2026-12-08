#!/usr/bin/env node
// Give a user the admin role (step 1.6).
//   node scripts/make-admin.js <email-or-uid>
// Needs FIREBASE_SERVICE_ACCOUNT_PATH in .env (production) or the emulators
// (FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST, FIREBASE_PROJECT_ID).
// The user must sign out and back in (or wait up to an hour) for the new role to apply.
// Prints the previous role so the change can be reversed by hand.

import dotenv from 'dotenv';

dotenv.config(); // .env
dotenv.config({ path: '.env.local', override: false }); // same order as server.js

const target = process.argv[2];
if (!target || target.startsWith('-')) {
  console.error('Usage: node scripts/make-admin.js <email-or-uid>');
  process.exit(1);
}

const { adminAuth, describeAdmin } = await import('../server/firebaseAdmin.js');
const { setRole, isCredentialError } = await import('../server/roles.js');

console.log(describeAdmin());
try {
  const user = target.includes('@')
    ? await adminAuth().getUserByEmail(target)
    : await adminAuth().getUser(target);
  const { previous } = await setRole(user.uid, 'admin');
  console.log(`✅ ${user.email || user.uid} is now admin (previous role: ${previous.role || 'none'}${previous.status ? `, status ${previous.status}` : ''})`);
  console.log('   They must sign out and back in for it to take effect.');
  process.exit(0);
} catch (err) {
  if (err?.code === 'auth/user-not-found') console.error(`❌ No user found for ${target}`);
  else if (isCredentialError(err)) console.error('❌ No Admin credentials: set FIREBASE_SERVICE_ACCOUNT_PATH, or run against the emulators.');
  else console.error('❌', err.message);
  process.exit(1);
}
