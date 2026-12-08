// Rating and follow-up on a Completed appointment card (step 3.7): 1–5 stars and an optional
// comment, sent to the server (one review per session), then "Book next session".
import { useState } from 'react';
import { FaStar, FaCalendarAlt } from 'react-icons/fa';
import { submitReview } from '../../services/booking';

const MAX_COMMENT = 1000;

// eslint-disable-next-line react/prop-types
const SessionReview = ({ appointment, onReviewed, onBookNext }) => {
  // eslint-disable-next-line react/prop-types
  const existing = appointment.review?.rating;
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const rated = done?.rating || existing;

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return;
    setSaving(true);
    setError('');
    try {
      // eslint-disable-next-line react/prop-types
      const result = await submitReview(appointment.id, rating, comment.trim());
      setDone(result);
      setOpen(false);
      onReviewed?.(result);
    } catch (err) {
      setError(err.message || 'Could not save your rating. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const bookNext = (
    <button type="button" onClick={onBookNext}
      style={{ flex: 1, background: 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none', borderRadius: '10px', padding: '8px 0', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
      <FaCalendarAlt style={{ fontSize: '11px' }} /> Book next session
    </button>
  );

  if (rated) {
    return (
      <div style={{ marginTop: '12px' }}>
        <p style={{ color: '#6b7280', fontSize: '12px', marginBottom: '8px' }}>
          You rated this session <strong style={{ color: '#d97706' }}>{rated} ★</strong>{done ? '. Thank you!' : ''}
        </p>
        <div style={{ display: 'flex', gap: '8px' }}>{bookNext}</div>
      </div>
    );
  }

  if (!open) {
    return (
      <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
        <button type="button" onClick={() => setOpen(true)}
          style={{ flex: 1, background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a', borderRadius: '10px', padding: '8px 0', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
          <FaStar style={{ fontSize: '11px' }} /> Rate this session
        </button>
        {bookNext}
      </div>
    );
  }

  const shown = hover || rating;
  return (
    <form onSubmit={submit} style={{ marginTop: '12px', background: '#f9fafb', borderRadius: '12px', padding: '12px' }}>
      <p style={{ fontSize: '12px', fontWeight: 600, color: '#374151', marginBottom: '6px' }}>How was this session?</p>
      <div role="radiogroup" aria-label="Rating" style={{ display: 'flex', gap: '4px', marginBottom: '8px' }} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => setRating(n)} onMouseEnter={() => setHover(n)}
            style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', color: n <= shown ? '#f59e0b' : '#d1d5db', fontSize: '22px', lineHeight: 1 }}>
            <FaStar />
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, MAX_COMMENT))} rows={3}
        aria-label="Comment (optional)" placeholder="Anything you'd like to share? (optional)"
        style={{ width: '100%', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 10px', fontSize: '12px', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
      <p style={{ color: '#9ca3af', fontSize: '10px', textAlign: 'right', marginBottom: '6px' }}>{comment.length}/{MAX_COMMENT} · Your counsellor can read your comment.</p>
      {error && <p role="alert" style={{ color: '#dc2626', fontSize: '12px', marginBottom: '6px' }}>{error}</p>}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={() => setOpen(false)}
          style={{ flex: 1, background: 'white', color: '#6b7280', border: '1px solid #e5e7eb', borderRadius: '10px', padding: '8px 0', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
          Cancel
        </button>
        <button type="submit" disabled={!rating || saving}
          style={{ flex: 1, background: !rating || saving ? '#d1d5db' : 'linear-gradient(135deg, #4a7c65, #3d6655)', color: 'white', border: 'none', borderRadius: '10px', padding: '8px 0', fontSize: '12px', fontWeight: 600, cursor: !rating || saving ? 'not-allowed' : 'pointer' }}>
          {saving ? 'Saving…' : 'Submit rating'}
        </button>
      </div>
    </form>
  );
};

export default SessionReview;
