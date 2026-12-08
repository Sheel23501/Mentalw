import { useEffect, useState } from 'react';
import { getSlots } from '../../services/booking';

// Free-slot picker for booking (step 3.5). Slots come from the server (availability minus
// booked sessions). Times are shown in India time (IST), like the counsellor's calendar.

const dayLabel = (ymd) => new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/**
 * @param {{ doctorId: string, value: string|null, onChange: (start: string|null) => void, refreshKey?: number, excludeStart?: string }} props
 */
// eslint-disable-next-line react/prop-types
const SlotPicker = ({ doctorId, value, onChange, refreshKey = 0 }) => {
  const [state, setState] = useState({ loading: true, slots: [], hasAvailability: true, error: null });
  const [day, setDay] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    getSlots(doctorId)
      .then((r) => {
        if (cancelled) return;
        setState({ loading: false, slots: r.slots, hasAvailability: r.hasAvailability, error: null });
        setDay((d) => (d && r.slots.some((s) => s.date === d) ? d : r.slots[0]?.date || null));
      })
      .catch((err) => { if (!cancelled) setState({ loading: false, slots: [], hasAvailability: true, error: err.message }); });
    return () => { cancelled = true; };
  }, [doctorId, refreshKey]);

  useEffect(() => {
    if (value && !state.loading && !state.slots.some((s) => s.start === value)) onChange(null);
  }, [state, value, onChange]);

  if (state.loading) return <p className="text-sm text-gray-400 py-6 text-center">Loading free times…</p>;
  if (state.error) return <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-3">Could not load free times: {state.error}</p>;
  if (!state.hasAvailability) return <p className="text-sm text-gray-500 bg-gray-50 rounded-xl px-4 py-3">This counsellor hasn&apos;t set their working hours yet. Try messaging them, or pick another counsellor.</p>;
  if (state.slots.length === 0) return <p className="text-sm text-gray-500 bg-gray-50 rounded-xl px-4 py-3">No free times in the next two weeks. Please check back later or pick another counsellor.</p>;

  const days = [...new Set(state.slots.map((s) => s.date))];
  const times = state.slots.filter((s) => s.date === day);

  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700 mb-2">📅 Day <span className="text-gray-400 font-normal">(India time)</span></label>
      <div className="flex gap-2 overflow-x-auto pb-2 mb-3" role="tablist" aria-label="Days with free times">
        {days.map((d) => (
          <button key={d} type="button" role="tab" aria-selected={d === day} data-date={d}
            onClick={() => { setDay(d); onChange(null); }}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${d === day ? 'bg-primary-600 text-white border-primary-600' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
            {dayLabel(d)}
          </button>
        ))}
      </div>
      <label className="block text-sm font-semibold text-gray-700 mb-2">🕐 Time</label>
      <div className="grid grid-cols-4 gap-2" aria-label="Free times">
        {times.map((s) => (
          <button key={s.start} type="button" data-start={s.start} aria-pressed={value === s.start}
            onClick={() => onChange(s.start)}
            className={`px-2 py-2 rounded-xl text-sm font-semibold border transition-all ${value === s.start ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-700 border-gray-200 hover:border-primary-400'}`}>
            {s.time}
          </button>
        ))}
      </div>
    </div>
  );
};

export default SlotPicker;
