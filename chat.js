const EMAILJS = {
  SERVICE_ID: 'service_xmzpo7h ',
  TEMPLATE_ID: 'template_sfnrvvr ',
  PUBLIC_KEY: 'J09sX-M5eqwPj4Qik',
};
const TO_EMAIL = 'sohaildhorajiwala31@gmail.com';
const BUSINESS_NAME = 'Excellent Avon Group Tuitions';
const TIMEOUT_MS = 25000;

const $ = (id) => document.getElementById(id);
const messages = $('messages'), typing = $('typing'), form = $('form'), input = $('input'), send = $('send');
const history = [];
let lead = null, sent = false, timer = null, busy = false;

function addMessage(text, who) {
  const el = document.createElement('div');
  el.className = 'msg ' + who;
  text.split('**').forEach((part, i) => {
    const node = i % 2 ? document.createElement('strong') : document.createTextNode('');
    node.textContent = part;
    el.appendChild(node);
  });
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
}

function showSuccess() {
  const card = document.createElement('div');
  card.className = 'success';
  const title = document.createElement('b');
  title.textContent = '✅ आपकी अपॉइंटमेंट रिक्वेस्ट मिल गई!';
  const note = document.createElement('span');
  note.textContent = `धन्यवाद ${lead.name} जी। हमारी टीम जल्द ही ${lead.phone} पर संपर्क करेगी।`;
  card.append(title, note);
  messages.appendChild(card);
  messages.scrollTop = messages.scrollHeight;
}

const isComplete = (l) => l.name && l.phone && l.email && l.standard && l.board;

async function sendLead() {
  if (sent || !lead) return;
  sent = true;
  clearTimeout(timer);
  const said = history.filter((m) => m.role === 'user').map((m) => m.text).join(' | ').slice(-900);
  try {
    if (!window.emailjs || EMAILJS.PUBLIC_KEY.startsWith('PASTE_')) throw new Error('EmailJS not configured');
    await emailjs.send(EMAILJS.SERVICE_ID, EMAILJS.TEMPLATE_ID, {
      to_email: TO_EMAIL,
      visitor_name: lead.name,
      business_name: BUSINESS_NAME,
      visitor_email: lead.email || 'Not provided',
      visitor_phone: lead.phone,
      visitor_message: `Class: ${lead.standard || 'Not provided'}\nBoard: ${lead.board || 'Not provided'}\nVisitor said: ${said}`,
      captured_at: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
      source: 'Excellencia - ' + BUSINESS_NAME,
    }, { publicKey: EMAILJS.PUBLIC_KEY });
    if (isComplete(lead)) showSuccess();
  } catch (e) {
    sent = false;
    console.warn('EmailJS failed', e);
    addMessage('आपकी जानकारी भेजने में समस्या हुई। कृपया **98332 78109** पर कॉल या WhatsApp करें।', 'bot');
  }
}

// Send at once when every detail is in; otherwise wait 3 minutes (name + phone are enough).
function handleLead(l) {
  if (l && l.name && l.phone) lead = l;
  if (sent || !lead) return;
  clearTimeout(timer);
  if (isComplete(lead)) return sendLead();
  timer = setTimeout(sendLead, 180000);
}
window.addEventListener('pagehide', sendLead);

async function ask(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true; send.disabled = true; typing.hidden = false; input.value = '';
  setTimeout(() => { messages.scrollTop = messages.scrollHeight; }, 0);
  clearTimeout(timer);
  addMessage(text, 'user');
  history.push({ role: 'user', text });
  const controller = new AbortController();
  const abort = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: history.slice(-20) }),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok || !data.reply) throw new Error('Bad response');
    history.push({ role: 'model', text: data.reply });
    addMessage(data.reply, 'bot');
    handleLead(data.lead);
  } catch (e) {
    addMessage('क्षमा कीजिए, अभी उत्तर नहीं मिल पा रहा है। कृपया दोबारा प्रयास करें या **98332 78109** पर कॉल करें।', 'bot');
    handleLead();
  } finally {
    clearTimeout(abort);
    busy = false; send.disabled = false; typing.hidden = true;
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
$('quick').addEventListener('click', (e) => { if (e.target.dataset.q) ask(e.target.dataset.q); });
addMessage('नमस्कार! मैं **Excellencia**, Excellent Avon Group Tuitions की AI रिसेप्शनिस्ट हूँ। मैं आपकी किस प्रकार सहायता कर सकती हूँ?', 'bot');
