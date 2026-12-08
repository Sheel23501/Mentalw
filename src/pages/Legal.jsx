// Legal pages (step 5.5): Privacy Policy and Terms of Service, plus the shared "not an emergency
// service" notice. Linked from the footer and accepted at sign-up. Plain, institution-neutral text;
// a lawyer/clinician should review before launch (see NOTES). Institutions only.
import { Link } from 'react-router-dom';
import { HELPLINES } from '../config/helplines';

export const TERMS_VERSION = '2026-12-08'; // bump when the text below changes materially

export const EmergencyNotice = ({ compact = false }) => ( // eslint-disable-line react/prop-types
  <div role="note" style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: compact ? '10px' : '14px', padding: compact ? '10px 12px' : '14px 16px' }}>
    <p style={{ color: '#b91c1c', fontWeight: 700, fontSize: compact ? '12px' : '14px' }}>TruCare is not an emergency service.</p>
    <p style={{ color: '#b91c1c', fontSize: compact ? '11px' : '13px', marginTop: '2px' }}>
      If you or someone else is in danger or thinking about self-harm, call {HELPLINES[0]?.name} {HELPLINES[0]?.numbers?.[0]} or your local emergency number now.
    </p>
  </div>
);

const Section = ({ title, children }) => ( // eslint-disable-line react/prop-types
  <section style={{ marginBottom: '24px' }}>
    <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#1f2937', marginBottom: '8px' }}>{title}</h2>
    <div style={{ color: '#374151', fontSize: '15px', lineHeight: 1.7 }}>{children}</div>
  </section>
);

const Privacy = () => (
  <>
    <Section title="What we collect">
      Your account details (name, email, phone), what you record in the app (moods, journal entries,
      questionnaire answers, safety plan), your messages with counsellors and with the AI companion,
      and session bookings. If your institution provides TruCare, your organisation is recorded.
    </Section>
    <Section title="How we use it">
      To provide counselling, show you your own progress, and keep you safe. Patient messages are
      analysed for signs of distress so a counsellor can be alerted in a crisis (you can turn this
      AI analysis off in Settings). We do not sell your data.
    </Section>
    <Section title="Who can see it">
      Your counsellor sees what you choose to share and what is needed to care for you. Your
      institution’s administrator sees only anonymised counts — never your name, your entries or your
      conversations. Platform administrators can access accounts to run and support the service.
    </Section>
    <Section title="Your choices">
      You can edit or delete your journal and safety plan, turn off AI analysis, download your data,
      and delete your account. Contact your counsellor or institution for anything else.
    </Section>
  </>
);

const Terms = () => (
  <>
    <Section title="What TruCare is">
      TruCare is a mental-health support tool for members of participating institutions. It connects
      you with counsellors and offers self-help resources and an AI companion.
    </Section>
    <Section title="Not an emergency service">
      TruCare does not provide emergency care and the AI companion is not a counsellor or a
      substitute for professional help. In a crisis, use the helplines shown throughout the app or
      your local emergency number.
    </Section>
    <Section title="Using the app">
      Use TruCare honestly and respectfully. Do not misuse it, impersonate others, or share another
      person’s information. Counsellors on the platform are responsible for their own professional
      conduct.
    </Section>
    <Section title="AI companion">
      The AI companion can be wrong and should not be relied on for medical, legal or safety
      decisions. Your messages to it are analysed for signs of distress unless you turn that off.
    </Section>
    <Section title="Changes">
      We may update these terms; we will ask you to accept material changes. Continuing to use
      TruCare means you accept the current terms.
    </Section>
  </>
);

const LegalPage = ({ which }) => { // eslint-disable-line react/prop-types
  const isPrivacy = which === 'privacy';
  return (
    <div style={{ minHeight: '100vh', background: '#f7faf7', padding: '48px 20px' }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', background: 'white', borderRadius: '20px', padding: '40px', boxShadow: '0 2px 16px rgba(0,0,0,0.06)' }}>
        <Link to="/" style={{ color: '#4a7c65', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}>← Back to TruCare</Link>
        <h1 style={{ fontSize: '28px', fontWeight: 800, color: '#1f2937', margin: '16px 0 4px' }} data-testid="legal-title">{isPrivacy ? 'Privacy Policy' : 'Terms of Service'}</h1>
        <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '24px' }}>Last updated {TERMS_VERSION}</p>
        <div style={{ marginBottom: '24px' }}><EmergencyNotice /></div>
        {isPrivacy ? <Privacy /> : <Terms />}
        <p style={{ color: '#6b7280', fontSize: '13px', marginTop: '24px', borderTop: '1px solid #eef2f0', paddingTop: '16px' }}>
          See also our <Link to={isPrivacy ? '/terms' : '/privacy'} style={{ color: '#4a7c65', fontWeight: 600 }}>{isPrivacy ? 'Terms of Service' : 'Privacy Policy'}</Link>.
        </p>
      </div>
    </div>
  );
};

export default LegalPage;
