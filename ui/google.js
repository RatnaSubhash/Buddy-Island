// Google Calendar and Gmail through a sign-in that belongs to you. Off until you connect it.
let googleOn = false, boxes = [], mailbox = '', gAdd = false, gmail = [], gSeen = new Map(), gBusy = false, gNote = '', gid = '', gsec = '', gAt = 0, gAsking = false;
const gPages = { project: 'https://console.cloud.google.com/auth/overview/personal', cal: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com', mail: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com', client: 'https://console.cloud.google.com/auth/clients' };
const gStep = (n, a, b, ...btns) => `<div class="opt"><b class="stepno">${n}</b><div class="g"><strong>${a}</strong><span>${b}</span></div>${btns.map(([t, k]) => `<button class="b" data-x="gpage" data-i="${k}">${t}</button>`).join('')}</div>`;
const gKey = () => (boxes.length ? '<p class="sub" style="margin:14px 0">Google\u2019s free personal key only works for the account that made it, so the second account needs its own. When Google opens, first switch to that account with the round picture at the top right.</p>'
  : '<p class="sub" style="margin-bottom:14px">Your events and mail, in Buddy. Free. Google asks you to make your own key once, about five minutes, so that nobody else stands in between. Buddy can only look, never change or send anything.</p>')
  + gStep(1, 'Start a personal project', 'Sign in and follow Google\u2019s page. Choose Personal if it asks who it is for.', ['Open', 'project']) + gStep(2, 'Turn on the two services', 'Press Enable on both pages.', ['Calendar', 'cal'], ['Gmail', 'mail']) + gStep(3, 'Make the key', 'Create client, type Desktop app, any name, Create. Google then shows an ID and a secret.', ['Open', 'client'])
  + `<div class="opt"><b class="stepno">4</b><div class="g"><strong>Paste both here</strong><span>They are locked with your Windows account and stay on this PC.${boxes.length ? ' If your first project is not a Personal one, leave both empty to use the same key.' : ''}</span></div></div><div style="display:grid;gap:8px"><input id="gid" class="name" placeholder="Client ID" aria-label="Client ID" value="${safe(gid)}" autocomplete="off" spellcheck="false"><input id="gsec" class="name" type="password" placeholder="Client secret" aria-label="Client secret" value="${safe(gsec)}" autocomplete="off"><div class="acts">${gBusy ? '<p class="sub" style="flex:1">Finish in your browser. Buddy is waiting.</p><button class="b" data-x="gstop">Stop</button>' : (boxes.length ? '<button class="b" data-x="gadd">Cancel</button>' : '') + '<button class="b main" data-x="gin">Sign in with Google</button>'}</div></div>`;
const boxName = b => b.email || 'Google account';
P.google = () => '<h1>Google</h1>' + boxes.map(b => opt(safe(boxName(b)), b.trouble ? safe(b.trouble) : 'Connected', `<button class="b" data-x="gout" data-i="${safe(b.key)}">Disconnect</button>`)).join('')
  + (boxes.length ? '<p class="sub" style="margin:4px 0 12px">Mail is on the Phone page, under Mail: who wrote and the subject, and Open shows the whole mail in Gmail. Events are in Today, Calendar.</p>' : '')
  + (boxes.length && !gAdd ? '<button class="b main" data-x="gadd">Add another account</button>' : gKey()) + (gNote ? `<p class="sub" style="margin-top:8px">${safe(gNote)}</p>` : '');
document.addEventListener('input', e => { if (e.target.id == 'gid') gid = e.target.value; if (e.target.id == 'gsec') gsec = e.target.value; });
Object.assign(more, {
  gopen: () => { win = true; open = false; page = 'google'; }, gpage: k => go('open_link', { url: gPages[k] }), gstop: () => { invoke('google_stop'); },
  gadd: () => { gAdd = !gAdd; gid = gsec = gNote = ''; }, gopen2: () => { more.gopen(); gAdd = true; },
  async gin() {
    if (gBusy) return; gBusy = true; gNote = ''; draw();
    try { await invoke('google_in', { id: gid, secret: gsec }); gid = gsec = ''; gAdd = false; await readBoxes(); if (!win) shout('Google is connected', { mood: 'done' }); } catch (e) { gNote = String(e); }
    gBusy = false; draw(); hearGoogle(true);
  },
  gout: k => { invoke('google_out', { key: k }).catch(e => { gNote = String(e); }).finally(async () => { gmail = gmail.filter(m => m.box != k); gcal = gcal.filter(e => e.box != k); gSeen.delete(k); if (mailbox == k) mailbox = ''; await readBoxes(); draw(); }); },
  mailbox: k => { mailbox = k; },
  openmail: id => { const m = gmail.find(m => m.id == id), b = m && boxes.find(b => b.key == m.box); if (!m) return; m.unread = false; go('open_link', { url: `https://mail.google.com/mail/${b?.email ? '?authuser=' + encodeURIComponent(b.email) : ''}#all/${m.id}` }); },
});
const readBoxes = async () => { const old = new Map(boxes.map(b => [b.key, b])); boxes = (await invoke('google_on')).map(b => ({ ...old.get(b.key), ...b })); googleOn = boxes.length > 0;
  // Nothing stays behind of an account that left or was signed in again.
  const here = x => boxes.some(b => b.key == x.box); gmail = gmail.filter(here); gcal = gcal.filter(here); for (const k of gSeen.keys()) if (!here({ box: k })) gSeen.delete(k); if (mailbox && !here({ box: mailbox })) mailbox = ''; };
const unread = k => gmail.filter(m => m.unread && (!k || m.box == k)).length;

/* ---- the Mail tab of the Phone page ---- */
const messages = V.phone; subs.phone = 'Messages';
const mailView = () => {
  const all = gmail.filter(m => !mailbox || m.box == mailbox).sort((a, b) => b.at - a.at);
  const from = boxes.length > 1 ? `<div class="pick boxes">${[{ key: '', email: 'All' }, ...boxes].map(b => `<button data-x="mailbox" data-i="${safe(b.key)}" aria-pressed="${mailbox == b.key}" title="${safe(boxName(b))}"><i>${safe(boxName(b))}</i>${unread(b.key) ? `<b>${unread(b.key)}</b>` : ''}</button>`).join('')}</div>` : '';
  return from + list(all.slice(0, 24).map(m => item(`<div class="letter ${m.unread ? '' : 'read'}"><i class="dot" style="--k:${m.unread ? '#e08a7f' : '#ffffff24'}"></i><strong>${safe(m.who)}</strong><p>${safe(m.text || 'No subject')}</p></div>`, small('Open', 'openmail', safe(m.id)), ago(m.at))), gAt ? 'No mail in the inbox. New mail shows who wrote and the subject.' : 'Getting your mail.')
    + boxes.filter(b => b.trouble && (!mailbox || b.key == mailbox)).map(b => `<p class="sub">${safe(boxName(b))}: ${safe(b.trouble)}</p>`).join('') + `<div class="row"><p class="sub g">Open shows the whole mail in Gmail.</p>${small('Add account', 'gopen2', 0)}</div>`;
};
V.phone = () => googleOn ? rail(['Messages', 'Mail'], subs.phone == 'Mail' ? mailView() : messages()) : messages();
act.mail = () => { flash = null; open = true; tab = 'phone'; subs.phone = 'Mail'; note = ''; };
Object.assign(N, { mail: 'Mail' }); opens.mail = 'phone';
inside.mail = z => { const n = unread(), m = gmail.filter(m => m.unread).sort((a, b) => b.at - a.at)[0]; return !googleOn ? two('Not connected', 'Mail') : z == 'sm' || !m ? num(n, 'unread') : two(safe(m.who), `${safe(m.text)}`); };

async function hearGoogle(now) {
  if (!googleOn || gAsking || (!now && Date.now() - gAt < 24e4)) return; gAsking = true;
  const from = new Date(); from.setHours(0, 0, 0, 0); const to = new Date(+from + 32 * 864e5);
  const r = await invoke('google_news', { from: from.toISOString(), to: to.toISOString() }).catch(() => []); gAsking = false; gAt = Date.now();
  const old = new Map(gcal.map(e => [e.id, e])), fresh = [];
  for (const a of r) {
    const b = boxes.find(b => b.key == a.key); if (!b) continue; // disconnected meanwhile
    b.trouble = a.trouble; if (a.email) b.email = a.email;
    // What couldn't be read now simply stays as it was.
    if (a.events) gcal = [...gcal.filter(e => e.box != a.key), ...a.events.flatMap(e => { const w = e.at ? new Date(e.at) : null, d = w ? key(w) : e.day; if (!d) return []; const t = w ? `${String(w.getHours()).padStart(2, '0')}:${String(w.getMinutes()).padStart(2, '0')}` : ''; const was = old.get(e.id); return [{ g: true, box: a.key, id: e.id, d, t, text: String(e.text).slice(0, 200), link: e.link, again: was && was.d == d && was.t == t ? was.again : 0 }]; })];
    if (!a.mail) continue;
    const seen = gSeen.get(a.key); if (seen) fresh.push(...a.mail.filter(m => m.unread && !seen.has(m.id)));
    gSeen.set(a.key, new Set([...(seen || []), ...a.mail.map(m => m.id)])); gmail = [...gmail.filter(m => m.box != a.key), ...a.mail.map(m => ({ ...m, box: a.key }))];
  }
  // An invitation that is in both calendars is one event.
  gcal = gcal.filter((e, i) => gcal.findIndex(x => x.id == e.id && x.d == e.d && x.t == e.t) == i);
  if (fresh.length && !calm() && !run && !asks.length && !(open && tab == 'phone')) { shout(fresh.length > 1 ? `${fresh.length} new mails` : `${fresh[0].who.slice(0, 26)}, Gmail`, { mood: 'ask', silent: true, act: 'mail', btn: ['Open', 'mail'] }); tone([[659, 0]]); }
  if ((open && ['phone', 'today', 'home'].includes(tab)) || (win && page == 'google')) draw();
}
readBoxes().then(() => { if (googleOn) hearGoogle(true); });
setInterval(() => { hearGoogle(false); if (open && ['phone', 'today'].includes(tab) && Date.now() - gAt > 6e4) hearGoogle(true); }, 5000);
