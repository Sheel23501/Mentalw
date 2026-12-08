// Talk-to-a-human handoff (step 4.7), shown over the AI chat when the patient presses
// "Talk to a person" or automatically after a high-risk message. Helplines come from
// config/helplines.js; the counsellor, earliest slot and alert come from POST /api/handoff.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiPhone, FiX } from 'react-icons/fi';
import { HELPLINES } from '../../config/helplines';
import { requestHandoff } from '../../services/handoff';
import { bookAppointment } from '../../services/booking';

const telHref = (number) => `tel:${number.replace(/[^0-9+]/g, '')}`;
const fmtSlot = (start) => new Date(start).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// eslint-disable-next-line react/prop-types
const HandoffPanel = ({ reason, chatId, onClose }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(false);
  const [booked, setBooked] = useState(null);
  const [bookError, setBookError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // one request per opening, also under StrictMode
    started.current = true;
    requestHandoff({ reason, chatId })
      .then(setData)
      .catch((err) => {
        console.error('Handoff failed:', err.message);
        setError('We could not reach the care team just now. Please call one of the helplines above.');
      });
  }, [reason, chatId]);

  const book = async () => {
    setBooking(true);
    setBookError('');
    try {
      await bookAppointment(data.counsellor.id, data.earliestSlot.start, 'Asked to talk to a person from the AI chat');
      setBooked(data.earliestSlot.start);
    } catch (err) {
      setBookError(err.message || 'Could not book that time.');
    } finally {
      setBooking(false);
    }
  };

  const c = data?.counsellor;
  return (
    <div role="dialog" aria-label="Talk to a person" data-testid="handoff" className="absolute inset-0 z-20 bg-white overflow-y-auto">
      <div className="flex items-center justify-between px-5 py-4 border-b border-green-100">
        <h3 className="text-lg font-semibold text-gray-900">Talk to a person</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600">
          <FiX className="w-5 h-5" />
        </button>
      </div>
      <div className="px-5 py-4 space-y-5">
        {reason === 'crisis' && (
          <p className="text-sm font-medium text-red-700">
            What you wrote sounds really hard. You deserve to talk to a real person about it, right now if you can.
          </p>
        )}

        <section data-section="helplines">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Right now: free, confidential helplines</h4>
          <ul className="space-y-2">
            {HELPLINES.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2">
                <div>
                  <p className="text-sm font-semibold text-red-800">{h.name}</p>
                  <p className="text-xs text-red-700">{h.hours}{h.note ? ` · ${h.note}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  {h.numbers.map((n) => (
                    <a key={n} href={telHref(n)} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100">
                      <FiPhone className="h-3 w-3" /> {n}
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section data-section="counsellor">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Your counsellor</h4>
          {!data && !error && <p className="text-sm text-gray-500">Finding your counsellor...</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {data && c && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3">
              <p className="text-sm font-semibold text-green-900">{c.name}</p>
              {booked ? (
                <p className="text-sm text-green-800 mt-1" data-testid="handoff-booked">Booked for {fmtSlot(booked)}. You will get a reminder before it.</p>
              ) : data.earliestSlot ? (
                <>
                  <p className="text-sm text-green-800 mt-1" data-testid="handoff-slot">Earliest free time: {fmtSlot(data.earliestSlot.start)}</p>
                  <button type="button" onClick={book} disabled={booking}
                    className="mt-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                    {booking ? 'Booking...' : 'Book this time'}
                  </button>
                  {bookError && <p className="text-xs text-red-600 mt-1">{bookError}</p>}
                </>
              ) : (
                <p className="text-sm text-green-800 mt-1">
                  {data.hasAvailability ? 'No free times in the next two weeks.' : 'They have not set their hours yet.'} They know you want to talk.
                </p>
              )}
            </div>
          )}
          {data && !c && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-sm text-gray-700">You do not have a counsellor yet.</p>
              <Link to="/dashboard" className="text-sm font-medium text-green-700 hover:underline">Find a counsellor</Link>
            </div>
          )}
        </section>

        {data && (
          <p className="text-sm text-gray-700" data-testid="handoff-notified">
            {data.notified === 'counsellor'
              ? `We have let ${c.name} know you would like to talk to someone.`
              : 'We have let the TruCare care team know you would like to talk to someone.'}
          </p>
        )}

        <button type="button" onClick={onClose} className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
          Back to the chat
        </button>
      </div>
    </div>
  );
};

export default HandoffPanel;
