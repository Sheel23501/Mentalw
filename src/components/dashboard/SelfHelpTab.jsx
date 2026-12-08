// Self-help library (step 4.3): box breathing, 5-4-3-2-1 grounding and short articles.
// Static content from src/config/selfHelp.js; nothing is saved. Institutions only, no AI.
import { useEffect, useRef, useState } from 'react';
import { FaWind, FaHandPaper, FaBookOpen, FaPlay, FaStop, FaChevronDown, FaChevronUp } from 'react-icons/fa';
import { ARTICLES, BOX_BREATHING, GROUNDING_STEPS } from '../../config/selfHelp';
import { helplinesOneLine } from '../../config/helplines';

const card = { background: 'white', borderRadius: '20px', padding: '24px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.05)', marginBottom: '24px' };
const heading = (icon, title, sub) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
    <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>{icon}</div>
    <div>
      <h2 style={{ color: '#1f2937', fontWeight: 700, fontSize: '17px' }}>{title}</h2>
      {sub && <p style={{ color: '#6b7280', fontSize: '13px' }}>{sub}</p>}
    </div>
  </div>
);
const btn = { background: 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none', borderRadius: '10px', padding: '9px 18px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' };
const ghost = { ...btn, background: 'white', color: '#3d6655', border: '1px solid #c7d2c4' };

// Box breathing: a square that grows on "breathe in", holds, shrinks on "breathe out", holds.
const BoxBreathing = () => {
  const { seconds, phases, rounds } = BOX_BREATHING;
  const total = seconds * phases.length * rounds;
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0); // whole seconds since Start
  const timer = useRef(null);

  useEffect(() => {
    if (!running) return undefined;
    timer.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(timer.current);
  }, [running]);
  useEffect(() => { if (elapsed >= total) setRunning(false); }, [elapsed, total]);

  const start = () => { setElapsed(0); setRunning(true); };
  const step = Math.min(Math.floor(elapsed / seconds), phases.length * rounds - 1);
  const phase = step % phases.length;
  const count = seconds - (elapsed % seconds);
  const finished = !running && elapsed >= total;
  // in -> big, hold -> stay big, out -> small, hold -> stay small
  const big = running && (phase === 0 || phase === 1);
  return (
    <section style={card} data-section="breathing">
      {heading(<FaWind />, 'Box breathing', `${seconds} seconds in, hold, out, hold. ${rounds} rounds, about a minute.`)}
      <div style={{ display: 'flex', alignItems: 'center', gap: '32px', flexWrap: 'wrap' }}>
        <div style={{ width: '180px', height: '180px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            aria-hidden="true"
            style={{
              width: big ? '170px' : '90px', height: big ? '170px' : '90px',
              transition: running && (phase === 0 || phase === 2) ? `all ${seconds}s linear` : 'all 0.3s',
              borderRadius: '24px', background: 'linear-gradient(135deg, #86efac, #4a7c65)', opacity: running ? 1 : 0.6,
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 800, fontSize: '28px',
            }}
          >
            {running ? count : ''}
          </div>
        </div>
        <div>
          <p aria-live="polite" data-testid="breathing-phase" style={{ fontSize: '22px', fontWeight: 700, color: '#1f2937', minHeight: '30px' }}>
            {running ? phases[phase] : finished ? 'Well done.' : 'Ready when you are.'}
          </p>
          <p style={{ color: '#6b7280', fontSize: '13px', margin: '6px 0 14px' }}>
            {running ? `Round ${Math.floor(step / phases.length) + 1} of ${rounds}` : 'Sit comfortably. Breathe through your nose if you can.'}
          </p>
          {running
            ? <button type="button" onClick={() => setRunning(false)} style={ghost}><FaStop /> Stop</button>
            : <button type="button" onClick={start} style={btn}><FaPlay /> {finished ? 'Again' : 'Start'}</button>}
        </div>
      </div>
    </section>
  );
};

const Grounding = () => {
  const [i, setI] = useState(-1);
  const step = GROUNDING_STEPS[i];
  return (
    <section style={card} data-section="grounding">
      {heading(<FaHandPaper />, '5-4-3-2-1 grounding', 'Brings your attention back to the present when you feel overwhelmed.')}
      {i < 0 ? (
        <button type="button" onClick={() => setI(0)} style={btn}><FaPlay /> Start grounding</button>
      ) : i >= GROUNDING_STEPS.length ? (
        <div>
          <p style={{ fontSize: '16px', fontWeight: 700, color: '#1f2937' }}>You&apos;re here, right now.</p>
          <p style={{ color: '#6b7280', fontSize: '13px', margin: '6px 0 14px' }}>Take one slow breath. Notice how you feel compared with a few minutes ago.</p>
          <button type="button" onClick={() => setI(0)} style={ghost}>Start again</button>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }} aria-hidden="true">
            {GROUNDING_STEPS.map((s, k) => (
              <span key={s.sense} style={{ flex: 1, height: '6px', borderRadius: '3px', background: k <= i ? '#4a7c65' : '#e5e7eb' }} />
            ))}
          </div>
          <p data-testid="grounding-step" style={{ fontSize: '40px', fontWeight: 800, color: '#4a7c65', lineHeight: 1 }}>{step.count}</p>
          <p style={{ fontSize: '17px', fontWeight: 700, color: '#1f2937', margin: '6px 0 4px' }}>{step.prompt}</p>
          <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '14px' }}>For example: {step.example}</p>
          <div style={{ display: 'flex', gap: '8px' }}>
            {i > 0 && <button type="button" onClick={() => setI(i - 1)} style={ghost}>Back</button>}
            <button type="button" onClick={() => setI(i + 1)} style={btn}>{i === GROUNDING_STEPS.length - 1 ? 'Finish' : 'Next'}</button>
          </div>
        </div>
      )}
    </section>
  );
};

const Articles = () => {
  const [open, setOpen] = useState(null);
  return (
    <section style={card} data-section="articles">
      {heading(<FaBookOpen />, 'Short reads', `${ARTICLES.length} articles, 2–4 minutes each.`)}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {ARTICLES.map((a) => (
          <li key={a.id} data-article={a.id} style={{ border: '1px solid #f3f4f6', borderRadius: '14px', background: open === a.id ? 'white' : '#f9fafb' }}>
            <button type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}
              style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '14px 16px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <span>
                <span style={{ display: 'block', fontWeight: 700, color: '#1f2937', fontSize: '14px' }}>{a.title}</span>
                <span style={{ display: 'block', color: '#6b7280', fontSize: '12px', marginTop: '2px' }}>{a.summary} · {a.minutes} min</span>
              </span>
              {open === a.id ? <FaChevronUp style={{ color: '#9ca3af' }} /> : <FaChevronDown style={{ color: '#9ca3af' }} />}
            </button>
            {open === a.id && (
              <div style={{ padding: '0 16px 16px', color: '#374151', fontSize: '14px', lineHeight: 1.6 }}>
                {a.body.map((part, k) => (Array.isArray(part)
                  ? <ul key={k} style={{ margin: '6px 0 10px', paddingLeft: '20px', listStyle: 'disc' }}>{part.map((li) => <li key={li} style={{ marginBottom: '4px' }}>{li}</li>)}</ul>
                  : <p key={k} style={{ margin: '0 0 8px' }}>{part}</p>))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

const SelfHelpTab = () => (
  <div style={{ maxWidth: '860px' }} data-testid="self-help">
    <BoxBreathing />
    <Grounding />
    <Articles />
    <p style={{ color: '#6b7280', fontSize: '12px', lineHeight: 1.5 }}>
      These exercises and articles are general information, not treatment. If you are in danger or thinking about harming yourself, call now: {helplinesOneLine()}.
    </p>
  </div>
);

export default SelfHelpTab;
