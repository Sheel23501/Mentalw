// The client's view of the safety plan and goals their counsellor shared (step 3.9).
// clientRecords are written by the server; a client can read their own (firestore.rules).
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { SAFETY_PLAN_SECTIONS } from '../../services/clients';
import { helplinesOneLine } from '../../config/helplines';

// eslint-disable-next-line react/prop-types
const MySafetyPlan = ({ userId, title = 'My safety plan' }) => {
  const [records, setRecords] = useState([]);

  useEffect(() => {
    if (!userId) return;
    getDocs(query(collection(db, 'clientRecords'), where('patientId', '==', userId)))
      .then((snap) => setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch((err) => console.error('Safety plan unavailable:', err.code || err.message));
  }, [userId]);

  const shown = records
    .map((r) => ({ ...r, sections: SAFETY_PLAN_SECTIONS.filter((s) => r.safetyPlan?.[s.key]), goals: (r.goals || []).filter((g) => g.status !== 'paused') }))
    .filter((r) => r.sections.length || r.goals.length);
  if (!shown.length) return null;

  return (
    <div style={{ marginBottom: '28px' }}>
      {shown.map((r) => (
        <div key={r.id} style={{ background: 'white', borderRadius: '20px', border: '1px solid #bbf7d0', padding: '22px 24px', boxShadow: '0 2px 10px rgba(0,0,0,0.04)', marginBottom: '12px' }}>
          <h2 style={{ color: '#1f2937', fontWeight: 800, fontSize: '18px', marginBottom: '4px' }}>{title}</h2>
          <p style={{ color: '#6b7280', fontSize: '12px', marginBottom: '14px' }}>Made with {r.doctorName || 'your counsellor'}. Keep it somewhere you can find it quickly.</p>
          {r.sections.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px', marginBottom: r.goals.length ? '16px' : 0 }}>
              {r.sections.map((s) => (
                <div key={s.key} style={{ background: '#f0fdf4', borderRadius: '12px', padding: '10px 14px' }}>
                  <p style={{ fontSize: '12px', fontWeight: 700, color: '#15803d', marginBottom: '4px' }}>{s.label}</p>
                  <p style={{ fontSize: '13px', color: '#374151', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{r.safetyPlan[s.key]}</p>
                </div>
              ))}
            </div>
          )}
          {r.goals.length > 0 && (
            <>
              <p style={{ fontSize: '12px', fontWeight: 700, color: '#374151', marginBottom: '6px' }}>Goals we&apos;re working on</p>
              <ul style={{ margin: 0, paddingLeft: '18px', listStyle: 'disc', fontSize: '13px', color: '#374151', lineHeight: 1.6 }}>
                {r.goals.map((g) => (
                  <li key={g.id} style={{ textDecoration: g.status === 'achieved' ? 'line-through' : 'none' }}>{g.text}{g.status === 'achieved' ? ' ✓' : ''}</li>
                ))}
              </ul>
            </>
          )}
          <p style={{ fontSize: '12px', color: '#6b7280', marginTop: '12px' }}>In a crisis: {helplinesOneLine()}</p>
        </div>
      ))}
    </div>
  );
};

export default MySafetyPlan;
