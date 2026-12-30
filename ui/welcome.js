// The first minute with Buddy: six short steps in the island itself, so every choice shows at once.
const hiSteps = ['Hello', 'Your agents', 'Your island', 'Folded in', 'Always there', 'Ready'];
const row2 = (name, html) => `<div class="hirow"><span>${name}</span>${html}</div>`;
const toggle = (on, name, x, i, off = '') => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${name}" data-x="${x}" data-i="${i}" ${off}></button>`;
const hiViews = [
  () => `<h1 class="ttl">Hi, I'm ${safe(me.name || 'Buddy')}</h1><p class="sub">I live at the top of your screen and watch your coding agents. Everything is free, without an account.</p>
    <input id="hiname" class="ask" maxlength="14" value="${safe(me.name)}" placeholder="Give me a name" aria-label="Name" autocomplete="off" spellcheck="false"><div class="hiwho">${Object.keys(W).map(v => `<button data-me="who" data-v="${v}" aria-pressed="${me.who == v}" aria-label="${v}" title="${v}">${buddy('rest', 40, { who: v })}</button>`).join('')}</div>`,
  () => `<h1 class="ttl">Which agents do you use?</h1><p class="sub">You see when they work, ask or finish. Their old settings are kept.</p>`
    + Object.keys(full).map(k => { const l = links[k] || {}; return item(`<strong>${full[k]}</strong>`, toggle(l.connected, full[k], l.connected ? 'unlink' : 'link', k, l.installed ? '' : 'disabled'), l.connected ? 'Connected' : l.installed ? 'Not connected' : 'Not on this PC'); }).join('') + (linkNote ? `<p class="sub">${safe(linkNote)}</p>` : ''),
  () => `<h1 class="ttl">Make it yours</h1>` + row2('Island', pick('skin', ['Black', 'Glass'])) + row2('How clear', `<div class="${look.skin == 'Glass' ? '' : 'offnow'}">${pick('clearer', Object.keys(clears))}</div>`) + row2('Shape', pick('form', ['Attached', 'Floating'])) + row2('Size', pick('size', Object.keys(Z))),
  () => `<h1 class="ttl">When I'm folded in</h1><div class="hiscreen"><div class="hipill" style="width:${restWidth()}px">${resting()}</div></div>` + row2('Left of me', pick('left', Object.keys(sides()))) + row2('Right of me', pick('right', Object.keys(sides()))),
  () => `<h1 class="ttl">Always there</h1>` + item('<strong>Start with Windows</strong>', toggle(boots, 'Start with Windows', 'boot', boots ? 0 : 1)) + item('<strong>Open me</strong>', pick('opens', ['On click', 'On hover'])) + item('<strong>Open or fold in</strong>', '<kbd>Ctrl + Alt + B</kbd>') + item('<strong>Hide, or bring back</strong>', '<kbd>Ctrl + Alt + H</kbd>'),
  () => `<h1 class="ttl">That's it</h1><p class="sub">Try one of these. Voice, Google and your phone are in Settings.</p><div class="tiles three fill hitry">${picTile('hitry', 'ask', T.ask[3], T.ask[2], 'Ask me', 'Anything you like')}${picTile('hitry', 'shelf', 'M12 4v11M7 11l5 5 5-5M5 20h14', T.shelf[2], 'Drop a file', 'I keep it for you')}${picTile('hitry', 'focus', T.focus[3], T.focus[2], 'Focus', 'A quiet timer')}</div>`,
];
const hiFaces = ['done', 'work', 'music', 'rest', 'ask', 'done'];
const greeting = () => kit.hi >= 0 && tab == 'home';
function welcome() {
  const i = Math.min(kit.hi, hiSteps.length - 1), last = i == hiSteps.length - 1;
  return `<div class="pan hi"><div class="top"><div></div><div class="hidots" role="img" aria-label="Step ${i + 1} of ${hiSteps.length}, ${hiSteps[i]}">${hiSteps.map((_, n) => `<i class="${n == i ? 'at' : n < i ? 'on' : ''}"></i>`).join('')}</div><div>${last ? '' : '<button class="b tiny" data-x="hi" data-i="-1">Skip</button>'}</div></div>
<div class="body"><div class="hiface">${buddy(hiFaces[i], 96)}</div><div class="page">${hiViews[i]()}</div></div><div class="hifoot">${i ? `<button class="b" data-x="hi" data-i="${i - 1}">Back</button>` : ''}<button class="b main" data-x="hi" data-i="${last ? -1 : i + 1}">${last ? 'Open Home' : i ? 'Next' : 'Let\u2019s go'}</button></div></div>`;
}
const usual = panel; panel = () => greeting() ? welcome() : usual();
Object.assign(more, {
  hi(i) { kit.hi = +i; tab = 'home'; note = ''; linkNote = ''; if (i == 1) findLinks().then(() => { if (open) draw(); }); if (i == 4) more.boot(); if (i == 3) readSides(true); },
  hitry(k) { kit.hi = -1; tab = k; if (k == 'shelf') subs.shelf = 'Files'; if (k == 'focus') subs.focus = 'Timer'; },
  hello() { more.hi(0); win = false; open = true; },
});
document.addEventListener('input', e => { if (e.target.id == 'hiname') { me.name = e.target.value; const t = $('.hi .ttl'); if (t) t.textContent = `Hi, I'm ${me.name || 'Buddy'}`; save(); } });
const abouts = P.about; P.about = () => abouts() + opt('Welcome', 'The first steps once more. Nothing you set is lost.', '<button class="b" data-x="hello">Show it</button>');
if (newHere) invoke('first_run').then(yes => { if (yes) { copy('Dials'); more.hello(); if (ready) draw(1); } });
