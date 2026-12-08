import { useEffect, useState } from 'react';
import { FaClock, FaSave, FaPlus, FaTimes } from 'react-icons/fa';
import { getAvailability, saveAvailability } from '../../services/firestore';
import { SESSION_LENGTHS, DEFAULT_SESSION_LENGTH } from '../../config/counsellorProfile';
import {
  DAYS, DAY_LABELS, BUFFER_OPTIONS, MAX_BREAKS, defaultAvailability, validateAvailability,
  daySlotStarts, summarizeAvailability, toHHMM,
} from '../../utils/availability';

// Weekly availability editor for counsellors (step 3.3). Replaces the free-text availability
// field. Saved to counsellors/{id}/availability/weekly. Inline styles like DoctorDashboard.

const input = { border: '1.5px solid #e5e7eb', borderRadius: '10px', padding: '6px 8px', fontSize: '13px', fontFamily: "'Inter', sans-serif", color: '#374151', background: '#f9fafb', outline: 'none' };
const smallBtn = { border: '1px solid #e5e7eb', background: 'white', color: '#4a7c65', borderRadius: '8px', padding: '5px 8px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' };

/** @param {{ doctorId: string, initialSessionLength?: number }} props */
// eslint-disable-next-line react/prop-types
const AvailabilityEditor = ({ doctorId, initialSessionLength }) => {
  const [av, setAv] = useState(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null); // { ok: boolean, text: string }
  const [isNew, setIsNew] = useState(false);

  useEffect(() => {
    if (!doctorId) return;
    getAvailability(doctorId)
      .then((saved) => {
        if (saved) setAv({ ...defaultAvailability(), ...saved, days: { ...defaultAvailability().days, ...saved.days } });
        else { setAv(defaultAvailability(Number(initialSessionLength) || DEFAULT_SESSION_LENGTH)); setIsNew(true); }
      })
      .catch((err) => { console.error('Could not load availability:', err.message); setAv(defaultAvailability()); setIsNew(true); });
  }, [doctorId, initialSessionLength]);

  if (!av) return null;

  const errors = validateAvailability(av);
  const setDay = (d, patch) => setAv((prev) => ({ ...prev, days: { ...prev.days, [d]: { ...prev.days[d], ...patch } } }));
  const setBreak = (d, i, patch) => setDay(d, { breaks: av.days[d].breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)) });

  const save = async () => {
    if (errors.length) return;
    setSaving(true);
    setStatus(null);
    try {
      await saveAvailability(doctorId, { ...av, sessionLength: Number(av.sessionLength), bufferMinutes: Number(av.bufferMinutes) });
      setIsNew(false);
      setStatus({ ok: true, text: 'Availability saved' });
    } catch (err) {
      console.error('Could not save availability:', err.message);
      setStatus({ ok: false, text: 'Could not save. Please try again.' });
    }
    setSaving(false);
  };

  const weeklySessions = DAYS.reduce((n, d) => n + daySlotStarts(av.days[d], Number(av.sessionLength), Number(av.bufferMinutes)).length, 0);

  return (
    <div style={{ background: 'white', borderRadius: '20px', padding: '28px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.05)', marginTop: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '12px' }}>
        <h2 style={{ color: '#1f2937', fontWeight: 700, fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FaClock style={{ color: '#4a7c65', fontSize: '16px' }} /> Weekly Availability
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {status && <span style={{ color: status.ok ? '#059669' : '#dc2626', fontSize: '13px', fontWeight: 600 }}>{status.ok ? '✅ ' : ''}{status.text}</span>}
          <button onClick={save} disabled={saving || errors.length > 0}
            style={{ background: 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none', borderRadius: '10px', padding: '9px 18px', fontSize: '13px', fontWeight: 600, cursor: errors.length ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px', opacity: saving || errors.length ? 0.6 : 1 }}>
            <FaSave style={{ fontSize: '12px' }} /> {saving ? 'Saving...' : 'Save Availability'}
          </button>
        </div>
      </div>
      <p style={{ color: '#6b7280', fontSize: '13px', marginBottom: '20px' }}>
        Times are India time (IST). Patients can book the sessions these hours make room for.
        {isNew && ' Not saved yet: patients cannot book you until you save.'}
      </p>

      <div style={{ display: 'flex', gap: '24px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <label style={{ color: '#374151', fontWeight: 600, fontSize: '13px' }}>
          Session length{' '}
          <select value={av.sessionLength} onChange={(e) => setAv({ ...av, sessionLength: Number(e.target.value) })} style={input} aria-label="Session length">
            {SESSION_LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
        <label style={{ color: '#374151', fontWeight: 600, fontSize: '13px' }}>
          Gap between sessions{' '}
          <select value={av.bufferMinutes} onChange={(e) => setAv({ ...av, bufferMinutes: Number(e.target.value) })} style={input} aria-label="Gap between sessions">
            {BUFFER_OPTIONS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {DAYS.map((d) => {
          const day = av.days[d];
          const slots = daySlotStarts(day, Number(av.sessionLength), Number(av.bufferMinutes));
          return (
            <div key={d} data-day={d} style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px 12px', borderRadius: '12px', background: day.enabled ? '#f6faf7' : '#fafafa', border: '1px solid #f3f4f6', flexWrap: 'wrap' }}>
              <label style={{ width: '70px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: day.enabled ? '#1f2937' : '#9ca3af', paddingTop: '6px' }}>
                <input type="checkbox" checked={day.enabled} onChange={(e) => setDay(d, { enabled: e.target.checked })} aria-label={`${DAY_LABELS[d]} enabled`} />
                {DAY_LABELS[d]}
              </label>
              {day.enabled ? (
                <div style={{ flex: 1, minWidth: '300px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <input type="time" value={day.start} onChange={(e) => setDay(d, { start: e.target.value })} style={input} aria-label={`${DAY_LABELS[d]} start`} />
                    <span style={{ color: '#9ca3af' }}>to</span>
                    <input type="time" value={day.end} onChange={(e) => setDay(d, { end: e.target.value })} style={input} aria-label={`${DAY_LABELS[d]} end`} />
                    {day.breaks.length < MAX_BREAKS && (
                      <button type="button" style={smallBtn} onClick={() => setDay(d, { breaks: [...day.breaks, { start: '13:00', end: '14:00' }] })}>
                        <FaPlus style={{ fontSize: '9px' }} /> Break
                      </button>
                    )}
                    <span style={{ color: '#6b7280', fontSize: '12px', marginLeft: 'auto' }}>
                      {slots.length} session{slots.length !== 1 ? 's' : ''}{slots.length ? `: ${slots.map(toHHMM).join(', ')}` : ''}
                    </span>
                  </div>
                  {day.breaks.map((b, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
                      <span style={{ color: '#6b7280', fontSize: '12px', width: '40px' }}>Break</span>
                      <input type="time" value={b.start} onChange={(e) => setBreak(d, i, { start: e.target.value })} style={input} aria-label={`${DAY_LABELS[d]} break ${i + 1} start`} />
                      <span style={{ color: '#9ca3af' }}>to</span>
                      <input type="time" value={b.end} onChange={(e) => setBreak(d, i, { end: e.target.value })} style={input} aria-label={`${DAY_LABELS[d]} break ${i + 1} end`} />
                      <button type="button" style={{ ...smallBtn, color: '#dc2626' }} onClick={() => setDay(d, { breaks: day.breaks.filter((_, j) => j !== i) })} aria-label="Remove break">
                        <FaTimes style={{ fontSize: '9px' }} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <span style={{ color: '#9ca3af', fontSize: '13px', paddingTop: '6px' }}>Not available</span>
              )}
            </div>
          );
        })}
      </div>

      {errors.length > 0 ? (
        <ul style={{ marginTop: '16px', color: '#dc2626', fontSize: '13px', paddingLeft: '18px', listStyle: 'disc' }}>
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      ) : (
        <p style={{ marginTop: '16px', color: '#4a7c65', fontSize: '13px', fontWeight: 600 }}>
          {summarizeAvailability(av) || 'No days selected'} · {weeklySessions} sessions a week
        </p>
      )}
    </div>
  );
};

export default AvailabilityEditor;
