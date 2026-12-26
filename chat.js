const EMAILJS = {
  SERVICE_ID: 'PASTE_SERVICE_ID',
  TEMPLATE_ID: 'PASTE_TEMPLATE_ID',
  PUBLIC_KEY: 'PASTE_PUBLIC_KEY',
};
const TO_EMAIL = 'sohaildhorajiwala31@gmail.com';
const BUSINESS_NAME = 'Excellent Avon Group Tuitions';
const AURENN_SYNC_CONFIG = { ENABLED: true, ENDPOINT: '/api/lead-sync' };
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

function syncLeadToAurenn(l, text) {
  if (!AURENN_SYNC_CONFIG.ENABLED) return;
  fetch(AURENN_SYNC_CONFIG.ENDPOINT, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: l.name, phone: l.phone, service: l.standard || undefined, message: text }),
  }).then((r) => { if (!r.ok) console.warn('[Aurenn] sync status', r.status); })
    .catch((e) => console.warn('[Aurenn] sync failed', e));
}

function sendLead() {
  if (sent || !lead) return;
  sent = true;
  clearTimeout(timer);
  const said = history.filter((m) => m.role === 'user').map((m) => m.text).join(' | ').slice(-900);
  const summary = `School: ${lead.school || 'Not provided'}\nStandard/Board: ${lead.standard || 'Not provided'}\nPreferred time (Principal): ${lead.time || 'Not provided'}\nVisitor said: ${said}`;
  syncLeadToAurenn(lead, summary);
  if (!window.emailjs || EMAILJS.PUBLIC_KEY.startsWith('PASTE_')) return console.warn('EmailJS not configured');
  emailjs.send(EMAILJS.SERVICE_ID, EMAILJS.TEMPLATE_ID, {
    to_email: TO_EMAIL,
    visitor_name: lead.name,
    business_name: BUSINESS_NAME,
    visitor_email: 'Not provided',
    visitor_phone: lead.phone,
    visitor_message: summary,
    captured_at: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    source: 'Excellencia - ' + BUSINESS_NAME,
  }, { publicKey: EMAILJS.PUBLIC_KEY }).catch((e) => console.warn('EmailJS failed', e));
}

// Send at once when every detail is in; otherwise wait 3 minutes (name + phone are enough).
function handleLead(l) {
  if (l && l.name && l.phone) lead = l;
  if (sent || !lead) return;
  clearTimeout(timer);
  if (lead.school && lead.standard && lead.time) sendLead();
  else timer = setTimeout(sendLead, 180000);
}
window.addEventListener('pagehide', sendLead);

async function ask(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true; send.disabled = true; typing.hidden = false; input.value = '';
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
