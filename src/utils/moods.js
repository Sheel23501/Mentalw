// Mood scale shared by the mood chart (4.1), wellness insights (4.5) and the client record (3.9).
// Labels are the ones MoodTracker.jsx saves to userProfiles/{uid}/moods/{YYYY-MM-DD}.

export const MOOD_SCALE = { Happy: 5, Okay: 4, Neutral: 3, Sad: 2, Angry: 1 };
export const MOOD_LABELS = { 1: 'Angry', 2: 'Sad', 3: 'Neutral', 4: 'Okay', 5: 'Happy' };
export const MOOD_EMOJI = { Happy: '😄', Okay: '🙂', Neutral: '😐', Sad: '😢', Angry: '😠' };

/** Local calendar date as YYYY-MM-DD (same format MoodTracker uses for the doc id). */
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * One point per day for the last `days` days ending today, oldest first.
 * @param {Record<string, string>} moodsByDate  { 'YYYY-MM-DD': 'Happy', ... }
 * @returns {{ date: string, label: string, mood: string|null, value: number|null }[]}
 *   value null on days without a mood, so the chart shows a gap.
 */
export const lastNDays = (moodsByDate, today = new Date(), days = 30) => {
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const date = ymd(d);
    const mood = moodsByDate[date] || null;
    out.push({ date, label: `${d.getDate()}/${d.getMonth() + 1}`, mood, value: mood ? MOOD_SCALE[mood] ?? null : null });
  }
  return out;
};

/** Average of the logged days (1 decimal), or null. */
export const averageMood = (points) => {
  const v = points.map((p) => p.value).filter((x) => typeof x === 'number');
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
