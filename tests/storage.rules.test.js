// Cloud Storage rules tests (step 3.8): counsellor credential uploads.
// Run with: npm run test:rules (starts the Firestore + Storage emulators)
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const PROJECT_ID = 'demo-trucare';
let env;

const as = (uid, claims) => env.authenticatedContext(uid, claims).storage();
const pendingDoctor = () => as('docP', { role: 'doctor', status: 'pending' });
const approvedDoctor = () => as('docA', { role: 'doctor', status: 'approved' });
const patient = () => as('pat1', { role: 'patient' });
const admin = () => as('adm1', { role: 'admin' });
const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]); // "%PDF-1.4"

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref('credentials/docP/licence.pdf').put(pdf, { contentType: 'application/pdf' });
  });
});

describe('counsellor credentials (step 3.8)', () => {
  test('a counsellor uploads PDFs or images to their own folder only', async () => {
    await assertSucceeds(pendingDoctor().ref('credentials/docP/degree.pdf').put(pdf, { contentType: 'application/pdf' }));
    await assertSucceeds(pendingDoctor().ref('credentials/docP/id.png').put(pdf, { contentType: 'image/png' }));
    await assertFails(pendingDoctor().ref('credentials/docA/fake.pdf').put(pdf, { contentType: 'application/pdf' }));
    await assertFails(pendingDoctor().ref('credentials/docP/run.html').put(pdf, { contentType: 'text/html' }));
    await assertFails(patient().ref('credentials/pat1/x.pdf').put(pdf, { contentType: 'application/pdf' }));
    await assertFails(pendingDoctor().ref('other/docP/x.pdf').put(pdf, { contentType: 'application/pdf' }));
  });
  test('files of 10 MB or more are refused', async () => {
    const big = new Uint8Array(10 * 1024 * 1024);
    await assertFails(pendingDoctor().ref('credentials/docP/big.pdf').put(big, { contentType: 'application/pdf' }));
  });
  test('only the counsellor and admins can read them', async () => {
    await assertSucceeds(pendingDoctor().ref('credentials/docP/licence.pdf').getMetadata());
    await assertSucceeds(admin().ref('credentials/docP/licence.pdf').getMetadata());
    await assertFails(patient().ref('credentials/docP/licence.pdf').getMetadata());
    await assertFails(approvedDoctor().ref('credentials/docP/licence.pdf').getMetadata());
    await assertFails(env.unauthenticatedContext().storage().ref('credentials/docP/licence.pdf').getMetadata());
  });
  test('no overwriting; deleting only while pending', async () => {
    await assertFails(pendingDoctor().ref('credentials/docP/licence.pdf').put(pdf, { contentType: 'application/pdf' }));
    await assertSucceeds(pendingDoctor().ref('credentials/docP/licence.pdf').delete());
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.storage().ref('credentials/docA/licence.pdf').put(pdf, { contentType: 'application/pdf' });
    });
    await assertFails(approvedDoctor().ref('credentials/docA/licence.pdf').delete());
  });
});
