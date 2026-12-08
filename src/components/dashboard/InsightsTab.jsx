// Wellness insights (step 4.5): one page combining mood (userProfiles/{uid}/moods), PHQ-9 / GAD-7
// scores (users/{uid}/testResults) and journal activity (userProfiles/{uid}/journal, dates only).
// Everything is read live from the patient's own data; nothing here is shared.
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  ComposedChart, LineChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer,
} from 'recharts';
import { db } from '../../config/firebase';
import { listenJournal } from '../../services/journal';
import { listenScreeners } from '../../services/screeners';
import { SCREENERS } from '../../config/screeners';
import { lastNDays, averageMood, MOOD_LABELS } from '../../utils/moods';
import { weeklyActivity, screenerPoints, latestOf, entriesInLastDays, toMillis } from '../../utils/insights';

const COLORS = { mood: '#16a34a', journal: '#86efac', 'PHQ-9': '#2d4a3e', 'GAD-7': '#d97706' };
const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const DAY = 24 * 60 * 60 * 1000;
const legendText = (v) => <span className="text-sm text-gray-700">{v}</span>;

// eslint-disable-next-line react/prop-types
const Tile = ({ label, value, sub, testId }) => (
  <div className="bg-white rounded-2xl shadow p-5" data-testid={testId}>
    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
    <p className="mt-1 text-2xl font-bold text-gray-800">{value}</p>
    {sub && <p className="mt-1 text-xs text-gray-500">{sub}</p>}
  </div>
);

// eslint-disable-next-line react/prop-types
const Card = ({ title, sub, children, testId }) => (
  <div className="bg-white rounded-2xl shadow p-6 w-full" data-testid={testId}>
    <h2 className="text-xl font-semibold text-gray-800">{title}</h2>
    {sub && <p className="text-sm text-gray-500 mt-1 mb-4">{sub}</p>}
    {children}
  </div>
);

const screenerTile = (info, type) => {
  if (!info) return { value: 'Not taken', sub: `Take the ${type} in Tests` };
  const { latest, change } = info;
  let trend = '';
  if (change != null) trend = change === 0 ? ' · same as last time' : ` · ${change < 0 ? 'down' : 'up'} ${Math.abs(change)} since last time`;
  return {
    value: `${latest.score} / ${SCREENERS[type].max}`,
    sub: `${latest.severity || ''} · ${fmtDay(toMillis(latest.timestamp))}${trend}`,
  };
};

// eslint-disable-next-line react/prop-types
const InsightsTab = ({ userId, onOpenTab }) => {
  const [moods, setMoods] = useState({});
  const [journalDates, setJournalDates] = useState([]);
  const [results, setResults] = useState([]);
  const [loaded, setLoaded] = useState({ moods: false, journal: false, screeners: false });
  const done = (k) => setLoaded((l) => (l[k] ? l : { ...l, [k]: true }));

  useEffect(() => {
    if (!userId) return undefined;
    const fail = (k) => (err) => { console.error(`Insights: ${k} unavailable:`, err.code || err.message); done(k); };
    const offs = [
      onSnapshot(collection(db, 'userProfiles', userId, 'moods'), (snap) => {
        setMoods(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().mood])));
        done('moods');
      }, fail('moods')),
      listenJournal(userId, (entries) => { setJournalDates(entries.map((e) => e.date).filter(Boolean)); done('journal'); }, fail('journal')),
      listenScreeners(userId, (rs) => { setResults(rs); done('screeners'); }, fail('screeners')),
    ];
    return () => offs.forEach((off) => off());
  }, [userId]);

  const today = new Date();
  const dayKey = today.toDateString();
  const weeks = useMemo(() => weeklyActivity(moods, journalDates, new Date(), 12), [moods, journalDates, dayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const moodPts = useMemo(() => lastNDays(moods, new Date(), 30), [moods, dayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const scorePts = useMemo(() => screenerPoints(results), [results]);
  const phq = latestOf(results, 'PHQ-9');
  const gad = latestOf(results, 'GAD-7');

  if (!loaded.moods || !loaded.journal || !loaded.screeners) {
    return <div className="text-center text-gray-500 py-8">Loading your insights...</div>;
  }

  const moodAvg = averageMood(moodPts);
  const moodDays = moodPts.filter((p) => p.value != null).length;
  const recentEntries = entriesInLastDays(journalDates, today, 30);
  const weeksWithData = weeks.filter((w) => w.moodDays || w.entries).length;
  const phqTile = screenerTile(phq, 'PHQ-9');
  const gadTile = screenerTile(gad, 'GAD-7');
  const go = (tab) => onOpenTab && (() => onOpenTab(tab));
  const link = (tab, text) => onOpenTab && (
    <button type="button" onClick={go(tab)} className="text-green-600 font-medium hover:underline">{text}</button>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6" data-testid="insights">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile testId="tile-mood" label="Mood, last 30 days"
          value={moodAvg != null ? MOOD_LABELS[Math.round(moodAvg)] : 'No moods yet'}
          sub={moodAvg != null ? `Average ${moodAvg} of 5 · ${moodDays} day${moodDays !== 1 ? 's' : ''} logged` : 'Log your mood on the Overview'} />
        <Tile testId="tile-phq" label="PHQ-9 (low mood)" value={phqTile.value} sub={phqTile.sub} />
        <Tile testId="tile-gad" label="GAD-7 (anxiety)" value={gadTile.value} sub={gadTile.sub} />
        <Tile testId="tile-journal" label="Journal, last 30 days"
          value={`${recentEntries} entr${recentEntries === 1 ? 'y' : 'ies'}`}
          sub={`${journalDates.length} in total`} />
      </div>

      <Card testId="insights-weekly" title="Mood and journalling, week by week"
        sub="Average mood each week (line) and how many journal entries you wrote (bars), last 12 weeks.">
        {weeksWithData === 0 ? (
          <div className="text-center text-gray-500 py-8">
            Nothing logged in the last 12 weeks yet.<br />
            {link('overview', 'Log today’s mood')}{onOpenTab && ' or '}{link('journal', 'write a journal entry')}
          </div>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={weeks} margin={{ top: 5, right: 8, bottom: 5, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis yAxisId="mood" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickFormatter={(v) => MOOD_LABELS[v]} width={64} fontSize={12} />
                <YAxis yAxisId="entries" orientation="right" allowDecimals={false} width={32} fontSize={12} />
                <Tooltip formatter={(v, name) => (name === 'Average mood' ? `${MOOD_LABELS[Math.round(v)]} (${v})` : v)}
                  labelFormatter={(l) => `Week from ${l}`} />
                <Legend formatter={legendText} />
                <Bar yAxisId="entries" dataKey="entries" name="Journal entries" fill={COLORS.journal} isAnimationActive={false} />
                <Line yAxisId="mood" type="linear" dataKey="mood" name="Average mood" stroke={COLORS.mood} strokeWidth={3} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card testId="insights-scores" title="PHQ-9 and GAD-7 over time"
        sub="Lower is better. 10 or more is where talking to a counsellor usually helps. These are checks, not a diagnosis.">
        {scorePts.length === 0 ? (
          <div className="text-center text-gray-500 py-8">
            No check-ins yet.<br />{link('tests', 'Take a PHQ-9 or GAD-7')}
          </div>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={scorePts} margin={{ top: 5, right: 16, bottom: 5, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="t" type="number" scale="time" domain={[(min) => min - DAY, (max) => max + DAY]} tickFormatter={fmtDay} fontSize={12} />
                <YAxis domain={[0, 27]} ticks={[0, 5, 10, 15, 20, 27]} width={32} fontSize={12} />
                <Tooltip labelFormatter={fmtDay} />
                <Legend formatter={legendText} />
                <ReferenceLine y={10} stroke="#9ca3af" strokeDasharray="4 4" />
                {['PHQ-9', 'GAD-7'].map((k) => (
                  <Line key={k} type="linear" dataKey={k} name={k} stroke={COLORS[k]} strokeWidth={3} dot={{ r: 5 }} connectNulls isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
      <p className="text-xs text-gray-400 text-center">Only you can see this page.</p>
    </div>
  );
};

export default InsightsTab;
