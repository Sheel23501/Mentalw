// Structured counsellor profile (step 3.2): options for the profile editor and the patient
// filters (3.4). Values are stored as written here; custom specialisations are allowed.

export const SPECIALISATIONS = [
  'Anxiety', 'Depression', 'Stress management', 'Academic stress', 'Relationships',
  'Family issues', 'Grief and loss', 'Trauma and PTSD', 'Self-esteem', 'Sleep problems',
  'Anger management', 'Addiction', 'OCD', 'Eating concerns', 'Career counselling',
  'Child and adolescent', 'LGBTQ+ affirmative',
];

export const LANGUAGES = [
  'English', 'Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam',
  'Gujarati', 'Punjabi', 'Urdu', 'Odia', 'Assamese',
];

export const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say'];

export const SESSION_LENGTHS = [30, 45, 50, 60, 90]; // minutes
export const DEFAULT_SESSION_LENGTH = 50;

const MAX_ITEMS = 20;
const MAX_ITEM_CHARS = 60;
export const MAX_BIO_CHARS = 2000;

/** Trimmed, de-duplicated (case-insensitive), length-limited list of strings. */
export const cleanList = (values) => {
  const seen = new Set();
  const out = [];
  for (const v of Array.isArray(values) ? values : []) {
    const item = String(v ?? '').trim().slice(0, MAX_ITEM_CHARS);
    if (item && !seen.has(item.toLowerCase())) {
      seen.add(item.toLowerCase());
      out.push(item);
    }
  }
  return out.slice(0, MAX_ITEMS);
};

/**
 * Specialisations of a counsellor profile. Profiles saved before step 3.2 only have the
 * free-text `specialization` string ("Clinical Psychology, CBT"), which is split on commas.
 */
export const profileSpecialisations = (profile) =>
  Array.isArray(profile?.specialisations)
    ? profile.specialisations
    : cleanList(String(profile?.specialization || '').split(/[,;/]/));

export const profileLanguages = (profile) => (Array.isArray(profile?.languages) ? profile.languages : []);

/** Bio, falling back to the pre-3.2 `about` field. */
export const profileBio = (profile) => profile?.bio ?? profile?.about ?? '';
