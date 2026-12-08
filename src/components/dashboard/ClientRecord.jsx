// Client record (step 3.9): one page per client for their counsellor. Test scores chart, mood
// trend, sessions with notes (existing SessionNotes), goals, a safety plan shared with the
// client, and risk alerts ("Urgent" until marked contacted). The server only returns it for
// the counsellor's own client (server/clients.js).
import { useCallback, useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import SessionNotes from './SessionNotes.jsx';
import { getClientRecord, saveClientRecord, SAFETY_PLAN_SECTIONS, MOOD_LABELS } from '../../services/clients';
import { markAlertContacted } from '../../services/firestore';

const card = { background: 'white', borderRadius: '20px', padding: '24px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', marginBottom: '20px' };
const h3 = { color: '#1f2937', fontWeight: 700, fontSize: '16px', marginBottom: '14px' };
const empty = { color: '#9ca3af', fontSize: '13px' };
const btn = (primary, disabled) => ({
  background: disabled ? '#d1d5db' : primary ? 'linear-gradient(135deg, #4a7c65, #3d6655)' : 'white',
  color: primary || disabled ? 'white' : '#3d6655', border: primary ? 'none' : '1px solid #c7d2c4',
  borderRadius: '10px', padding: '8px 16px', fontSize: '12px', fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer',
});
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// eslint-disable-next-line react/prop-types
const Section = ({ title, children, testId }) => (
  <section style={card} data-section={testId}>
    <h3 style={h3}>{title}</h3>
    {children}
  </section>
);

// eslint-disable-next-line react/prop-types
const ClientRecord = ({ patientId, doctorId }) => {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [goals, setGoals] = useState([]);
  const [newGoal, setNewGoal] = useState('');
  const [plan, setPlan] = useState({});
  const [saving, setSaving] = useState('');
  const [notice, setNotice] = useState(null);
  const [noteSession, setNoteSession] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await getClientRecord(patientId);
      setRecord(r);
      setGoals(r.goals || []);
      setPlan(r.safetyPlan || {});
      setNoteSession((s) => s || r.sessions[0] || null);
    } catch (err) {
      setError(err.code === 'NOT_YOUR_CLIENT'
        ? "This person isn't your client, so their full record isn't available. Records open for clients you have a session or chat with."
        : err.message || 'Could not load the client record.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  const save = async (what, update) => {
    setSaving(what);
    setNotice(null);
    try {
      const saved = await saveClientRecord(patientId, update);
      if (saved.goals) setGoals(saved.goals);
      setNotice({ ok: true, what, text: what === 'plan' ? 'Safety plan saved and shared with your client.' : 'Goals saved.' });
    } catch (err) {
      setNotice({ ok: false, what, text: err.message || 'Could not save.' });
    } finally {
      setSaving('');
    }
  };

  const contacted = async (alertId) => {
    try {
      await markAlertContacted(alertId, doctorId);
      setRecord((r) => ({ ...r, alerts: r.alerts.map((a) => (a.id === alertId ? { ...a, status: 'contacted', urgent: false, contactedAt: new Date().toISOString() } : a)) }));
    } catch (err) {
      console.error('Could not update alert:', err.code || err.message);
    }
  };

  if (loading) return <div style={card}><p style={empty}>Loading client record…</p></div>;
  if (error) return <div style={card} data-section="record-error"><p role="alert" style={{ color: '#b45309', fontSize: '14px' }}>{error}</p></div>;

  const testData = record.tests.map((t) => ({ date: shortDate(t.createdAt), Emotional: t.emotional, 'Daily functioning': t.functionImpact, 'Self-insight': t.selfInsight, Score: t.score }));
  const hasSubscores = record.tests.some((t) => t.emotional != null || t.functionImpact != null || t.selfInsight != null);
  const urgentCount = record.alerts.filter((a) => a.urgent).length;
  const notice4 = (what) => notice && notice.what === what && (
    <p role="status" style={{ fontSize: '12px', marginTop: '8px', color: notice.ok ? '#15803d' : '#dc2626' }}>{notice.text}</p>
  );

  return (
    <div data-testid="client-record">
      <Section title={`Alerts${urgentCount ? ` · ${urgentCount} urgent` : ''}`} testId="alerts">
        {record.alerts.length === 0 ? <p style={empty}>No risk alerts for this client.</p> : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {record.alerts.map((a) => (
              <li key={a.id} data-alert={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', background: a.urgent ? '#fef2f2' : '#f9fafb', border: `1px solid ${a.urgent ? '#fecaca' : '#f3f4f6'}`, borderRadius: '12px', padding: '12px 14px' }}>
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', marginRight: '8px', background: a.urgent ? '#dc2626' : a.status === 'contacted' ? '#dcfce7' : '#f3f4f6', color: a.urgent ? 'white' : a.status === 'contacted' ? '#15803d' : '#6b7280' }}>
                    {a.urgent ? 'Urgent' : a.status === 'contacted' ? 'Contacted' : a.status === 'resolved' ? 'Resolved' : a.status}
                  </span>
                  <span style={{ fontSize: '13px', color: '#374151' }}>{a.level === 'high' ? 'High-risk message' : 'Risk alert'}{a.count > 1 ? ` (${a.count} messages)` : ''}</span>
                  <p style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px' }}>
                    {when(a.lastAt || a.createdAt)}{a.contactedAt ? ` · contacted ${when(a.contactedAt)}` : ''}{a.riskReason ? ` · ${a.riskReason}` : ''}
                  </p>
                </div>
                {a.urgent && <button type="button" onClick={() => contacted(a.id)} style={btn(true)}>Mark contacted</button>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Test scores" testId="tests">
        {record.tests.length === 0 ? <p style={empty}>No self-assessment results yet.</p> : (
          <div style={{ width: '100%', height: 240 }} aria-label="Test scores chart">
            <ResponsiveContainer>
              <LineChart data={testData} margin={{ top: 5, right: 20, bottom: 5, left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="date" fontSize={11} />
                <YAxis fontSize={11} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {hasSubscores ? (
                  <>
                    <Line type="monotone" dataKey="Emotional" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="Daily functioning" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="Self-insight" stroke="#3d6655" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                  </>
                ) : <Line type="monotone" dataKey="Score" stroke="#3d6655" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {record.tests.length > 0 && (
          <p style={{ ...empty, marginTop: '6px' }}>
            {record.tests.length} result{record.tests.length !== 1 ? 's' : ''}; latest {shortDate(record.tests[record.tests.length - 1].createdAt)}
            {record.tests[record.tests.length - 1].alert ? ` · ${record.tests[record.tests.length - 1].alert}` : ''}. Higher emotional and functioning scores mean more difficulty.
          </p>
        )}
      </Section>

      <Section title="Mood trend" testId="moods">
        {record.moods.length === 0 ? <p style={empty}>No moods logged yet.</p> : (
          <div style={{ width: '100%', height: 200 }} aria-label="Mood trend chart">
            <ResponsiveContainer>
              <LineChart data={record.moods.map((m) => ({ date: m.date.slice(5), value: m.value, mood: m.mood }))} margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="date" fontSize={11} />
                <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickFormatter={(v) => MOOD_LABELS[v]} fontSize={11} width={60} />
                <Tooltip formatter={(v) => MOOD_LABELS[v]} />
                <Line type="monotone" dataKey="value" name="Mood" stroke="#4a7c65" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {record.moods.length > 0 && <p style={{ ...empty, marginTop: '6px' }}>{record.moods.length} day{record.moods.length !== 1 ? 's' : ''} logged; latest {record.moods[record.moods.length - 1].mood} ({record.moods[record.moods.length - 1].date}).</p>}
      </Section>

      <Section title="Sessions and notes" testId="sessions">
        {record.sessions.length === 0 ? <p style={empty}>No sessions booked yet.</p> : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              {record.sessions.map((s) => (
                <button key={s.id} type="button" data-session={s.id} aria-pressed={noteSession?.id === s.id} onClick={() => setNoteSession(s)}
                  style={{ ...btn(noteSession?.id === s.id), padding: '6px 12px' }}>
                  {s.date} {s.time} · {s.status}
                </button>
              ))}
            </div>
            {noteSession && <SessionNotes key={noteSession.id} doctorId={doctorId} patientId={patientId} sessionId={noteSession.id} sessionDate={noteSession.date} />}
          </>
        )}
      </Section>

      <Section title="Journal entries shared with you" testId="journal">
        {!record.journal?.length ? <p style={empty}>Your client hasn&apos;t shared any journal entries. Entries are private unless they choose to share one.</p> : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {record.journal.map((j) => (
              <li key={j.id} data-journal={j.id} style={{ background: '#f9fafb', borderRadius: '12px', padding: '12px 14px' }}>
                <p style={{ fontSize: '12px', fontWeight: 700, color: '#374151', marginBottom: '4px' }}>{j.date}{j.mood ? ` · ${j.mood}` : ''}</p>
                <p style={{ fontSize: '13px', color: '#4b5563', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{j.text}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Goals" testId="goals">
        {goals.length === 0 && <p style={{ ...empty, marginBottom: '10px' }}>No goals yet.</p>}
        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {goals.map((g, i) => (
            <li key={g.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', background: '#f9fafb', borderRadius: '10px', padding: '8px 12px' }}>
              <span style={{ flex: 1, fontSize: '13px', color: '#374151', textDecoration: g.status === 'achieved' ? 'line-through' : 'none' }}>{g.text}</span>
              <select aria-label={`Status of goal ${i + 1}`} value={g.status} onChange={(e) => setGoals(goals.map((x) => (x.id === g.id ? { ...x, status: e.target.value } : x)))}
                style={{ fontSize: '12px', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '4px 6px' }}>
                <option value="active">Active</option>
                <option value="achieved">Achieved</option>
                <option value="paused">Paused</option>
              </select>
              <button type="button" aria-label={`Remove goal ${i + 1}`} onClick={() => setGoals(goals.filter((x) => x.id !== g.id))} style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', fontSize: '16px' }}>×</button>
            </li>
          ))}
        </ul>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input value={newGoal} onChange={(e) => setNewGoal(e.target.value.slice(0, 300))} placeholder="Add a goal, e.g. Sleep by 11 pm on weekdays" aria-label="New goal"
            onKeyDown={(e) => { if (e.key === 'Enter' && newGoal.trim()) { e.preventDefault(); setGoals([...goals, { id: `g${Date.now().toString(36)}`, text: newGoal.trim(), status: 'active' }]); setNewGoal(''); } }}
            style={{ flex: 1, border: '1px solid #e5e7eb', borderRadius: '10px', padding: '8px 12px', fontSize: '13px' }} />
          <button type="button" disabled={!newGoal.trim()} onClick={() => { setGoals([...goals, { id: `g${Date.now().toString(36)}`, text: newGoal.trim(), status: 'active' }]); setNewGoal(''); }} style={btn(false, !newGoal.trim())}>Add</button>
          <button type="button" disabled={saving === 'goals'} onClick={() => save('goals', { goals })} style={btn(true, saving === 'goals')}>{saving === 'goals' ? 'Saving…' : 'Save goals'}</button>
        </div>
        {notice4('goals')}
      </Section>

      <Section title="Client's own safety plan" testId="client-safety-plan">
        {!record.clientSafetyPlan ? <p style={empty}>Your client hasn&apos;t shared their own safety plan with you.</p> : (
          <>
            <p style={{ ...empty, marginBottom: '10px' }}>Written by your client and shared with you{record.clientSafetyPlan.updatedAt ? `; updated ${when(record.clientSafetyPlan.updatedAt)}` : ''}. Read-only.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              {SAFETY_PLAN_SECTIONS.filter((s) => record.clientSafetyPlan[s.key]).map((s) => (
                <div key={s.key} style={{ background: '#f0fdf4', borderRadius: '10px', padding: '10px 12px' }}>
                  <p style={{ fontSize: '12px', fontWeight: 700, color: '#15803d', marginBottom: '4px' }}>{s.label}</p>
                  <p style={{ fontSize: '13px', color: '#374151', whiteSpace: 'pre-wrap' }}>{record.clientSafetyPlan[s.key]}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </Section>

      <Section title="Safety plan (shared with your client)" testId="safety-plan">
        <p style={{ ...empty, marginBottom: '12px' }}>Write this together with your client. They can see it on their dashboard.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          {SAFETY_PLAN_SECTIONS.map((s) => (
            <label key={s.key} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#374151' }}>
              {s.label}
              <textarea value={plan[s.key] || ''} onChange={(e) => setPlan({ ...plan, [s.key]: e.target.value.slice(0, 2000) })} rows={3} placeholder={s.hint} aria-label={s.label}
                style={{ border: '1px solid #e5e7eb', borderRadius: '10px', padding: '8px 10px', fontSize: '12px', fontWeight: 400, resize: 'vertical', fontFamily: 'inherit' }} />
            </label>
          ))}
        </div>
        <div style={{ marginTop: '12px' }}>
          <button type="button" disabled={saving === 'plan'} onClick={() => save('plan', { safetyPlan: plan })} style={btn(true, saving === 'plan')}>{saving === 'plan' ? 'Saving…' : 'Save safety plan'}</button>
        </div>
        {notice4('plan')}
      </Section>
    </div>
  );
};

export default ClientRecord;
