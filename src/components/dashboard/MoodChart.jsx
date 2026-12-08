// 30-day mood chart (step 4.1) from userProfiles/{uid}/moods/{date}, styled like
// AssessmentProgress.jsx. Updates live when MoodTracker saves today's mood.
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { db } from '../../config/firebase';
import { lastNDays, averageMood, MOOD_LABELS, MOOD_EMOJI } from '../../utils/moods';

// eslint-disable-next-line react/prop-types
const MoodTooltip = ({ active, payload }) => {
  // eslint-disable-next-line react/prop-types
  const p = active && payload?.[0]?.payload;
  if (!p || !p.mood) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-medium text-gray-700">{p.date}</p>
      <p className="text-gray-600">{MOOD_EMOJI[p.mood]} {p.mood}</p>
    </div>
  );
};

// eslint-disable-next-line react/prop-types
const MoodChart = ({ userId, days = 30 }) => {
  const [moods, setMoods] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return undefined;
    return onSnapshot(
      collection(db, 'userProfiles', userId, 'moods'),
      (snap) => {
        setMoods(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().mood])));
        setLoading(false);
      },
      (err) => {
        console.error('Moods unavailable:', err.code || err.message);
        setLoading(false);
      },
    );
  }, [userId]);

  const points = useMemo(() => lastNDays(moods, new Date(), days), [moods, days]);
  const logged = points.filter((p) => p.value != null).length;
  const avg = averageMood(points);

  return (
    <div className="bg-white rounded-2xl shadow p-6 w-full" data-testid="mood-chart">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold text-gray-800">Your mood, last {days} days</h2>
        {logged > 0 && (
          <p className="text-sm text-gray-500">
            {logged} day{logged !== 1 ? 's' : ''} logged · average {MOOD_LABELS[Math.round(avg)]} ({avg})
          </p>
        )}
      </div>
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading your moods...</div>
      ) : logged === 0 ? (
        <div className="text-center text-gray-500 py-8">
          No moods logged yet.<br />
          <span className="text-green-600 font-medium">Pick how you feel above to start your chart.</span>
        </div>
      ) : (
        <div className="w-full h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 5, right: 16, bottom: 5, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="label" interval={4} fontSize={12} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickFormatter={(v) => MOOD_LABELS[v]} width={64} fontSize={12} />
              <Tooltip content={<MoodTooltip />} />
              <Line type="linear" dataKey="value" name="Mood" stroke="#16a34a" strokeWidth={3} dot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export default MoodChart;
