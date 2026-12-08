// The patient's own safety plan (step 4.4): six sections, helplines prefilled from
// config/helplines.js, optional share with one of their counsellors. Stored in
// userProfiles/{uid}/safetyPlan/current (owner-only rules); a shared plan shows in that
// counsellor's client record through the server.
import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { FaShieldAlt, FaPhone } from 'react-icons/fa';
import { db } from '../../config/firebase';
import { HELPLINES } from '../../config/helplines';
import { SAFETY_PLAN_SECTIONS } from '../../services/clients';
import MySafetyPlan from './MySafetyPlan.jsx';

const MAX = 2000;
const card = { background: 'white', borderRadius: '20px', padding: '24px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.05)', marginBottom: '24px' };
const btn = { background: 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none', borderRadius: '10px', padding: '9px 18px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' };

const helplinesText = () => HELPLINES.map((h) => `${h.name}: ${h.numbers.join(' / ')} (${h.hours})`).join('\n');
const telHref = (n) => `tel:${n.replace(/[^0-9+]/g, '')}`;

// eslint-disable-next-line react/prop-types
const SafetyPlanTab = ({ userId, counsellors = [] }) => {
  const [plan, setPlan] = useState(null); // null until loaded
  const [saved, setSaved] = useState(null);
  const [sharedWith, setSharedWith] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!userId) return undefined;
    return onSnapshot(doc(db, 'userProfiles', userId, 'safetyPlan', 'current'), (snap) => {
      const data = snap.exists() ? snap.data() : null;
      setSaved(data);
      setPlan((p) => p || {
        ...Object.fromEntries(SAFETY_PLAN_SECTIONS.map((s) => [s.key, data?.[s.key] || ''])),
        // Helplines prefilled for a new plan (step 4.4)
        professionalContacts: data?.professionalContacts ?? helplinesText(),
      });
      setSharedWith((v) => (data ? data.sharedWith || '' : v));
    }, (err) => console.error('Safety plan unavailable:', err.code || err.message));
  }, [userId]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const now = new Date().toISOString();
      const changedShare = (saved?.sharedWith || '') !== sharedWith;
      await setDoc(doc(db, 'userProfiles', userId, 'safetyPlan', 'current'), {
        ...Object.fromEntries(SAFETY_PLAN_SECTIONS.map((s) => [s.key, (plan[s.key] || '').trim()])),
        sharedWith: sharedWith || null,
        sharedAt: sharedWith ? (changedShare ? now : saved?.sharedAt || now) : null,
        updatedAt: now,
      });
      const who = counsellors.find((c) => c.id === sharedWith)?.name;
      setNotice({ ok: true, text: who ? `Saved. ${who} can see your plan.` : 'Saved. Only you can see your plan.' });
    } catch (err) {
      console.error('Safety plan save failed:', err.code || err.message);
      setNotice({ ok: false, text: 'Could not save your plan. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  if (!plan) return <p style={{ color: '#9ca3af' }}>Loading your safety plan…</p>;

  return (
    <div style={{ maxWidth: '900px' }} data-testid="safety-plan">
      <section style={{ ...card, background: '#fef2f2', border: '1px solid #fecaca' }}>
        <p style={{ color: '#b91c1c', fontWeight: 700, fontSize: '15px', marginBottom: '8px' }}>If you are in danger right now, call:</p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {HELPLINES.map((h) => (
            <a key={h.id} href={telHref(h.numbers[0])} title={h.note}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'white', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '999px', padding: '6px 14px', fontSize: '13px', fontWeight: 600, textDecoration: 'none' }}>
              <FaPhone style={{ fontSize: '11px' }} /> {h.name} {h.numbers[0]}
            </a>
          ))}
        </div>
      </section>

      <form onSubmit={save} style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}><FaShieldAlt /></div>
          <h2 style={{ color: '#1f2937', fontWeight: 700, fontSize: '17px' }}>My safety plan</h2>
        </div>
        <p style={{ color: '#6b7280', fontSize: '13px', marginBottom: '16px', lineHeight: 1.5 }}>
          Fill this in when you feel calm, so it is ready when things get hard. Short notes are fine. You can change it any time.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '14px' }}>
          {SAFETY_PLAN_SECTIONS.map((s) => (
            <label key={s.key} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px', fontWeight: 600, color: '#374151' }}>
              {s.label}
              <span style={{ fontWeight: 400, color: '#9ca3af', fontSize: '12px' }}>{s.hint}</span>
              <textarea aria-label={s.label} rows={s.key === 'professionalContacts' ? 4 : 3} value={plan[s.key]}
                onChange={(e) => setPlan({ ...plan, [s.key]: e.target.value.slice(0, MAX) })}
                style={{ border: '1px solid #e5e7eb', borderRadius: '10px', padding: '8px 10px', fontSize: '13px', fontWeight: 400, fontFamily: 'inherit', resize: 'vertical' }} />
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '18px' }}>
          <label style={{ fontSize: '13px', color: '#374151', display: 'flex', alignItems: 'center', gap: '8px' }}>
            Share with
            <select aria-label="Share with counsellor" value={sharedWith} onChange={(e) => setSharedWith(e.target.value)}
              style={{ border: '1px solid #e5e7eb', borderRadius: '10px', padding: '7px 10px', fontSize: '13px' }}>
              <option value="">Nobody (only me)</option>
              {counsellors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button type="submit" disabled={saving} style={{ ...btn, opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Save my plan'}</button>
        </div>
        {counsellors.length === 0 && <p style={{ color: '#9ca3af', fontSize: '12px', marginTop: '8px' }}>Once you book a session you can share your plan with your counsellor.</p>}
        {notice && <p role="status" style={{ marginTop: '10px', fontSize: '13px', color: notice.ok ? '#15803d' : '#dc2626' }}>{notice.text}</p>}
      </form>

      {/* Plans your counsellor wrote with you (step 3.9) */}
      <MySafetyPlan userId={userId} title="Plan made with your counsellor" />
    </div>
  );
};

export default SafetyPlanTab;
