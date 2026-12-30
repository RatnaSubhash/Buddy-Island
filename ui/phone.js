// The Phone page: calls and texts from the phone, WhatsApp and Instagram, and the real apps to answer in.
// Messages live only in this list. They are never saved, read aloud, or given to an AI.
const apps = {
  calls: ['Calls', '#7fb48f', '', 'In Phone Link'],
  texts: ['Messages', '#5b8def', '', 'In Phone Link'],
  whatsapp: ['WhatsApp', '#4fb374', 'https://web.whatsapp.com/'],
  instagram: ['Instagram', '#cf6a9c', 'https://www.instagram.com/direct/inbox/'],
};
/* WhatsApp and Instagram exist as an app and as a page: you say which. */
kit.via ??= {}; let choosing = ''; const vias = { ask: 'Ask', app: 'App', web: 'Browser' };
let letters = [], mayRead = true, phoneHas = {}, seen = null, opening = '', missing = '';
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
async function hearPhone() {
  if (!kit.letters) return;
  const r = await invoke('messages').catch(() => null); if (!r) return;
  const before = JSON.stringify([letters, mayRead]); letters = r.list; mayRead = r.allowed;
  const fresh = seen ? letters.filter(m => !seen.has(m.id)) : []; seen = new Set(letters.map(m => m.id));
  if (before == JSON.stringify([letters, mayRead])) return;
  // Only who and where: what it says stays on the page, in case someone is looking at your screen.
  if (fresh.length && !calm() && !run && !asks.length && !(open && tab == 'phone')) { shout(fresh.length > 1 ? `${fresh.length} new messages` : `${fresh[0].who.slice(0, 26)}, ${apps[fresh[0].app][0]}`, { mood: 'ask', silent: true, act: 'letters', btn: ['Open', 'letters'] }); tone([[659, 0]]); }
  if (open && tab == 'phone') draw();
}
act.letters = () => { flash = null; open = true; tab = 'phone'; subs.phone = 'Messages'; note = ''; };
const about = k => opening == k ? 'Opening' : apps[k][3] ? (phoneHas[k] === false ? 'Phone Link is not on this PC' : apps[k][3]) : { app: 'In the app', web: 'In your browser' }[kit.via[k]] || 'App or web';
const pics = { calls: 'M6 4h3l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v3a2 2 0 01-2 2A14 14 0 014 6a2 2 0 012-2z', texts: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', whatsapp: 'M4 20l1.3-4A8 8 0 118 18.7zM9.5 9c0 3 2.5 5.5 5.5 5.5', instagram: 'M8 4h8a4 4 0 014 4v8a4 4 0 01-4 4H8a4 4 0 01-4-4V8a4 4 0 014-4zM12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM16.5 7.5h.01' };
const viaRow = k => `<div class="row"><strong class="g">${apps[k][0]}</strong><div class="pick">${Object.entries(vias).map(([v, n]) => `<button data-x="via" data-i="${k} ${v}" aria-pressed="${(kit.via[k] || 'ask') == v}">${n}</button>`).join('')}</div></div>`;
const chooser = () => choosing == 'all' ? `<div class="tile choose">${viaRow('whatsapp')}${viaRow('instagram')}<div class="acts">${small('Done', 'choosing', '')}</div></div>`
  : `<div class="tile choose"><h2>Open ${apps[choosing][0]} in</h2><div class="acts"><button class="b main" style="margin:0" data-x="viago" data-i="${choosing} app">The app</button><button class="b main" style="margin:0" data-x="viago" data-i="${choosing} web">My browser</button><button class="b" data-x="choosing" data-i="">Cancel</button></div><p class="sub">Buddy remembers this. App or browser changes it later.</p></div>`;
V.phone = () => {
  const tiles = `<div class="ways">${Object.entries(apps).map(([k, [n, c]]) => picTile('openapp', k, pics[k], c, n, about(k))).join('')}</div>`, beside = html => `<div class="split phone">${tiles}<div>${html}</div></div>`;
  if (choosing) return beside(chooser());
  const all = kit.letters && mayRead ? letters : [];
  const rows = () => list(all.slice(0, 14).map(m => item(`<div class="letter"><i class="dot" style="--k:${apps[m.app][1]}"></i><strong>${safe(m.who)}</strong><p>${safe(m.text)}</p></div>`, small(m.app == 'calls' ? 'Calls' : 'Reply', 'openapp', m.app), ago(m.at))), 'Nothing new. Calls and messages show up here when Windows announces them.');
  const body = !kit.letters ? nothing('See who called or wrote. From your phone only calls and texts, and nothing is saved.') + '<div class="acts join"><button class="b main" data-x="letterson">Show messages</button>' + small('App or browser', 'choosing', 'all') + '</div>'
    : !mayRead ? `<div class="row"><p class="sub g">Windows isn't letting apps see your notifications.</p><button class="b main" data-x="lettersallow">Open that setting</button></div>`
    : '';
  return beside((note ? `<div class="row"><p class="sub g">${safe(note)}</p>${missing ? small('Get it, free', 'getapp', missing) : ''}</div>` : '') + body + (all.length || (kit.letters && mayRead) ? rows() : '') + (kit.letters ? `<div class="acts">${small('App or browser', 'choosing', 'all')}</div>` : ''));
};
Object.assign(more, {
  letterson: () => { kit.letters = true; seen = null; hearPhone(); }, lettersallow: () => go('message_settings'),
  choosing: k => { choosing = k; note = ''; missing = ''; },
  via: x => { const [k, v] = x.split(' '); kit.via[k] = v; },
  viago: x => { more.via(x); choosing = ''; return more.openapp(x.split(' ')[0]); },
  getapp: k => go('get_app', { name: k }),
  async openapp(k) {
    if (opening) return; note = ''; missing = ''; choosing = ''; const via = apps[k][2] ? kit.via[k] || 'ask' : 'app';
    if (via == 'ask') { choosing = k; open = true; tab = 'phone'; subs.phone = 'Messages'; return draw(); }
    if (via == 'web') { if (k == 'whatsapp' && await invoke('whatsapp_there', { page: '', appFirst: false }).catch(() => '') == 'tab') return; return go('open_link', { url: apps[k][2] }); }
    if (phoneHas[k] === false) { missing = k; note = `${apps[k][2] ? apps[k][0] : 'Phone Link'} is not on this PC yet.`; return draw(); }
    opening = k; try { await invoke('open_app', { name: k }); } catch (e) { note = String(e); if (!open) shout(note, { wide: true }); } opening = ''; draw();
  },
});
/* Apps come and go, so this is looked up again while the page is open. */
const findApps = async () => { const r = await invoke('phone_apps').catch(() => ({})); if (JSON.stringify(r) == JSON.stringify(phoneHas)) return; phoneHas = r; if (open && tab == 'phone') draw(); };
findApps(); setInterval(() => { if (open && tab == 'phone') findApps(); }, 5000);
hearPhone(); setInterval(hearPhone, 4000);
