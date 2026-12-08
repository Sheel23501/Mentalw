// Self-help library content (step 4.3). Static, no AI. General wellbeing information, not
// treatment; needs review by a clinician before launch (see NOTES.md).

export const BOX_BREATHING = {
  seconds: 4,
  phases: ['Breathe in', 'Hold', 'Breathe out', 'Hold'],
  rounds: 4,
};

export const GROUNDING_STEPS = [
  { count: 5, sense: 'see', prompt: 'Look around. Name 5 things you can see.', example: 'a window, your hands, a pen…' },
  { count: 4, sense: 'touch', prompt: 'Notice 4 things you can feel or touch.', example: 'your feet on the floor, the chair, your sleeve…' },
  { count: 3, sense: 'hear', prompt: 'Listen for 3 things you can hear.', example: 'a fan, traffic, your breathing…' },
  { count: 2, sense: 'smell', prompt: 'Find 2 things you can smell.', example: 'soap, tea, fresh air…' },
  { count: 1, sense: 'taste', prompt: 'Notice 1 thing you can taste.', example: 'toothpaste, water, nothing much: that counts too.' },
];

export const ARTICLES = [
  {
    id: 'exam-stress',
    title: 'Handling exam stress',
    minutes: 3,
    summary: 'Some stress helps you focus. Too much makes it harder to remember what you know.',
    body: [
      'Stress before exams is normal. Your body is getting ready to perform. It becomes a problem when it stops you sleeping, eating or studying.',
      'Things that help:',
      ['Study in blocks of 25–45 minutes with short breaks. Your memory works better in pieces.', 'Make a plan for today only, with 3 small, clear goals. Tick them off.', 'Keep sleep, meals and a little movement. Pulling all-nighters lowers marks, it does not raise them.', 'When a thought like "I will fail" comes, ask: what would I tell a friend who said this?'],
      'If exam worry stays with you every day for weeks, or you feel hopeless, talk to your counsellor. You do not have to wait for results day.',
    ],
  },
  {
    id: 'sleep',
    title: 'Sleeping better',
    minutes: 3,
    summary: 'Small, steady habits do more for sleep than any single trick.',
    body: [
      'Sleep affects mood, memory and how you cope with stress. Most young adults need 7–9 hours.',
      ['Go to bed and get up at about the same time every day, weekends too.', 'Put your phone away 30 minutes before bed, or at least turn the brightness down.', 'Avoid tea, coffee and energy drinks after mid-afternoon.', 'If you cannot sleep after about 20 minutes, get up, do something calm in dim light, and go back when sleepy.', 'Keep the bed for sleep, not for studying or scrolling.'],
      'If poor sleep goes on for more than a few weeks, mention it to your counsellor or a doctor.',
    ],
  },
  {
    id: 'panic',
    title: 'When anxiety suddenly spikes',
    minutes: 4,
    summary: 'A racing heart and fast breathing are frightening, but a panic attack passes and is not dangerous by itself.',
    body: [
      'In a panic attack your body’s alarm system fires when there is no real danger. You may feel your heart pounding, short of breath, dizzy, shaky, or as if something terrible is about to happen. It usually peaks within 10 minutes and then eases.',
      'What helps in the moment:',
      ['Slow your breathing: try the box breathing exercise on this page.', 'Ground yourself with 5-4-3-2-1: name what you see, feel, hear, smell and taste.', 'Remind yourself: "This is anxiety. It is uncomfortable, it will pass."', 'Stay where you are if it is safe; you do not have to run from it.'],
      'If you have chest pain, if this is the first time, or if you are not sure it is anxiety, get medical help. If panic attacks keep happening, a counsellor can help you work on them.',
    ],
  },
  {
    id: 'worry-time',
    title: 'Worry time',
    minutes: 2,
    summary: 'Give worries a fixed 15-minute slot so they take up less of the rest of your day.',
    body: [
      'Worries often show up at bad moments, like in class or at bedtime. Worry time is a simple way to put them somewhere.',
      ['Pick a 15-minute slot each day, not too close to bedtime.', 'When a worry comes up at another time, write it down in a word or two and tell yourself "later".', 'In worry time, go through the list. For each: can I do something about it? If yes, write one small next step. If not, try to let it go for today.', 'When the 15 minutes end, stop, even if there are worries left.'],
      'It feels odd at first. Most people find the worries get easier to postpone after a week or two.',
    ],
  },
  {
    id: 'small-steps',
    title: 'Low mood: start with small steps',
    minutes: 3,
    summary: 'When everything feels heavy, doing a little can lift mood more than waiting to feel like it.',
    body: [
      'Low mood makes us do less, and doing less makes mood lower. You can break that circle by acting first and letting the feeling follow.',
      ['Choose one small thing a day that used to give you some pleasure or a sense of achievement: a walk, a call to a friend, tidying one shelf.', 'Make it really small. "Walk to the gate and back" counts.', 'Notice how you feel before and after, even if the change is small.', 'Add one more thing when it feels possible.'],
      'If low mood lasts more than two weeks, or you have thoughts of not wanting to live, please talk to your counsellor or call a helpline below today.',
    ],
  },
  {
    id: 'loneliness',
    title: 'Homesickness and feeling alone',
    minutes: 2,
    summary: 'Missing home and feeling left out are very common, especially in the first months at college.',
    body: [
      'Feeling lonely does not mean something is wrong with you. Many people around you feel the same and do not show it.',
      ['Keep a regular call with family or an old friend, but not so often that it keeps you from new people.', 'Say yes to one small social thing a week: a club, a study group, a meal with classmates.', 'Small, repeated contact builds friendships: the same class, the same canteen table.', 'Be kind to yourself on hard days; settling in takes time.'],
    ],
  },
  {
    id: 'self-compassion',
    title: 'Being kinder to yourself',
    minutes: 2,
    summary: 'Harsh self-criticism rarely helps you do better. Speaking to yourself like a good friend usually does.',
    body: [
      'Notice the voice in your head after a mistake. Would you speak that way to a friend?',
      ['Name it: "This is a hard moment."', 'Remember you are not alone: "Others struggle with this too."', 'Offer yourself something kind: "I am doing my best, and I can try again tomorrow."', 'Ask what you need right now: rest, food, talking to someone, or a small next step.'],
    ],
  },
  {
    id: 'reaching-out',
    title: 'When and how to reach out',
    minutes: 3,
    summary: 'You do not have to be in crisis to talk to someone. Earlier is easier.',
    body: [
      'Talk to your counsellor, a trusted adult or a friend if you notice:',
      ['Feeling low, anxious or on edge most days for two weeks or more.', 'Changes in sleep, appetite or energy that do not settle.', 'Pulling away from friends, classes or things you used to enjoy.', 'Using alcohol or other substances to cope.'],
      'Get help straight away, by calling a helpline below or the emergency number 112, if you are thinking about harming yourself or ending your life, or if you feel unsafe.',
      'If you are not sure what to say, you can start with: "I have not been feeling like myself lately and I would like to talk."',
    ],
  },
];
