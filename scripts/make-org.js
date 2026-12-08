#!/usr/bin/env node
// Organisations (step 5.1). Until the admin panel (5.3) does this from the UI:
//   npm run make-org -- --name "Delhi University" --domain du.ac.in [--domain students.du.ac.in] [--id du] [--type college] [--seats 500] [--plan basic]
//   npm run make-org -- --invite <orgId> [--max-uses 50] [--days 30]    new invite code for an org
//   npm run make-org -- --list                                           orgs, members and codes
// Needs FIREBASE_SERVICE_ACCOUNT_PATH in .env (production) or the emulators.
import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: '.env.local', override: false });

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const has = (name) => args.includes(`--${name}`);
if (!has('name') && !has('invite') && !has('list')) {
  console.error('Usage: npm run make-org -- --name "<name>" --domain <domain> [--id <id>] [--type college] [--seats 500] [--plan basic]\n       npm run make-org -- --invite <orgId> [--max-uses 50] [--days 30]\n       npm run make-org -- --list');
  process.exit(1);
}

const { adminDb, describeAdmin } = await import('../server/firebaseAdmin.js');
const { isCredentialError } = await import('../server/roles.js');
const { createOrg, createInviteCode } = await import('../server/orgs.js');

console.log(describeAdmin());
try {
  if (has('list')) {
    const orgs = await adminDb().collection('orgs').get();
    if (orgs.empty) console.log('No organisations yet.');
    for (const o of orgs.docs) {
      console.log(`- ${o.id}: ${o.get('name')} (${o.get('type')}, plan ${o.get('plan')}) domains=${(o.get('emailDomains') || []).join(',') || '-'} members=${o.get('memberCount') || 0}/${o.get('seats') || '∞'}${o.get('active') === false ? ' INACTIVE' : ''}`);
      const codes = await o.ref.collection('inviteCodes').get();
      for (const c of codes.docs) console.log(`    code ${c.get('code')} uses=${c.get('uses') || 0}/${c.get('maxUses') || '∞'}${c.get('active') ? '' : ' (off)'}${c.get('expiresAt') ? ` expires ${c.get('expiresAt').toDate?.().toISOString().slice(0, 10) || c.get('expiresAt')}` : ''}`);
    }
    process.exit(0);
  }
  if (has('invite')) {
    const r = await createInviteCode(opt('invite'), { maxUses: Number(opt('max-uses')) || 0, days: opt('days') !== undefined ? Number(opt('days')) : 30 });
    console.log(`✅ Invite code for ${r.orgId}: ${r.code}${r.expiresAt ? ` (valid until ${r.expiresAt.toISOString().slice(0, 10)})` : ''}${r.maxUses ? `, up to ${r.maxUses} uses` : ''}`);
    process.exit(0);
  }
  const r = await createOrg({ id: opt('id'), name: opt('name'), type: opt('type') || 'other', emailDomains: all('domain'), seats: Number(opt('seats')) || 0, plan: opt('plan') || 'trial' });
  console.log(`✅ Created org ${r.orgId}: ${r.name} (${r.type}, plan ${r.plan}, seats ${r.seats || 'unlimited'}, domains ${r.emailDomains.join(', ') || 'none'})`);
  console.log(`   Sign-ups with those email domains join it automatically; run --invite ${r.orgId} for a code.`);
  process.exit(0);
} catch (err) {
  if (isCredentialError(err)) console.error('❌ No Admin credentials: set FIREBASE_SERVICE_ACCOUNT_PATH, or run against the emulators.');
  else console.error('❌', err.message);
  process.exit(1);
}
