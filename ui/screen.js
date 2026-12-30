// The screen and files: ask about a snip, save it, record, mirror, drag files out, and notes from a file.
let shot = null, canSee = null, seeing = null, camera = '', stream = null, fileGone = [];
const forgetShot = () => { if (shot) { URL.revokeObjectURL(shot); shot = null; invoke('forget_picture').catch(() => {}); } };
const readSee = async () => { canSee = await invoke('can_see').catch(() => false); if (open || win) draw(); };
async function snipIt() {
  forgetShot(); const bytes = await invoke('snip_picture'); shot = URL.createObjectURL(new Blob([bytes], { type: 'image/png' })); return shot;
}
async function askScreen() {
  note = ''; try { await snipIt(); } catch (e) { win = false; open = true; note = String(e); return draw(1); }
  said = { kind: 'picture', text: 'A part of your screen' }; typed = ''; win = false; open = true; tab = 'ask'; draw(1); readSee(); invoke('take_keyboard').catch(() => {}); setTimeout(() => $('#say')?.focus(), 80);
}
const eyesRow = () => seeing != null ? `<div class="row"><span class="g sub">Getting the picture reader, ${seeing}%</span></div><div class="bar"><i style="width:${seeing}%"></i></div>` : canSee === false ? `<div class="row"><p class="sub g">The AI on this PC can't see pictures yet. One free download of 3.3 GB.</p>${small('Get it', 'geteyes', 0)}</div>` : '';
/* what the Ask page shows for a picture */
function pictureView(s) {
  const pic = shot ? `<img class="snipped" src="${shot}" alt="The part of your screen you picked">` : '', wait = `<p class="sub">${look.see == 'ChatGPT' ? 'ChatGPT is looking at it.' : 'The AI on this PC is looking at it. The first time takes a minute.'}</p>`;
  return `<div class="picrow">${pic}<div class="scroll">${s.q ? `<strong>${safe(s.q)}</strong>` : ''}${s.thinking ? wait : (s.answer ? `<p class="said">${safe(s.answer)}</p>${s.ai ? `<span class="src">${s.by == 'chatgpt' ? 'By ChatGPT, through your own sign-in. The picture was sent to it.' : 'By the AI on this PC. The picture never left it.'} It can be wrong.</span>` : ''}` : '')
    + `<div class="row"><span class="sub">Who looks at it</span>${pick('see', ['This PC', 'ChatGPT'])}</div>` + (look.see == 'This PC' ? eyesRow() : s.answer ? '' : '<p class="sub">ChatGPT gets this picture and your question when you press send.</p>')}</div></div>`;
}
async function lookAt(q) {
  if (busy || !shot) return; if (look.see == 'This PC' && !canSee) { await readSee(); if (!canSee) { note = 'Get the picture reader first, or choose ChatGPT.'; typed = q; return draw(); } }
  const mine = said; busy = 'ask'; Object.assign(mine, { q, thinking: true, answer: '' }); draw();
  try { const r = await invoke('look', { question: q, online: look.see == 'ChatGPT' }); Object.assign(mine, { answer: r.answer, by: r.by, ai: true }); } catch (e) { mine.answer = String(e); mine.ai = false; }
  busy = ''; mine.thinking = false; if (!open) shout('Your answer is ready', { mood: 'done', btn: ['Read', 'read'] }); draw();
}
const stamp = () => new Date().toLocaleString('sv').replace(/[ :]/g, '-');
look.see ??= 'This PC';
Object.assign(more, {
  askscreen: () => { askScreen(); }, saveshot: () => { invoke('keep_picture', { name: 'screen-' + stamp() }).then(() => { note = 'Saved in Pictures, Buddy Island.'; draw(); }, e => { note = String(e); draw(); }); },
  async savescreen() { try { await snipIt(); await invoke('keep_picture', { name: 'screen-' + stamp() }); shout('Saved in Pictures, Buddy Island', { mood: 'done', wide: true }); } catch (e) { shout(String(e), { wide: true }); } forgetShot(); draw(); },
  record: () => { open = false; go('record_screen'); },
  async geteyes() { if (seeing != null) return; seeing = 0; note = ''; draw(); try { await invoke('get_eyes'); canSee = true; note = 'Ready. Your pictures stay on this PC.'; } catch (e) { note = String(e); } seeing = null; draw(); },
  mirror: () => { camera ? closeMirror() : openMirror(); },
});
listen('eyes-get', e => { if (seeing == null || seeing == e.payload) return; seeing = Math.min(99, e.payload); if (open) draw(); });
/* The picture is thrown away as soon as the page shows something else. */
setInterval(() => { if (shot && said?.kind != 'picture' && !busy) forgetShot(); }, 1500);
invoke('forget_picture').catch(() => {});

/* ---- mirror: the camera is only on while you can see it ---- */
const mirror = Object.assign(document.createElement('video'), { autoplay: true, muted: true, playsInline: true, className: 'mirror' });
async function openMirror() {
  camera = 'wait'; note = ''; stay = true; draw();
  try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, facingMode: 'user' } }); if (camera != 'wait') { s.getTracks().forEach(t => t.stop()); return; } stream = s; mirror.srcObject = s; camera = 'on'; s.getVideoTracks()[0].onended = () => { if (stream != s) return; closeMirror(); note = 'The camera stopped.'; draw(); }; }
  catch (e) { camera = ''; note = { NotAllowedError: 'The camera wasn\u2019t allowed.', NotFoundError: 'No camera found.', NotReadableError: 'Another app is using the camera.' }[e.name] || 'The camera didn\u2019t start.'; }
  finally { stay = false; draw(); }
}
function closeMirror() { camera = ''; stream?.getTracks().forEach(t => t.stop()); stream = null; mirror.srcObject = null; }
drawn.push(() => { const here = $('#mirror'); if (camera && !here) closeMirror(); else if (here && camera == 'on') { here.append(mirror); mirror.play().catch(() => {}); } });
tools.Screen = () => camera ? `<div id="mirror">${camera == 'wait' ? '<p class="sub">Starting the camera</p>' : ''}</div><div class="row"><p class="sub g">Only you see this. Nothing is recorded.</p><button class="b main" data-x="mirror">Close mirror</button></div>`
  : `<div class="tiles fill">${[['askscreen', 'Ask about it', 'Pick a part of the screen', 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12h6M12 9v6', '#7fb0a4'], ['savescreen', 'Save a picture', 'Pick a part and keep it', 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', '#8399c9'], ['record', 'Record', 'Opens the Windows recorder', 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z', '#d0605e'], ['mirror', 'Mirror', 'See yourself before a call', 'M12 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM5 20c.5-4 3.5-5.5 7-5.5s6.5 1.5 7 5.5', '#c9a86a']].map(([k, n, s, p, c]) => picTile(k, null, p, c, n, s)).join('')}</div>${note ? `<p class="sub">${safe(note)}</p>` : ''}`;

/* ---- the file tray ---- */
const isPicture = f => /\.(png|jpe?g|bmp|gif|tiff?|webp)$/i.test(f), readable = f => /\.(pdf|docx|pptx|txt|md|csv|log|json|xml|html|ya?ml|toml|ini|py|jsx?|tsx?|rs|java|c|cpp|h|cs|go|sql)$/i.test(f);
const seeFiles = async () => { if (!kit.files.length) return; const r = (await invoke('there', { files: kit.files }).catch(() => [])).map(x => !x); if (r.join() == fileGone.join()) return; fileGone = r; if (open && tab == 'shelf' && subs.shelf == 'Files') draw(); };
/* Files over Buddy: it opens wide, so there is something big to let go on. */
const catcher = () => `<div class="catcher">${ico('M12 4v11M7 11l5 5 5-5M5 20h14', 34)}<h1 class="ttl">Let go here</h1><p class="sub">${hovering == '1' ? 'The file stays where it is. Buddy only remembers it.' : `${hovering} files. They stay where they are.`}</p></div>`;
let hoverWas = null, waitTimer;
function endHover() { if (!hovering) return; hovering = ''; if (hoverWas) { [open, win, tab] = hoverWas; hoverWas = null; } draw(1); }
listen('tauri://drag-enter', e => { const n = e.payload.paths?.length; if (!n || stay || hovering) return; hoverWas = [open, win, tab]; hovering = String(n); open = true; win = false; edit = false; tab = 'shelf'; subs.shelf = 'Files'; draw(1); });
listen('tauri://drag-leave', endHover);
/** Clicking Explorer to fetch a file must not fold Buddy away, for this many seconds. */
function waitFiles(seconds) {
  clearTimeout(waitTimer); filesWait = Date.now() + seconds * 1000;
  waitTimer = setTimeout(() => { filesWait = 0; if (open && !document.hasFocus() && !hovering && !stay && !isl.matches(':hover')) { open = false; draw(1); } }, seconds * 1000);
}
drawn.push(() => { const here = open && tab == 'shelf' && subs.shelf == 'Files'; if (here && !filesWait) waitFiles(45); else if (!here && filesWait) { clearTimeout(waitTimer); filesWait = 0; } });
async function bring(how) {
  stay = true; try { const l = await invoke('bring_files', { how }); if (l.length) dropped(l); else if (how == 'paste') { note = 'Copy a file in Explorer first, with Ctrl + C.'; draw(); } } catch (e) { note = String(e); draw(); } stay = false;
}
more.choosefiles = () => { bring('choose'); }; more.pastefiles = () => { bring('paste'); };
document.addEventListener('keydown', e => { if (e.ctrlKey && e.key == 'v' && open && tab == 'shelf' && subs.shelf == 'Files' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); bring('paste'); } });
const addRow = () => `<div class="acts"><button class="b tiny" data-x="choosefiles">Choose files</button><button class="b tiny" data-x="pastefiles" title="Files you copied in Explorer">Paste copied files</button></div>`;
shelf.Files = () => !kit.files.length ? `<div class="dropper"><div class="catcher idle">${ico('M12 4v11M7 11l5 5 5-5M5 20h14', 34)}</div><div class="g"><h1 class="ttl">Drop files here</h1><p class="sub">Buddy waits while you fetch them. They stay where they are, and you can drag them out again later.</p>${addRow()}</div></div>`
  : `<div class="row"><p class="sub g">Drag a file from here into any app.</p>${kit.files.length > 1 ? `<button class="b tiny" draggable="true" data-files="all" title="Drag all of them together">Drag all</button>${small('Copy all', 'copyfiles', 0)}` : ''}${small('Clear', 'clearfiles', 0)}</div>` + list(kit.files.map((f, i) => item(`<div class="file ${fileGone[i] ? 'lost' : ''}" draggable="${!fileGone[i]}" data-files="${i}" title="${safe(f)}">${ico('M7 3h7l5 5v13H7zM14 3v5h5', 16)}<strong>${safe(base(f))}</strong></div>`, fileGone[i] ? '<span class="mut">Moved or deleted</span>' + cross('dropfile', i) : (isPicture(f) ? small('Text', 'readfile', i) : readable(f) ? small('Notes', 'filenotes', i) : '') + small('Copy', 'copyfile', i) + small('Show', 'showfile', i) + cross('dropfile', i))), '') + addRow();
document.addEventListener('dragstart', e => {
  const x = e.target.closest?.('[data-files]')?.dataset.files; e.preventDefault(); if (x == null) return;
  const files = x == 'all' ? kit.files.filter((_, i) => !fileGone[i]) : [kit.files[x]];
  // The island must stay while the mouse carries the file away.
  stay = true; note = ''; invoke('drag_files', { files }).catch(e => { stay = false; note = String(e); draw(); });
});
listen('dragged', () => { stay = false; });
Object.assign(more, {
  copyfiles: () => say(invoke('copy', { files: kit.files })), clearfiles: () => { kit.files = []; fileGone = []; },
  async filenotes(i) {
    if (busy) { note = 'Still on the last question. Try again in a moment.'; return; }
    const f = kit.files[i], mine = said = { kind: 'file', text: base(f), thinking: true, answer: '' }; tab = 'ask'; busy = 'ask'; note = ''; draw(1);
    try { const r = await invoke('file_notes', { file: f }); Object.assign(mine, { answer: r.answer, cut: r.cut, by: 'pc', ai: true }); } catch (e) { mine.answer = String(e); mine.ai = false; }
    busy = ''; mine.thinking = false; if (!open) shout('Your notes are ready', { mood: 'done', btn: ['Read', 'read'] }); draw();
  },
  notesagain: () => { const i = kit.files.findIndex(f => base(f) == said.text); if (i >= 0) more.filenotes(i); },
});
listen('reading', e => { if (said?.kind == 'file' && said.thinking) { said.step = e.payload; if (open && tab == 'ask') draw(); } });
const fileView = s => `<div class="tile ai scroll"><strong>Notes from ${safe(s.text)}</strong>` + (s.thinking ? `<p class="sub">${s.step && s.step[1] > 1 ? `Reading part ${s.step[0]} of ${s.step[1]}` : 'Reading it on this PC'}. You can fold Buddy in; it tells you when it is done.</p>` : `<p class="said">${safe(s.answer)}</p>${s.ai ? `<span>By the AI on this PC${s.cut ? ', from the first part only: the file is very long' : ''}. It can be wrong.</span>` : ''}`) + '</div>';
setInterval(() => { if (open && tab == 'shelf' && subs.shelf == 'Files') seeFiles(); }, 1500);
