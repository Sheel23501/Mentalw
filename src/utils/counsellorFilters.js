// Doctor list search and filters for patients (step 3.4). Pure; unit tested.
import { profileSpecialisations, profileLanguages } from '../config/counsellorProfile.js';

export const EMPTY_FILTERS = { search: '', specialisation: '', language: '', gender: '', availableThisWeek: false };

const lower = (s) => String(s || '').toLowerCase();
const name = (d) => d.displayName || d.name || d.email || '';

/**
 * @param {object[]} doctors userProfiles of counsellors
 * @param {typeof EMPTY_FILTERS} filters
 * @param {Record<string, number>|null} freeCounts free slots in the next 7 days per doctor id
 *   (from the server); null = unknown, then "available this week" matches nobody
 */
export const filterCounsellors = (doctors, filters, freeCounts = null) => {
  const f = { ...EMPTY_FILTERS, ...filters };
  const q = lower(f.search).trim();
  return doctors.filter((d) => {
    const specs = profileSpecialisations(d).map(lower);
    if (q && !lower(name(d)).includes(q) && !specs.some((s) => s.includes(q))) return false;
    if (f.specialisation && !specs.includes(lower(f.specialisation))) return false;
    if (f.language && !profileLanguages(d).map(lower).includes(lower(f.language))) return false;
    if (f.gender && lower(d.gender) !== lower(f.gender)) return false;
    if (f.availableThisWeek && !((freeCounts?.[d.id] ?? 0) > 0)) return false;
    return true;
  });
};

/** Filter options: the standard list plus anything counsellors added themselves, sorted. */
export const optionsFrom = (standard, doctors, pick) => {
  const seen = new Map(standard.map((o) => [lower(o), o]));
  doctors.forEach((d) => pick(d).forEach((v) => { if (v && !seen.has(lower(v))) seen.set(lower(v), v); }));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

export const activeFilterCount = (filters) =>
  ['specialisation', 'language', 'gender'].filter((k) => filters[k]).length + (filters.availableThisWeek ? 1 : 0);
