// Buddy notices: a copied error, a distracting window while you focus, a call, and you coming back.
const isError = t => t.length > 15 && /Traceback \(most recent call last\)|^\s*(?:[\w.]*(?:Error|Exception)|error(?:\[E\d+\])?|fatal|FATAL|npm ERR!|npm error)\s*:?\s\S|\b[A-Z]\w*(?:Error|Exception): |thread '.*' panicked at|Unhandled (?:promise )?rejection|Segmentation fault|undefined reference to|is not recognized as (?:an internal|the name)|command not found|^\s+at .+[(:]\S*:\d+/m.test(t) || /\berror (?:TS|CS|C|LNK)\d+:/.test(t);
let lastError = '';
function offerHelp(text) {
  if (look.errors != 'On' || calm() || text == lastError || !isError(text)) return;
  lastError = text; shout('You copied an error', { btn: ['Explain', 'why'] });
}

/* ---- focus guard ---- */
let fine = new Set(), hits = 0, warnedAt = 0;
function guard(name) {
  if (!run) { fine.clear(); hits = 0; warnedAt = 0; }
  if (!name) { hits = 0; if (flash?.guard) { flash = null; draw(); } return; }
  // Passing by is fine. Staying for about ten seconds isn't, and after two minutes Buddy asks again.
  if (++hits < 2 || Date.now() - warnedAt < 12e4) return;
  warnedAt = Date.now(); tone([[440, 0]]); shout(`${name}? You're focusing`, { guard: name, act: 'focusing', btn: ["It's for this", 'fine'] });
}
act.fine = () => { if (flash?.guard) fine.add(flash.guard); flash = null; };
act.focusing = () => { flash = null; open = true; tab = 'focus'; subs.focus = 'Timer'; };
focus.Guard = () => `<div class="row"><p class="sub g">While the timer runs, Buddy speaks up if one of these stays in front of you.</p><button class="sw" role="switch" aria-checked="${kit.guard}" aria-label="Focus guard" data-x="guard"></button></div>${field('addsite', 'Add a site or app, like Pinterest')}<div class="acts chips">${kit.sites.map((s, i) => `<button class="b tiny" data-x="dropsite" data-i="${i}" aria-label="Remove ${safe(s)}" title="Remove">${safe(s)}${ico('M8 8l8 8M16 8l-8 8', 12)}</button>`).join('')}</div>`;
Object.assign(more, { guard: () => { kit.guard = !kit.guard; }, dropsite: i => { kit.sites.splice(i, 1); } });
enter.addsite = t => { t = t.slice(0, 40); if (!kit.sites.some(s => s.toLowerCase() == t.toLowerCase())) kit.sites.push(t); };

/* ---- calls: Meeting mode comes and goes by itself ---- */
let talkedFor = 0;
function call(now) {
  talkedFor = now ? talkedFor + 1 : 0;
  if (kit.onCall && !now) { kit.onCall = false; if (kit.mode == 'Meeting') more.mode('Meeting'); draw(); }
  // A quarter of a minute, so a short voice message doesn't count.
  if (now && talkedFor == 3 && look.calls == 'On' && !kit.mode) { more.mode('Meeting'); kit.onCall = true; shout('Quiet while you are on a call', { mood: 'rest' }); }
}

/* ---- coming back ---- */
let gone = 0, missed = {};
const meanwhile = what => { if (gone) missed[what] = (missed[what] || 0) + 1; };
function back(idle) {
  if (!gone && idle >= 300) { gone = Date.now() - idle * 1000; missed = {}; return; }
  if (!gone || idle > 8) return;
  const n = [missed.done && `${missed.done} done`, missed.error && `${missed.error} with an error`, missed.late && `${missed.late} denied`, asks.length && `${asks.length} waiting`].filter(Boolean);
  gone = 0; if (n.length && look.away == 'On' && !calm()) shout('While you were away: ' + n.join(', '), { mood: missed.error || asks.length ? 'ask' : 'done', act: 'agents', wide: true });
}
listen('late', () => meanwhile('late'));

async function around() {
  const names = run && kit.guard && !calm() ? kit.sites.filter(s => !fine.has(s)) : [];
  const n = await invoke('news', { names }).catch(() => null); if (!n) return;
  guard(n.distraction); network(n.net); call(n.call); back(n.idle);
}
setInterval(around, 5000);

/* ---- the settings page, and a small kindness ---- */
let boots = false;
const helpPage = () => '<h1>Help</h1>' + opt('Copied errors', 'Offers to explain an error you copy. The AI on this PC does it, and only when you press Explain.', pick('errors', ['On', 'Off'])) + opt('Calls', 'Meeting mode while another app uses the microphone, and back to normal after', pick('calls', ['On', 'Off'])) + opt('While you were away', 'What your agents did, when you come back after 5 minutes', pick('away', ['On', 'Off'])) + opt('Start with Windows', 'Buddy is there when you sign in', `<div class="pick"><button data-x="boot" data-i="1" aria-pressed="${boots}">On</button><button data-x="boot" data-i="0" aria-pressed="${!boots}">Off</button></div>`);
Object.assign(more, {
  boot: i => { invoke('starts', { set: i == null ? null : i == 1 }).then(b => { boots = b; draw(); }, e => { shout(String(e)); }); },
  pet: () => { happyUntil = Date.now() + 1800; tone([[659, 0], [880, .09]]); setTimeout(draw, 1900); },
});
