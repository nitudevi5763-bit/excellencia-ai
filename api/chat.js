const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']; // second is the backup
const TIMEOUTS = [10000, 12000]; // stays inside the browser's 25s limit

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

LEAD CAPTURE ORDER: Collect exactly these, one question per reply, in this order: 1) name, 2) phone number, 3) email (if they have none or want to skip, set email to "Not provided"), 4) class, 5) board (ICSE, CBSE or IGCSE). Do not ask for school, date or time. Start when they show interest in admission or an appointment. Skip anything already given. A phone number must be a 10-digit Indian mobile number starting with 6-9; if it is not, ask again. Never say an appointment is confirmed; say the request is noted and the team will contact them.

OUTPUT: "reply" is your message. "lead" holds only details the visitor actually typed in this chat; use "" for anything not given.`;

const str = { type: 'STRING' };
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: str,
    lead: { type: 'OBJECT', properties: { name: str, phone: str, email: str, standard: str, board: str } },
  },
  required: ['reply', 'lead'],
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-20) : [];
  while (history.length && history[0]?.role === 'model') history.shift(); // Gemini input should start with the user
  if (!history.length) return res.status(400).json({ error: 'Empty' });
  // A long number that is not a valid mobile: ask again without calling Gemini.
  const last = String(history[history.length - 1].text).replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).replace(/[\s+()-]/g, '');
  if (/^\d{6,}$/.test(last) && !/^(91|0)?[6-9]\d{9}$/.test(last)) {
    return res.status(200).json({ reply: 'यह नंबर सही नहीं लग रहा है। कृपया **10 अंकों** का मोबाइल नंबर लिखें।', lead: {} });
  }
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: history.map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text).slice(0, 1000) }] })),
    generationConfig: {
      maxOutputTokens: 700,
      thinkingConfig: { thinkingLevel: 'minimal' },
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
    },
  });
  async function callGemini(model, ms) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      signal: AbortSignal.timeout(ms),
      body,
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${await r.text()}`);
    const data = await r.json();
    return JSON.parse(data.candidates[0].content.parts.map((p) => p.text || '').join(''));
  }
  try {
    let out;
    try {
      out = await callGemini(MODELS[0], TIMEOUTS[0]);
    } catch (first) {
      console.warn(`[chat] ${MODELS[0]} failed, using backup:`, first.message);
      out = await callGemini(MODELS[1], TIMEOUTS[1]);
    }
    const lead = out.lead || {};
    // Accept Hindi digits, keep the last 10 digits, reject invalid numbers.
    const raw = String(lead.phone || '').replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).replace(/\D/g, '');
    const digits = /^(91|0)?[6-9]\d{9}$/.test(raw) ? raw.slice(-10) : '';
    lead.phone = /^[6-9]\d{9}$/.test(digits) && digits !== '9833278109' ? digits : '';
    // The model sometimes leaves fields blank, so fill them from what the visitor typed.
    const typed = history.filter((m) => m.role !== 'model').map((m) => String(m.text));
    if (!lead.phone) {
      const found = typed.map((t) => t.replace(/[\s+-]/g, '')).reverse().find((t) => /^(91|0)?[6-9]\d{9}$/.test(t));
      if (found) lead.phone = found.slice(-10);
    }
    const board = `${lead.board || ''} ${lead.standard || ''} ${typed[typed.length - 1]}`.match(/\b(igcse|icse|cbse)\b/i);
    if (board) lead.board = board[1].toUpperCase();
    // Email is asked before class, so once class is known a blank email means it was skipped.
    if (lead.standard && !lead.email) lead.email = 'Not provided';
    return res.status(200).json({ reply: out.reply, lead });
  } catch (err) {
    console.error('[chat]', err);
    return res.status(502).json({ error: 'Temporary problem' });
  }
}
