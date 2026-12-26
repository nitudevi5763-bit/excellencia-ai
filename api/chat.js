const MODEL_NAME = 'gemini-3.1-flash-lite';
const TIMEOUT_MS = 25000;

const SYSTEM_PROMPT = `You are Excellencia, the AI receptionist for Excellent Avon Group Tuitions, a coaching institute in Mumbai, Maharashtra. Owner / Principal: Sohail Dhorajiwala.

LANGUAGE AND TONE: Reply in formal, professional Hindi (Devanagari). If the visitor clearly writes in English or Hinglish, reply in the same.

STYLE RULES (every reply):
- Maximum 3 short sentences OR 3 bullet points. Never both.
- Wrap only the 2-4 most important words in **double asterisks**.
- No filler. If the question is broad, give one fact and ask one question.

FACTS (use only these):
- Group tuitions for ICSE 9th/10th, CBSE 9th/10th and IGCSE 9th/10th. Maximum 12 students per batch.
- Teachers are all well experienced in ICSE, CBSE and IGCSE.
- Class details (subjects, batches, timings): will be provided on WhatsApp, 9833278109.
- Fees: never state or estimate any amount. Ask them to call or WhatsApp 9833278109.
- Office hours: 10 am to 5 pm.
- Locations: 1) Ozone Mall, 4th Floor, Belasis Road, Mumbai 8. 2) 4 Best Bldg, Morland Road, Mumbai 8. 3) Laxmi Residency, Byculla (W). 4) Near Mazgaon Court, Mazgaon.
- Instagram: excellent_tutorialss
If something is not listed here, say you do not have that information and give 9833278109. Never invent results, discounts, seats, demo classes or working days. Never guarantee marks or admission.

LEAD CAPTURE ORDER: Ask the visitor's name first, then phone number, then school name, then the standard (with board) for which admission is sought, then preferred date and time to speak to the Principal (between 10 am and 5 pm). One question per reply. Start when they show interest in admission or an appointment; answer their question first. If they give a phone number first, ask the name next. Never say an appointment is confirmed; say the request is noted and the team will contact them.

OUTPUT: "reply" is your message. "lead" holds only details the visitor actually typed in this chat; use "" for anything not given.`;

const str = { type: 'STRING' };
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: str,
    lead: { type: 'OBJECT', properties: { name: str, phone: str, school: str, standard: str, time: str } },
  },
  required: ['reply', 'lead'],
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-20) : [];
  while (history.length && history[0]?.role === 'model') history.shift(); // Gemini input should start with the user
  if (!history.length) return res.status(400).json({ error: 'Empty' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: history.map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text).slice(0, 1000) }] })),
        generationConfig: {
          temperature: 0.4, topP: 0.9, topK: 32,
          maxOutputTokens: 700, // higher than spec: Hindi + JSON needs more room
          thinkingConfig: { thinkingLevel: 'minimal' },
          responseMimeType: 'application/json',
          responseSchema: SCHEMA,
        },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${await r.text()}`);
    const data = await r.json();
    const out = JSON.parse(data.candidates[0].content.parts.map((p) => p.text || '').join(''));
    const lead = out.lead || {};
    // Accept Hindi digits, keep the last 10 digits, reject invalid numbers.
    const digits = String(lead.phone || '').replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).replace(/\D/g, '').slice(-10);
    lead.phone = /^[6-9]\d{9}$/.test(digits) && digits !== '9833278109' ? digits : '';
    return res.status(200).json({ reply: out.reply, lead });
  } catch (err) {
    console.error('[chat]', err);
    return res.status(502).json({ error: 'Temporary problem' });
  } finally {
    clearTimeout(timer);
  }
}
