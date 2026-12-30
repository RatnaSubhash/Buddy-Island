// The Ask page: type or say something. What Buddy can do, it does; anything else is a question, and gets an answer.
/* Earlier questions and answers, for "and who made it?". Forgotten when Buddy closes. */
let talked = [];
const from = { chatgpt: 'By ChatGPT, with the web, through your own sign-in.', pages: 'By the AI on this PC, from Wikipedia.', pc: 'By the AI on this PC, without the internet.' };
const mic = 'M12 4a3 3 0 00-3 3v4a3 3 0 006 0V7a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v3';
let said = null, canTalk = false, getting = null, talking = '', typed = '';
const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, 'an': 1, 'a': 1 };
const count = w => +w || numbers[w.replace('-', ' ')] || 0;

/** Does what the words say and returns what it did, or '' when they aren't something Buddy does. */
function obey(text) {
  const t = text.trim().replace(/[.!?]+$/, '').replace(/^(?:hey |ok(?:ay)? )?buddy,? /i, '').replace(/^please,? |,? please$/gi, ''), is = r => t.match(r); let m;
  const later = (when, what) => { kit.events.push({ d: key(when), t: `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`, text: what.slice(0, 200), again: +when }); return `${key(when) == key(new Date()) ? 'At' : 'Tomorrow at'} ${when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: ${what}`; };
  const at = (h, mm, half) => { const d = new Date(); h = +h; if (h > 23 || +(mm || 0) > 59) return null; if (half) h = h % 12 + (/p/i.test(half) ? 12 : 0); d.setHours(h, +(mm || 0), 0, 0); if (!half && h < 12 && d < Date.now()) d.setHours(h + 12); if (d < Date.now()) d.setDate(d.getDate() + 1); return d; };
  const clock = '(\\d{1,2})(?:[:.](\\d\\d))?\\s*([ap]\\.?m\\.?)?', wait = '(\\w+(?:[- ]five)?) (minutes?|hours?)';
  // "remind me to call Sam tomorrow at 5 pm", "remind me every monday at 9 to water the plants"
  if (/^remind me /i.test(t) && !/^remind me (?:.* )?in /i.test(t)) { const { said: sure, ...e } = parseEvent(t.slice(10), key(new Date())); if (sure && (e.d != key(new Date()) || e.rep)) { kit.events.push({ ...e, c: Date.now() }); return `${e.rep ? every[e.rep][0].toUpperCase() + every[e.rep].slice(1) : dayName(e.d)}${e.t ? ' at ' + hourOf(e.t) : ''}: ${e.text}`; } }
  if ((m = is(new RegExp(`^remind me in ${wait},? (?:to |that |about )?(.+)$`, 'i'))) || (m = is(new RegExp(`^remind me (?:to |that |about )?(.+) in ${wait}$`, 'i'))) && (m = [0, m[2], m[3], m[1]])) { const n = count(m[1].toLowerCase()); if (n) return later(new Date(Date.now() + n * (/^h/i.test(m[2]) ? 36e5 : 6e4)), m[3]); }
  if ((m = is(new RegExp(`^remind me at ${clock},? (?:to |that |about )?(.+)$`, 'i'))) || (m = is(new RegExp(`^remind me (?:to |that |about )?(.+) at ${clock}$`, 'i'))) && (m = [0, m[2], m[3], m[4], m[1]])) { const d = at(m[1], m[2], m[3]); if (d) return later(d, m[4]); }
  if (m = is(/^(?:remind me to|(?:add|make|create)(?: me)?(?: an?| a new)? (?:task|to-?do)(?: to| for| called)?:?,?) (.+)$/i)) { put(kit.tasks, m[1]); return 'Task added: ' + m[1]; }
  if (m = is(/^(?:(?:take|make|add|write)(?: down)?(?: me)?(?: an?)? )?note(?: down)?(?: that)?:?,? (.+)$/i)) { put(kit.notes, m[1]); return 'Note added: ' + m[1]; }
  if (m = is(/^(?:tell|ask) (claude|codex|anti-?gravity)(?: code)?,?(?: to| that)? (.+)$/i)) {
    const k = { c: 'claude', o: 'codex', a: 'anti' }[/^co/i.test(m[1]) ? 'o' : m[1][0].toLowerCase()], s = [...sessions.values()].filter(s => s.agent == k).sort((a, b) => b.at - a.at)[0];
    if (!s) return `No ${A[k][0]} chat is open. Send it one message first.`;
    line(s, m[2]); return s.state == 'working' ? `${A[k][0]} does this next: ${m[2]}` : `Lined up for ${A[k][0]}: ${m[2]}`;
  }
  if (m = is(/^(?:(?:start|begin)(?: an?| the| my)? ?(?:focus(?:ing)?|timer)(?: timer| session)?|focus)(?:,? (?:for )?(\w+(?:[- ]five)?)(?: minutes?)?)?$/i)) { const n = m[1] ? count(m[1].toLowerCase()) : min; if (n) { if (run) act.run(); min = Math.min(180, n); left = min * 60; act.run(); return `Focusing for ${min} minutes`; } }
  if (is(/^(?:stop|pause|end)(?: the| my)? (?:focus(?:ing)?|timer)(?: timer| session)?$/i)) { if (run) act.run(); return 'Timer paused'; }
  if (is(/^(?:next|skip)(?: the| this)?(?: song| track)?$/i)) { more.play('next'); return 'Next song'; }
  if (is(/^(?:previous|last)(?: song| track)$/i)) { more.play('back'); return 'Previous song'; }
  if (m = is(/^(play|resume|pause|stop)(?: the| my)?(?: music| song)?$/i)) { const on = /play|resume/i.test(m[1]); if (!song) return 'Nothing is playing'; if (song.playing != on) more.play('toggle'); return on ? 'Playing' : 'Paused'; }
  if (m = is(/^(?:set |turn )?(?:the )?volume(?: up| down)?(?: to)? (\d{1,3})(?: ?%| percent)?$/i)) { level = Math.min(100, +m[1]); invoke('volume', { set: level }).catch(() => {}); return `Volume ${level}%`; }
  if (m = is(/^(?:turn on |start )?(work|study|sleep|game|meeting) mode(?: on)?$/i)) { const n = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); if (kit.mode != n) more.mode(n); return n + ' mode'; }
  if (is(/^(?:deny|say no|no)(?: it| that| this)?$/i) && asks.length) { const a = asks[0]; ag = 'all'; tab = 'agents'; decide('deny'); return asks.includes(a) ? 'Try that once more' : 'Denied'; }
  if (is(/^(?:allow|approve|yes)(?: it| that| this)?$/i) && asks.length) return 'Allowing needs your click, so a voice in the room can\u2019t do it';
  if (is(/^(?:hide|go away|disappear)$/i)) { more.hide(); return 'Hidden'; }
  if (googleOn && is(/^(?:open|show|check|read)(?: me)?(?: the| my)? (?:e?-?mails?|gmail|inbox)$/i)) { act.mail(); const n = unread(); return n ? `${n} unread ${n == 1 ? 'mail' : 'mails'}` : 'No unread mail'; }
  if (m = is(/^(?:open|show|go to)(?: me)?(?: the| my)? (\w+)(?: page)?$/i)) { const k = Object.keys(T).find(k => T[k][0].toLowerCase() == m[1].toLowerCase() || k == m[1].toLowerCase()); if (k) { open = true; tab = k; return T[k][0]; } }
  const q = t.replace(/^(?:what(?:'s|\u2019s| is)|calculate|convert|how much is) /i, '').replace(/ (?:times|multiplied by) /gi, ' * ').replace(/ divided by /gi, ' / ').replace(/ plus /gi, ' + ').replace(/ minus /gi, ' - ').replace(/ (?:kilometers|kilometres) /gi, ' km ').replace(/ percent of /gi, '% * ');
  if (/\d/.test(q)) { const w = work(q); if (w?.money) { subs.tools = 'Calculate'; sumText = q; open = true; tab = 'tools'; more.rate(); return 'Looking up the rate'; } if (w && !/^\d+$/.test(q)) return `${t.replace(/^(?:what(?:'s|\u2019s| is)|calculate|convert|how much is) /i, '')} is ${Number(w.value.toPrecision(10)).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${w.unit || ''}`.trim(); }
  return '';
}
const line = (s, text) => { kit.queue.push({ id: Date.now(), session: s.session, folder: s.folder, text: text.slice(0, 4000) }); tellQueue(); };

/** `byVoice` words came from the microphone; when they are done the island stays closed. */
function take(text, byVoice) {
  if (carry(text, byVoice)) return;
  const was = [open, tab], done = obey(text);
  if (done && byVoice) speak(done);
  if (done) { said = { text, done }; if (open && tab == was[1] && byVoice && tab != 'ask') { said = null; } if (!open || tab != 'ask') shout(done, { mood: 'done', wide: true, act: byVoice ? 'read' : undefined }); }
  else if (!busy && wonder(text, byVoice)) return;
  else if (busy) { note = 'Still on the last question. Ask again in a moment.'; if (byVoice) shout('Still on your last question'); else { typed = text; if ($('#say')) $('#say').value = text; } }
  else { said = { text, kind: 'said', aloud: byVoice }; if (open && tab != 'ask' && tab != was[1]) return; open = true; tab = 'ask'; think('ask'); }
  draw(!was[0] || was[1] != tab);
}
async function think(what) {
  if (busy || !said) return; const mine = said; busy = 'ask'; mine.thinking = true; mine.answer = ''; draw();
  // Copied text and errors can hold private things, so only the AI on this PC sees them.
  const mineOnly = mine.kind != 'said', text = mine.q ? `${mine.q}\n\nThis is about the text below:\n${mine.text}` : mine.text;
  try {
    const r = what == 'ask' ? await invoke('ask', { text, online: !mineOnly && look.ask == 'Online', before: mineOnly ? [] : talked }) : { answer: await invoke(what, what == 'quick' ? { text, name: mine.name, language: kit.lang } : { text }) };
    Object.assign(mine, { answer: r.answer, links: r.links || [], by: r.by || 'pc', ai: true });
    if (!mineOnly) { talked.push([mine.text.slice(0, 500), r.answer.slice(0, 1500)]); talked = talked.slice(-3); }
    if (mine.aloud || look.speak == 'Everything') speak(mine.answer);
  } catch (e) { mine.answer = String(e); mine.ai = false; }
  busy = ''; mine.thinking = false; if (!open) shout(said == mine ? 'Your answer is ready' : 'Done', { mood: 'done', btn: ['Read', 'read'] }); draw();
}
function explainThis(text) { said = { text, kind: 'error' }; win = false; open = true; tab = 'ask'; flash = null; think('explain_error'); }
act.why = () => { explainThis(lastError); }; act.read = () => { flash = null; open = true; tab = 'ask'; };
more.whyclip = i => { explainThis(clips[i]); };
more.askclip = i => { said = { text: clips[i], kind: 'text' }; tab = 'ask'; setTimeout(() => $('#say')?.focus(), 60); };
more.dropsaid = () => { said = null; };
/* The buttons under the box work on what you type, or else on the text on the page, or on what you copied last. All on this PC. */
const quicks = { explain: 'Explain', spelling: 'Spelling', translate: 'Translate', summarize: 'Summarize' };
const doing4 = { explain: 'Explained', spelling: 'Corrected', translate: 'Translated', summarize: 'Summary' };
const tongues = ['English', 'Hindi', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Thai'];
Object.assign(more, {
  send() { const t = typed.trim(); if (t) enter.say(t); else setTimeout(() => $('#say')?.focus(), 60); },
  quick(name) {
    if (busy) { note = 'Still on the last question. Try again in a moment.'; return; }
    const text = typed.trim() || (['text', 'quick', 'error'].includes(said?.kind) ? said.text : clips[0]);
    if (!text) { note = 'Type or paste something in the box first, or copy some text.'; return; }
    note = ''; typed = ''; if ($('#say')) $('#say').value = ''; said = { text, kind: 'quick', name };
    if (name == 'translate' && !kit.lang) { said.choose = true; return; } think('quick');
  },
  tongue(lang) { if (busy) return; kit.lang = lang; said.choose = false; think('quick'); },
});
const tongueRow = () => `<div class="acts">${tongues.map(l => `<button class="b tiny ${kit.lang == l ? 'main' : ''}" style="margin:0" data-x="tongue" data-i="${l}">${l}</button>`).join('')}</div>`;

/* ---- Buddy talks back ---- */
let ownVoice = false, fetching = null, speaking = 0, lastSaid = ['', 0], trying = '';
async function speak(text) {
  if (look.speak == 'Off' || look.sound == 'Off' || (text == lastSaid[0] && Date.now() - lastSaid[1] < 4000)) return;
  lastSaid = [text, Date.now()]; const mine = ++speaking; if (open && tab == 'ask') draw();
  await invoke('speak', { text, deep: look.deep }).catch(() => {}); if (mine == speaking) { speaking = 0; if (open && tab == 'ask') draw(); }
}
const aloud = text => { if (look.speak == 'Everything' && !calm() && !heldAt && !talking) speak(text); };
const quiet = () => { speaking = 0; invoke('hush'); };
const voicePage = () => '<h1>Voice</h1>' + voiceRow() + opt('Buddy speaks', 'When I talk: only answers to you. Everything: also when an agent needs you or is done, and reminders. Buddy never reads out commands.', pick('speak', ['Off', 'When I talk', 'Everything'])) + opt('How deep', look.sound == 'Off' ? 'Sound is off, so Buddy is silent.' : 'With real bass. Best on headphones or good speakers.', `<button class="b tiny" data-x="tryvoice">${trying || 'Play'}</button>` + pick('deep', ['Natural', 'Deep', 'Very deep'])) + opt('Natural voice', ownVoice ? 'Buddy speaks with it, on this PC.' : 'A real deep voice instead of the one built into Windows. One free download of 46 MB.', fetching != null ? `<span>${fetching}%</span>` : ownVoice ? '<button class="b" data-x="nospeak">Remove</button>' : '<button class="b main" data-x="getspeak">Get it</button>') + (note ? `<p class="sub">${safe(note)}</p>` : '');
Object.assign(more, {
  hush: quiet,
  async tryvoice() { if (trying) return; trying = 'Speaking'; note = ''; draw(); try { await invoke('speak', { text: `Hello, I'm ${me.name}. I'll tell you when your agents need you.`, deep: look.deep }); } catch (e) { note = String(e); } trying = ''; draw(); },
  async getspeak() { if (fetching != null) return; fetching = 0; note = ''; draw(); try { await invoke('speak_get'); ownVoice = await invoke('speak_ready'); note = 'Ready. Press Play to hear it.'; } catch (e) { note = String(e); } fetching = null; draw(); },
  nospeak() { invoke('speak_remove').then(async () => { ownVoice = await invoke('speak_ready'); draw(); }, e => { note = String(e); draw(); }); },
});
listen('speak-get', e => { if (fetching == null || fetching == e.payload) return; fetching = Math.min(99, e.payload); if (win) draw(); });
listen('hidden', e => { if (e.payload) quiet(); });
invoke('speak_ready').then(r => { ownVoice = r; });

const voiceRow = () => opt('Talk to Buddy', canTalk ? `Hold ${takenKeys.includes('ask') ? 'the button on the Ask page' : 'Ctrl + Alt + V'} and talk. It stays on this PC.` : 'Talk instead of typing. One free download of 70 MB, then it works without internet.', getting != null ? `<span>${getting}%</span>` : canTalk ? '<button class="b" data-x="novoice">Remove</button>' : '<button class="b main" data-x="getvoice">Get voice</button>');
let offerVoice = false;
V.ask = () => {
  const s = said, picture = s?.kind == 'picture', chat = [...sessions.values()].sort((a, b) => b.at - a.at)[0], calm = !s || talking;
  const hint = picture ? 'What do you want to know about it?' : s?.kind == 'text' ? 'What do you want to know about this text?' : talked.length ? 'Ask more about it, or something new' : `Ask ${me.name} anything`;
  // The box and its buttons sit at the bottom and never move; everything that changes is above them.
  const talkButton = canTalk ? `<button class="ico ${talking ? 'live' : ''}" data-talk="1" aria-label="Hold and talk" title="Hold and talk${takenKeys.includes('ask') ? '' : ', or hold Ctrl + Alt + V'}">${ico(mic, 17)}</button>` : `<button class="ico" data-x="wantvoice" aria-label="Talk instead" title="Talk instead of typing">${ico(mic, 17)}</button>`;
  const box = `<div class="saybox"><textarea id="say" rows="1" maxlength="12000" placeholder="${safe(hint)}" aria-label="${safe(hint)}" spellcheck="false">${safe(typed)}</textarea>${talkButton}<button class="ico go" data-x="send" aria-label="Send" title="Send">${ico('M12 19V5M6 11l6-6 6 6', 17)}</button></div>`;
  const answered = s && !s.thinking && !s.choose && s.answer, quickRow = Object.entries(quicks).map(([k, n]) => `<button class="b tiny" data-x="quick" data-i="${k}" ${busy ? 'disabled' : ''}>${n}</button>`).join('');
  const give = chat ? small(`${answered ? 'Give it to' : 'Next for'} ${agent(chat)}`, 'giveit', 0) : '';
  const own = calm || s.thinking || s.choose ? '' : s.kind == 'did' ? didRow(s) : picture ? (answered && s.ai ? small('Copy answer', 'copyanswer', 0) : '')
    : answered ? (s.ai ? (speaking ? small('Stop talking', 'hush', 0) : '') + small('Copy', 'copyanswer', 0) + (['said', 'file'].includes(s.kind) ? small('Keep as note', 'asnote', 0) : '') + (s.kind == 'said' ? small('New topic', 'newtopic', 0) : small('Clear', 'dropsaid', 0)) : small('Try again', s.kind == 'file' ? 'notesagain' : 'askai', 0) + (s.kind == 'said' ? small('Search Google', 'googleit', 0) : '') + small('Clear', 'dropsaid', 0)) + (s.ai && s.kind != 'file' ? give : '')
    : s.kind == 'text' ? small('Forget this text', 'dropsaid', 0) : s.done ? small('Clear', 'dropsaid', 0) : `<button class="b tiny main" data-x="askai">Ask</button>${small('Note', 'asnote', 0)}${small('Task', 'astask', 0)}${small('Copy', 'copysaid', 0)}${give}`;
  const row = `<div class="acts one ${own ? '' : 'mid'}">${own}${picture ? small('Save picture', 'saveshot', 0) + small('Another', 'askscreen', 0) + small('Forget it', 'dropsaid', 0) : ['said', 'file', 'did'].includes(s?.kind) && (own || s.guessing) ? '' : quickRow + (s ? '' : `<button class="b tiny" data-x="askscreen" ${busy ? 'disabled' : ''}>My screen</button>`)}</div>`;
  const voice = getting != null ? `<div class="get"><span class="sub">Getting voice, ${getting}%</span><div class="bar"><i style="width:${getting}%"></i></div></div>` : offerVoice && !canTalk ? `<div class="row fit"><span class="sub">Talk instead of typing. Free, 70 MB, stays on this PC.</span>${small('Get voice', 'getvoice', 0)}</div>` : '';
  const face = `<button data-x="pet" aria-label="Pet ${safe(me.name)}">${buddy(talking ? 'work' : mood(), 70)}</button>`, said2 = note ? `<p class="sub">${safe(note)}</p>` : '';
  const text = s && ['error', 'text', 'quick'].includes(s.kind);
  const mid = talking ? `<div class="hello">${face}<h1 class="ttl">${talking == 'on' ? 'Listening' : 'Working out the words'}</h1></div>`
    : !s ? `<div class="hello">${face}${voice || said2 || `<div class="row fit"><span class="sub">${look.ask == 'Online' ? 'Uses the web, or this PC when offline' : 'Only the AI on this PC answers'}</span>${pick('ask', ['Online', 'This PC'])}</div>`}</div>`
    : (picture ? pictureView(s) : s.kind == 'file' ? fileView(s) : s.kind == 'did' ? didView(s) : `<div class="tile ai scroll">${text ? `<code class="path mut">${safe(s.text.trim().split('\n').filter(l => l.trim()).slice(0, 2).join('  '))}</code>${s.q ? `<strong>${safe(s.q)}</strong>` : ''}` : `<strong>${safe(s.text)}</strong>`}`
      + (s.kind == 'quick' && answered && s.ai ? `<p class="sub">${doing4[s.name]}${s.name == 'translate' ? ', into ' + kit.lang : ''}</p>` : '')
      + (s.choose ? `<h2>Into which language?</h2>${tongueRow()}` : s.done ? `<p class="sub">${safe(s.done)}</p>` : s.thinking ? `<p class="sub">${s.kind == 'said' && look.ask == 'Online' && navigator.onLine ? 'Looking it up. This can take half a minute.' : 'The AI on this PC is thinking. The first time takes longer.'}</p>`
      : s.answer ? `<p class="said">${safe(s.answer)}</p>${s.ai ? `<span>${from[s.by]} It can be wrong.</span>` : ''}${s.links?.length ? `<div class="acts">${s.links.map((l, i) => `<button class="b tiny link" data-x="golink" data-i="${i}" title="${safe(l.url)}">${safe(l.title)}</button>`).join('')}</div>` : ''}${s.kind == 'quick' && s.name == 'translate' ? tongueRow() : ''}` : '') + '</div>') + voice + said2;
  return `<div class="askmid ${calm ? 'calm' : ''}">${mid}</div>${row}${box}`;
};
more.wantvoice = () => { offerVoice = !offerVoice; note = ''; };
Object.assign(more, {
  askai: () => { think({ error: 'explain_error', quick: 'quick' }[said.kind] || 'ask'); }, copyanswer: () => say(invoke('copy', { text: said.answer })), copysaid: () => say(invoke('copy', { text: said.text })),
  asnote: () => { if (said.answer && said.ai) { kit.notes.unshift({ text: `${said.kind == 'file' ? 'Notes from ' : ''}${said.text}\n${said.answer}`.slice(0, 2000), done: false }); note = 'Added to your notes.'; } else { put(kit.notes, said.text); said.done = 'Added to your notes.'; } },
  newtopic: () => { talked = []; said = null; note = ''; setTimeout(() => $('#say')?.focus(), 60); }, golink: i => go('open_link', { url: said.links[i].url }), astask: () => { put(kit.tasks, said.text); said.done = 'Added to your tasks.'; },
  giveit: () => { const s = [...sessions.values()].sort((a, b) => b.at - a.at)[0]; if (!s) return; line(s, said.kind == 'error' ? `Fix this error:\n\n${said.text}\n\nA first guess at the cause: ${said.answer}` : said.answer ? `${said.text}\n\n${said.answer}` : said.text); said = { text: said.text, done: `Lined up for ${agent(s)}.` }; },
  async getvoice() { if (getting != null) return; getting = 0; note = ''; draw(); try { await invoke('voice_get'); canTalk = await invoke('voice_ready'); note = ''; if (!open && !win) shout('Voice is ready. Hold Ctrl + Alt + V', { mood: 'done', wide: true, act: 'read' }); } catch (e) { note = String(e); if (!open) shout(note, { wide: true, act: 'read' }); } getting = null; draw(); },
  novoice() { invoke('voice_remove').then(async () => { canTalk = await invoke('voice_ready'); draw(); }); },
});
listen('voice-get', e => { if (getting == null || getting == e.payload) return; getting = Math.min(99, e.payload); if (win || (open && tab == 'ask')) draw(); });
enter.say = t => { typed = ''; note = ''; $('#say').value = ''; if (said?.kind == 'picture') { lookAt(t); return; } if (said?.kind == 'text') { if (!busy) { said.q = t; think('ask'); } return; } take(t, false); };
document.addEventListener('input', e => { if (e.target.id == 'say') typed = e.target.value; });
// Shift + Enter makes a new line; Enter alone sends.
document.addEventListener('keydown', e => { if (e.target.id != 'say' || e.key != 'Enter') return; if (e.shiftKey || e.isComposing) e.stopImmediatePropagation(); else e.preventDefault(); }, true);

/* ---- hold to talk ---- */
let heldAt = 0, started = null;
async function talk(down, button) {
  if (down) {
    if (heldAt) return; heldAt = Date.now(); quiet(); if (!canTalk) return;
    talking = 'on'; flash = { text: 'Listening', mood: 'work' }; draw();
    if (look.speak != 'Off' && look.sound != 'Off') invoke('speak_warm').catch(() => {});
    started = invoke('voice_start').then(() => '', e => String(e)); return;
  }
  if (!heldAt) return; const held = Date.now() - heldAt; heldAt = 0; let words = '', bad = '';
  if (started) {
    bad = await started; started = null; talking = held < 350 ? '' : 'words'; flash = held < 350 ? null : { text: 'One moment', mood: 'work' }; draw();
    try { words = await invoke('voice_stop', { cancel: held < 350 || !!bad }); } catch (e) { bad = String(e); }
  }
  talking = ''; flash = null;
  if (held < 350 || !canTalk) { if (button) note = 'Hold it down while you talk.'; else { if (!canTalk) offerVoice = true; press('ask'); } return draw(); }
  if (bad || !words) { shout(bad || 'I didn\u2019t hear any words', { wide: true }); if (open) { note = bad || 'I didn\u2019t hear any words.'; draw(); } return; }
  note = ''; take(words, true);
}
listen('talk', e => talk(e.payload, false));
document.addEventListener('pointerdown', e => { if (e.target.closest('[data-talk]')) { e.preventDefault(); talk(true, true); } });
for (const end of ['pointerup', 'pointercancel']) document.addEventListener(end, () => { if (heldAt && started) talk(false, true); });
window.addEventListener('blur', () => { if (heldAt && started && open) talk(false, true); });
invoke('voice_ready').then(r => { canTalk = r; });
