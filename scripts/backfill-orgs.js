#!/usr/bin/env node
// Step 5.2: give every existing profile an `orgId` field (the rules compare it with the reader's
// org, so a profile without it is invisible to other users).
//   npm run backfill-orgs            dry run: shows what would change
//   npm run backfill-orgs -- --apply apply it
// For each profile missing orgId: the Auth claim's orgId if any; else an org whose email domain
// matches (joins it: claim, seat, profile); else orgId null (independent user).
import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: '.env.local', override: false });
const apply = process.argv.includes('--apply');

const { adminAuth, adminDb, describeAdmin } = await import('../server/firebaseAdmin.js');
const { isCredentialError } = await import('../server/roles.js');
const { findOrgByDomain, joinOrg } = await import('../server/orgs.js');

console.log(describeAdmin(), apply ? '(applying)' : '(dry run; add --apply to write)');
try {
  const snap = await adminDb().collection('userProfiles').get();
  let changed = 0;
  for (const d of snap.docs) {
    if (d.get('orgId') !== undefined) continue;
    let claimOrg = null;
    let email = d.get('email') || null;
    try { const u = await adminAuth().getUser(d.id); claimOrg = u.customClaims?.orgId || null; email = email || u.email || null; } catch { /* profile without an auth user */ }
    const byDomain = claimOrg ? null : await findOrgByDomain(email);
    console.log(`- ${email || d.id}: ${claimOrg ? `claim ${claimOrg}` : byDomain ? `domain -> ${byDomain}` : 'no org'}`);
    changed += 1;
    if (!apply) continue;
    if (byDomain) {
      try { await joinOrg(d.id, byDomain); continue; } catch (err) { console.warn(`  could not join ${byDomain}: ${err.message}; left without an org`); }
    }
    await d.ref.set({ orgId: claimOrg || null }, { merge: true });
  }
  console.log(`${changed} profile(s) ${apply ? 'updated' : 'would change'}; ${snap.size - changed} already had orgId.`);
  if (apply && changed) console.log('Users must sign out and back in for new org claims to apply.');
  process.exit(0);
} catch (err) {
  if (isCredentialError(err)) console.error('❌ No Admin credentials: set FIREBASE_SERVICE_ACCOUNT_PATH, or run against the emulators.');
  else console.error('❌', err.message);
  process.exit(1);
}
