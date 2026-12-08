// PHQ-9 and GAD-7 check-ins (step 4.5), shown at the top of the Tests tab. Results are saved to
// users/{uid}/testResults and charted in the Insights tab. PHQ-9 item 9 above "Not at all"
// shows the crisis helplines, whatever the total score.
import { useState } from 'react';
import { SCREENERS, SCREENER_STEM, SCREENER_OPTIONS } from '../../config/screeners';
import { saveScreener } from '../../services/screeners';
import CrisisBanner from './CrisisBanner.jsx';

// eslint-disable-next-line react/prop-types
const Screeners = ({ userId, onOpenInsights }) => {
  const [active, setActive] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const start = (id) => {
    setActive(id);
    setAnswers(Array(SCREENERS[id].items.length).fill(null));
    setResult(null);
    setError('');
  };
  const close = () => { setActive(null); setResult(null); setError(''); };

  const s = active ? SCREENERS[active] : null;
  const remaining = answers.filter((a) => a == null).length;

  const submit = async (e) => {
    e.preventDefault();
    if (!userId || remaining) return;
    setSaving(true);
    setError('');
    try {
      setResult(await saveScreener(userId, active, answers));
    } catch (err) {
      console.error('Could not save check-in:', err.code || err.message);
      setError('Could not save your answers. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto mb-8">
      <div className="bg-white rounded-2xl shadow p-6" data-testid="screeners">
        <h2 className="text-xl font-semibold text-gray-800">Standard check-ins</h2>
        <p className="text-sm text-gray-500 mt-1">
          Short questionnaires used by counsellors and doctors everywhere. Take one every couple of weeks to see how you are doing over time.
          They are a check, not a diagnosis.
        </p>

        {!active && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {Object.values(SCREENERS).map((x) => (
              <button key={x.id} type="button" onClick={() => start(x.id)}
                className="text-left rounded-xl border border-green-200 bg-green-50 px-4 py-3 hover:bg-green-100">
                <span className="block font-semibold text-green-800">Take the {x.name}</span>
                <span className="block text-xs text-green-700 mt-0.5">{x.about} About 2 minutes.</span>
              </button>
            ))}
          </div>
        )}

        {s && !result && (
          <form onSubmit={submit} className="mt-5" data-screener={s.id}>
            <p className="text-sm font-medium text-gray-700 mb-3">{SCREENER_STEM}</p>
            <ol className="space-y-4">
              {s.items.map((item, i) => (
                <li key={item}>
                  <fieldset>
                    <legend className="text-sm text-gray-800 mb-2">{i + 1}. {item}</legend>
                    <div className="flex flex-wrap gap-2">
                      {SCREENER_OPTIONS.map((o) => (
                        <label key={o.value}
                          className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium ${answers[i] === o.value ? 'border-green-600 bg-green-600 text-white' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
                          <input type="radio" className="sr-only" name={`${s.id}-q${i}`} value={o.value}
                            checked={answers[i] === o.value}
                            onChange={() => setAnswers((a) => a.map((v, j) => (j === i ? o.value : v)))} />
                          {o.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </li>
              ))}
            </ol>
            {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
            <div className="mt-5 flex items-center gap-3">
              <button type="submit" disabled={saving || remaining > 0}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                {saving ? 'Saving...' : 'See my score'}
              </button>
              <button type="button" onClick={close} className="text-sm text-gray-500 hover:text-gray-700">Cancel</button>
              {remaining > 0 && <span className="text-xs text-gray-400">{remaining} question{remaining !== 1 ? 's' : ''} left</span>}
            </div>
          </form>
        )}

        {s && result && (
          <div className="mt-5" data-testid="screener-result">
            {result.selfHarm && (
              <div className="-mx-3 mb-3">
                <p className="mx-3 mb-1 text-sm font-medium text-red-700">
                  You said you have had thoughts of being better off dead or of hurting yourself. Please talk to someone today.
                </p>
                <CrisisBanner />
              </div>
            )}
            <p className="text-lg font-semibold text-gray-800">
              Your {s.name} score: {result.score} of {s.max} ({result.severity.toLowerCase()})
            </p>
            <p className="text-sm text-gray-600 mt-1">
              {result.score >= 10
                ? 'This is in the range where talking to a counsellor usually helps. You can book one from Available Doctors.'
                : 'Lower scores mean fewer symptoms. Take it again in a couple of weeks to see how things change.'}
              {' '}This is a check, not a diagnosis.
            </p>
            <div className="mt-4 flex gap-3">
              {onOpenInsights && (
                <button type="button" onClick={onOpenInsights} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">
                  See my progress
                </button>
              )}
              <button type="button" onClick={close} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">Done</button>
            </div>
          </div>
        )}
        <p className="mt-4 text-[11px] text-gray-400">
          PHQ-9 and GAD-7 by Drs. Spitzer, Williams, Kroenke and colleagues, with an educational grant from Pfizer Inc.
        </p>
      </div>
    </div>
  );
};

export default Screeners;
