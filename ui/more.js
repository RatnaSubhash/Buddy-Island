// The everyday tools: menu, music, shelf, tools, tasks, modes and reminders.
T.menu = ['Menu', '#2a2a32', '#c4c4ce', ''];
const subs = { shelf: 'Notes', tools: 'Calculate', focus: 'Timer', today: 'Day' };
let clips = [], find = '', sumText = '', rate = '', pc = {}, song = null, cover = '', level = null, takenKeys = [], screenCount = 1;
const rail = (list, html) => `<div class="rail" id="sb"><span class="th"></span>${list.map(n => `<button data-sub="${n}" aria-pressed="${subs[tab] == n}">${n}</button>`).join('')}</div><div class="page">${html}</div>`;
/* An empty page still says something, large, instead of leaving a hole: the first sentence is the headline. */
const nothing = text => { const [, a, b] = text.match(/^(.+?)\.(?: (.+))?$/s) || [0, text, '']; return `<div class="empty"><div class="g"><h1 class="ttl">${a}</h1>${b ? `<p class="sub">${b}</p>` : ''}</div>${buddy('rest', 78)}</div>`; };
/** A tile with a small coloured picture, a name and a few words. */
const picTile = (name, i, path, color, title, words, more = '') => `<button class="tile card" data-x="${name}" ${i == null ? '' : `data-i="${i}"`} style="--k:${color}" ${more}><i class="chip">${ico(path, 17)}</i><strong>${title}</strong><span>${words}</span></button>`;
const field = (id, hint, value = '', extra = '') => `<input id="${id}" class="ask" placeholder="${hint}" aria-label="${hint}" value="${safe(value)}" autocomplete="off" spellcheck="false" ${extra}>`;
const item = (text, right, tag = '') => `<div class="it"><div class="g">${text}</div>${tag ? `<span>${tag}</span>` : ''}${right}</div>`;
const small = (label, name, i) => `<button class="b tiny" data-x="${name}" data-i="${i}">${label}</button>`;
const cross = (name, i, label = 'Remove') => `<button class="ico xs" data-x="${name}" data-i="${i}" aria-label="${label}">${ico('M7 7l10 10M17 7L7 17', 14)}</button>`;
const tick = (on, name, i, text) => `<label class="ck"><input type="checkbox" data-x="${name}" data-i="${i}" ${on ? 'checked' : ''}><span>${safe(text)}</span></label>`;
const list = (rows, empty) => rows.length ? `<div class="list">${rows.join('')}</div>` : empty ? nothing(empty) : '';
const base = f => f.split(/[\\/]/).pop();

/* ---- what language is it? Only a guess, for the label ---- */
const lang = t => /^\s*[[{][\s\S]*[\]}]\s*$/.test(t) && (() => { try { JSON.parse(t); return 1; } catch { return 0; } })() ? 'JSON'
  : /^\s*(def |from \w+ import|import \w+$|class \w+.*:$)|print\(/m.test(t) ? 'Python' : /\bfn \w+|let mut |println!|impl /.test(t) ? 'Rust'
  : /^\s*(SELECT|INSERT|UPDATE|CREATE TABLE)\b/im.test(t) ? 'SQL' : /<\/?[a-z][\s\S]*>/i.test(t) ? 'HTML' : /\b(const|let|var|function|=>|console\.)/.test(t) ? 'JavaScript'
  : /^\s*(git|npm|cd|ls|docker|pip|cargo|curl)\s/m.test(t) ? 'Shell' : /^https?:\/\/\S+$/.test(t.trim()) ? 'Link' : '';
/* Looks like a password: one word with capitals, small letters, digits and signs. */
const hush = t => /^\S{8,64}$/.test(t) && /[a-z]/.test(t) && /[A-Z]/.test(t) && /\d/.test(t) && /[^\w./:\\-]/.test(t) && !/^https?:|[(){};=]/.test(t);

function copied({ text, secret, sequence }) {
  if (secret || hush(text)) {
    const wait = { '30 s': 30, '2 min': 120 }[look.clear];
    if (wait) setTimeout(() => invoke('forget', { sequence }), wait * 1000);
    return;
  }
  clips = [text, ...clips.filter(c => c != text)].slice(0, 20);
  offerHelp(text);
  if (open && tab == 'shelf' && subs.shelf == 'Clipboard') draw();
}

const templates = { 'Meeting agenda': ['Goal of the meeting', 'What to decide', 'Who does what next'], 'Bug report': ['What happened', 'What should happen', 'Steps to repeat it', 'Version and device'] };
const shelf = {
  Notes: () => field('addnote', 'Write a note. Start with ! for a task') + list(kit.notes.map((n, i) => item(tick(n.done, 'note', i, n.text), cross('dropnote', i))), 'No notes yet. What you write is kept on this PC.') + `<div class="acts">${Object.keys(templates).map(t => small(t, 'template', t)).join('')}</div>`,
  Clipboard: () => list(clips.map((c, i) => item(`<button class="clip" data-x="copyclip" data-i="${i}" title="Copy">${safe(c.slice(0, 200))}</button>`, (isError(c) ? small('Explain', 'whyclip', i) : small('Ask', 'askclip', i)) + small('Keep', 'keep', i), isError(c) ? 'Error' : lang(c))), 'Nothing copied yet. Text you copy shows up here until Buddy closes. Passwords are left out.'),
  Snippets: () => field('find', 'Search snippets', find) + list(kit.snips.map((s, i) => [s, i]).filter(([s]) => (s.text + s.lang).toLowerCase().includes(find.toLowerCase())).map(([s, i]) => item(`<button class="clip" data-x="copysnip" data-i="${i}" title="Copy">${safe(s.text.slice(0, 200))}</button>`, cross('dropsnip', i), s.lang)), find ? 'Nothing matches.' : 'No snippets yet. Press Keep on something in Clipboard to save it here.'),
};
V.shelf = () => rail(Object.keys(shelf), shelf[subs.shelf]() + (note ? `<p class="sub">${safe(note)}</p>` : ''));

/* ---- tools ---- */
const place2time = z => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: z });
/* the pages of Tools are in pc.js and screen.js */
const tools = {};
V.tools = () => rail(Object.keys(tools), tools[subs.tools]());

/* ---- focus: timer, modes, breaks ---- */
const modes = { Work: { pic: ['M4 8h16v11H4zM9 8V5h6v3M4 13h16', '#d5906f'], min: 50, lay: 'Colours', look: { sound: 'On', rest: 'Buddy and time' }, says: '50 minute focus, sounds on' }, Study: { pic: ['M12 7c-2-2-5-2-8-1.5v12c3-.5 6-.5 8 1.5 2-2 5-2 8-1.5v-12c-3-.5-6-.5-8 1.5zM12 7v12', '#7fb0a4'], min: 25, lay: 'Calm', look: { sound: 'On', rest: 'Buddy and time' }, says: '25 minute focus, calm Home' }, Sleep: { pic: ['M19 14.5A7.5 7.5 0 019.5 5 7.5 7.5 0 1019 14.5z', '#8399c9'], look: { sound: 'Off', glow: 'Low', rest: 'Only Buddy' }, says: 'Quiet and dim, no reminders' }, Game: { pic: ['M7 8h10a4 4 0 014 4v2a3 3 0 01-5.5 1.5h-7A3 3 0 013 14v-2a4 4 0 014-4zM8 10.5v3M6.5 12h3M16 12h.01', '#a78bd0'], look: { sound: 'Off', rest: 'Only Buddy' }, says: 'No sounds or reminders' }, Meeting: { pic: ['M4 7h11v10H4zM15 11l5-3v8l-5-3', '#c98a9e'], look: { sound: 'Off', rest: 'Only Buddy', size: 'Mini' }, says: 'Small and silent, until turned off' } };
const calm = () => ['Sleep', 'Game', 'Meeting'].includes(kit.mode);
const breaks = { Break: 50, 'Rest your eyes': 20, Stretch: 60 };
const focus = {
  Timer: () => V.timer(),
  Modes: () => `<div class="tiles modes fill">${Object.entries(modes).map(([n, m]) => picTile('mode', n, ...m.pic, n, m.says, `aria-pressed="${kit.mode == n}"`)).join('')}</div>`,
  Breaks: () => '<h1 class="ttl">Remind me to</h1>' + Object.entries(breaks).map(([n, m]) => item(`<strong>${n}</strong>`, `<button class="sw" role="switch" aria-checked="${!!kit.remind[n]}" aria-label="${n}" data-x="remind" data-i="${n}"></button>`, `every ${m} minutes`)).join(''),
};
V.focus = () => rail(Object.keys(focus), focus[subs.focus]());

/* ---- today: the day, the task inbox and the end of the day ---- */
const key = d => d.toLocaleDateString('en-CA'), dayView = V.today;
const wrap = ['Save and commit your work', "Write down tomorrow's first task", 'Close what you no longer need'];
const inbox = () => [...asks.map(a => [wants(a), 'Agents', `<button class="b tiny" data-tab="agents">Open</button>`]), ...kit.tasks.map((t, i) => [tick(t.done, 'task', i, t.text), '', cross('droptask', i)]), ...kit.notes.map((n, i) => [n, i]).filter(([n]) => !n.done).map(([n, i]) => [tick(false, 'note', i, n.text), 'Note', ''])];
const today2 = {
  Day: () => dayView(),
  Week: () => {
    const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 864e5)), v = days.map(d => stats[key(d)]?.focus || 0), top = Math.max(...v, 1), all = v.reduce((a, b) => a + b);
    return `<h1 class="ttl">${all} minutes this week</h1><div class="week">${days.map((d, i) => `<div><span>${v[i] || ''}</span><b><i style="height:${Math.round(v[i] / top * 100)}%"></i></b><span>${d.toLocaleDateString([], { weekday: 'short' })}</span></div>`).join('')}</div>`;
  },
  Tasks: () => field('addtask', 'Add a task') + list(inbox().map(([a, b, c]) => item(a, c, b)), 'Nothing to do. Tasks, open notes and questions from your agents meet here.'),
  'Wrap up': () => { const d = kit.wrap[key(new Date())] || []; return (d.filter(Boolean).length == wrap.length ? '<h1 class="ttl">Done for today</h1>' : '<h1 class="ttl">Before you stop</h1>') + wrap.map((w, i) => item(tick(d[i], 'wrap', i, w), '')).join(''); },
};
V.today = () => rail(Object.keys(today2), today2[subs.today]());

/* ---- music ---- */
const mins = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const songWords = () => ''; let underSong = songWords;
V.music = () => !song ? `<div class="hero"><div class="g"><h1 class="ttl huge">Nothing is playing</h1><p class="sub">Start music in Spotify, a browser or any player that works with Windows.</p></div>${buddy('music', 128)}</div>`
  : `<div class="hero song">${cover ? `<img class="art" src="${cover}" alt="">` : `<div class="art none">${buddy('music', 110)}</div>`}<div class="g"><h1 class="ttl clamp">${safe(song.title)}</h1><p class="sub">${safe(song.artist)}</p>${underSong()}<div class="track"><span>${song.length ? mins(song.at) : ''}</span>${song.length ? `<div class="bar"><i style="width:${Math.min(100, song.at / song.length * 100)}%"></i></div>` : '<div class="g"></div>'}<span>${song.length ? mins(song.length) : ''}</span></div><div class="acts keys"><button class="ico" data-x="play" data-i="back" aria-label="Previous">${ico('M18 5L8 12l10 7zM5 5v14')}</button><button class="play" data-x="play" data-i="toggle" aria-label="${song.playing ? 'Pause' : 'Play'}" title="${song.playing ? 'Pause' : 'Play'}">${ico(song.playing ? 'M9 6v12M15 6v12' : 'M8 5.5l11 6.5-11 6.5z', 20)}</button><button class="ico" data-x="play" data-i="next" aria-label="Next">${ico('M6 5l10 7-10 7zM19 5v14')}</button><button class="b tiny" data-x="lyrics" title="Lyrics send the song name to lrclib.net">${kit.lyrics ? 'Hide lyrics' : 'Show lyrics'}</button></div></div></div>`;
/* The page takes a deep shade of the cover, so it still melts into the black. */
async function tintFrom(bytes) {
  if (cover) URL.revokeObjectURL(cover);
  cover = ''; [T.music[1], T.music[2]] = ['#7a1732', '#cf6d84'];
  if (!bytes) return;
  try {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)])), img = new Image(); img.src = url; await img.decode(); cover = url;
    const c = Object.assign(document.createElement('canvas'), { width: 12, height: 12 }), g = c.getContext('2d'); g.drawImage(img, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data, s = [0, 0, 0]; let w = 0;
    for (let i = 0; i < d.length; i += 4) { const a = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) + 1; w += a; s[0] += d[i] * a; s[1] += d[i + 1] * a; s[2] += d[i + 2] * a; }
    const m = s.map(v => v / w), top = Math.max(...m, 1), hex = k => '#' + m.map(v => Math.round(v / top * k).toString(16).padStart(2, '0')).join('');
    T.music[1] = hex(110); T.music[2] = hex(215);
  } catch { /* a cover Buddy can't read only means the usual colour */ }
}
async function hearMusic() {
  const next = await invoke('music', { known: song?.title || '' }).catch(() => null), was = JSON.stringify(song);
  if (next?.title != song?.title) await tintFrom(next?.cover);
  if (next) delete next.cover;
  song = next; if (JSON.stringify(song) != was && open && ['music', 'home'].includes(tab) && !drag) draw();
}

/* ---- menu ---- */
V.menu = () => `<div class="row"><span class="sub">Volume</span><input id="vol" type="range" min="0" max="100" value="${level ?? 0}" aria-label="Volume" ${level == null ? 'disabled' : ''}></div><div class="apps">${Object.entries(T).filter(([k]) => k != 'menu').map(([k, [n, , a, p]]) => `<button data-tab="${k}" style="--k:${a}">${ico(p, 18)}${n}</button>`).join('')}</div><div class="menu"><button class="b" data-x="arrange">Edit Home</button><button class="b" data-do="settings">Settings</button><button class="b" data-x="fold">Fold in</button><button class="b" data-x="hide">Hide</button>${quitButton()}</div><p class="sub">After Hide, ${takenKeys.includes('hide') ? '' : 'Ctrl + Alt + H or '}the tray icon brings ${safe(me.name)} back.</p>`;

/* ---- widgets ---- */
Object.assign(inside, {
  music: z => song ? (cover ? `<img class="cov" src="${cover}" alt="" draggable="false">` : '') + two(safe(song.title), safe(song.artist) || 'Music') : two(z == 'sm' ? 'Quiet' : 'Nothing is playing', 'Music'),
  notes: z => { const n = inbox(), t = [...kit.tasks, ...kit.notes].find(x => !x.done); return z == 'sm' || !t ? num(n.length, 'to do') : two(safe(t.text), n.length + ' to do'); },
  system: () => num((pc.memory ?? 0) + '%', 'memory'),
});

/* ---- what the buttons do ---- */
const put = (l, text) => { l.unshift({ text: text.slice(0, 500), done: false }); };
const go = (name, o) => { invoke(name, o).catch(e => { note = String(e); draw(); }); };
const say = p => p.then(() => { note = 'Copied.'; draw(); }, e => { note = String(e); draw(); });
const more = {
  note: i => { kit.notes[i].done = !kit.notes[i].done; }, dropnote: i => kit.notes.splice(i, 1), task: i => { kit.tasks[i].done = !kit.tasks[i].done; }, droptask: i => kit.tasks.splice(i, 1),
  template: t => kit.notes.unshift(...templates[t].map(x => ({ text: x + ': ', done: false }))),
  copyclip: i => say(invoke('copy', { text: clips[i] })), keep: i => { if (!kit.snips.some(s => s.text == clips[i])) kit.snips.unshift({ text: clips[i], lang: lang(clips[i]) }); note = 'Kept in Snippets.'; },
  copysnip: i => say(invoke('copy', { text: kit.snips[i].text })), dropsnip: i => kit.snips.splice(i, 1),
  copyfile: i => say(invoke('copy', { file: kit.files[i] })), showfile: i => invoke('show', { file: kit.files[i] }).catch(e => { note = String(e); draw(); }), dropfile: i => kit.files.splice(i, 1),
  dropzone: i => kit.zones.splice(i, 1), play: what => invoke('control', { what }).then(() => setTimeout(hearMusic, 350), () => {}),
  remind: n => { kit.remind[n] = kit.remind[n] ? 0 : Date.now() + breaks[n] * 6e4; },
  wrap: i => { const k = key(new Date()), d = kit.wrap[k] || []; d[i] = !d[i]; kit.wrap = { [k]: d }; if (d.filter(Boolean).length == wrap.length) happyUntil = Date.now() + 4000; },
  play1: () => { invoke('chime', { notes: [[523, 0], [784, .13]] }).catch(() => {}); },
  bar: k => { kit.off[k] = !kit.off[k]; },
  fold: () => { open = false; }, hide: () => { open = false; invoke('hide', { hidden: true }); }, arrange: () => { tab = 'home'; edit = true; },
  mode(n) {
    if (kit.before) { Object.assign(look, kit.before); kit.before = null; }
    if (kit.mode == n) { kit.mode = ''; return tell(); }
    const m = modes[n]; kit.mode = n; kit.before = Object.fromEntries(Object.keys(m.look).map(k => [k, look[k]])); Object.assign(look, m.look);
    if (m.min && !run) { min = m.min; left = min * 60; } if (m.lay) copy(m.lay); tell();
  },
};
Object.assign(act, {
  did() { if (flash?.kind) kit.remind[flash.kind] = Date.now() + breaks[flash.kind] * 6e4; flash = null; }, snooze() { if (flash?.kind) kit.remind[flash.kind] = Date.now() + 6e5; flash = null; },
});
/* boxes that keep their text after Enter */
const keeps = new Set(['sum']);
const enter = {
  addnote: t => t.startsWith('!') ? put(kit.tasks, t.slice(1).trim()) : put(kit.notes, t), addtask: t => put(kit.tasks, t),
};
document.addEventListener('keydown', e => { const f = enter[e.target.id], t = e.target.value?.trim(); if (e.key != 'Enter' || !f || !t) return; if (!keeps.has(e.target.id)) e.target.value = ''; f(t); draw(); });
document.addEventListener('input', e => {
  if (e.target.id == 'sum') { sumText = e.target.value; rate = ''; showSum(); }
  if (e.target.id == 'find') { find = e.target.value; draw(); }
  if (e.target.id == 'vol') { level = +e.target.value; invoke('volume', { set: level }).catch(() => {}); }
});

/* ---- short messages and reminders in the resting island ---- */
function shout(text, o = {}) { if (o.act != 'read' && !o.silent) aloud(text); flash = { text, ...o }; draw(!open); if (look.sound == 'On' && o.kind) tone(); if (!o.kind) { const f = flash; setTimeout(() => { if (flash == f) { flash = null; draw(); } }, 8000); } }
let warned = {};
function remind() { if (flash || asks.length || calm()) return; const n = Object.keys(breaks).find(n => kit.remind[n] && Date.now() > kit.remind[n]); if (n) shout(n, { kind: n, mood: 'rest' }); }

/* ---- shortcuts, files, hover ---- */
function press(what) {
  if (what == 'home' && open) { open = false; return draw(1); }
  win = false; open = true; note = ''; tab = what == 'capture' ? 'shelf' : what; if (what == 'capture') subs.shelf = 'Notes';
  draw(1); invoke('take_keyboard'); if (what == 'capture') setTimeout(() => $('#addnote')?.focus(), 60); if (what == 'ask') setTimeout(() => $('#say')?.focus(), 60);
}
function dropped(paths) { kit.files = [...new Set([...paths, ...kit.files])].slice(0, 30); win = false; open = true; tab = 'shelf'; subs.shelf = 'Files'; note = paths.length ? `${paths.length == 1 ? base(paths[0]) : paths.length + ' files'} added.` : ''; hovering = ''; draw(1); waitFiles(8); }
listen('key', e => press(e.payload)); listen('copied', e => copied(e.payload)); listen('tauri://drag-drop', e => { if (e.payload.paths?.length) dropped(e.payload.paths); else endHover(); });
listen('late', e => { const a = asks.find(x => x.id == e.payload); if (!a) return; asks = asks.filter(x => x != a); shownAt = Date.now(); answered.unshift({ ...a, choice: 'deny', at: now() }); today().denied++; shout('Denied, no answer in time'); });
let over, away, byHover = false;
isl.addEventListener('mouseenter', () => { clearTimeout(away); if (look.opens == 'On hover' && !open && !win && !flash?.kind) over = setTimeout(() => { byHover = true; act.expand(); draw(1); }, 260); });
isl.addEventListener('mouseleave', () => { clearTimeout(over); if (byHover && open) away = setTimeout(() => { if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) || edit || drag || pull) return; byHover = false; open = false; draw(1); }, 800); });

const tell = () => { invoke('in_screenshots', { show: look.capture != 'Leave out' }).catch(() => {}); return invoke('deny_after', { seconds: { '1 min': 60, '5 min': 300, '9 min': 540 }[look.deny] || 0 }); };
listen('hidden', e => { open = false; win = false; draw(!e.payload); });
/* the cover is there the moment Home opens, not two seconds later */
const unfold = act.expand; act.expand = () => { unfold(); hearMusic(); };
tell(); invoke('taken').then(t => { takenKeys = t; }); invoke('screens').then(n => { screenCount = n; });
/* Only what is on screen is refreshed often. */
setInterval(async () => {
  remind(); if (!open) return;
  if (tab == 'menu' && document.activeElement?.id != 'vol') { const v = await invoke('volume', { set: null }).catch(() => null); if (v != level) { level = v; draw(); } }
  if (tab == 'music' || (tab == 'home' && ws.some(w => w[0] == 'music'))) hearMusic();
  if (tab == 'tools' && subs.tools == 'PC health') { pc = await invoke('health'); draw(); }
}, 2000);
