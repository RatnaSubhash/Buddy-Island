// Buddy feels what is going on, the glow follows the day and the season, Home follows what you do, and your own widgets.
for (const [k, v] of Object.entries({ react: 'On', tone: 'Time and season' })) look[k] ??= v;

/* ---- moods: asleep at night, headphones with music, tired on a low battery, sad when tests fail ---- */
function ambient(at = new Date()) {
  if (look.react != 'On') return 'rest'; const h = at.getHours();
  if (pc.battery != null && !pc.charging && pc.battery <= (limit('low') < 1e3 ? limit('low') : 15)) return 'tired';
  if (song?.playing) return 'music';
  return !open && !win && (h >= 23 || h < 6) ? 'sleep' : 'rest';
}
let wasFeeling = '';
/* While it rests, Buddy only looks every ten seconds whether music plays. */
setInterval(async () => {
  if (!open && (look.react == 'On' || kit.auto)) await hearMusic();
  settle(); const m = mood(); if (m != wasFeeling) { wasFeeling = m; if (!drag && !edit && (!open || tab == 'home')) draw(); }
}, 10000);

/* ---- the glow ---- */
const hours = [[0, '#1d2058'], [5, '#2b2560'], [7, '#7c3a3f'], [9, '#7a5320'], [13, '#0f5570'], [16, '#6b4a1c'], [18.5, '#8a3a22'], [20.5, '#5a2350'], [23, '#26235c'], [24, '#1d2058']];
const seasons = { Spring: '#2c6b3f', Summer: '#0f6f72', Autumn: '#8f3f10', Winter: '#355c8f' };
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), blend = (a, b, k) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * k).toString(16).padStart(2, '0')).join('');
const southern = /^(Australia|Antarctica)\/|Auckland|Sao_Paulo|Buenos_Aires|Santiago|Johannesburg|Montevideo|Lima|Harare|Maputo|Asuncion|La_Paz/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
const seasonOf = d => Object.keys(seasons)[(Math.floor(((d.getMonth() + 10) % 12) / 3) + (southern ? 2 : 0)) % 4];
/** The deep colour and the soft one, for this moment. */
function sky(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60, i = hours.findIndex(x => x[0] > h), [a, b] = [hours[i - 1], hours[i]];
  let c = blend(a[1], b[1], (h - a[0]) / (b[0] - a[0])); if (look.tone == 'Time and season') c = blend(c, seasons[seasonOf(d)], .35);
  return [c, blend(c, '#ffffff', .5)];
}
P.look = () => '<h1>Look</h1>' + opt('Black', 'How dark the island is', pick('black', ['Pure black', 'Soft black', 'Charcoal'])) + opt('Glow', 'How much colour rises from the edge while Buddy is open', pick('glow', ['Off', 'Low', 'Medium', 'High']))
  + opt('Colour of the glow', 'On Home. Other pages keep their own colour, and the folded island is plain.', pick('tone', ['Always the same', 'Time of day', 'Time and season'])) + (look.tone == 'Always the same' ? '' : `<div class="day" title="Midnight to midnight">${Array.from({ length: 24 }, (_, h) => { const d = new Date(); d.setHours(h, 0); return `<i class="${h == new Date().getHours() ? 'now' : ''}" style="background:${sky(d)[0]}"></i>`; }).join('')}</div><p class="sub" style="margin:6px 0 14px">From midnight to midnight${look.tone == 'Time and season' ? ', in ' + seasonOf(new Date()).toLowerCase() : ''}. The bright one is now.</p>`)
  + opt('Buddy reacts', 'Headphones with music, asleep at night, tired on a low battery, sad when tests fail', pick('react', ['On', 'Off']));

/* ---- Home follows what you do ---- */
const moments = { work: ['An agent is working', () => doing()?.state == 'working'], focus: ['You are focusing', () => run], music: ['Music is playing', () => !!song?.playing && !(kit.now?.mine?.[1] || ws).some(w => w[0] == 'music')], morning: ['Morning, 5 to 11', () => new Date().getHours() >= 5 && new Date().getHours() < 11], evening: ['Evening, after 6', () => new Date().getHours() >= 18] };
Object.assign(kit, { auto: kit.auto ?? true, when: kit.when || { music: 'Music' }, now: kit.now || null, own: kit.own || [] });
if (kit.mineL) L.Mine = kit.mineL;
let pending = '', left4 = '';
const same = (a, b) => JSON.stringify(a) == JSON.stringify(b);
/** `kit.now` holds the moment that changed Home, and the Home to go back to. */
function settle(quick) {
  if (open || edit || drag || win || kit.mode) return;
  if (kit.now && !same(ws, L[kit.now.to])) { left4 = kit.now.id; kit.now = null; } // you changed it yourself, so it is yours
  const id = kit.auto ? Object.keys(moments).find(k => L[kit.when[k]] && moments[k][1]()) || '' : '';
  // Twice in a row, so the gap between two songs changes nothing.
  if (!quick && id != pending) { pending = id; return; } pending = id;
  if (id != left4) left4 = ''; if (left4 || id == (kit.now?.id || '')) return;
  const mine = kit.now?.mine || [lay, ws.map(x => [...x])];
  if (id) { const to = kit.when[id]; copy(to); kit.now = { id, to, mine }; } else { [lay, ws] = mine; kit.now = null; }
  save();
}
P.moments = () => '<h1>Layouts by moment</h1>' + opt('Change Home by itself', 'Only while Buddy is folded in, and back to yours after. If you change Home yourself, yours stays.', `<button class="sw" role="switch" aria-checked="${kit.auto}" aria-label="Change Home by itself" data-x="auto"></button>`)
  + Object.entries(moments).map(([k, [n]]) => opt(n, '', `<div class="pick">${['', ...Object.keys(L)].map(v => `<button data-x="when" data-i="${k}|${v}" aria-pressed="${(kit.when[k] || '') == v}">${v || 'Stay'}</button>`).join('')}</div>`)).join('')
  + opt('Your own layout', L.Mine ? 'Saved as Mine. You can choose it above.' : 'Arrange Home the way you like, then save it here to choose it above.', `<button class="b" data-x="mine">${L.Mine ? 'Save Home again' : 'Save Home as Mine'}</button>`) + '<p class="sub">If two things happen at once, the higher one wins. Modes like Meeting always come first.</p>';
Object.assign(more, { auto: () => { kit.auto = !kit.auto; if (!kit.auto && kit.now) { [lay, ws] = kit.now.mine; kit.now = null; } }, when: x => { const [k, v] = x.split('|'); kit.when[k] = v; }, mine: () => { kit.mineL = L.Mine = ws.map(x => [...x]); note = ''; } });

/* ---- widgets you make yourself ---- */
const makes = { countdown: ['Countdown', 'Days until something'], counter: ['Counter', 'Counts up when you press it'], goal: ['Goal', 'How far you are, press to add one'], text: ['Words', 'A line you want to see'], link: ['Link', 'Opens a web page'] };
const blank = () => ({ kind: 'countdown', name: '', text: '', date: iso(plus(new Date(), 30)), url: '', goal: 8, value: 0, daily: true }); let draft = blank();
const count4 = o => o.daily && o.day != key(new Date()) ? 0 : o.value;
const webby = u => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return x.protocol == 'https:' && x.hostname.includes('.') ? x : null; } catch { return null; } };
function ownInside(o, z) {
  const name = safe(o.name || makes[o.kind][0]);
  if (o.kind == 'countdown') { const n = Math.round((at12(o.date || iso(new Date())) - at12(iso(new Date()))) / 864e5); return n == 0 ? two('Today', name) : num(Math.abs(n), `${Math.abs(n) == 1 ? 'day' : 'days'} ${n > 0 ? 'to' : 'since'} ${name}`); }
  if (o.kind == 'counter') return num(count4(o), name);
  if (o.kind == 'goal') return `<div class="num">${count4(o)}<small> of ${+o.goal || 1}</small></div><span>${name}</span><i class="fill" style="width:${Math.min(100, count4(o) / (+o.goal || 1) * 100)}%"></i>`;
  if (o.kind == 'link') return two(name, safe(webby(o.url)?.hostname.replace(/^www\./, '') || 'No link yet'));
  return z == 'sm' ? `<strong>${safe(o.text || 'Your words')}</strong>` : two(safe(o.text || 'Your words'), name);
}
function enroll() { for (const k of Object.keys(N)) if (k.startsWith('own')) delete N[k]; for (const o of kit.own) { N[o.id] = o.name || makes[o.kind][0]; inside[o.id] = z => ownInside(o, z); opens[o.id] = 'home'; } }
/* A widget that no longer exists must not stay behind in any layout. */
function tidy() { const keep = l => l.filter(w => inside[w[0]] && N[w[0]]); ws = keep(ws); if (!ws.length) copy('Colours'); if (L.Mine) kit.mineL = L.Mine = keep(L.Mine); if (kit.now) { if (!L[kit.now.to]) kit.now = null; else kit.now.mine[1] = keep(kit.now.mine[1]); } }
enroll(); tidy();
const box4 = (id, hint, v, type = 'text', extra = '') => `<input id="${id}" class="name" type="${type}" placeholder="${hint}" aria-label="${hint}" value="${safe(v)}" maxlength="200" autocomplete="off" spellcheck="false" ${extra}>`;
const preview = () => `<div class="grid" style="grid-auto-rows:72px;width:min(100%,360px)">${['sm', 'wd'].map(z => `<div class="w ${z}" style="--w:${tint.Indigo}">${ownInside(draft, z)}</div>`).join('')}</div>`;
P.widgets = () => `<h1>Your widgets</h1>${kit.own.map((o, i) => opt(safe(o.name || makes[o.kind][0]), makes[o.kind][0], (['counter', 'goal'].includes(o.kind) ? `<button class="b" data-x="ownzero" data-i="${i}">Back to 0</button>` : '') + `<button class="b" data-x="ownedit" data-i="${i}">Change</button><button class="b" data-x="owndrop" data-i="${i}">Remove</button>`)).join('')}<h3>${draft.id ? 'Change it' : 'Make a new one'}</h3>
<div class="tiles three">${Object.entries(makes).map(([k, [n, s]]) => `<button class="tile" data-x="ownkind" data-i="${k}" aria-pressed="${draft.kind == k}"><strong>${n}</strong><span>${s}</span></button>`).join('')}</div>
<div style="display:grid;gap:8px;margin:12px 0">${box4('ow-name', 'Name, like Exams or Glasses of water', draft.name)}${draft.kind == 'countdown' ? box4('ow-date', 'Day', draft.date, 'date') : draft.kind == 'text' ? box4('ow-text', 'The words to show', draft.text) : draft.kind == 'link' ? box4('ow-url', 'Web address, like github.com', draft.url) : ''}${draft.kind == 'goal' ? box4('ow-goal', 'How many is the goal', draft.goal, 'number', 'min="1" max="9999"') : ''}${['goal', 'counter'].includes(draft.kind) ? `<label class="ck plain"><input type="checkbox" data-x="owndaily" ${draft.daily ? 'checked' : ''}><span>Start again at 0 every day</span></label>` : ''}</div>
<div id="owprev">${preview()}</div>${note ? `<p class="sub" style="margin-top:8px">${safe(note)}</p>` : ''}<div class="acts" style="margin-top:12px">${draft.id ? '<button class="b" data-x="ownnew">Cancel</button>' : ''}<button class="b main" data-x="ownsave">${draft.id ? 'Save' : 'Add to Home'}</button></div>`;
document.addEventListener('input', e => { const f = e.target.id.match(/^ow-(\w+)$/)?.[1]; if (!f) return; draft[f] = f == 'goal' ? Math.max(1, Math.min(9999, +e.target.value || 1)) : e.target.value; $('#owprev').innerHTML = preview(); });
function makeRoom(k, colour) { const f = form4(ws); if (f) { if (ws.length >= uniform[f]) ws.pop(); ws.push([k, f, colour]); lay = 'My layout'; return; } while (used() >= 8) { const q = ws.reduce((a, c) => cell[c[1]] > cell[a[1]] ? c : a); if (q[1] == 'sm') { ws.pop(); continue; } q[1] = q[1] == 'lg' ? 'wd' : 'sm'; } ws.push([k, used() < 7 ? 'wd' : 'sm', colour]); lay = 'My layout'; }
Object.assign(more, {
  ownkind: k => { draft.kind = k; note = ''; }, owndaily: () => { draft.daily = !draft.daily; }, ownnew: () => { draft = blank(); note = ''; }, ownedit: i => { draft = { ...kit.own[i] }; note = ''; }, ownzero: i => { kit.own[i].value = 0; },
  ownsave() {
    if (!draft.name.trim() && draft.kind != 'text') { note = 'Give it a name first.'; return; } if (draft.kind == 'text' && !draft.text.trim()) { note = 'Type the words first.'; return; }
    if (draft.kind == 'link' && !webby(draft.url)) { note = 'That isn\u2019t a web address Buddy can open. It has to be an https page.'; return; }
    if (!draft.id && kit.own.length >= 12) { note = 'Twelve is the most. Remove one first.'; return; }
    const at = kit.own.findIndex(o => o.id == draft.id); if (at >= 0) kit.own[at] = draft; else { draft.id = 'own' + Date.now(); kit.own.push(draft); }
    enroll(); if (at < 0) { makeRoom(draft.id, 'Indigo'); note = 'It is on Home now.'; } else note = 'Saved.'; draft = blank();
  },
  owndrop(i) { kit.own.splice(i, 1); enroll(); tidy(); draft = blank(); note = ''; },
  own(id) {
    const o = kit.own.find(o => o.id == id); if (!o) return;
    if (o.kind == 'link') { invoke('open_link', { url: webby(o.url).href }).catch(e => shout(String(e))); open = false; return; }
    if (['counter', 'goal'].includes(o.kind)) { o.value = count4(o) + 1; o.day = key(new Date()); if (o.kind == 'goal' && o.value == +o.goal) { happyUntil = Date.now() + 3000; tone([[659, 0], [880, .09]]); setTimeout(draw, 3100); } return; }
    win = true; open = false; page = 'widgets'; draft = { ...o };
  },
});
