// Platform admin panel (step 5.3), for role 'admin'. Tabs: Overview (analytics), Approvals
// (pending counsellors + credentials), Users (role change, disable), Bookings, Reviews (moderation).
// All data comes from /api/admin/* (admins only). Inline styles to match the dashboards.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaTh, FaUserCheck, FaUsers, FaCalendarAlt, FaStar, FaSignOutAlt, FaShieldAlt } from 'react-icons/fa';
import { useAuth } from '../contexts/AuthContext';
import {
  getOverview, getPendingCounsellors, decideCounsellor, getUsers, changeUserRole, setUserDisabled,
  getBookings, getReviews, hideReview, credentialUrl,
} from '../services/admin';

const C = { ink: '#1f2937', sub: '#6b7280', line: '#e5e7eb', green: '#2d4a3e', greenMid: '#4a7c65', bg: '#f0f4f0' };
const card = { background: 'white', borderRadius: '16px', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', padding: '20px' };
const btn = (bg = C.greenMid) => ({ background: bg, color: 'white', border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' });
const ghost = { background: 'white', color: C.ink, border: `1px solid ${C.line}`, borderRadius: '8px', padding: '7px 12px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' };
const fmtDate = (v) => { const t = v?.toMillis?.() ?? (v?.seconds ? v.seconds * 1000 : (typeof v === 'string' || typeof v === 'number' ? Date.parse(v) : NaN)); return Number.isNaN(t) ? '—' : new Date(t).toLocaleDateString(); };

// eslint-disable-next-line react/prop-types
const Stat = ({ label, value, hint }) => (
  <div style={card} data-testid="stat">
    <p style={{ color: C.sub, fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px' }}>{label}</p>
    <p style={{ color: C.ink, fontSize: '26px', fontWeight: 800, marginTop: '4px' }}>{value}</p>
    {hint && <p style={{ color: C.sub, fontSize: '12px', marginTop: '2px' }}>{hint}</p>}
  </div>
);

// eslint-disable-next-line react/prop-types
const Bars = ({ title, data }) => {
  const rows = data;
  const max = Math.max(1, ...rows.map((d) => d.count));
  return (
    <div style={card}>
      <p style={{ color: C.ink, fontWeight: 700, fontSize: '15px', marginBottom: '12px' }}>{title}</p>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', height: '120px' }}>
        {rows.map((d) => (
          <div key={d.weekStart} style={{ flex: 1, textAlign: 'center' }} title={`Week of ${d.weekStart}: ${d.count}`}>
            <div style={{ color: C.sub, fontSize: '11px', marginBottom: '2px' }}>{d.count}</div>
            <div style={{ height: `${Math.round((d.count / max) * 90)}px`, background: `linear-gradient(180deg, ${C.greenMid}, ${C.green})`, borderRadius: '4px 4px 0 0', minHeight: d.count ? '3px' : '0' }} />
            <div style={{ color: C.sub, fontSize: '10px', marginTop: '4px' }}>{d.weekStart.slice(5)}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const Overview = () => {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { getOverview().then(setData).catch((e) => setErr(e.message)); }, []);
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!data) return <p style={{ color: C.sub }}>Loading analytics…</p>;
  const t = data.totals;
  return (
    <div style={{ display: 'grid', gap: '16px' }} data-testid="overview">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
        <Stat label="Users" value={t.users} hint={`${t.patients} patients · ${t.counsellors} counsellors`} />
        <Stat label="Pending counsellors" value={t.pendingCounsellors} hint="awaiting approval" />
        <Stat label="Organisations" value={t.organisations} />
        <Stat label="Bookings" value={t.bookings} hint={`${t.activeBookings} active`} />
        <Stat label="Reviews" value={t.reviews} />
        <Stat label="Open risk alerts" value={t.openAlerts} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
        <Bars title="New users per week" data={data.newUsersByWeek} />
        <Bars title="Bookings per week" data={data.bookingsByWeek} />
      </div>
    </div>
  );
};

const CredentialLink = ({ file }) => { // eslint-disable-line react/prop-types
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState(false);
  // eslint-disable-next-line react/prop-types
  const path = file.path;
  // eslint-disable-next-line react/prop-types
  const name = file.name;
  const open = async () => {
    try { const u = url || await credentialUrl(path); setUrl(u); window.open(u, '_blank', 'noopener'); }
    catch { setErr(true); }
  };
  return (
    <button type="button" onClick={open} style={{ ...ghost, fontSize: '12px', padding: '4px 10px' }} title={path}>
      📄 {name}{err ? ' (unavailable)' : ''}
    </button>
  );
};

const Approvals = () => {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const load = () => getPendingCounsellors().then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const decide = async (uid, approve) => {
    setBusy(uid); setErr('');
    try { await decideCounsellor(uid, approve); await load(); }
    catch (e) { setErr(e.message); } finally { setBusy(null); }
  };
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!rows) return <p style={{ color: C.sub }}>Loading…</p>;
  if (!rows.length) return <div style={card}><p style={{ color: C.sub }}>No counsellors are waiting for approval.</p></div>;
  return (
    <div style={{ display: 'grid', gap: '12px' }} data-testid="approvals">
      {rows.map((c) => (
        <div key={c.uid} style={card} data-counsellor={c.uid}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <p style={{ color: C.ink, fontWeight: 700, fontSize: '15px' }}>{c.displayName || '(no name)'}
                <span style={{ marginLeft: '8px', background: '#fef3c7', color: '#92400e', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', textTransform: 'uppercase' }}>{c.approvalStatus || 'pending'}</span>
              </p>
              <p style={{ color: C.sub, fontSize: '12px', marginTop: '2px' }}>{c.email || c.uid}{c.orgId ? ` · ${c.orgId}` : ' · independent'}{c.submittedAt ? ` · submitted ${fmtDate(c.submittedAt)}` : ''}</p>
              <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
                {c.credentials.length ? c.credentials.map((f) => <CredentialLink key={f.path} file={f} />)
                  : <span style={{ color: '#b45309', fontSize: '12px' }}>No credentials uploaded</span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
              <button type="button" disabled={busy === c.uid} onClick={() => decide(c.uid, true)} style={btn()} data-action="approve">{busy === c.uid ? '…' : 'Approve'}</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const ROLES = ['patient', 'doctor', 'admin', 'org_admin'];
const Users = () => {
  const { currentUser } = useAuth();
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const load = () => { setRows(null); getUsers({ role: role || undefined, search: search || undefined }).then(setRows).catch((e) => setErr(e.message)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [role]);
  const doRole = async (uid, newRole) => { setBusy(uid); setErr(''); try { await changeUserRole(uid, newRole); await load(); } catch (e) { setErr(e.message); } finally { setBusy(null); } };
  const doDisable = async (uid, disabled) => { setBusy(uid); setErr(''); try { await setUserDisabled(uid, disabled); await load(); } catch (e) { setErr(e.message); } finally { setBusy(null); } };
  return (
    <div style={{ display: 'grid', gap: '12px' }} data-testid="users">
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <input aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Search name or email, then Enter" style={{ ...ghost, flex: 1, minWidth: '200px', fontWeight: 400 }} />
        <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} style={ghost}>
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button type="button" onClick={load} style={btn()}>Search</button>
      </div>
      {err && <p style={{ color: '#b91c1c' }}>{err}</p>}
      {!rows ? <p style={{ color: C.sub }}>Loading…</p> : (
        <div style={{ ...card, padding: 0, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead><tr style={{ textAlign: 'left', color: C.sub, borderBottom: `1px solid ${C.line}` }}>
              <th style={{ padding: '10px 12px' }}>Name</th><th style={{ padding: '10px 12px' }}>Role</th><th style={{ padding: '10px 12px' }}>Org</th><th style={{ padding: '10px 12px' }}>Status</th><th style={{ padding: '10px 12px' }}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.uid} style={{ borderBottom: `1px solid ${C.line}` }} data-user={u.uid}>
                  <td style={{ padding: '10px 12px' }}><div style={{ fontWeight: 600, color: C.ink }}>{u.displayName || '(no name)'}</div><div style={{ color: C.sub, fontSize: '11px' }}>{u.email || u.uid}</div></td>
                  <td style={{ padding: '10px 12px' }}>
                    <select aria-label={`Role for ${u.email || u.uid}`} disabled={busy === u.uid || u.uid === currentUser?.uid} value={u.role || ''} onChange={(e) => doRole(u.uid, e.target.value)} style={{ ...ghost, padding: '4px 8px' }}>
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                      {!u.role && <option value="">none</option>}
                    </select>
                  </td>
                  <td style={{ padding: '10px 12px', color: C.sub }}>{u.orgId || '—'}</td>
                  <td style={{ padding: '10px 12px' }}>{u.disabled ? <span style={{ color: '#b91c1c', fontWeight: 600 }}>disabled</span> : <span style={{ color: C.greenMid }}>active</span>}{u.role === 'doctor' && u.approvalStatus ? <div style={{ color: C.sub, fontSize: '11px' }}>{u.approvalStatus}</div> : null}</td>
                  <td style={{ padding: '10px 12px' }}>
                    {u.uid === currentUser?.uid ? <span style={{ color: C.sub, fontSize: '12px' }}>you</span> : (
                      <button type="button" disabled={busy === u.uid} onClick={() => doDisable(u.uid, !u.disabled)} style={u.disabled ? btn() : { ...ghost, color: '#b91c1c' }} data-action={u.disabled ? 'enable' : 'disable'}>{u.disabled ? 'Enable' : 'Disable'}</button>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} style={{ padding: '16px', color: C.sub, textAlign: 'center' }}>No users found.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const Bookings = () => {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { getBookings().then(setRows).catch((e) => setErr(e.message)); }, []);
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!rows) return <p style={{ color: C.sub }}>Loading…</p>;
  return (
    <div style={{ ...card, padding: 0, overflow: 'auto' }} data-testid="bookings">
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
        <thead><tr style={{ textAlign: 'left', color: C.sub, borderBottom: `1px solid ${C.line}` }}>
          <th style={{ padding: '10px 12px' }}>Patient</th><th style={{ padding: '10px 12px' }}>Counsellor</th><th style={{ padding: '10px 12px' }}>When</th><th style={{ padding: '10px 12px' }}>Status</th>
        </tr></thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} style={{ borderBottom: `1px solid ${C.line}` }}>
              <td style={{ padding: '10px 12px' }}>{b.patientName || b.patientId || '—'}</td>
              <td style={{ padding: '10px 12px' }}>{b.doctorName || b.doctorId || '—'}</td>
              <td style={{ padding: '10px 12px' }}>{b.date ? `${b.date}${b.time ? ` ${b.time}` : ''}` : fmtDate(b.start || b.createdAt)}</td>
              <td style={{ padding: '10px 12px' }}>{b.status || '—'}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={4} style={{ padding: '16px', color: C.sub, textAlign: 'center' }}>No bookings yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
};

const Reviews = () => {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const load = () => getReviews().then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const hide = async (id) => { setBusy(id); setErr(''); try { await hideReview(id); await load(); } catch (e) { setErr(e.message); } finally { setBusy(null); } };
  if (err) return <p style={{ color: '#b91c1c' }}>{err}</p>;
  if (!rows) return <p style={{ color: C.sub }}>Loading…</p>;
  return (
    <div style={{ display: 'grid', gap: '10px' }} data-testid="reviews">
      {rows.map((r) => (
        <div key={r.id} style={{ ...card, opacity: r.hidden ? 0.55 : 1 }} data-review={r.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
            <div>
              <p style={{ color: C.ink, fontWeight: 600 }}>{'★'.repeat(r.rating || 0)}{'☆'.repeat(Math.max(0, 5 - (r.rating || 0)))} {r.hidden && <span style={{ color: '#b91c1c', fontSize: '12px' }}>(hidden)</span>}</p>
              {r.comment && <p style={{ color: C.ink, fontSize: '14px', marginTop: '4px' }}>{r.comment}</p>}
              <p style={{ color: C.sub, fontSize: '12px', marginTop: '4px' }}>counsellor {r.doctorId} · {fmtDate(r.createdAt)}</p>
            </div>
            {!r.hidden && <button type="button" disabled={busy === r.id} onClick={() => hide(r.id)} style={{ ...ghost, color: '#b91c1c', alignSelf: 'flex-start' }} data-action="hide">{busy === r.id ? '…' : 'Hide'}</button>}
          </div>
        </div>
      ))}
      {!rows.length && <div style={card}><p style={{ color: C.sub }}>No reviews yet.</p></div>}
    </div>
  );
};

const TABS = [
  { id: 'overview', label: 'Overview', icon: <FaTh />, el: <Overview /> },
  { id: 'approvals', label: 'Approvals', icon: <FaUserCheck />, el: <Approvals /> },
  { id: 'users', label: 'Users', icon: <FaUsers />, el: <Users /> },
  { id: 'bookings', label: 'Bookings', icon: <FaCalendarAlt />, el: <Bookings /> },
  { id: 'reviews', label: 'Reviews', icon: <FaStar />, el: <Reviews /> },
];

const AdminPanel = () => {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const onLogout = async () => { await logout(); navigate('/login'); };
  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: "'Inter', sans-serif", background: C.bg }}>
      <aside style={{ width: '240px', background: `linear-gradient(180deg, ${C.green} 0%, #24382f 100%)`, padding: '24px 16px', display: 'flex', flexDirection: 'column', position: 'fixed', top: 0, bottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '28px', padding: '0 8px' }}>
          <FaShieldAlt style={{ color: '#86efac', fontSize: '20px' }} />
          <div><p style={{ color: 'white', fontWeight: 800, fontSize: '16px' }}>TruCare</p><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px' }}>Admin</p></div>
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
          <p style={{ color: 'rgba(134,239,172,0.9)', fontSize: '12px', fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase' }}>Platform administration</p>
          <h1 style={{ color: 'white', fontWeight: 800, fontSize: '26px', marginTop: '4px' }}>{TABS.find((t) => t.id === tab)?.label}</h1>
          <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '13px', marginTop: '2px' }}>Signed in as {currentUser?.email}</p>
        </div>
        <div style={{ padding: '28px 36px' }}>{TABS.find((t) => t.id === tab)?.el}</div>
      </main>
    </div>
  );
};

export default AdminPanel;
