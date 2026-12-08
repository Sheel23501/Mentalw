// Journal (step 4.2): write, edit, delete entries; optionally share one with your counsellor.
// Entries are private (firestore.rules: owner only); a shared entry is shown to that counsellor
// in their client record through the server.
import { useEffect, useState } from 'react';
import { FaBook, FaEdit, FaTrash, FaShareAlt, FaLock } from 'react-icons/fa';
import { listenJournal, addJournalEntry, updateJournalEntry, deleteJournalEntry, shareJournalEntry, MAX_JOURNAL_CHARS } from '../../services/journal';
import { MOOD_EMOJI } from '../../utils/moods';
import { getTodayDate } from '../../utils/helpers';

const MOODS = ['Happy', 'Okay', 'Neutral', 'Sad', 'Angry'];
const card = { background: 'white', borderRadius: '20px', padding: '24px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.05)' };
const input = { border: '1px solid #e5e7eb', borderRadius: '10px', padding: '8px 12px', fontSize: '13px', fontFamily: 'inherit' };
const btn = (kind) => ({
  primary: { background: 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none' },
  ghost: { background: 'white', color: '#3d6655', border: '1px solid #c7d2c4' },
  danger: { background: 'white', color: '#dc2626', border: '1px solid #fecaca' },
}[kind]);
const small = { borderRadius: '10px', padding: '6px 12px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' };

const emptyDraft = () => ({ text: '', date: getTodayDate(), mood: '' });

// eslint-disable-next-line react/prop-types
const JournalTab = ({ userId, counsellors = [] }) => {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(emptyDraft());
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return undefined;
    return listenJournal(userId, (e) => { setEntries(e); setLoading(false); }, (err) => {
      console.error('Journal unavailable:', err.code || err.message);
      setError('Could not load your journal.');
      setLoading(false);
    });
  }, [userId]);

  const save = async (e) => {
    e.preventDefault();
    if (!draft.text.trim()) return;
    setSaving(true);
    setError('');
    try {
      const data = { text: draft.text.trim(), date: draft.date || getTodayDate(), mood: draft.mood || null };
      if (editingId) await updateJournalEntry(userId, editingId, data);
      else await addJournalEntry(userId, data);
      setDraft(emptyDraft());
      setEditingId(null);
    } catch (err) {
      console.error('Journal save failed:', err.code || err.message);
      setError('Could not save the entry. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const edit = (entry) => {
    setEditingId(entry.id);
    setDraft({ text: entry.text, date: entry.date, mood: entry.mood || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (entry) => {
    if (!window.confirm('Delete this journal entry? This cannot be undone.')) return;
    try {
      await deleteJournalEntry(userId, entry.id);
      if (editingId === entry.id) { setEditingId(null); setDraft(emptyDraft()); }
    } catch (err) {
      console.error('Journal delete failed:', err.code || err.message);
      setError('Could not delete the entry.');
    }
  };

  const share = async (entry, doctorId) => {
    try {
      await shareJournalEntry(userId, entry.id, doctorId);
    } catch (err) {
      console.error('Journal share failed:', err.code || err.message);
      setError('Could not change sharing.');
    }
  };

  const counsellorName = (id) => counsellors.find((c) => c.id === id)?.name || 'your counsellor';

  return (
    <div style={{ maxWidth: '820px' }}>
      <form onSubmit={save} style={{ ...card, marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FaBook style={{ color: '#059669', fontSize: '14px' }} />
          </div>
          <h2 style={{ color: '#1f2937', fontWeight: 700, fontSize: '17px' }}>{editingId ? 'Edit entry' : 'New entry'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
          <input type="date" aria-label="Entry date" value={draft.date} max={getTodayDate()} onChange={(e) => setDraft({ ...draft, date: e.target.value })} style={input} />
          <select aria-label="Mood (optional)" value={draft.mood} onChange={(e) => setDraft({ ...draft, mood: e.target.value })} style={input}>
            <option value="">Mood (optional)</option>
            {MOODS.map((m) => <option key={m} value={m}>{MOOD_EMOJI[m]} {m}</option>)}
          </select>
        </div>
        <textarea aria-label="Journal entry" value={draft.text} rows={6} placeholder="What's on your mind today?"
          onChange={(e) => setDraft({ ...draft, text: e.target.value.slice(0, MAX_JOURNAL_CHARS) })}
          style={{ ...input, width: '100%', resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', gap: '10px', flexWrap: 'wrap' }}>
          <p style={{ color: '#9ca3af', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <FaLock style={{ fontSize: '10px' }} /> Private to you unless you share an entry. {draft.text.length}/{MAX_JOURNAL_CHARS}
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setDraft(emptyDraft()); }} style={{ ...small, ...btn('ghost') }}>Cancel</button>}
            <button type="submit" disabled={saving || !draft.text.trim()} style={{ ...small, ...btn('primary'), opacity: saving || !draft.text.trim() ? 0.5 : 1 }}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save entry'}
            </button>
          </div>
        </div>
        {error && <p role="alert" style={{ color: '#dc2626', fontSize: '13px', marginTop: '8px' }}>{error}</p>}
      </form>

      {loading ? <p style={{ color: '#9ca3af' }}>Loading your journal…</p> : entries.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: '#9ca3af', fontSize: '14px' }}>No entries yet. Writing a few lines a day can help you notice patterns.</div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {entries.map((e) => (
            <li key={e.id} data-entry={e.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '10px', flexWrap: 'wrap' }}>
                <p style={{ fontWeight: 700, color: '#1f2937', fontSize: '14px' }}>
                  {new Date(`${e.date}T00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  {e.mood && <span style={{ marginLeft: '8px', fontWeight: 500, color: '#6b7280' }}>{MOOD_EMOJI[e.mood]} {e.mood}</span>}
                </p>
                {e.sharedWith && (
                  <span style={{ background: '#eff6ff', color: '#1d4ed8', fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '999px' }}>
                    Shared with {counsellorName(e.sharedWith)}
                  </span>
                )}
              </div>
              <p style={{ color: '#374151', fontSize: '14px', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{e.text}</p>
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => edit(e)} style={{ ...small, ...btn('ghost') }}><FaEdit /> Edit</button>
                <button type="button" onClick={() => remove(e)} style={{ ...small, ...btn('danger') }}><FaTrash /> Delete</button>
                {e.sharedWith ? (
                  <button type="button" onClick={() => share(e, null)} style={{ ...small, ...btn('ghost') }}><FaLock /> Stop sharing</button>
                ) : counsellors.length === 0 ? (
                  <span style={{ color: '#9ca3af', fontSize: '12px', alignSelf: 'center' }}>Book a session to be able to share entries with a counsellor.</span>
                ) : counsellors.map((c) => (
                  <button key={c.id} type="button" onClick={() => share(e, c.id)} style={{ ...small, ...btn('ghost') }}>
                    <FaShareAlt /> Share with {c.name}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default JournalTab;
