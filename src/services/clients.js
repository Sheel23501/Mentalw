// Client record API (step 3.9): the counsellor's view of one client. Institutions only.
import { apiRequest } from './booking.js';

/** Full record for the counsellor's own client. Errors: NOT_YOUR_CLIENT (403), NOT_APPROVED. */
export const getClientRecord = async (patientId) => (await apiRequest('GET', `/api/clients/${encodeURIComponent(patientId)}/record`)).record;

/** Save goals and/or the shared safety plan: { goals?: [{ id, text, status }], safetyPlan?: {...} }. */
export const saveClientRecord = async (patientId, update) => (await apiRequest('PUT', `/api/clients/${encodeURIComponent(patientId)}/record`, update)).saved;

export const SAFETY_PLAN_SECTIONS = [
  { key: 'warningSigns', label: 'Warning signs', hint: 'Thoughts, feelings or situations that show a crisis may be starting' },
  { key: 'copingStrategies', label: 'Things I can do on my own', hint: 'Activities that help take my mind off things' },
  { key: 'reasonsToLive', label: 'Reasons to keep going', hint: 'People, plans and things that matter to me' },
  { key: 'peopleToContact', label: 'People I can reach out to', hint: 'Friends or family, with phone numbers' },
  { key: 'professionalContacts', label: 'Professionals and helplines', hint: 'Counsellor, campus support, crisis lines' },
  { key: 'safeEnvironment', label: 'Making my surroundings safer', hint: 'Steps to keep away from means of harm' },
];

export const MOOD_LABELS = { 1: 'Angry', 2: 'Sad', 3: 'Neutral', 4: 'Okay', 5: 'Happy' };
