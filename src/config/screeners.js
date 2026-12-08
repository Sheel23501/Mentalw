// Standard screening questionnaires (step 4.5): PHQ-9 (depression) and GAD-7 (anxiety).
// Wording, answer scale and severity bands are the published ones. PHQ-9 and GAD-7 were developed by
// Drs. Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke and colleagues, with an educational grant
// from Pfizer Inc. No permission is required to reproduce, translate, display or distribute them.
// Results go to users/{uid}/testResults (read by the Insights tab). Screening only, not a diagnosis.

export const SCREENER_STEM = 'Over the last 2 weeks, how often have you been bothered by any of the following problems?';

export const SCREENER_OPTIONS = [
  { value: 0, label: 'Not at all' },
  { value: 1, label: 'Several days' },
  { value: 2, label: 'More than half the days' },
  { value: 3, label: 'Nearly every day' },
];

export const SCREENERS = {
  'PHQ-9': {
    id: 'PHQ-9',
    name: 'PHQ-9',
    about: 'Nine questions about low mood and depression.',
    max: 27,
    items: [
      'Little interest or pleasure in doing things',
      'Feeling down, depressed, or hopeless',
      'Trouble falling or staying asleep, or sleeping too much',
      'Feeling tired or having little energy',
      'Poor appetite or overeating',
      'Feeling bad about yourself, or that you are a failure or have let yourself or your family down',
      'Trouble concentrating on things, such as reading the newspaper or watching television',
      'Moving or speaking so slowly that other people could have noticed, or the opposite: being so fidgety or restless that you have been moving around a lot more than usual',
      'Thoughts that you would be better off dead, or of hurting yourself in some way',
    ],
    bands: [[0, 'Minimal'], [5, 'Mild'], [10, 'Moderate'], [15, 'Moderately severe'], [20, 'Severe']],
  },
  'GAD-7': {
    id: 'GAD-7',
    name: 'GAD-7',
    about: 'Seven questions about worry and anxiety.',
    max: 21,
    items: [
      'Feeling nervous, anxious, or on edge',
      'Not being able to stop or control worrying',
      'Worrying too much about different things',
      'Trouble relaxing',
      'Being so restless that it is hard to sit still',
      'Becoming easily annoyed or irritable',
      'Feeling afraid, as if something awful might happen',
    ],
    bands: [[0, 'Minimal'], [5, 'Mild'], [10, 'Moderate'], [15, 'Severe']],
  },
};

/** Severity label for a total score. */
export const severityFor = (testType, score) => {
  const bands = SCREENERS[testType]?.bands || [];
  let label = null;
  for (const [min, name] of bands) if (score >= min) label = name;
  return label;
};

/**
 * Score a completed questionnaire.
 * @param {'PHQ-9'|'GAD-7'} testType
 * @param {number[]} answers one 0–3 value per item, in order
 * @returns {{ score: number, severity: string, selfHarm: boolean }}
 *   selfHarm: PHQ-9 item 9 answered above "Not at all" (show crisis helplines whatever the total).
 */
export const scoreScreener = (testType, answers) => {
  const s = SCREENERS[testType];
  if (!s) throw new Error(`Unknown questionnaire ${testType}`);
  if (!Array.isArray(answers) || answers.length !== s.items.length
    || answers.some((a) => !Number.isInteger(a) || a < 0 || a > 3)) {
    throw new Error(`${testType} needs ${s.items.length} answers from 0 to 3`);
  }
  const score = answers.reduce((a, b) => a + b, 0);
  return { score, severity: severityFor(testType, score), selfHarm: testType === 'PHQ-9' && answers[8] > 0 };
};
