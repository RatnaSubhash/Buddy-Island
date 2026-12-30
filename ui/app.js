// The island: what it shows, how big its window is, and the answers it sends back.
const { invoke } = window.__TAURI__.core, { listen } = window.__TAURI__.event;
const $ = q => document.querySelector(q), isl = $('#isl'), box = $('#in');

const A = { all: ['All', '#fff'], claude: ['Claude', '#c97f5d'], codex: ['Codex', '#76a89a'], anti: ['Antigravity', '#8399c9'] };
// name, deep glow colour, soft detail colour, icon
const T = {
  home: ['Home', '#5a2c18', '#d09a80', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'],
  agents: ['Agents', '#8a421f', '#d5906f', 'M5 9h14v10H5zM12 9V5M9 13v2M15 13v2'],
  ask: ['Ask', '#4a2456', '#c295cf', 'M4 5h16v11h-9l-5 4v-4H4zM9 10.5h.01M12 10.5h.01M15 10.5h.01'],
  phone: ['Phone', '#0c5079', '#74aed0', 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2'],
  today: ['Today', '#5a3f16', '#d9b77c', 'M5 19V11M12 19V5M19 19v-6'],
  music: ['Music', '#7a1732', '#cf6d84', 'M9 18V6l10-2v12M9 18a3 3 0 11-6 0 3 3 0 016 0zM19 16a3 3 0 11-6 0 3 3 0 016 0z'],
  shelf: ['Shelf', '#33333a', '#c4c4ce', 'M4 6h16M4 12h16M4 18h10'],
  tools: ['Tools', '#115048', '#78b8a9', 'M5 7h8M17 7h2M5 17h2M11 17h8M15 5v4M9 15v4'],
  dev: ['Dev', '#1f3d1c', '#93bd8a', 'M8 7l-5 5 5 5M16 7l5 5-5 5'],
  focus: ['Focus', '#41319a', '#9d8fe0', 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2'],
};
// width, scale, height of one widget row, height of the open island: the same on every page
// Wide and low, so it covers little of what you work on.
const Z = { Mini: [560, .76, 66, 290], Small: [620, .88, 72, 294], Medium: [650, .98, 78, 304], Large: [700, 1.08, 84, 320] };
const tint = { Copper: '#73371b', Wine: '#5d1429', Indigo: '#33277c', Sea: '#0f4668', Moss: '#154a40', Smoke: '#35353e', Black: '#101013' };
// a widget is [kind, size, tint]; sm is 1x1, wd 2x1, lg 2x2
const L = {
  Dials: [['music', 'dl', 'Wine'], ['agents', 'dl', 'Copper'], ['focus', 'dl', 'Indigo']],
  Clock: [['clock', 'pl', 'Smoke'], ['buddy', 'pl', 'Black'], ['music', 'pl', 'Wine'], ['agents', 'pl', 'Copper'], ['focus', 'pl', 'Indigo']],
  Music: [['music', 'lg', 'Wine'], ['clock', 'wd', 'Smoke'], ['focus', 'wd', 'Indigo']],
  Colours: [['agents', 'lg', 'Copper'], ['clock', 'wd', 'Smoke'], ['focus', 'wd', 'Indigo']],
  Calm: [['buddy', 'lg', 'Black'], ['clock', 'wd', 'Smoke'], ['focus', 'wd', 'Sea']],
  Tiny: [['buddy', 'sm', 'Black'], ['clock', 'sm', 'Smoke'], ['agents', 'wd', 'Copper']],
  'All apps': [['agents', 'ap', 'Copper'], ['music', 'ap', 'Wine'], ['focus', 'ap', 'Indigo'], ['ask', 'ap', 'Smoke'], ['files', 'ap', 'Smoke'], ['clips', 'ap', 'Smoke'], ['notes', 'ap', 'Moss'], ['next', 'ap', 'Sea']],
};
const N = { music: 'Music', notes: 'To do', system: 'PC health', dev: 'Tests', agents: 'Agents', focus: 'Focus', clock: 'Clock', buddy: 'Buddy' }, cell = { sm: 1, wd: 2, lg: 4, dl: 2, pl: 1, ap: 1 };
const opens = { music: 'music', notes: 'today', system: 'tools', dev: 'dev', agents: 'agents', focus: 'focus', clock: 'focus', buddy: 'agents' };
const look = { black: 'Pure black', glow: 'Medium', size: 'Small', rest: 'Buddy and time', form: 'Attached', where: 'Centre', sound: 'On', opens: 'On click', screen: 'Main', deny: 'Off', clear: '2 min', capture: 'Leave out', errors: 'On', calls: 'On', away: 'On', ask: 'Online', speak: 'When I talk', deep: 'Deep' };
/* everything the everyday tools remember */
const kit = { notes: [], tasks: [], snips: [], files: [], zones: ['UTC'], remind: {}, wrap: {}, events: [], folder: '', env: {}, tests: {}, result: null, lyrics: false, off: {}, letters: false, lang: '', guard: true, sites: ['YouTube', 'Instagram', 'Reddit', 'X', 'Facebook', 'Netflix', 'TikTok', 'Twitch', 'Discord', 'Steam'], onCall: false, heard: {}, queue: [], hold: false, mode: '', before: null, names: {}, people: {} };
let flash = null;

let open = false, win = false, tab = 'home', ag = 'all', page = 'buddy', feel = 'rest', edit = false, old = {};
let asks = [], answered = [], shownAt = 0, happyUntil = 0, sadUntil = 0;
/* `stay` keeps the island open while Windows has the mouse or asks something; `drawn` runs after each drawing */
let hovering = '', filesWait = 0;
let stay = false, ready = false; const drawn = [];
let explained = {}, heard = '', offer = null, note = '', rules = [], busy = '';
/* counts for today, how often a command was allowed, and points that make Buddy grow */
let stats = {}, times = {}, points = 0;
const stages = [[0, 'Spark'], [5, 'Glow'], [25, 'Bright'], [80, 'Nova']];
const today = () => { const d = new Date().toLocaleDateString('en-CA'); return stats[d] ||= { focus: 0, allowed: 0, denied: 0, risky: 0 }; };
const grow = n => { points += n; window.grown = stages.filter(s => points >= s[0]).length - 1; };
let min = 25, left = 1500, run = false, ends = 0, timer;
let lay = 'Colours', ws = L.Colours.map(x => [...x]);

const copy = k => { lay = k; ws = L[k].map(x => [...x]); };
const used = () => ws.reduce((n, x) => n + cell[x[1]], 0);
const newHere = !localStorage.getItem('buddy');
const save = () => localStorage.setItem('buddy', JSON.stringify({ me, look, lay, ws, stats, times, points, heard, kit, v: 2, looks: 1 }));
try {
  const o = JSON.parse(localStorage.getItem('buddy') || '{}');
  Object.assign(me, o.me); Object.assign(look, o.look);
  if (o.ws) { ws = o.ws; lay = o.lay; }
  stats = o.stats || {}; times = o.times || {}; points = o.points || 0; heard = o.heard || ''; Object.assign(kit, o.kit);
  // What sits beside Buddy is now chosen for each side.
  if (!look.right) { look.left = 'Nothing'; look.right = look.rest == 'Only Buddy' && !kit.mode ? 'Nothing' : 'Time'; if (!kit.mode) look.rest = 'Buddy and time'; }
  // Dials came later: whoever still had a ready-made Home gets them once, and can choose another look.
  if (o.ws && !o.looks && L[lay]) { copy('Dials'); if (kit.now) kit.now = null; }
  // Ask took the place of the quiz page; notes pasted there move to the other notes.
  if (!o.v) { delete kit.off.ask; if (o.notes?.trim()) kit.notes.unshift({ text: o.notes, done: false }); }
} catch { /* a damaged save only means default looks */ }

grow(0);
const safe = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const ico = (p, z = 18) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const now = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = () => new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
const till = () => new Date(run ? ends : Date.now() + left * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const mmss = () => String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
const mood = () => asks.length ? 'ask' : Date.now() < happyUntil ? 'done' : Date.now() < sadUntil ? 'sad' : run ? 'work' : feels() == 'rest' ? ambient() : feels();
const project = a => String(a.folder || '').split(/[\\/]/).filter(Boolean).pop() || '';
const agent = a => (A[a.agent] || ['An agent'])[0];
const verb = { Bash: 'run a command', apply_patch: 'change files', PowerShell: 'run a command', Edit: 'edit a file', MultiEdit: 'edit a file', Write: 'write a file', NotebookEdit: 'edit a notebook', Read: 'read a file', WebFetch: 'open a web page', WebSearch: 'search the web' };
const wants = a => `${agent(a)} wants to ${verb[a.tool] || 'use ' + a.tool}`;

/* ---- the resting island ---- */
/** What can sit beside Buddy, and how much room it needs. */
const sides = () => ({ Nothing: ['', 0], Time: [now(), 72], ...(pc.battery === null ? {} : { Battery: [pc.battery == null ? '' : pc.battery + '%', 50] }), Processor: ['CPU ' + (pc.cpu == null ? '' : Math.round(pc.cpu) + '%'), 76] });
const side = k => sides()[look[k]] || ['', 0], bare = () => look.rest == 'Only Buddy' || !side('left')[1] && !side('right')[1];
const restWidth = () => bare() ? 52 : 52 + side('left')[1] + side('right')[1];
const resting = () => { const l = side('left')[0], r = side('right')[0]; return bare() ? buddy(mood(), 28) : `${l ? `<b class="l">${l}</b>` : ''}${buddy(mood(), 28)}${r ? `<b id="pt">${r}</b>` : ''}`; };
async function readSides(now) { if (now || !open && !run && !bare() && [look.left, look.right].some(x => x == 'Battery' || x == 'Processor')) { pc = { ...pc, ...await invoke('health') }; if (now || !open) draw(); } }
setInterval(readSides, 5000, false);
function pill() {
  if (flash && !asks.length) return `<div class="pill" data-do="${flash.act || 'expand'}">${buddy(flash.mood || 'ask', 28)}<b>${safe(flash.text)}</b>${flash.kind ? '<button class="b" data-do="snooze" style="height:27px;padding:0 12px;font-size:13px">10 min</button><button class="b main" data-do="did" style="height:27px;padding:0 13px;font-size:13px">Done</button>' : flash.btn ? `<button class="b main" data-do="${flash.btn[1]}" style="height:27px;padding:0 13px;font-size:13px">${flash.btn[0]}</button>` : ''}</div>`;
  const calmNow = !asks.length && !run, only = bare() && calmNow;
  const st = !asks.length && !run && doing();
  const text = asks.length ? `${agent(asks[0])} needs you` : mmss();
  return `<div class="pill" data-do="expand" ${only && !st ? 'style="justify-content:center;padding:0"' : ''}>${calmNow ? resting() : buddy(mood(), 28) + `<b id="pt">${text}</b>`}${only && !st ? '' : `${st ? `<span class="st ${st.state}">${says[st.state]}${waiting(st) ? ` +${waiting(st)}` : ''}</span>` : ''}`}${asks.length ? '<button class="b" data-do="deny" style="height:27px;padding:0 12px;font-size:13px">Deny</button><button class="b main" data-do="expand" style="height:27px;padding:0 13px;font-size:13px">Review</button>' : ''}</div>`;
}

/* ---- the request: everything that will happen is shown, never cut off silently ---- */
function what(a) {
  const i = a.input || {}, code = (x, c = '') => `<code class="cmd ${c}">${safe(x)}</code>`;
  if (a.tool == 'apply_patch' && typeof i.command == 'string') {
    const kind = l => l[0] == '-' ? 'minus' : l[0] == '+' ? 'plus' : '', parts = [];
    for (const l of i.command.split('\n')) { if (/^\*\*\* (Begin|End) Patch\s*$/.test(l)) continue; const k = kind(l), last = parts.at(-1); if (last?.[0] === k) last[1].push(l); else parts.push([k, [l]]); }
    return parts.map(([k, l]) => code(l.join('\n'), k)).join('');
  }
  if (typeof i.command == 'string') return code(i.command) + (a.agent == 'codex' && typeof i.description == 'string' && i.description ? `<p class="sub">Codex says: ${safe(i.description)}</p>` : '');
  const file = i.file_path || i.notebook_path;
  if (file) {
    const edits = i.edits || (i.old_string != null || i.new_string != null ? [i] : []);
    const lines = edits.map(e => code(e.old_string || '', 'minus') + code(e.new_string || '', 'plus')).join('') || (i.content ?? i.new_source) != null && code(i.content ?? i.new_source, 'plus') || '';
    return code(file) + lines;
  }
  return code(i.url || i.query || JSON.stringify(i, null, 2));
}
const askView = a => `<div class="row"><h2 class="g">${safe(wants(a))}</h2><span class="risk ${a.risk.level}">${{ low: 'Low risk', medium: 'Some risk', high: 'High risk' }[a.risk.level]}</span></div>
<div class="what">${what(a)}</div><p class="why">${safe(a.risk.reason)}${project(a) ? ` <span>${safe(project(a))}</span>` : ''}</p>${explained[a.id] ? `<p class="tile ai">${safe(explained[a.id])}<span>Written by the AI on this PC. It can be wrong.</span></p>` : ''}
<div class="acts"><button class="b" data-do="deny">Deny</button><button class="b" data-do="skip" title="Leaves the question open in the agent's own window">Decide there</button>${explained[a.id] ? '' : `<button class="b" data-do="explain" ${busy ? 'disabled' : ''}>${busy == 'explain' ? 'Thinking' : 'Explain'}</button>`}<button class="b main" data-do="allow">Allow once</button></div>`;

const V = {
  agents: () => {
    const mine = asks.filter(a => ag == 'all' || a.agent == ag), past = answered.filter(a => ag == 'all' || a.agent == ag).slice(0, 2);
    const bar = html => `<div class="rail" id="ag"><span class="th"></span>${Object.keys(A).map(k => `<button data-ag="${k}" aria-pressed="${ag == k}"><i class="dot" style="--k:${k == 'all' ? '#f3f2f0' : A[k][1]}"></i>${A[k][0]}</button>`).join('')}</div><div class="page">${html}</div>`;
    if (mine.length) return bar(askView(mine[0]) + (mine.length > 1 ? `<p class="sub">${mine.length - 1} more waiting</p>` : ''));
    const join = linkView(); if (join) return bar(join);
    const queue = queueView(), split = queue && !offer;
    return bar((split ? '<div class="split"><div>' : '') + `${offer ? `<div class="tile row"><div class="g"><strong>Always allow ${safe(offer.input.command)}?</strong><span>You allowed it 3 times in ${safe(project(offer))}. It runs whatever that command does at the time.</span></div><button class="b" data-do="no">Keep asking</button><button class="b main" data-do="always">Always</button></div>` : `<h1 class="ttl">Nothing needs you</h1>${sessionList()}`}${split ? '' : queue}` + (note ? `<p class="sub">${safe(note)}</p>` : '') + (past.length ? past.map(a => `<div class="line"><b>${{ allow: 'Allowed', deny: 'Denied', auto: 'By rule', undone: 'Undone' }[a.choice]}</b><i>${safe(a.tool != 'apply_patch' && a.input?.command || String(a.input?.command?.match(/^\*\*\* \w+ File: (.+)$/m)?.[1] || a.input?.file_path || a.input?.notebook_path || a.tool).split(/[\\/]/).pop())}</i><span>${a.undo && a.choice == 'allow' ? `<button class="b tiny" data-undo="${a.undo}">Undo</button>` : a.at}</span></div>`).join('') : split ? '' : quietLine()) + (split ? `</div><div>${queue}</div></div>` : ''));
  },
  timer: () => `<div class="row"><div class="g"><div class="big" id="clk">${mmss()}</div><p class="sub"><span id="till">Done at ${till()}</span>. Only agents can interrupt.</p></div><button class="b main wide" data-do="run">${run ? 'Pause' : 'Start'}</button></div><div class="arc">${Array.from({ length: 24 }, (_, i) => { const v = (i + 1) * 5; return `<button data-min="${v}" class="${v == min ? 'at' : v < min ? 'on' : ''}" aria-label="${v} minutes"></button>`; }).join('')}</div><div class="row"><div class="pick g">${[15, 25, 45, 60].map(v => `<button data-min="${v}" aria-pressed="${v == min}">${v} min</button>`).join('')}</div></div>`,
};

V.today = () => {
  const t = today(), next = stages.find(s => s[0] > points), name = stages[window.grown][1];
  const stat = (n, what, c = '') => `<div class="stat ${c}"><b>${n}</b><span>${what}</span></div>`;
  return `<div class="stats">${stat(t.focus, 'minutes focused', 'first')}${stat(t.allowed, 'requests allowed')}${stat(t.denied, t.risky ? `denied, ${t.risky} high risk` : 'denied')}</div><div class="row">${buddy(mood(), 58)}<p class="sub g">${safe(note || `${me.name} is a ${name}.${next ? ` ${next[0] - points} more points to ${next[1]}.` : ''}`)}</p><button class="b main" data-do="card">Save picture</button></div>`;
};

/* ---- widgets ---- */
const two = (a, b) => `<strong>${a}</strong><span>${b}</span>`, num = (a, b, id = '') => `<div class="num" ${id}>${a}</div><span>${b}</span>`;
const inside = {
  agents: z => {
    const a = asks[0], face = z == 'lg' ? `<div class="who">${buddy(mood(), 86)}</div>` : '';
    if (z == 'sm') return num(asks.length, 'waiting');
    return face + (a ? two(`${agent(a)} has<br>a question`.replace('<br>', z == 'lg' ? '<br>' : ' '), safe(project(a) || a.tool)) : doing() ? two(`${agent(doing())}: ${says[doing().state].toLowerCase()}`, safe(project(doing()))) : two('Nothing needs you', 'Agents'));
  },
  focus: () => num(mmss(), run ? 'Focusing' : 'Ready', 'data-clk'),
  clock: z => num(now().replace(/\s?[ap]m/i, ''), z == 'sm' ? new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric' }) : day()),
  buddy: z => `<div class="mid">${buddy(mood(), z == 'lg' ? Z[look.size][2] * 1.55 : Z[look.size][2] * .8)}</div>`,
};
const widget = ([k, z, c], i) => edit
  ? `<div class="w ${z}" data-w="${k}" style="--w:${tint[c]}">${inside[k](z)}<button class="k rm" data-rm="${i}" aria-label="Remove ${N[k]}">${ico('M5 12h14', 14)}</button><button class="k co" data-co="${i}" aria-label="Change colour of ${N[k]}"></button><button class="k sz" data-sz="${i}" aria-label="Resize ${N[k]}">${ico('M9 5H5v4M15 19h4v-4M5 5l14 14', 14)}</button></div>`
  : `<button class="w ${z}" data-w="${k}" ${k.startsWith('own') ? `data-x="own" data-i="${k}"` : `data-tab="${opens[k]}"`} style="--w:${tint[c]}">${inside[k](z)}</button>`;
const adder = () => `<div class="add">${ws.length >= (uniform[form4(ws)] || 99) ? '<p class="sub">Remove one to add another.</p>' : Object.keys(N).filter(k => !ws.some(x => x[0] == k)).map(k => `<button class="b" data-add="${k}">+ ${N[k]}</button>`).join('')}<button class="b main" style="margin:0" data-do="edit">Done</button></div>`;

/* A page is one part, or a list of sections on the left and the part you picked next to it. */
function body() {
  if (hovering) return `<div class="body"><div class="page">${catcher()}</div></div>${dockBar()}`;
  const html = V[tab]();
  return `<div class="body ${tab == 'home' ? 'h' : ''}">${html.startsWith('<div class="rail"') ? html : `<div class="page">${html}</div>`}${edit ? adder() : ''}</div>${edit ? '' : dockBar()}`;
}
const dockBar = () => `<div class="dock" id="dk"><i class="th"></i>${Object.entries(T).filter(([k]) => k != 'menu' && !kit.off[k]).map(([k, [n, , , p]]) => `<button data-tab="${k}" aria-pressed="${tab == k}" aria-label="${n}" title="${n}">${ico(p)}<span>${n}</span></button>`).join('')}</div>`;
function panel() {
  return `<div class="pan"><div class="top"><div><span class="dl">${day()}</span></div><div class="face">${tab == 'home' || (tab == 'ask' && (!said || talking)) ? '' : `<button data-x="pet" aria-label="Pet ${safe(me.name)}">${buddy(mood(), 30)}</button>`}</div><div><b id="tm">${now()}</b>${tab == 'home' && !edit ? `<button class="ico" data-x="looks" aria-label="Choose a look" title="Choose a look for Home">${ico('M4 20l1-4L16 5l3 3L8 19z')}</button>` : ''}<button class="ico" data-tab="menu" aria-label="Control panel" title="Control panel">${ico('M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z')}</button><button class="ico" data-do="settings" aria-label="Settings" title="Settings">${ico('M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1')}</button></div></div>
${body()}</div>`;
}

/* ---- settings ---- */
const pick = (k, l, o = look, a = 'look') => `<div class="pick">${l.map(v => `<button data-${a}="${k}" data-v="${v}" aria-pressed="${o[k] == v}">${v}</button>`).join('')}</div>`;
const opt = (a, b, c) => `<div class="opt"><div class="g"><strong>${a}</strong><span>${b}</span></div>${c}</div>`;
const cards = (k, l) => `<div class="cards">${l.map(v => `<button data-me="${k}" data-v="${v}" aria-pressed="${me[k] == v}">${buddy('rest', 62, { [k]: v })}${v}</button>`).join('')}</div>`;
const sws = (k, o) => `<div class="sws">${Object.entries(o).map(([n, c]) => `<button data-me="${k}" data-v="${n}" aria-pressed="${me[k] == n}"><i style="--k:${c}"></i>${n}</button>`).join('')}</div>`;
const P = {
  buddy: () => `<h1>Make your Buddy</h1><h3 style="margin-top:0">Name</h3><input id="nm" class="name" maxlength="14" value="${safe(me.name)}" aria-label="Name"><h3>Character</h3>${cards('who', Object.keys(W))}<h3>Body</h3>${sws('shade', shade)}<h3>Eye light</h3>${sws('eye', eye)}<h3>Eye shape</h3>${pick('shape', ['Round', 'Tall', 'Sleepy'], me, 'me')}<h3>Extras</h3>${cards('extra', extras)}`,
  island: () => `<h1>Island</h1><h3 style="margin-top:0">Home layout</h3><div class="lays">${Object.entries(L).map(([n, l]) => `<button data-lay="${n}" aria-pressed="${lay == n}"><div>${l.map(x => `<i class="${x[1]}" style="--w:${tint[x[2]]}"></i>`).join('')}</div>${n}</button>`).join('')}</div><p class="sub" style="margin:10px 0 16px">Hold any widget on Home to move, resize, recolour, add or remove it.</p><h3>Pages in the bottom bar</h3><div class="pick" style="margin-bottom:16px">${Object.entries(T).filter(([k]) => !['home', 'menu'].includes(k)).map(([k, [n]]) => `<button data-x="bar" data-i="${k}" aria-pressed="${!kit.off[k]}">${n}</button>`).join('')}</div>` + opt('Size', 'How much of the screen the open island takes', pick('size', Object.keys(Z))) + opt('Left of Buddy', 'What stays on screen while folded in', pick('left', Object.keys(sides()))) + opt('Right of Buddy', 'Nothing on both sides leaves only Buddy', pick('right', Object.keys(sides()))) + opt('Shape', 'Joined to the top edge, or floating below it', pick('form', ['Attached', 'Floating'])) + opt('Place', 'Where it sits along the top edge', pick('where', ['Left', 'Centre', 'Right'])) + (screenCount > 1 ? opt('Screen', 'Which screen it lives on', pick('screen', ['Main', ...Array.from({ length: screenCount }, (_, i) => String(i + 1))])) : '') + opt('Open', 'Click it, or rest the mouse on it', pick('opens', ['On click', 'On hover'])) + opt('Screenshots', 'Leave out: you see Buddy, but screenshots, recordings and shared screens don\u2019t. It also moves away while you snip.', pick('capture', ['Show', 'Leave out'])) + opt('Sound', 'A soft tone when an agent needs you, finishes or hits an error', '<button class="b tiny" data-x="play1">Play</button>' + pick('sound', ['On', 'Off'])),
  safety: () => '<h1>Safety</h1>' + opt('Deny if nobody answers', 'Counts from when the agent asks. Off leaves it to the agent.', pick('deny', ['Off', '1 min', '5 min', '9 min'])) + opt('Clear copied passwords', 'Empties the clipboard after a password was copied', pick('clear', ['Off', '30 s', '2 min'])),
  keys: () => '<h1>Shortcuts</h1>' + [['B', 'Open or fold in', 'home'], ['H', 'Hide completely, or bring back', 'hide'], ['A', 'Agents', 'agents'], ['N', 'Quick note or task', 'capture'], ['M', 'Music', 'music'], ['S', 'Shelf', 'shelf'], ['F', 'Focus', 'focus'], ['V', 'Hold and talk. A quick tap opens Ask', 'ask'], ['T', 'Tools', 'tools'], ['D', 'Dev', 'dev'], ['Left', 'Window to the left, again for other widths', 'left'], ['Right', 'Window to the right', 'right'], ['Up', 'Window over the whole screen', 'full'], ['Down', 'Window in the middle', 'centre']].map(([k, n, id]) => opt(n, takenKeys.includes(id) ? 'Another app already uses this one' : 'From any app', `<kbd>Ctrl + Alt + ${k}</kbd>`)).join(''),
  rules: () => '<h1>Always allowed</h1>' + (rules.length ? rules.map((r, i) => opt(safe(r.command), safe(r.folder), `<button class="b" data-unrule="${i}">Remove</button>`)).join('') : '<p class="sub">Nothing yet. After you allow the same command 3 times in one project, Buddy offers to stop asking. High-risk commands always ask.</p>'),
  agents: () => linkPage(),
  voice: () => voicePage() + namesList(),
  helps: () => helpPage(),
  about: () => '<h1>About</h1>' + opt('Buddy Island 1.1', 'Free, with no account. Questions on the Ask page, currency rates, lyrics, finding a song on YouTube, downloads, and Google if you connect it use the internet. Nothing else does.', '') + opt('Quit', 'Agents go back to asking in their own window', quitButton()),
};
function settings() {
  $('#nav').innerHTML = `<p>${buddy('rest', 34)}Buddy Island</p>${[['buddy', 'Your Buddy'], ['island', 'Island'], ['look', 'Look'], ['moments', 'Moments'], ['widgets', 'Your widgets'], ['alerts', 'Alerts'], ['google', 'Google'], ['agents', 'Agents'], ['voice', 'Voice'], ['helps', 'Help'], ['safety', 'Safety'], ['rules', 'Always allowed'], ['keys', 'Shortcuts'], ['about', 'About']].map(([k, n]) => `<button data-page="${k}" aria-pressed="${page == k}">${n}</button>`).join('')}<button data-do="settings" style="margin-top:auto">Close</button>`;
  const y = $('#set').scrollTop, f = document.activeElement, id = f?.id && $('#set').contains(f) && f.id, at = id && f.type == 'text' && [f.selectionStart, f.selectionEnd]; $('#set').innerHTML = P[page](); $('#set').scrollTop = y;
  // A redraw while you type must not take the box away.
  const again = id && document.getElementById(id); if (again) { again.focus(); if (at) again.setSelectionRange(...at); }
  $('#stage').style.cssText = '--c:#5a2c18;--a:#d09a80';
  $('#stage').innerHTML = `<div class="glow"></div><div class="grain"></div>${buddy(feel, 196)}<p>${safe(me.name)}</p><span>Everything here is free</span><div class="pick">${[['rest', 'Calm'], ['work', 'Working'], ['ask', 'Alert'], ['done', 'Happy'], ['sleep', 'Asleep'], ['music', 'Music'], ['tired', 'Tired'], ['sad', 'Sad']].map(([k, n]) => `<button data-feel="${k}" aria-pressed="${feel == k}">${n}</button>`).join('')}</div>`;
}

/* ---- window size: grow before the animation, shrink after it ---- */
let area = [0, 0], shrink, fits = 0;
const spot = () => ({ Left: .2, Centre: .5, Right: .8 })[look.where];
const place = (w, h) => { area = [w, h]; return invoke('place', { w, h, spot: spot(), screen: look.screen == 'Main' ? 0 : +look.screen }); };
async function fit() {
  const mine = ++fits;
  const [W0, k0] = Z[look.size], k = open ? k0 : 1;
  const w = open ? W0 : asks.length ? 330 : flash ? (flash.wide ? 420 : flash.btn ? 370 : 310) : run ? 124 : restWidth() + (doing() ? 94 : 0), v = w * k;
  box.style.width = w + 'px'; box.style.transform = `translateX(-50%) scale(${k})`;
  const h = box.offsetHeight * k, top = look.form == 'Floating' ? 8 : 0;
  const need = win ? [1100, 690] : [v + (open ? 60 : 34), h + top + (open ? 44 : 16)];
  clearTimeout(shrink);
  if (need[0] > area[0] || need[1] > area[1]) await place(Math.max(need[0], area[0]), Math.max(need[1], area[1]));
  if (mine != fits) return; // a newer draw has already sized the island
  isl.style.width = v + 'px'; isl.style.height = h + 'px'; isl.style.top = top + 'px';
  shrink = setTimeout(() => place(...need), 620);
}
function slide(id) {
  const w = $(id); if (!w) { delete old[id]; return; }
  const b = w.querySelector('[aria-pressed=true]'), t = w.querySelector('.th');
  if (!b) { if (t) t.style.width = 0; delete old[id]; return; }
  const n = [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight].map(v => v + 'px'), put = v => { [t.style.left, t.style.top, t.style.width, t.style.height] = v; };
  if (old[id]) { put(old[id]); t.offsetWidth; }
  put(n); old[id] = n;
}
const SCROLLS = ['.page', '.what', '.list', '.scroll', '.askmid']; let lastPage = '';
function draw(fresh) {
  if (!ready) return; // the other files are still loading
  if (!open || tab != 'home') edit = false;
  const st = document.body.style, [c, a] = open && !(tab == 'home' && look.tone != 'Always the same') ? T[tab].slice(1, 3) : asks.length ? ['#8a421f', '#d5906f'] : run ? ['#41319a', '#9d8fe0'] : look.tone != 'Always the same' ? sky() : ['#2a2a32', '#c4c4ce'];
  isl.className = (hovering ? 'catch ' : '') + (open ? 'open' : 'small') + ' s' + Object.keys(Z).indexOf(look.size) + (look.form == 'Floating' ? ' float' : '');
  st.setProperty('--c', c); st.setProperty('--a', a); st.setProperty('--ph', Z[look.size][3] + 'px');
  st.setProperty('--bg', { 'Pure black': '#000', 'Soft black': '#0a0a0c', Charcoal: '#141418' }[look.black]);
  st.setProperty('--gl', { Off: 0, Low: .45, Medium: .85, High: 1 }[look.glow]);
  const page0 = tab + (subs[tab] || ''), ys = page0 == lastPage ? SCROLLS.map(s => box.querySelector(s)?.scrollTop || 0) : [], f = document.activeElement, typing = f?.id && box.contains(f) && 'selectionStart' in f && { id: f.id, v: f.value, a: f.selectionStart, b: f.selectionEnd };
  box.innerHTML = open ? panel() : pill();
  // Lists may shrink when a page is full, but never below two rows, and a short one keeps no empty room.
  for (const e of box.querySelectorAll('.page>.list,.page>.what,.page>.scroll,.split>div>.list')) { e.style.minHeight = 0; e.style.minHeight = Math.min(e.scrollHeight, e.matches('.what') ? 44 : 72) + 'px'; }
  ys.forEach((y, i) => { const e = y && box.querySelector(SCROLLS[i]); if (e) e.scrollTop = y; }); lastPage = page0;
  // A request that arrives while you type must not eat your words.
  const again = typing && document.getElementById(typing.id);
  if (again) { if (!again.dataset.fresh) again.value = typing.v; again.focus(); try { again.setSelectionRange(typing.a, typing.b); } catch { /* not a text box */ } }
  if (fresh) { box.style.animation = 'none'; box.offsetWidth; box.style.animation = ''; }
  $('#win').hidden = !win; if (win) settings();
  for (const f of drawn) f();
  fit(); slide('#ag'); slide('#sb'); slide('#dk'); save();
}

/* ---- requests from agents ---- */
function current() { return open && tab == 'agents' ? asks.find(a => ag == 'all' || a.agent == ag) : asks[0]; }
function decide(choice) {
  // A click that was already on its way must not answer a request that just appeared.
  if (Date.now() - shownAt < 450) return;
  const a = current(); if (!a) return;
  const done = invoke('answer', { id: a.id, choice });
  asks = asks.filter(x => x != a); shownAt = Date.now();
  note = ''; offer = null;
  if (choice != 'skip') {
    const row = { ...a, choice, at: now() }, t = today(); grow(1);
    if (choice == 'allow') t.allowed++; else { t.denied++; if (a.risk.level == 'high') t.risky++; }
    done.then(key => { if (key) { row.undo = key; draw(); } });
    if (choice == 'allow' && a.risk.level != 'high' && a.input?.command && a.folder) {
      const k = a.folder + '\n' + a.input.command; times[k] = (times[k] || 0) + 1;
      if (times[k] == 3) offer = a;
    }
    answered.unshift(row); answered.length = Math.min(answered.length, 20); }
  if (choice == 'allow') { happyUntil = Date.now() + 2500; setTimeout(draw, 2600); }
}
function tone(notes = [[523, 0], [784, .13]]) { if (look.sound == 'On') invoke('chime', { notes }).catch(() => {}); }
const hear = who => { heard = new Date().toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }); if (A[who]) kit.heard[who] = heard; };
function arrive(a) {
  hear(a.agent); if (asks.some(x => x.id == a.id)) return; if (!asks.length) shownAt = Date.now(); asks.push(a); draw(asks.length == 1); setTimeout(() => tone(), 60); aloud(`${agent(a)} needs you${project(a) ? ' in ' + project(a) : ''}`); }
listen('auto', e => { hear(e.payload.agent); answered.unshift({ ...e.payload, choice: 'auto', at: now() }); answered.length = Math.min(answered.length, 20); draw(); });
listen('ask', e => arrive(e.payload));
listen('gone', e => { const first = asks[0]?.id; asks = asks.filter(a => a.id != e.payload); if (asks[0]?.id != first) shownAt = Date.now(); draw(); });

const flip = d => { const k = Object.keys(L); copy(k[(Math.max(0, k.indexOf(lay)) + d + k.length) % k.length]); };
let sureAt = 0; const quitButton = () => `<button class="b quit ${sureAt > Date.now() ? 'sure' : ''}" data-do="quit">${sureAt > Date.now() ? 'Sure?' : 'Quit'}</button>`;
const act = {
  expand() { open = true; tab = asks.length ? 'agents' : 'home'; ag = 'all'; }, deny() { decide('deny'); }, allow() { decide('allow'); }, skip() { decide('skip'); },
  async explain() { const a = current(); if (!a || busy) return; busy = 'explain'; draw(); try { explained[a.id] = await invoke('explain', { id: a.id }); } catch (e) { explained[a.id] = String(e); } busy = ''; draw(); },
  no() { offer = null; }, always() { const a = offer; offer = null; invoke('add_rule', { ask: a }).then(() => { note = 'Done. You can remove it in Settings, Always allowed.'; draw(); }, e => { note = String(e); draw(); }); },
  card,
  edit() { edit = !edit; }, prev() { flip(-1); }, next() { flip(1); }, settings() { win = !win; open = false; }, quit() { if (sureAt > Date.now()) return invoke('quit'); sureAt = Date.now() + 4000; setTimeout(draw, 4100); },
  run() {
    run = !run; clearInterval(timer); if (!run) return;
    ends = Date.now() + left * 1000;
    timer = setInterval(() => {
      left = Math.max(0, Math.round((ends - Date.now()) / 1000));
      if (!left) { run = false; clearInterval(timer); left = min * 60; today().focus += min; grow(2); happyUntil = Date.now() + 6000; setTimeout(draw, 6100); return draw(); }
      document.querySelectorAll('#clk,[data-clk]').forEach(n => n.textContent = mmss());
      if (!open && !asks.length && $('#pt')) $('#pt').textContent = mmss();
    }, 1000);
  },
};

/* ---- the day as a picture: numbers only, never commands or project names ---- */
async function card() {
  const t = today(), c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 }), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1080, 1080);
  const glow = g.createRadialGradient(540, 1240, 0, 540, 1240, 860); glow.addColorStop(0, '#8a421f'); glow.addColorStop(.5, '#3a1c0e'); glow.addColorStop(1, 'transparent');
  g.fillStyle = glow; g.fillRect(0, 0, 1080, 1080);
  const svg = buddy('done', 440).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replaceAll('var(--a)', '#d09a80');
  const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await img.decode();
  g.drawImage(img, 320, 90, 440, 440);
  g.fillStyle = '#f3f2f0'; g.textAlign = 'center';
  const text = (s, y, z, w = 700) => { g.font = `${w} ${z}px Onest`; g.fillText(s, 540, y); };
  text(`${t.focus} minutes focused`, 680, 82); text(`${t.allowed + t.denied} agent requests checked`, 768, 42, 500); text(`${t.risky} risky ${t.risky == 1 ? 'one' : 'ones'} stopped`, 830, 42, 500);
  g.fillStyle = '#c9b3a8'; text(`${day()}, with ${me.name} on Buddy Island`, 985, 30, 500);
  // The browser's background encoders can wait seconds for their turn on battery; this one doesn't.
  const png = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), x => x.charCodeAt());
  let said;
  try { await invoke('save_card', png, { headers: { name: 'buddy-' + new Date().toLocaleDateString('en-CA') } }); said = 'Saved in Pictures, Buddy Island.'; } catch (e) { said = String(e); }
  if (tab == 'today') { note = said; draw(); }
}

let quietUntil = 0, hold, drag = null, pull = null;
document.addEventListener('click', e => {
  if (Date.now() < quietUntil && !e.target.closest('.k')) return;
  const b = e.target.closest('[data-do],[data-tab],[data-ag],[data-min],[data-look],[data-me],[data-feel],[data-page],[data-lay],[data-rm],[data-sz],[data-co],[data-add],[data-undo],[data-unrule],[data-sub],[data-x]');
  if (!b) { if (open && !e.target.closest('#isl')) { open = false; draw(1); } return; }
  const x = b.dataset, was = open; let f = 0;
  if (x.do) act[x.do]();
  if (x.tab) { tab = x.tab; f = 1; note = ''; const s = { battery: 'PC health', system: 'PC health', next: 'Calendar', mail: 'Mail', files: 'Files', clips: 'Clipboard', notes: 'Tasks' }[x.w]; if (s) subs[tab] = s; }
  if (x.undo) { const row = answered.find(a => a.undo == x.undo); invoke('undo', { key: x.undo }).then(() => { row.choice = 'undone'; note = 'The earlier version is back.'; draw(); }, e => { note = String(e); draw(); }); }
  if (x.unrule) invoke('remove_rule', { rule: rules[x.unrule] }).then(load);
  if (x.ag) { ag = x.ag; f = 1; shownAt = Date.now(); }
  if (x.min) { min = +x.min; left = min * 60; ends = Date.now() + left * 1000; }
  if (x.sub) { subs[tab] = x.sub; f = 1; }
  if (x.x) more[x.x](x.i, x);
  if (x.look) { look[x.look] = x.v; tell(); }
  if (x.me) me[x.me] = x.v;
  if (x.feel) feel = x.feel;
  if (x.page) { page = x.page; note = ''; if (page == 'rules') load(); if (page == 'agents') { findLinks(); findAccounts(); } if (page == 'helps') more.boot();  $('#set').scrollTop = 0; }
  if (x.lay) copy(x.lay);
  if (x.rm) { ws.splice(+x.rm, 1); lay = 'My layout'; }
  if (x.add && form4(ws)) { if (ws.length < uniform[form4(ws)]) ws.push([x.add, form4(ws), 'Smoke']); lay = 'My layout'; }
  else if (x.add) {
    while (used() >= 8) { const q = ws.reduce((a, c) => cell[c[1]] > cell[a[1]] ? c : a); q[1] = q[1] == 'lg' ? 'wd' : 'sm'; }
    ws.push([x.add, used() < 7 ? 'wd' : 'sm', 'Smoke']); lay = 'My layout';
  }
  if (x.co) { const q = ws[x.co], l = Object.keys(tint); q[2] = l[(l.indexOf(q[2]) + 1) % l.length]; lay = 'My layout'; }
  if (x.sz) { const q = ws[x.sz], l = ['sm', 'wd', 'lg']; let n = l[(l.indexOf(q[1]) + 1) % 3]; if (used() - cell[q[1]] + cell[n] > 8) n = 'sm'; q[1] = n; lay = 'My layout'; }
  draw(was != open || f);
});
const load = async () => { rules = await invoke('rules'); draw(); };
document.addEventListener('input', e => { if (e.target.id == 'nm') { me.name = e.target.value; $('#stage p').textContent = me.name; save(); } });
document.addEventListener('keydown', e => { if (e.key == 'Escape') { if (win) win = false; else open = false; draw(1); } });
document.addEventListener('contextmenu', e => e.preventDefault());
// Clicking another app folds the island in.
window.addEventListener('blur', () => { if (open && !pull && !drag && !stay && !filesWait) { open = false; draw(1); } });

document.addEventListener('pointerdown', e => {
  const w = e.target.closest('.w');
  if (e.target.id == 'grip') { pull = { x: e.screenX, v: Z[look.size][0] * Z[look.size][1] }; e.target.setPointerCapture(e.pointerId); e.preventDefault(); return; }
  if (w && !edit) hold = setTimeout(() => { edit = true; draw(); }, 480);
  if (w && edit && !e.target.closest('.k')) { drag = w; w.classList.add('drag'); e.preventDefault(); }
});
document.addEventListener('pointermove', e => {
  if (pull) {
    const want = pull.v + (e.screenX - pull.x) * (look.where == 'Centre' ? 2 : 1), v = k => Z[k][0] * Z[k][1];
    const n = Object.keys(Z).reduce((a, b) => Math.abs(v(b) - want) < Math.abs(v(a) - want) ? b : a);
    if (n != look.size) { look.size = n; draw(); } return;
  }
  if (!drag) return;
  const o = document.elementsFromPoint(e.clientX, e.clientY).map(n => n.closest('.w')).find(n => n && n != drag);
  if (!o || drag.over == o) return; drag.over = o;
  const g = drag.parentNode, all = [...g.children], was = all.map(n => n.getBoundingClientRect());
  g.insertBefore(drag, all.indexOf(o) > all.indexOf(drag) ? o.nextSibling : o);
  all.forEach((n, i) => { const b = n.getBoundingClientRect(); n.animate([{ translate: `${was[i].x - b.x}px ${was[i].y - b.y}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,1.1,.34,1)' }); });
});
document.addEventListener('pointerup', () => {
  clearTimeout(hold); if (pull || drag) quietUntil = Date.now() + 90; pull = null;
  if (!drag) return;
  const o = [...drag.parentNode.children].map(n => n.dataset.w);
  if (o.join() != ws.map(x => x[0]).join()) { ws.sort((a, b) => o.indexOf(a[0]) - o.indexOf(b[0])); lay = 'My layout'; }
  drag = null; draw();
});
let mv; document.addEventListener('mousemove', e => { cancelAnimationFrame(mv); mv = requestAnimationFrame(() => document.querySelectorAll('.pup').forEach(p => { const r = p.ownerSVGElement.getBoundingClientRect(), a = e.clientX - r.x - r.width / 2, b = e.clientY - r.y - r.height / 2, d = Math.hypot(a, b) || 1, k = Math.min(6, d / 16); p.style.transform = `translate(${a / d * k}px,${b / d * k * .7}px)`; })); });

// Endless animations redraw the glow 60 times a second, which is far too much for
// something that is always on. Blinking, glancing and the clock use short timers, so a resting island uses almost no processor time.
setInterval(() => { document.body.classList.add('blink'); setTimeout(() => document.body.classList.remove('blink'), 150); }, 5200);
setInterval(() => { if (run || (win && feel == 'work')) document.body.classList.toggle('glance'); }, 2600);
let minute = now();
setInterval(() => { if (now() == minute) return; minute = now(); if (open && tab == 'home' && !edit && !drag) draw(); else if (open) { if ($('#tm')) $('#tm').textContent = minute; } else if (!asks.length && !run) draw(); }, 1000);

const loaded = new Promise(r => document.readyState == 'complete' ? r() : window.addEventListener('load', r));
Promise.all([document.fonts.ready, loaded]).then(() => { ready = true; draw(1); invoke('waiting').then(l => l.forEach(arrive)); });
