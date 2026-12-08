#!/usr/bin/env node
// One-off migration for step 1.6: copy each existing user's role from
// userProfiles/{uid}.role into their Auth custom claims.
//   node scripts/backfill-claims.js            dry run: lists what would change
//   node scripts/backfill-claims.js --apply    writes the claims
// Existing doctors are marked status 'approved' (they were already practising).
// Review the dry-run list of doctors first: before step 1.6 any user could set their
// own profile role, so an unexpected "doctor" there should be checked by hand.
// Users who already have a role claim are left untouched. Admin is never granted here.
// Needs FIREBASE_SERVICE_ACCOUNT_PATH (production) or the emulators.

import dotenv from 'dotenv';

dotenv.config(); // .env
dotenv.config({ path: '.env.local', override: false }); // same order as server.js

const apply = process.argv.includes('--apply');
const { adminAuth, adminDb, describeAdmin } = await import('../server/firebaseAdmin.js');
const { setRole, isCredentialError, SELF_SERVICE_ROLES } = await import('../server/roles.js');

console.log(describeAdmin());
console.log(apply ? 'Mode: APPLY (writing claims)\n' : 'Mode: dry run (add --apply to write)\n');

const counts = { patient: 0, doctor: 0, alreadySet: 0, noRole: 0, noAuthUser: 0, failed: 0 };
try {
  const snap = await adminDb().collection('userProfiles').get();
  for (const doc of snap.docs) {
    const uid = doc.id;
    const role = doc.get('role');
    const label = doc.get('email') || doc.get('phoneNumber') || uid;
    if (!SELF_SERVICE_ROLES.includes(role)) { counts.noRole++; console.log(`  skip      ${label}: profile role ${JSON.stringify(role ?? null)}`); continue; }

    let user;
    try { user = await adminAuth().getUser(uid); } catch (err) {
      if (err?.code === 'auth/user-not-found') { counts.noAuthUser++; console.log(`  skip      ${label}: no Auth user`); continue; }
      throw err;
    }
    if (user.customClaims?.role) { counts.alreadySet++; console.log(`  keep      ${label}: claim already ${user.customClaims.role}`); continue; }

    const status = role === 'doctor' ? 'approved' : null;
    console.log(`  ${apply ? 'set ' : 'would set'} ${label}: ${role}${status ? ` (${status})` : ''}`);
    if (apply) {
      try { await setRole(uid, role, status); } catch (err) { counts.failed++; console.error(`  FAILED    ${label}: ${err.message}`); continue; }
    }
    counts[role]++;
  }
  console.log(`\n${apply ? 'Set' : 'Would set'}: ${counts.patient} patient, ${counts.doctor} doctor. Already set: ${counts.alreadySet}. Skipped: ${counts.noRole} without a role, ${counts.noAuthUser} without an Auth user. Failed: ${counts.failed}.`);
  process.exit(counts.failed ? 1 : 0);
} catch (err) {
  if (isCredentialError(err)) console.error('❌ No Admin credentials: set FIREBASE_SERVICE_ACCOUNT_PATH, or run against the emulators.');
  else console.error('❌', err.message);
  process.exit(1);
}
