// Indian mental-health helplines. Single source of truth for prompts, crisis
// replies and UI. Keep numbers here only; never hard-code them elsewhere.

export const HELPLINES = [
  {
    id: 'telemanas',
    name: 'Tele-MANAS',
    numbers: ['14416', '1-800-891-4416'],
    hours: '24/7',
    note: 'Free government mental-health helpline, available in many Indian languages',
  },
  {
    id: 'kiran',
    name: 'KIRAN',
    numbers: ['1800-599-0019'],
    hours: '24/7',
    note: 'Free national mental-health helpline',
  },
  {
    id: 'emergency',
    name: 'Emergency',
    numbers: ['112'],
    hours: '24/7',
    note: 'Police, ambulance and fire (all-India emergency number)',
  },
];

// The one number to suggest first in a crisis.
export const PRIMARY_HELPLINE = HELPLINES[0];

// Short one-liner for prompts and plain-text replies, e.g.
// "Tele-MANAS 14416 (24/7), KIRAN 1800-599-0019 (24/7), Emergency 112 (24/7)".
export const helplinesOneLine = () =>
  HELPLINES.map((h) => `${h.name} ${h.numbers[0]} (${h.hours})`).join(', ');

// Markdown bullet list for chat messages.
export const helplinesMarkdown = () =>
  HELPLINES.map((h) => `- **${h.name}** — ${h.numbers.join(' / ')} (${h.hours}; ${h.note})`).join('\n');
