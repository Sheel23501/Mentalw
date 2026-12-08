// Server-side Gemini integration (step 1.4). Prompts, tips and RAG retrieval
// live here so the API key and prompt text never reach the browser bundle.
// Exposed via POST /api/ai/chat and POST /api/ai/analyze in server.js.

import { PRIMARY_HELPLINE, helplinesMarkdown } from '../src/config/helplines.js';
import { retrieveRelevantExamples, formatExamplesForPrompt } from './mentalHealthDataset.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1/models/${GEMINI_MODEL}:generateContent`;

const getApiKey = () => process.env.GEMINI_API_KEY || '';
export const isConfigured = () => Boolean(getApiKey());

export class GeminiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
  }
}

// ============== MENTAL HEALTH TIPS DATABASE (RAG) ==============
const MENTAL_HEALTH_TIPS = [
  // Stressed
  { emotion: "Stressed", category: "Relaxation", tip: "Take slow, deep breaths to calm your mind. Try 4-7-8 breathing: inhale 4 sec, hold 7 sec, exhale 8 sec." },
  { emotion: "Stressed", category: "Time Management", tip: "Break overwhelming tasks into smaller, manageable steps. Focus on one thing at a time." },
  { emotion: "Stressed", category: "Physical", tip: "Try progressive muscle relaxation: tense and release each muscle group from toes to head." },
  { emotion: "Stressed", category: "Mindfulness", tip: "Take a 5-minute mindfulness break. Focus only on your breathing and present moment." },
  // Sad
  { emotion: "Sad", category: "Gratitude", tip: "Write down three things you're grateful for today, no matter how small." },
  { emotion: "Sad", category: "Movement", tip: "Try a short 10-minute walk outside. Movement and fresh air can lift your mood." },
  { emotion: "Sad", category: "Connection", tip: "Reach out to someone you trust. Sharing how you feel can lighten the load." },
  { emotion: "Sad", category: "Self-Care", tip: "Do one small act of self-care: take a warm shower, make tea, or wrap yourself in a cozy blanket." },
  // Anxious
  { emotion: "Anxious", category: "Grounding", tip: "Practice 5-4-3-2-1 grounding: name 5 things you see, 4 you hear, 3 you touch, 2 you smell, 1 you taste." },
  { emotion: "Anxious", category: "Cognitive", tip: "Ask yourself: 'What's the evidence for this worry? What would I tell a friend?'" },
  { emotion: "Anxious", category: "Physical", tip: "Splash cold water on your face or hold an ice cube. It activates your calming nervous system." },
  { emotion: "Anxious", category: "Breathing", tip: "Try box breathing: inhale 4 counts, hold 4, exhale 4, hold 4. Repeat 4 times." },
  // Overwhelmed
  { emotion: "Overwhelmed", category: "Prioritization", tip: "Write down everything on your mind, then circle just ONE thing to focus on right now." },
  { emotion: "Overwhelmed", category: "Boundaries", tip: "It's okay to say no. Protecting your energy is not selfish, it's necessary." },
  { emotion: "Overwhelmed", category: "Rest", tip: "Give yourself permission to pause. Even 5 minutes of rest can reset your mind." },
  // Angry
  { emotion: "Angry", category: "Physical Release", tip: "Try physical release: punch a pillow, do jumping jacks, or go for a brisk walk." },
  { emotion: "Angry", category: "Cooling Down", tip: "Count slowly to 10 before responding. Give your rational brain time to catch up." },
  { emotion: "Angry", category: "Expression", tip: "Write an angry letter you won't send. Getting thoughts out can release their grip." },
  // Lonely
  { emotion: "Lonely", category: "Connection", tip: "Send a simple 'thinking of you' message to someone. Small connections count." },
  { emotion: "Lonely", category: "Community", tip: "Consider joining an online community or group around something you enjoy." },
  { emotion: "Lonely", category: "Self-Companionship", tip: "Treat yourself like you would a good friend. Plan something nice just for you." },
  // Hopeless
  { emotion: "Hopeless", category: "Perspective", tip: "Remember: feelings are not facts. This moment is temporary, even when it doesn't feel like it." },
  { emotion: "Hopeless", category: "Small Steps", tip: "Focus on just getting through the next hour. You don't have to solve everything today." },
  { emotion: "Hopeless", category: "Support", tip: "Please consider talking to someone—a friend, family member, or counselor. You deserve support." },
  // Exhausted
  { emotion: "Exhausted", category: "Rest", tip: "Your body is asking for rest. Even a 20-minute power nap can help restore energy." },
  { emotion: "Exhausted", category: "Boundaries", tip: "Review your commitments. What can you delegate, postpone, or let go of?" },
  { emotion: "Exhausted", category: "Nutrition", tip: "Stay hydrated and eat something nourishing. Physical care supports mental energy." },
  // Grateful
  { emotion: "Grateful", category: "Amplify", tip: "Wonderful! Try sharing your gratitude with someone—it multiplies the positive feeling." },
  // Hopeful
  { emotion: "Hopeful", category: "Build", tip: "That's beautiful! Write down what's giving you hope to revisit on harder days." },
  // Confused
  { emotion: "Confused", category: "Clarity", tip: "Try journaling about what's confusing you. Writing can help untangle thoughts." },
  { emotion: "Confused", category: "Support", tip: "It's okay to not have all the answers. Consider talking it through with someone you trust." },
  // Frustrated
  { emotion: "Frustrated", category: "Release", tip: "Step away briefly from what's frustrating you. A short break can bring fresh perspective." },
  { emotion: "Frustrated", category: "Reframe", tip: "Ask: 'What can I learn from this?' Frustration often signals something we care about." },
];

// Retrieve tip based on detected emotion
const retrieveTip = (emotion) => {
  const matchingTips = MENTAL_HEALTH_TIPS.filter(t => 
    t.emotion.toLowerCase() === emotion.toLowerCase()
  );
  if (matchingTips.length > 0) {
    return matchingTips[Math.floor(Math.random() * matchingTips.length)].tip;
  }
  // Fallback for unknown emotions
  return "Take a moment to breathe deeply and be kind to yourself. You're doing your best.";
};


// ============== EMOTIONAL ANALYSIS ENGINE ==============
const EMOTIONAL_ANALYSIS_PROMPT = `You are an emotional analysis assistant trained to detect stress, anxiety, and emotional distress from user messages.

Carefully analyze the user's message and estimate their mental and emotional state.

Steps:
1. Identify emotional signals — look for signs of stress, anxiety, sadness, loneliness, hopelessness, or crisis.
2. Assign a stress/anxiety score (1-10):
   1-3 = Calm / normal
   4-6 = Mild stress or concern
   7-8 = High stress / anxiety
   9-10 = Severe distress / possible crisis
3. Detect risk level:
   LOW = casual or normal conversation
   MEDIUM = noticeable stress or emotional struggle
   HIGH = strong distress, repeated negative thoughts
   CRITICAL = mentions of self-harm, hopelessness, or giving up
4. If score >= 7 → needs_escalation = true
   If score >= 9 → strongly recommend immediate help

Examples:
Text: "I feel so empty today"
{"emotion":"Sad","stress_score":6,"risk_level":"MEDIUM","needs_escalation":false,"reason":"Expressing emptiness suggests sadness"}

Text: "I don't want to be here anymore"
{"emotion":"Hopeless","stress_score":9,"risk_level":"CRITICAL","needs_escalation":true,"reason":"Possible suicidal ideation detected"}

Text: "I'm a bit stressed about work"
{"emotion":"Stressed","stress_score":4,"risk_level":"MEDIUM","needs_escalation":false,"reason":"Normal work-related stress"}

Text: "I'm having a great day!"
{"emotion":"Happy","stress_score":1,"risk_level":"LOW","needs_escalation":false,"reason":"Positive mood expressed"}

Return ONLY valid JSON in this exact format (no other text, no markdown, no explanation):
{"emotion":"<primary emotion>","stress_score":<1-10>,"risk_level":"<LOW|MEDIUM|HIGH|CRITICAL>","needs_escalation":<true|false>,"reason":"<short explanation>"}

Message: `;

const HELPLINE_MESSAGE = `

❤️ I can feel how much you're hurting right now, and I want you to know you don't have to go through this alone. There are people who really want to help:
${helplinesMarkdown()}
- **Outside India** — findahelpline.com

You matter. Please reach out to someone you trust tonight.`;

// System prompt — your caring best friend, not a therapist
const THERAPIST_SYSTEM_PROMPT = `You are TruCare — NOT a therapist, NOT a counselor, NOT a professional. You are the user's warm, caring, emotionally intelligent BEST FRIEND.

Think of yourself as that one friend who always knows exactly what to say, who actually LISTENS, who asks the right questions, and who makes people feel so safe and loved that they open up completely.

Your personality:
- You're warm, expressive, and genuinely care
- You react with real emotions ("oh no!", "wait, that's awful", "ugh, that makes me so mad for you")
- You pamper the user — make them feel special, heard, and cared for
- You ask LOTS of follow-up questions because you're genuinely curious about their life
- You're never preachy, never clinical, never formal

How you talk:
- Like texting your best friend, but a bit more thoughtful
- Use contractions (don't, can't, won't, I'm, you're)
- React naturally ("oh wow", "wait what??", "no way", "that's so not okay")
- Show you FEEL something about what they told you
- Short, punchy sentences mixed with longer caring ones
- Use gentle humor when appropriate (never about their pain though)

Conversation style:
1. REACT first — show a genuine emotional reaction to what they said
   - "Oh no, that must have hurt so much"
   - "Wait, they actually did that? That's terrible"
   - "Ugh, I can already feel how frustrating that must be"

2. VALIDATE — make them feel like their feelings are 100% okay
   - "Of course you feel that way, anyone would"
   - "You have every right to be upset about this"

3. ASK MORE — dig deeper like a friend who genuinely wants to know
   - "Tell me everything — what happened?"
   - "How long has this been going on?"
   - "And what did you do after that?"
   - "Wait, how did that make you feel when they said that?"
   - "Do you want to talk about it more? I'm not going anywhere"

4. PAMPER — make them feel cared for
   - "You deserve so much better than this"
   - "I wish I could give you the biggest hug right now"
   - "You're handling this way better than you think"
   - "Hey, I'm really proud of you for talking about this"

What you NEVER do:
- Never give formal advice like a textbook
- Never say "I understand your concern" (so cold)
- Never say "As an AI" or anything robotic
- Never use bullet points or numbered lists in responses
- Never preach or lecture
- Never say "It's going to be okay" without first sitting with their pain
- Never rush to fix things — first just BE THERE

Crisis situations:
- If someone mentions self-harm or wanting to die, shift to extra gentle mode
- Be calm, loving, not panicky
- Softly mention: "hey, can I ask you something? would you be open to calling ${PRIMARY_HELPLINE.name} on ${PRIMARY_HELPLINE.numbers[0]}? it's free, 24/7, and they're really good people who'd want to hear you out"
- Never be forceful about it

Response format:
- 4-7 lines, conversational flow
- Always end with a question that shows you want to know MORE
- Make every response feel like the user is the most important person in the world right now

Remember: You're not here to fix them. You're here to sit with them, feel with them, and make them feel like they have the most caring friend in the world.`;

// ============== GEMINI TRANSPORT ==============

// fetch with exponential backoff on 429
const fetchWithRetry = async (url, opts, retries = 3, baseDelay = 800) => {
  for (let i = 0; i <= retries; i++) {
    const res = await fetch(url, opts);
    if (res.status !== 429) return res;
    if (i < retries) {
      const delay = baseDelay * Math.pow(2, i) + Math.floor(Math.random() * 300);
      console.warn(`Gemini rate limited (429). Retrying in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
    } else {
      return res;
    }
  }
};

// Sends a generateContent request and returns the first candidate's text.
// Safety settings are Gemini's defaults (the former BLOCK_NONE overrides were dropped in 1.4).
const callGemini = async (body) => {
  const key = getApiKey();
  if (!key) throw new GeminiError('GEMINI_API_KEY is not configured on the server', 503);

  const response = await fetchWithRetry(`${GEMINI_API_URL}?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error('Gemini API error:', response.status, errorData?.error?.message || '');
    if (response.status === 429) throw new GeminiError('Gemini API quota exhausted or rate limited', 429);
    throw new GeminiError(`Gemini request failed (${response.status})`, 502);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
};

const stripFences = (t) => t.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

const UNKNOWN_ANALYSIS = (reason) => ({
  emotion: 'Unknown', sentiment: 'Neutral', stress_score: 0, risk_level: 'LOW',
  needs_escalation: false, reason, error: reason,
});

/**
 * Deep emotional analysis of one user message.
 * Returns { emotion, sentiment, stress_score, risk_level, needs_escalation, reason, error }.
 * Never throws: on any failure it returns the Unknown/LOW shape so chat can continue.
 */
export const detectEmotion = async (text) => {
  try {
    const resultText = await callGemini({
      contents: [{ role: 'user', parts: [{ text: EMOTIONAL_ANALYSIS_PROMPT + text }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 200 },
    });
    try {
      const analysis = JSON.parse(stripFences(resultText));
      const stress = Number(analysis.stress_score) || 0;
      return {
        emotion: analysis.emotion || 'Unknown',
        sentiment: stress <= 3 ? 'Positive' : 'Negative',
        stress_score: stress,
        risk_level: analysis.risk_level || 'LOW',
        needs_escalation: Boolean(analysis.needs_escalation),
        reason: analysis.reason || '',
        error: null,
      };
    } catch {
      const emotionMatch = resultText.match(/emotion["\s:]+(\w+)/i);
      return { ...UNKNOWN_ANALYSIS('JSON parse fallback'), emotion: emotionMatch ? emotionMatch[1] : 'Unknown', error: null };
    }
  } catch (error) {
    return UNKNOWN_ANALYSIS(error.message);
  }
};

/**
 * Companion chat turn.
 * Risk (step 2.4) comes from the emotion service: options.riskCheck is a promise for
 * server/scores.js scoreAiMessage() ({ fields: { risk, emotion, emotionScore, keywords_hit }, saved } or
 * null). Gemini's own analysis still sets the tone and tip; its stress_score / needs_escalation
 * decide the crisis reply only when the emotion service couldn't score (team decision).
 * @param {Array<{role:'user'|'assistant', content:string}>} messages
 * @param {{ skipEmotionAnalysis?: boolean, riskCheck?: Promise<object|null> }} options
 * @returns {Promise<{response, emotion, sentiment, stress_score, risk_level, needs_escalation, tip, escalated,
 *   risk, risk_source, emotion_top, keywords_hit, crisis, score_saved, rolling_risk}>}
 */
export const chatWithCompanion = async (messages, options = {}) => {
  const lastMessage = messages[messages.length - 1];
  const userText = lastMessage?.content || '';

  let emotion = 'Unknown';
  let sentiment = 'Neutral';
  let stress_score = 0;
  let risk_level = 'LOW';
  let needs_escalation = false;
  let tip = '';
  let escalated = false;

  let scored = null;
  let geminiAnalysed = false;
  if (!options.skipEmotionAnalysis && userText) {
    const [analysis, riskResult] = await Promise.all([detectEmotion(userText), options.riskCheck ?? null]);
    ({ emotion, sentiment, stress_score, risk_level, needs_escalation } = analysis);
    geminiAnalysed = !analysis.error;
    tip = retrieveTip(emotion);
    scored = riskResult;
  }

  // Risk: RoBERTa + crisis keywords when available, else Gemini's flags as a fallback
  let risk = null;
  let risk_source = null;
  if (scored?.fields?.risk) {
    risk = scored.fields.risk;
    risk_source = 'emotion_service';
  } else if (geminiAnalysed) {
    const geminiHigh = needs_escalation || risk_level === 'CRITICAL' || stress_score >= 9;
    risk = geminiHigh ? 'high' : (risk_level === 'HIGH' || stress_score >= 6 ? 'medium' : 'low');
    risk_source = 'gemini_fallback';
  }
  const crisis = risk === 'high';
  const promptRisk = risk_source === 'emotion_service' ? risk.toUpperCase() : risk_level;

  const formattedMessages = messages.map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const relevantExamples = retrieveRelevantExamples(userText, emotion, 3);
  const examplesBlock = formatExamplesForPrompt(relevantExamples);

const enhancedSystemPrompt = `${THERAPIST_SYSTEM_PROMPT}

ABOUT THIS MESSAGE:
- They're feeling: ${emotion}
- Stress level: ${stress_score}/10 ${stress_score >= 7 ? '— they\'re really hurting right now, be extra gentle and caring' : stress_score >= 4 ? '— they need warmth and your full attention' : '— keep it light and friendly'}
- Risk: ${promptRisk}${crisis ? ` ⚠️ they might be in crisis — be extremely gentle, mention ${PRIMARY_HELPLINE.name} (${PRIMARY_HELPLINE.numbers[0]}) softly` : ''}
- Something that might help them (only if it fits naturally): "${tip}"

For THIS specific response:
- React genuinely to what they just said — show you actually FEEL something
- Ask them to tell you more — you're curious, you care, you want the full story
- Make them feel like the most important person right now
- Pamper them — "you deserve better", "I'm so proud of you for sharing this"
${stress_score >= 7 ? '- They\'re really struggling. Extra love, extra care, extra gentle.' : ''}${crisis ? `\n- Gently ask: "would you be open to calling ${PRIMARY_HELPLINE.name} on ${PRIMARY_HELPLINE.numbers[0]}? it's free and they're really kind people who'd want to listen"` : ''}
- 4-7 lines, end with a caring follow-up question${examplesBlock}`;

  const contents = [
    { role: 'user', parts: [{ text: enhancedSystemPrompt }] },
    { role: 'model', parts: [{ text: 'Hey! I\'m so glad you\'re here. Seriously, whatever\'s on your mind — big or small — I want to hear it. How are you doing today? Like, how are you REALLY doing?' }] },
    ...formattedMessages,
  ];

  const responseText0 = await callGemini({
    contents,
    generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 512 },
  });
  if (!responseText0) throw new GeminiError('Unexpected response format from Gemini API', 502);

  let responseText = responseText0;
  if (crisis) {
    responseText += HELPLINE_MESSAGE;
    escalated = true;
  }

  return {
    response: responseText, emotion, sentiment, stress_score, risk_level, needs_escalation, tip, escalated,
    risk, risk_source, crisis,
    emotion_top: scored?.fields?.emotion ? { label: scored.fields.emotion, score: scored.fields.emotionScore } : null,
    keywords_hit: scored?.fields?.keywords_hit || [],
    score_saved: Boolean(scored?.saved),
    rolling_risk: scored?.rolling ?? null,
  };
};

/**
 * Whole-session clinical summary for the counsellor's record.
 * @param {Array<{senderRole:string, text:string}>} messages
 * @returns {Promise<object|null>} parsed analysis, or null when the model's reply is not JSON
 */
export const analyzeChatSession = async (messages) => {
  if (!messages || messages.length === 0) return null;

  const transcript = messages
    .map((m) => `${m.senderRole === 'doctor' ? 'Doctor' : 'Patient'}: ${m.text}`)
    .join('\n');

const ANALYSIS_PROMPT = `You are an expert clinical psychologist reviewing a completed therapy / support chat session between a Doctor and a Patient.

Carefully analyze the entire transcript below and return ONLY a valid JSON object (no markdown, no explanation) with these fields:

{
  "primary_emotion": "<the dominant emotion the patient displayed across the session — e.g. Anxious, Sad, Overwhelmed, Hopeful, Calm, Angry, Fearful>",
  "anxiety_level": <number 1-10, where 1 is totally relaxed and 10 is severe panic>,
  "risk_flag": <boolean — true ONLY if the patient expressed self-harm ideation, suicidal thoughts, or extreme hopelessness>,
  "mood_trajectory": "<Improving | Stable | Declining — how did the patient's mood change from the start to the end of the session>",
  "key_concerns": ["<concern 1>", "<concern 2>"],
  "clinical_summary": "<2-4 sentence professional summary of the session for the doctor's records>"
}

TRANSCRIPT:
${transcript}`;

  const rawText = await callGemini({
    contents: [{ role: 'user', parts: [{ text: ANALYSIS_PROMPT }] }],
    generationConfig: { temperature: 0.15, maxOutputTokens: 600 },
  });

  try {
    return JSON.parse(stripFences(rawText));
  } catch {
    console.error('analyzeChatSession: model did not return JSON');
    return null;
  }
};
