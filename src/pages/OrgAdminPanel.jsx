// Institution admin view (step 5.4), for role 'org_admin'. Shows only their own organisation's
// anonymised counts, lets them invite users and manage (approve) their counsellors. No patient
// names, no chat content ever reaches this page.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaTh, FaUserCheck, FaTicketAlt, FaSignOutAlt, FaBuilding } from 'react-icons/fa';
import { useAuth } from '../contexts/AuthContext';
import { getOrgOverview, getOrgCounsellors, decideOrgCounsellor, getOrgInvites, createOrgInvite, credentialUrl } from '../services/orgAdmin';

const C = { ink: '#1f2937', sub: '#6b7280', line: '#e5e7eb', green: '#2d4a3e', greenMid: '#4a7c65', bg: '#f0f4f0' };
const card = { background: 'white', borderRadius: '16px', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', padding: '20px' };
const btn = (bg = C.greenMid) => ({ background: bg, color: 'white', border: 'none', borderRadius: '8px', padding: '8px 14px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' });
const ghost = { background: 'white', color: C.ink, border: `1px solid ${C.line}`, borderRadius: '8px', padding: '7px 12px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' };

// eslint-disable-next-line react/prop-types
const Stat = ({ label, value, hint }) => (
  <div style={card} data-testid="stat">
    <p style={{ color: C.sub, fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px' }}>{label}</p>
    <p style={{ color: C.ink, fontSize: '26px', fontWeight: 800, marginTop: '4px' }}>{value}</p>
    {hint && <p style={{ color: C.sub, fontSize: '12px', marginTop: '2px' }}>{hint}</p>}
  </div>
);

const Overview = () => {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { getOrgOverview().then(setData).catch((e) => setErr(e.message)); }, []);
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!data) return <p style={{ color: C.sub }}>Loading…</p>;
  const n = data.counts;
  return (
    <div style={{ display: 'grid', gap: '16px' }} data-testid="overview">
      <div style={card}>
        <p style={{ color: C.ink, fontWeight: 800, fontSize: '18px' }}>{data.org.name}</p>
        <p style={{ color: C.sub, fontSize: '13px', marginTop: '2px' }}>{data.org.type} · plan {data.org.plan} · {data.org.memberCount} of {data.org.seats || '∞'} seats used</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
        <Stat label="Members" value={n.members} hint={`${n.patients} students/patients`} />
        <Stat label="Counsellors" value={n.counsellors} hint={`${n.pendingCounsellors} awaiting approval`} />
        <Stat label="Sessions booked" value={n.bookings} hint={`${n.activeBookings} active`} />
        <Stat label="Open risk alerts" value={n.openAlerts} />
      </div>
      <p style={{ color: C.sub, fontSize: '12px' }}>These are anonymised counts for your organisation only. Patient names and conversations are never shown here.</p>
    </div>
  );
};

// eslint-disable-next-line react/prop-types
const CredentialLink = ({ file }) => {
  // eslint-disable-next-line react/prop-types
  const path = file.path;
  // eslint-disable-next-line react/prop-types
  const name = file.name;
  const open = async () => { try { window.open(await credentialUrl(path), '_blank', 'noopener'); } catch { /* ignore */ } };
  return <button type="button" onClick={open} style={{ ...ghost, fontSize: '12px', padding: '4px 10px' }} title={path}>📄 {name}</button>;
};

const Counsellors = () => {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const load = () => getOrgCounsellors().then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const decide = async (uid, approve) => { setBusy(uid); setErr(''); try { await decideOrgCounsellor(uid, approve); await load(); } catch (e) { setErr(e.message); } finally { setBusy(null); } };
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!rows) return <p style={{ color: C.sub }}>Loading…</p>;
  if (!rows.length) return <div style={card}><p style={{ color: C.sub }}>No counsellors in your organisation yet.</p></div>;
  return (
    <div style={{ display: 'grid', gap: '12px' }} data-testid="counsellors">
      {rows.map((c) => (
        <div key={c.uid} style={card} data-counsellor={c.uid}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <p style={{ color: C.ink, fontWeight: 700, fontSize: '15px' }}>{c.displayName || '(no name)'}
                <span style={{ marginLeft: '8px', background: c.approvalStatus === 'approved' ? '#dcfce7' : '#fef3c7', color: c.approvalStatus === 'approved' ? '#166534' : '#92400e', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>{c.approvalStatus}</span>
              </p>
              <p style={{ color: C.sub, fontSize: '12px', marginTop: '2px' }}>{c.email || c.uid}{c.ratingCount ? ` · ★ ${c.rating} (${c.ratingCount})` : ''}</p>
              <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
                {c.credentials.length ? c.credentials.map((f) => <CredentialLink key={f.path} file={f} />) : <span style={{ color: '#b45309', fontSize: '12px' }}>No credentials uploaded</span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
              {c.approvalStatus === 'approved'
                ? <button type="button" disabled={busy === c.uid} onClick={() => decide(c.uid, false)} style={{ ...ghost, color: '#b91c1c' }} data-action="revoke">{busy === c.uid ? '…' : 'Set pending'}</button>
                : <button type="button" disabled={busy === c.uid} onClick={() => decide(c.uid, true)} style={btn()} data-action="approve">{busy === c.uid ? '…' : 'Approve'}</button>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const Invites = () => {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = () => getOrgInvites().then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const create = async () => { setBusy(true); setErr(''); try { await createOrgInvite(0, 30); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div style={{ display: 'grid', gap: '12px' }} data-testid="invites">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <p style={{ color: C.sub, fontSize: '13px' }}>Share a code so people join your organisation when they sign up. People with your institution email join automatically.</p>
        <button type="button" onClick={create} disabled={busy} style={btn()} data-action="new-invite">{busy ? '…' : 'New invite code'}</button>
      </div>
      {err && <p style={{ color: '#b91c1c' }}>{err}</p>}
      {!rows ? <p style={{ color: C.sub }}>Loading…</p> : rows.length ? (
        <div style={{ ...card, padding: 0, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead><tr style={{ textAlign: 'left', color: C.sub, borderBottom: `1px solid ${C.line}` }}>
              <th style={{ padding: '10px 12px' }}>Code</th><th style={{ padding: '10px 12px' }}>Uses</th><th style={{ padding: '10px 12px' }}>Expires</th><th style={{ padding: '10px 12px' }}>Status</th>
            </tr></thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.code} style={{ borderBottom: `1px solid ${C.line}` }} data-invite={i.code}>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 700, color: C.ink }}>{i.code}</td>
                  <td style={{ padding: '10px 12px' }}>{i.uses}{i.maxUses ? ` / ${i.maxUses}` : ''}</td>
                  <td style={{ padding: '10px 12px', color: C.sub }}>{i.expiresAt ? i.expiresAt.slice(0, 10) : 'never'}</td>
                  <td style={{ padding: '10px 12px' }}>{i.active ? <span style={{ color: C.greenMid }}>active</span> : <span style={{ color: C.sub }}>off</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div style={card}><p style={{ color: C.sub }}>No invite codes yet. Create one to invite people.</p></div>}
    </div>
  );
};

const TABS = [
  { id: 'overview', label: 'Overview', icon: <FaTh />, el: <Overview /> },
  { id: 'counsellors', label: 'Counsellors', icon: <FaUserCheck />, el: <Counsellors /> },
  { id: 'invites', label: 'Invite people', icon: <FaTicketAlt />, el: <Invites /> },
];

const OrgAdminPanel = () => {
  const { currentUser, logout, org } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const onLogout = async () => { await logout(); navigate('/login'); };
  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: "'Inter', sans-serif", background: C.bg }}>
      <aside style={{ width: '240px', background: `linear-gradient(180deg, ${C.green} 0%, #24382f 100%)`, padding: '24px 16px', display: 'flex', flexDirection: 'column', position: 'fixed', top: 0, bottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '28px', padding: '0 8px' }}>
          <FaBuilding style={{ color: '#86efac', fontSize: '18px' }} />
          <div><p style={{ color: 'white', fontWeight: 800, fontSize: '15px' }}>{org?.name || 'TruCare'}</p><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px' }}>Institution admin</p></div>
        </div>
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', marginBottom: '4px', borderRadius: '10px', border: 'none', cursor: 'pointer', textAlign: 'left', fontWeight: tab === t.id ? 700 : 500, color: tab === t.id ? 'white' : 'rgba(255,255,255,0.6)', background: tab === t.id ? 'rgba(255,255,255,0.12)' : 'transparent', fontSize: '14px' }}>
            <span style={{ fontSize: '15px' }}>{t.icon}</span>{t.label}
          </button>
        ))}
        <button type="button" onClick={onLogout} style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '10px', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.7)', background: 'transparent', fontSize: '14px', fontWeight: 600 }}>
          <FaSignOutAlt /> Log out
        </button>
      </aside>
      <main style={{ marginLeft: '240px', flex: 1 }}>
        <div style={{ background: `linear-gradient(135deg, ${C.green} 0%, ${C.greenMid} 100%)`, padding: '28px 36px' }}>
          <p style={{ color: 'rgba(134,239,172,0.9)', fontSize: '12px', fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase' }}>Institution administration</p>
          <h1 style={{ color: 'white', fontWeight: 800, fontSize: '26px', marginTop: '4px' }}>{TABS.find((t) => t.id === tab)?.label}</h1>
          <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '13px', marginTop: '2px' }}>{currentUser?.email}</p>
        </div>
        <div style={{ padding: '28px 36px' }}>{TABS.find((t) => t.id === tab)?.el}</div>
      </main>
    </div>
  );
};

export default OrgAdminPanel;
