// Website form handler (replaces Formspree).
// Every submission emails a notification to NOTIFY_EMAIL through Brevo.
// BAS reminder / checklist signups are also saved as Brevo contacts in these lists
// (created automatically on first use if missing):
//   "BAS reminders – quarterly" | "BAS reminders – monthly" | "BAS reminders – annual"
//   "BAS checklist" (when the checklist box is ticked)
// Env vars (set in Vercel → Project → Settings → Environment Variables):
//   BREVO_API_KEY  (required)   NOTIFY_EMAIL (default hamey@digitwiseconsulting.com.au)
//   SENDER_EMAIL   (default hamey@digitwiseconsulting.com.au; must be a verified Brevo sender)

const API = 'https://api.brevo.com/v3';
const SENDER_NAME = 'Digitwise Consulting';
const MAX_FIELD = 5000;
const listCache = {};

function brevo(path, opts = {}) {
  return fetch(API + path, {
    ...opts,
    headers: {
      'api-key': (process.env.BREVO_API_KEY || '').trim(),
      'content-type': 'application/json',
      accept: 'application/json',
      ...(opts.headers || {}),
    },
  });
}

async function getOrCreateList(name) {
  if (listCache[name]) return listCache[name];
  for (let offset = 0; offset < 500; offset += 50) {
    const r = await brevo(`/contacts/lists?limit=50&offset=${offset}`);
    if (!r.ok) throw new Error('lists ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    const hit = (j.lists || []).find((l) => l.name === name);
    if (hit) return (listCache[name] = hit.id);
    if (!j.lists || j.lists.length < 50) break;
  }
  const fr = await brevo('/contacts/folders?limit=1');
  const folderId = ((await fr.json()).folders || [])[0]?.id || 1;
  const cr = await brevo('/contacts/lists', { method: 'POST', body: JSON.stringify({ name, folderId }) });
  if (!cr.ok) throw new Error('create list ' + cr.status + ' ' + (await cr.text()).slice(0, 200));
  return (listCache[name] = (await cr.json()).id);
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function clean(body) {
  const out = {};
  for (const [k, v] of Object.entries(body || {})) {
    if (k.startsWith('_') && k !== '_subject') continue;
    out[k] = String(Array.isArray(v) ? v.join(', ') : v ?? '').slice(0, MAX_FIELD);
  }
  return out;
}

function isBasSignup(d) {
  return /bas reminder page/i.test(d.source || '') || /bas-(reminder|checklist)/.test(d.tags || '');
}

export default async function handler(req, res) {
  const wantsJson = (req.headers.accept || '').includes('application/json') ||
    (req.headers['content-type'] || '').includes('application/json');
  const reply = (status, payload) => {
    if (wantsJson) return res.status(status).json(payload);
    res.statusCode = 303;
    res.setHeader('Location', status < 300 ? '/thank-you' : '/contact?error=1');
    return res.end();
  };

  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
  if (!process.env.BREVO_API_KEY) return reply(503, { ok: false, error: 'not_configured' });

  const raw = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};
  if (raw._gotcha) return reply(200, { ok: true }); // honeypot: pretend success for bots
  const d = clean(raw);
  const email = (d.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(400, { ok: false, error: 'email' });

  const notifyTo = process.env.NOTIFY_EMAIL || 'hamey@digitwiseconsulting.com.au';
  const senderEmail = process.env.SENDER_EMAIL || 'hamey@digitwiseconsulting.com.au';
  const bas = isBasSignup(d);

  try {
    // 1. BAS signups → Brevo contact + lists
    if (bas) {
      const period = ['monthly', 'annual'].includes(d.reporting_period) ? d.reporting_period : 'quarterly';
      const listIds = [await getOrCreateList(`BAS reminders – ${period}`)];
      if (d.checklist_requested === 'yes') listIds.push(await getOrCreateList('BAS checklist'));
      const attributes = {};
      if (d.name) {
        const [first, ...rest] = d.name.trim().split(/\s+/);
        attributes.FIRSTNAME = first;
        if (rest.length) attributes.LASTNAME = rest.join(' ');
      }
      const cr = await brevo('/contacts', {
        method: 'POST',
        body: JSON.stringify({ email, attributes, listIds, updateEnabled: true }),
      });
      if (!cr.ok && cr.status !== 204) throw new Error('contact ' + cr.status + ' ' + (await cr.text()).slice(0, 200));
    }

    // 2. Notification email to the Digitwise inbox (every form)
    const subject = d._subject || (bas ? `BAS signup: ${email}` : `Website enquiry: ${email}`);
    const rows = Object.entries(d)
      .filter(([k]) => k !== '_subject')
      .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top"><b>${esc(k)}</b></td><td style="padding:4px 0">${esc(v).replace(/\n/g, '<br>')}</td></tr>`)
      .join('');
    const nr = await brevo('/smtp/email', {
      method: 'POST',
      body: JSON.stringify({
        sender: { name: SENDER_NAME + ' website', email: senderEmail },
        to: [{ email: notifyTo }],
        replyTo: { email, name: d.name || email },
        subject: subject.slice(0, 200),
        htmlContent: `<p>New submission from the Digitwise website${bas ? ' (saved to Brevo contacts)' : ''}:</p><table>${rows}</table>`,
        tags: ['website-form'],
      }),
    });
    if (!nr.ok) throw new Error('notify ' + nr.status + ' ' + (await nr.text()).slice(0, 200));

    return reply(200, { ok: true });
  } catch (e) {
    console.error('form error', e.message);
    return reply(502, { ok: false, error: 'upstream' });
  }
}
