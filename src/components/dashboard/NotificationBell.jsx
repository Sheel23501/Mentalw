// In-app notifications (step 3.6): session reminders written by the server to notifications/{id}.
// Shows unread ones for the signed-in user; the user can only mark them read (firestore.rules).
import { useEffect, useState } from 'react';
import { FaBell } from 'react-icons/fa';
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../../config/firebase';

const toMs = (v) => (v?.toMillis ? v.toMillis() : Date.parse(v) || 0);
const ago = (ms) => {
  if (!ms) return '';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

// eslint-disable-next-line react/prop-types
const NotificationBell = ({ userId }) => {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), where('read', '==', false));
    return onSnapshot(
      q,
      (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))),
      (err) => console.error('Notifications unavailable:', err.code || err.message),
    );
  }, [userId]);

  const markRead = (id) => updateDoc(doc(db, 'notifications', id), { read: true, readAt: new Date().toISOString() }).catch((e) => console.error(e));
  const markAll = async () => {
    const batch = writeBatch(db);
    items.forEach((n) => batch.update(doc(db, 'notifications', n.id), { read: true, readAt: new Date().toISOString() }));
    await batch.commit().catch((e) => console.error(e));
    setOpen(false);
  };

  const count = items.length;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        aria-expanded={open}
        style={{ position: 'absolute', top: '28px', right: '40px', width: '42px', height: '42px', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.1)', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}
      >
        <FaBell size={17} />
        {count > 0 && (
          <span style={{ position: 'absolute', top: '-4px', right: '-4px', minWidth: '20px', height: '20px', padding: '0 5px', borderRadius: '10px', background: '#ef4444', color: 'white', fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" style={{ position: 'fixed', top: '80px', right: '40px', width: '340px', maxHeight: '420px', overflowY: 'auto', background: 'white', borderRadius: '16px', boxShadow: '0 12px 40px rgba(0,0,0,0.18)', border: '1px solid #e5e7eb', zIndex: 50 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid #f3f4f6' }}>
            <span style={{ fontWeight: 700, color: '#1f2937', fontSize: '15px' }}>Notifications</span>
            {count > 0 && (
              <button type="button" onClick={markAll} style={{ background: 'none', border: 'none', color: '#3d6655', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}>
                Mark all read
              </button>
            )}
          </div>
          {count === 0 ? (
            <p style={{ padding: '24px 16px', color: '#6b7280', fontSize: '14px', textAlign: 'center' }}>No new notifications.</p>
          ) : (
            items.map((n) => (
              <div key={n.id} data-notification={n.id} style={{ padding: '12px 16px', borderBottom: '1px solid #f3f4f6', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 700, color: '#1f2937', fontSize: '14px', marginBottom: '2px' }}>{n.title}</p>
                  <p style={{ color: '#4b5563', fontSize: '13px', lineHeight: 1.4 }}>{n.body}</p>
                  <p style={{ color: '#9ca3af', fontSize: '11px', marginTop: '4px' }}>{ago(toMs(n.createdAt))}</p>
                </div>
                <button type="button" onClick={() => markRead(n.id)} aria-label={`Mark "${n.title}" read`} style={{ background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', borderRadius: '8px', fontSize: '12px', fontWeight: 600, padding: '4px 8px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  Mark read
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
};

export default NotificationBell;
