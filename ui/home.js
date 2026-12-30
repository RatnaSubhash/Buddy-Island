// The looks of Home: round dials, a big clock, every app at a glance, and the page where you choose one.
const seconds = s => { const m = Math.max(0, Math.floor((Date.now() - s.since) / 1000)); return m < 3600 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : Math.floor(m / 3600) + ' h ' + Math.floor(m % 3600 / 60) + ' m'; };
const open4 = l => l.filter(x => !x.done).length, short = d => d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
/** Each widget in a few words: n its name, i its icon, v the big value (t: when it is text), s the line below, p how full its ring is, c its own colour. */
const facts = {
  agents() {
    const a = asks[0], d = doing(), t = today();
    if (a) return { n: agent(a), i: T.agents[3], v: 'Needs you', t: 1, s: safe(project(a) || a.tool), p: 1, c: A[a.agent]?.[1] };
    if (d) return { n: agent(d), i: T.agents[3], v: d.state == 'working' ? seconds(d) : says[d.state], t: d.state != 'working', s: d.state == 'working' ? 'Working' : safe(project(d)), p: 1, c: A[d.agent][1] };
    return { n: 'Agents', i: T.agents[3], v: t.allowed + t.denied, s: 'requests today', p: 0 };
  },
  music: () => song ? { n: song.playing ? 'Playing' : 'Paused', i: T.music[3], v: safe(song.title), t: 1, s: safe(song.artist || ''), p: song.length ? song.at / song.length : 0, b: ['data-x="play" data-i="toggle"', song.playing] } : { n: 'Music', i: T.music[3], v: 'Play something', t: 1, s: 'Nothing playing', p: 0 },
  focus: () => ({ n: 'Focus', i: T.focus[3], v: mmss(), s: run ? 'until ' + till() : 'Ready to start', p: run ? left / (min * 60) : 0, b: ['data-do="run"', run] }),
  clock: () => ({ n: 'Time', i: T.focus[3], v: now().replace(/\s?[ap]m/i, ''), s: short(new Date()), p: new Date().getMinutes() / 60 }),
  buddy: () => ({ n: safe(me.name), i: T.ask[3], face: 1, v: '', s: '', p: 0 }),
  ask: () => ({ n: 'Ask', i: T.ask[3], v: `Ask ${safe(me.name)}`, t: 1, s: 'Anything you like', p: 0 }),
  notes: () => { const n = open4(kit.tasks), all = kit.tasks.length; return { n: 'To do', i: 'M5 6h14M5 12h14M5 18h8', v: n, s: n == 1 ? 'task open' : 'tasks open', p: all ? (all - n) / all : 0 }; },
  files: () => ({ n: 'Files', i: 'M4 13l2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5', v: kit.files.length || 'Empty', t: !kit.files.length, s: kit.files.length ? 'kept for you' : 'Drop something', p: 0 }),
  clips: () => ({ n: 'Clipboard', i: 'M7 5h10v15H7zM10 3h4v4h-4z', v: clips.length || 'Empty', t: !clips.length, s: clips.length ? 'copied' : 'Copy something', p: 0 }),
  next: () => { const x = comingUp(8, 1)[0]; return { n: 'Calendar', i: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', v: x ? safe(x[0].text) : 'Nothing planned', t: 1, s: x ? `${dayName(x[1])}, ${hourOf(x[0].t).toLowerCase()}` : 'A calm week', p: 0 }; },
  system: () => ({ n: 'Processor', i: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', v: pc.cpu == null ? '...' : Math.round(pc.cpu) + '%', s: pc.memory == null ? 'Looking' : `Memory ${Math.round(pc.memory)}%`, p: (pc.cpu || 0) / 100 }),
  battery: () => ({ n: 'Battery', i: 'M4 8h14v8H4zM21 11v2', v: pc.battery == null ? 'None' : pc.battery + '%', t: pc.battery == null, s: pc.charging ? 'Charging' : pc.left ? span(pc.left) + ' left' : 'On battery', p: (pc.battery || 0) / 100 }),
  mail: () => ({ n: 'Mail', i: 'M4 6h16v12H4zM4 7l8 6 8-6', v: googleOn ? unread() : 'Not connected', t: !googleOn, s: googleOn ? 'unread' : 'Settings, Google', p: 0 }),
  dev: () => ({ n: 'Tests', i: T.dev[3], v: kit.result ? kit.result.ok ? 'Passed' : 'Failed' : 'No run yet', t: 1, s: kit.result ? safe(kit.result.name) : 'Dev, Run', p: kit.result?.ok ? 1 : 0 }),
};
Object.assign(N, { ask: 'Ask', files: 'Files', clips: 'Clipboard' }); Object.assign(opens, { ask: 'ask', files: 'shelf', clips: 'shelf' });
for (const k of ['ask', 'files', 'clips']) inside[k] = z => { const f = facts[k](); return f.t || z == 'lg' ? two(f.v, f.s) : num(f.v, z == 'sm' ? f.s : `${f.n}, ${f.s}`); };

const playIcon = on => ico(on ? 'M9 6v12M15 6v12' : 'M9 6l9 6-9 6z', 15);
const ring = p => `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: 60 }, (_, i) => `<line x1="50" y1="3.500" x2="50" y2="${i % 5 ? 6.5 : 8}" transform="rotate(${i * 6} 50 50)" class="${i / 60 < p ? 'on' : ''}"/>`).join('')}</svg>`.replaceAll('3.500', '3.5');
/** One widget of the uniform looks: `dl` a dial, `pl` plain on black, `ap` a small tile with its name on top. */
function special([k, z, c], i, all, still) {
  const own = !facts[k], f = own ? null : facts[k](), arrange = edit && !still, first = z == 'pl' && i == 0, middle = z == 'pl' && i == 1;
  const face = f?.face && z != 'ap' && !(z == 'pl' && i > 1) ? `<div class="mid">${buddy(mood(), z == 'dl' ? 108 : middle ? 118 : 96)}</div>` : '';
  const words = own ? inside[k]('sm') : face || `${z == 'pl' && i < 2 ? '' : `<em>${ico(f.i, 13)}${f.n}</em>`}<b class="v ${f.t ? 't' : ''}">${f.face ? 'Hello' : f.v}</b><span>${f.face ? 'Click to say hi' : f.s}</span>`;
  const play = f?.b && z == 'dl' && !arrange ? `<button class="go2" ${f.b[0]} aria-label="${f.b[1] ? 'Pause' : 'Start'} ${N[k]}">${playIcon(f.b[1])}</button>` : '';
  const tools = arrange ? `<button class="k rm" data-rm="${i}" aria-label="Remove ${N[k]}">${ico('M5 12h14', 14)}</button>${z == 'pl' ? '' : `<button class="k co" data-co="${i}" aria-label="Change colour of ${N[k]}"></button>`}` : '';
  const goes = arrange || still ? '' : `role="button" tabindex="0" ${own ? `data-x="own" data-i="${k}"` : `data-tab="${opens[k]}"`}`;
  return `<div class="w ${z} ${first ? 'first' : middle ? 'middle' : ''}" data-w="${k}" ${goes} style="--w:${tint[c]};--l:${f?.c || `color-mix(in oklab,${tint[c]} 35%,#fff)`}">${z == 'dl' ? (cover && k == 'music' && song ? `<img class="cov" src="${cover}" alt="">` : '') + ring(f?.p || 0) : ''}${words}${play}${tools}</div>`;
}
const uniform = { dl: 4, pl: 5, ap: 8 };
/** A look where every widget has the same special form, and how many fit. */
const form4 = l => l.length && l.every(w => w[1] == l[0][1]) && uniform[l[0][1]] ? l[0][1] : '';
const rowsOf = l => Math.max(l.some(w => w[1] == 'lg') ? 2 : 1, Math.ceil(l.reduce((n, w) => n + cell[w[1]], 0) / 4));
const homeGrid = (l, still) => { const f = form4(l); return `<div class="grid ${f ? 'f-' + f + ' n' + l.length : ''} ${edit && !still ? 'edit' : ''}" style="--n:${rowsOf(l)}">${l.map((w, i) => f ? special(w, i, l, still) : widget(w, i)).join('')}</div>`; };
const layName = `<button class="ico" data-do="prev" aria-label="Previous look">${ico('M15 5l-7 7 7 7')}</button>`, layNext = `<button class="ico" data-do="next" aria-label="Next look">${ico('M9 5l7 7-7 7')}</button>`;
V.home = () => looking >= 0 ? chooseLook() : (edit ? `<div class="lay">${layName}<b>${lay}</b>${layNext}</div>` : '') + homeGrid(ws);

/* ---- choose a look: nothing changes until you press Use this ---- */
let looking = -1;
const lookNames = () => [...(L[lay] ? [] : [lay]), ...Object.keys(L)], lookOf = n => n == lay ? ws : L[n];
function chooseLook() {
  const all = lookNames(), n = all.length; looking %= n; const was = edit; edit = false;
  const mini = (d, c) => { const i = (looking + d + n) % n; return `<div class="look ${c}" role="button" tabindex="0" data-x="${d ? 'lookat' : 'uselook'}" data-i="${i}" aria-label="${safe(all[i])}"><div inert>${homeGrid(lookOf(all[i]), true)}</div></div>`; };
  const html = `<div class="row"><strong class="g">Choose a look</strong><div class="hidots">${all.map((_, i) => `<i class="${i == looking ? 'at' : ''}"></i>`).join('')}</div></div><div class="looks">${mini(-1, 'side')}${mini(0, 'mid1')}${mini(1, 'side')}</div>
<div class="row"><button class="ico" data-x="lookat" data-i="${(looking - 1 + n) % n}" aria-label="Previous look">${ico('M15 5l-7 7 7 7')}</button><strong>${safe(all[looking])}</strong><button class="ico" data-x="lookat" data-i="${(looking + 1) % n}" aria-label="Next look">${ico('M9 5l7 7-7 7')}</button><span class="g"></span><button class="b" data-do="edit">Edit widgets</button><button class="b main" data-x="uselook" data-i="${looking}">${all[looking] == lay ? 'Keep this' : 'Use this'}</button></div>`;
  edit = was; return html;
}
Object.assign(more, {
  looks() { edit = false; looking = Math.max(0, lookNames().indexOf(lay)); }, lookat(i) { looking = +i; },
  uselook(i) { const n = lookNames()[i]; if (n != lay) copy(n); looking = -1; },
});
const arrange4 = act.edit; act.edit = () => { if (looking >= 0) { const n = lookNames()[looking]; if (n != lay) copy(n); looking = -1; edit = false; } arrange4(); };
drawn.push(() => { if (!open || tab != 'home') looking = -1; });
document.addEventListener('keydown', e => {
  if (looking >= 0 && /^Arrow(Left|Right)$/.test(e.key)) { looking = (looking + (e.key == 'ArrowLeft' ? -1 : 1) + lookNames().length) % lookNames().length; draw(); }
  if ((e.key == 'Enter' || e.key == ' ') && e.target.getAttribute?.('role') == 'button') { e.preventDefault(); e.target.click(); }
});
/* running numbers and rings, only while Home is on screen */
setInterval(() => {
  if (!open || tab != 'home' || edit || looking >= 0 || !form4(ws)) return;
  for (const e of document.querySelectorAll('.grid>.w')) { const f = facts[e.dataset.w]?.(), v = e.querySelector('.v'); if (!f || f.t || f.face || !v) continue; if (v.textContent != f.v) v.textContent = f.v; e.querySelectorAll('.ring line').forEach((l, i) => l.classList.toggle('on', i / 60 < f.p)); }
}, 1000);
setInterval(() => { if (open && tab == 'home' && form4(ws) && ws.some(w => w[0] == 'system' || w[0] == 'battery')) readSides(true); }, 4000);
