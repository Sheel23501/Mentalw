import { useState } from 'react';
import { FaEnvelope } from 'react-icons/fa';
import { resendVerificationEmail, refreshEmailVerification } from '../../services/verification';

// Step 3.1: shown to email+password users until they verify their email. Booking is
// blocked until then. Inline styles to match the patient dashboard.

/** @param {{ email?: string, onVerified: () => void }} props */
// eslint-disable-next-line react/prop-types
const EmailVerificationBanner = ({ email, onVerified }) => {
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (action) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.code === 'auth/too-many-requests' ? 'Please wait a few minutes before asking for another email.' : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = () => run(async () => {
    await resendVerificationEmail();
    setMessage('Verification email sent. Check your inbox and spam folder.');
  });

  const check = () => run(async () => {
    if (await refreshEmailVerification()) onVerified();
    else setMessage("Not verified yet. Click the link in the email, then press \"I've verified\".");
  });

  const button = { border: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '12px', fontWeight: 600, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1 };

  return (
    <div role="status" style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '16px', padding: '16px 20px', marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <FaEnvelope style={{ color: '#d97706', fontSize: '14px' }} />
        </div>
        <div>
          <p style={{ color: '#92400e', fontWeight: 700, fontSize: '14px' }}>Please verify your email to book sessions</p>
          <p style={{ color: '#a16207', fontSize: '12px', marginTop: '2px' }}>
            We sent a link to {email || 'your email'}. {message || 'You can use everything else in the meantime.'}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={resend} disabled={busy} style={{ ...button, background: 'white', color: '#92400e', border: '1px solid #fcd34d' }}>Resend email</button>
        <button type="button" onClick={check} disabled={busy} style={{ ...button, background: 'linear-gradient(135deg, #4a7c65 0%, #2d4a3e 100%)', color: 'white' }}>I&apos;ve verified</button>
      </div>
    </div>
  );
};

export default EmailVerificationBanner;
