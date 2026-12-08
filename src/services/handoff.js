// Talk-to-a-human handoff (step 4.7): POST /api/handoff. The server finds the patient's counsellor
// and earliest free slot, and alerts the counsellor (or the admins when there is none).
import { apiRequest } from './booking';

/** @param {{ reason: 'button'|'crisis', chatId?: string|null }} request */
export const requestHandoff = ({ reason, chatId = null }) =>
  apiRequest('POST', '/api/handoff', { reason, ...(chatId ? { chatId } : {}) });
