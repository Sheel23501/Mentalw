// Counsellor verification (step 3.8): a pending counsellor uploads credentials (licence,
// degree certificate) to Firebase Storage, credentials/{uid}/…, and waits for an admin.
// Until approved they are hidden from patients and can't be booked.
import { useEffect, useState } from 'react';
import { ref, uploadBytes } from 'firebase/storage';
import { arrayUnion, doc, getDoc, setDoc } from 'firebase/firestore';
import { db, storage } from '../../config/firebase';

const MAX_CREDENTIAL_BYTES = 10 * 1024 * 1024;
const CREDENTIAL_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const MAX_FILES = 10;

const safeName = (name) => name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file';

// eslint-disable-next-line react/prop-types
const CounsellorVerification = ({ userId, onCheckAgain }) => {
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!userId) return;
    getDoc(doc(db, 'counsellorVerification', userId))
      .then((snap) => setFiles(snap.exists() ? snap.data().files || [] : []))
      .catch((err) => console.error('Verification record unavailable:', err.code || err.message));
  }, [userId]);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!CREDENTIAL_TYPES.includes(file.type)) return setMessage({ ok: false, text: 'Please upload a PDF, PNG, JPG or WebP file.' });
    if (file.size >= MAX_CREDENTIAL_BYTES) return setMessage({ ok: false, text: 'That file is 10 MB or more. Please upload a smaller copy.' });
    if (files.length >= MAX_FILES) return setMessage({ ok: false, text: `You can upload up to ${MAX_FILES} files.` });
    setUploading(true);
    setMessage(null);
    try {
      const path = `credentials/${userId}/${Date.now()}-${safeName(file.name)}`;
      await uploadBytes(ref(storage, path), file, { contentType: file.type });
      const entry = { path, name: file.name.slice(0, 120), contentType: file.type, size: file.size, uploadedAt: new Date().toISOString() };
      await setDoc(doc(db, 'counsellorVerification', userId), { files: arrayUnion(entry), submittedAt: entry.uploadedAt }, { merge: true });
      setFiles((f) => [...f, entry]);
      setMessage({ ok: true, text: `Uploaded ${file.name}. An administrator will review it.` });
    } catch (err) {
      console.error('Credential upload failed:', err.code || err.message);
      setMessage({ ok: false, text: 'Upload failed. Please try again.' });
    } finally {
      setUploading(false);
    }
  };

  const checkAgain = async () => {
    setChecking(true);
    const status = await onCheckAgain?.();
    setChecking(false);
    if (status !== 'approved') setMessage({ ok: false, text: 'Still pending. We will review your documents soon.' });
  };

  return (
    <div data-testid="counsellor-verification" style={{ background: 'white', borderRadius: '16px', border: '1px solid #fde68a', padding: '24px', marginBottom: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }}>
      <p style={{ color: '#b45309', fontSize: '12px', fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', marginBottom: '6px' }}>Verification pending</p>
      <h2 style={{ color: '#1f2937', fontWeight: 800, fontSize: '20px', marginBottom: '6px' }}>Your account is waiting for approval</h2>
      <p style={{ color: '#6b7280', fontSize: '14px', lineHeight: 1.5, marginBottom: '16px' }}>
        Patients can&apos;t see or book you until an administrator has checked your credentials.
        Upload your licence or registration certificate and your degree (PDF or image, under 10 MB each).
      </p>
      {files.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 16px' }}>
          {files.map((f) => (
            <li key={f.path} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#374151', background: '#f9fafb', borderRadius: '8px', padding: '8px 12px', marginBottom: '6px' }}>
              <span>📄 {f.name}</span>
              <span style={{ color: '#9ca3af' }}>{new Date(f.uploadedAt).toLocaleDateString('en-IN')}</span>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ background: uploading ? '#d1d5db' : 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', borderRadius: '10px', padding: '10px 18px', fontSize: '13px', fontWeight: 600, cursor: uploading ? 'wait' : 'pointer' }}>
          {uploading ? 'Uploading…' : files.length ? 'Upload another document' : 'Upload credentials'}
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={upload} disabled={uploading}
            aria-label="Credential file" style={{ display: 'none' }} />
        </label>
        <button type="button" onClick={checkAgain} disabled={checking}
          style={{ background: 'white', color: '#3d6655', border: '1px solid #c7d2c4', borderRadius: '10px', padding: '10px 18px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </div>
      {message && (
        <p role="status" style={{ marginTop: '12px', fontSize: '13px', color: message.ok ? '#15803d' : '#b45309' }}>{message.text}</p>
      )}
    </div>
  );
};

export default CounsellorVerification;
