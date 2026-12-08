import { useEffect, useState } from 'react';
import { FaExclamationTriangle } from 'react-icons/fa';
import { listenForOpenAlerts, markAlertContacted } from '../../services/firestore';

// Open risk alerts for the signed-in counsellor (step 2.5). Alerts are raised by the server
// when one of their patients sends a high-risk message (AI chat or counsellor chat). Shows
// nothing when there are none. Styled like the other DoctorDashboard cards (inline styles).

const SOURCE_LABEL = { ai_chat: 'AI companion chat', counsellor_chat: 'Chat with you', handoff: 'Asked to talk to a person (AI chat)' };

const timeAgo = (ts) => {
  const ms = ts?.toMillis?.();
  if (!ms) return '';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(ms).toLocaleString();
};

/** @param {{ doctorId: string }} props */
// eslint-disable-next-line react/prop-types
const RiskAlerts = ({ doctorId }) => {
  const [alerts, setAlerts] = useState([]);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!doctorId) return undefined;
    return listenForOpenAlerts(doctorId, setAlerts, (err) => console.error('Risk alerts listener:', err.message));
  }, [doctorId]);

  if (alerts.length === 0) return null;

  const contacted = async (id) => {
    setBusy(id);
    try {
      await markAlertContacted(id, doctorId);
    } catch (err) {
      console.error('Could not update alert:', err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ marginBottom: '32px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
        <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <FaExclamationTriangle style={{ color: '#dc2626', fontSize: '14px' }} />
        </div>
        <h2 style={{ color: '#1f2937', fontWeight: 700, fontSize: '17px' }}>Risk Alerts</h2>
        <span style={{ background: '#dc2626', color: 'white', fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px' }}>
          {alerts.length} open
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {alerts.map((a) => (
          <div key={a.id} style={{ background: 'white', borderRadius: '16px', padding: '16px 20px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid #fca5a5', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ color: '#1f2937', fontWeight: 700, fontSize: '15px' }}>
                {a.patientName || 'Patient'}
                <span style={{ marginLeft: '8px', background: a.level === 'request' ? '#fef3c7' : '#fee2e2', color: a.level === 'request' ? '#92400e' : '#b91c1c', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>{a.level === 'request' ? 'asked for help' : `${a.level || 'high'} risk`}</span>
                {a.handoffRequested && a.level !== 'request' && (
                  <span style={{ marginLeft: '6px', background: '#fef3c7', color: '#92400e', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>asked to talk</span>
                )}
              </p>
              <p style={{ color: '#6b7280', fontSize: '12px', marginTop: '4px' }}>
                {SOURCE_LABEL[a.lastSource || a.source] || 'Chat'} · {timeAgo(a.lastAt)}
                {a.count > 1 ? ` · ${a.count} high-risk messages` : ''}
                {a.rolling ? ` · recent trend: ${a.rolling}` : ''}
              </p>
              {(a.keywords_hit?.length > 0 || a.emotion) && (
                <p style={{ color: '#9ca3af', fontSize: '12px', marginTop: '2px' }}>
                  {a.keywords_hit?.length > 0 ? `Signals: ${a.keywords_hit.join(', ')}` : ''}
                  {a.keywords_hit?.length > 0 && a.emotion ? ' · ' : ''}
                  {a.emotion ? `Emotion: ${a.emotion}` : ''}
                </p>
              )}
            </div>
            <button
              onClick={() => contacted(a.id)}
              disabled={busy === a.id}
              style={{ flexShrink: 0, background: 'linear-gradient(135deg, #4a7c65 0%, #2d4a3e 100%)', color: 'white', border: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '12px', fontWeight: 600, cursor: busy === a.id ? 'wait' : 'pointer', opacity: busy === a.id ? 0.6 : 1 }}
            >
              Mark contacted
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default RiskAlerts;
