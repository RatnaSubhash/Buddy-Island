// Developer tools, file search, text from a snip, calendar and lyrics.
(() => {
  subs.dev = 'Git';
  let git = null, bad = '', out = null, busyRun = '', risky = null, ports = null, sure = '', info = null, command = '', found = null, looking = '', words = '', song2 = '', lines = null, reading = false;
  const err = e => String(e?.message || e);
  const folders = () => [...new Set([kit.folder, ...asks.concat(answered).map(a => a.folder)].filter(Boolean))].slice(0, 3);
  const chooser = () => field('folder', 'Paste the path of a project folder', kit.folder || '') + `<div class="acts">${folders().filter(f => f != kit.folder).map(f => small(safe(base(f)), 'folder', safe(f))).join('')}</div>`;
  const shown = name => open && tab == 'dev' && subs.dev == name;
  const version = () => kit.env[kit.folder];
  const testLine = () => kit.tests[kit.folder] ?? info?.test ?? '';

  /* ---- developer pages ---- */
  const dev = {
    Git: () => chooser() + (bad ? `<p class="sub">${safe(bad)}</p>` : !kit.folder ? nothing('Pick a project. Buddy only reads it. It never commits or changes anything here.') : !git ? '<p class="sub">Reading the project</p>'
      : `<div class="row"><h1 class="ttl g clamp">${safe(git.branch)}</h1>${small('Refresh', 'git', '')}</div><p class="sub">${[git.total ? `${git.total} changed` : 'Nothing changed', git.ahead && `${git.ahead} to push`, git.behind && `${git.behind} to pull`, !git.remote && 'not on a remote yet'].filter(Boolean).join(', ')}${git.last ? `<br>Last commit: ${safe(git.last)}` : ''}</p>` + (git.total ? list(git.changes.map(c => item(`<code class="path">${safe(c.file)}</code>`, '', c.kind)), '') : '')),
    Run: () => !kit.folder ? chooser() + nothing('Run commands here. Pick a project first, then type a command or run its tests.') : `<p class="sub">In ${safe(base(kit.folder))}${version() ? ', with ' + safe(version().name) : ''}</p>` + field('cmd', 'Type one command', command)
      + (risky ? `<div class="tile row"><div class="g"><strong>Run this?</strong><span>${safe(risky.reason)}</span></div><button class="b" data-x="norun">Cancel</button><button class="b main" data-x="yesrun">Run it</button></div>` : '')
      + `<div class="row"><span class="g sub">${busyRun ? 'Running ' + safe(busyRun) : out ? `${out.ok ? 'Passed' : out.late ? 'Stopped after 10 minutes' : 'Failed'} in ${out.seconds} s` : ''}</span>${busyRun ? '<button class="b" data-x="stoprun">Stop</button>' : testLine() ? `<button class="b" data-x="test">Run tests</button>` : ''}</div>`
      + (out && !busyRun ? `<code class="cmd out">${safe(out.text || 'No output')}</code>` : ''),
    Servers: () => !ports ? '<p class="sub">Looking for servers</p>' : list(ports.map(s => { const id = s.port + ':' + s.pid; return item(`<strong>${s.port}</strong> <span class="mut">${safe(s.name)}</span>`, `<button class="b tiny ${sure == id ? 'main' : ''}" data-x="stopserver" data-i="${id}">${sure == id ? 'Stop it?' : 'Stop'}</button>`); }), 'No servers running. A program of yours that waits for connections shows up here, with a Stop button.') + (note ? `<p class="sub">${safe(note)}</p>` : ''),
    Versions: () => !kit.folder ? chooser() + nothing('Switch versions. Pick a project first to see its Python or Node versions.') : list([item('<strong>Normal</strong>', version() ? small('Use', 'version', -1) : '<span class="mut">In use</span>'), ...(info?.versions || []).map((v, i) => item(`<strong>${safe(v.name)}</strong>`, version()?.bin == v.bin ? '<span class="mut">In use</span>' : small('Use', 'version', i)))], '') + '<p class="sub">Used for commands and tests you run in Buddy. Your other terminals stay as they are.</p>' + `<div class="row"><span class="g sub">Test command</span><input id="testcmd" class="ask half" aria-label="Test command" value="${safe(testLine())}" spellcheck="false"></div>`,
  };
  V.dev = () => rail(Object.keys(dev), dev[subs.dev]());
  const readGit = async () => { if (!kit.folder) return; const f = kit.folder; try { const g = await invoke('git', { folder: f }); if (f != kit.folder) return; git = g; bad = ''; } catch (e) { git = null; bad = err(e); } if (shown('Git')) draw(); };
  const readInfo = async () => { if (kit.folder) { info = await invoke('project', { folder: kit.folder }).catch(() => null); if (open && tab == 'dev') draw(); } };
  const readPorts = async () => { ports = await invoke('servers').catch(() => []); if (shown('Servers')) draw(); };
  const use = f => { kit.folder = f.trim().replace(/^"|"$/g, ''); git = info = out = risky = null; bad = ''; readGit(); readInfo(); };
  async function go(text, confirmed, test) {
    if (busyRun) return;
    if (!confirmed) { const r = await invoke('risk_of', { command: text }); if (r.level == 'high') { risky = { ...r, text, test }; return draw(); } }
    const folder = kit.folder; risky = null; busyRun = text; out = null; draw();
    try { out = await invoke('run', { folder, command: text, confirmed: !!confirmed, env: kit.env[folder]?.bin || null }); } catch (e) { out = { ok: false, seconds: 0, text: err(e) }; }
    busyRun = ''; if (test) kit.result = { ok: out.ok, name: base(folder) };
    if (out.ok) happyUntil = Date.now() + 3000; else if (test) { sadUntil = Date.now() + 8000; setTimeout(draw, 8100); }
    if (!shown('Run')) shout(test ? (out.ok ? 'Tests passed' : 'Tests failed') : out.ok ? 'Command finished' : 'Command failed', { mood: out.ok ? 'done' : test ? 'sad' : 'ask' });
    readGit(); draw();
  }
  Object.assign(more, {
    folder: use, git: readGit, norun: () => { risky = null; }, yesrun: () => { go(risky.text, true, risky.test); }, stoprun: () => { invoke('stop_run'); },
    test: () => { go(testLine(), false, true); }, version: i => { if (i < 0) delete kit.env[kit.folder]; else kit.env[kit.folder] = info.versions[i]; },
    async stopserver(id) {
      if (sure != id) { sure = id; note = ''; return; }
      const s = ports.find(p => p.port + ':' + p.pid == id); sure = '';
      try { await invoke('stop_server', { port: s.port, pid: s.pid, name: s.name }); note = `Stopped ${s.name} on ${s.port}.`; } catch (e) { note = err(e); }
      setTimeout(readPorts, 300);
    },
  });
  inside.dev = () => kit.result ? two(kit.result.ok ? 'Tests passed' : 'Tests failed', safe(kit.result.name)) : two('No test run yet', 'Tests');

  /* ---- file search and text from a snip ---- */
  shelf.Find = () => `<div class="pair">${field('finder', 'File name to look for', words)}${field('findin', 'In this folder', kit.findIn || kit.folder || '')}</div>` + (looking ? '<p class="sub">Looking</p>' : found ? list(found.files.map((f, i) => item(`<code class="path" title="${safe(f)}">${safe(base(f))}</code>`, small('Copy', 'copyfound', i) + small('Show', 'showfound', i))), found.all ? 'Nothing with that name.' : 'Not found in 4 seconds. Try a smaller folder.') + (found.files.length && !found.all ? '<p class="sub">There may be more. Try a smaller folder.</p>' : '') : nothing('Find a file. Type part of its name and the folder to look in, then press Enter.')) + (note ? `<p class="sub">${safe(note)}</p>` : '');
  async function search() {
    const f = kit.findIn || kit.folder; if (!words || !f) return;
    const mine = looking = words + Date.now(); draw();
    try { const r = await invoke('find_files', { folder: f, words }); if (mine != looking) return; found = r; note = ''; } catch (e) { found = null; note = err(e); }
    looking = ''; draw();
  }
  more.copyfound = i => say(invoke('copy', { file: found.files[i] })); more.showfound = i => { invoke('show', { file: found.files[i] }).catch(e => { note = err(e); draw(); }); };
  const plainClips = shelf.Clipboard;
  shelf.Clipboard = () => plainClips() + `<div class="row"><span class="g sub">${reading ? 'Reading the picture' : 'Or turn part of the screen into text'}</span><button class="b" data-x="snip" ${reading ? 'disabled' : ''}>Snip text</button></div>`;
  async function readText(file) {
    if (reading) return; reading = true; draw();
    try { const t = await invoke('read_text', { file }); note = ''; if (t.trim()) clips = [t, ...clips.filter(c => c != t)].slice(0, 20); else note = 'No text found in that picture.'; } catch (e) { note = err(e); }
    reading = false; const said = note; win = false; open = true; tab = 'shelf'; subs.shelf = 'Clipboard'; note = said; draw(1);
  }
  more.snip = () => { readText(null); }; more.readfile = i => { readText(kit.files[i]); };

  /* ---- lyrics: only looked up after you turn them on ---- */
  underSong = () => {
    let words = '';
    if (kit.lyrics) {
      if (!lines) words = '<p class="sub">Looking for the lyrics</p>'; else if (!lines.length) words = '<p class="sub">No lyrics for this one.</p>';
      else { const at = Math.max(0, lines.findLastIndex(l => l[0] <= song.at + 1)); words = `<div class="lyr"><p class="now">${safe(lines[at][1] || '♪')}</p><p>${safe(lines[at + 1]?.[1] || '')}</p></div>`; }
    }
    return words;
  };
  const parse = t => t.split('\n').map(l => l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)).filter(Boolean).map(m => [m[1] * 60 + +m[2], m[3]]);
  async function lyrics() {
    const id = song && song.title + '\n' + song.artist; if (!kit.lyrics || !id || id == song2) return;
    song2 = id; lines = null;
    try { const r = await fetch('https://lrclib.net/api/get?' + new URLSearchParams({ track_name: song.title, artist_name: song.artist, ...(song.length ? { duration: song.length } : {}) })); const j = r.ok ? await r.json() : {}; if (id == song2) lines = parse(j.syncedLyrics || ''); } catch { if (id == song2) { lines = []; } }
    if (open && tab == 'music') draw();
  }
  more.lyrics = () => { kit.lyrics = !kit.lyrics; song2 = ''; lyrics(); };

  /* ---- keyboard, drops and refreshing ---- */
  Object.assign(enter, { folder: use, cmd: t => { command = t; go(t); }, testcmd: t => { kit.tests[kit.folder] = t; }, finder: search, findin: t => { kit.findIn = t.replace(/^"|"$/g, ''); search(); } });
  for (const id of ['folder', 'cmd', 'testcmd', 'finder', 'findin']) keeps.add(id);
  document.addEventListener('input', e => { if (e.target.id == 'cmd') { command = e.target.value; risky = null; } if (e.target.id == 'finder') words = e.target.value.trim(); if (e.target.id == 'findin') kit.findIn = e.target.value; });
  let seen = '';
  setInterval(() => {
    lyrics();
    const at = open && tab == 'dev' ? subs.dev : ''; if (!at) { seen = ''; sure = ''; return; }
    if (at != seen) { seen = at; if (!info) readInfo(); if (at == 'Git') readGit(); }
    if (at == 'Servers' && !sure) readPorts();
  }, 1500);
  window.testing = { soon: () => soon(), parse, set: o => { if ('lines' in o) { lines = o.lines; song2 = o.id; } } };
})();
