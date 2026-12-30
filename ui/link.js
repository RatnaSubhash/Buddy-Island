// Connecting Buddy to Claude Code, Codex and Antigravity, only when the user presses the button.
let links = {}, linkNote = '';
const full = { claude: 'Claude Code', codex: 'Codex', anti: 'Antigravity' };
const aboutLink = {
  claude: 'Its questions come here, with Allow and Deny.',
  codex: 'Its questions come here, with Allow and Deny.',
  anti: 'Commands with some risk come here, with Allow and Deny. Harmless ones stay with Antigravity.',
};
const lastStep = {
  codex: 'One last step, in Codex: open Settings, Hooks, and trust the entries named Buddy Island. Codex skips them until you do.',
  anti: 'Start a new chat in Antigravity to try it.',
};
const findLinks = async () => { links = await invoke('agents').catch(() => ({})); if (win || (open && tab == 'agents')) draw(); };
const joinButton = k => `<button class="b main" data-x="link" data-i="${k}">${ag == 'all' && !win ? full[k] : 'Connect ' + full[k]}</button>`;
function linkView() {
  const said = linkNote ? `<p class="sub">${safe(linkNote)}</p>` : '', here = Object.keys(full).filter(k => links[k]?.installed);
  if (ag == 'all') return !here.length || here.some(k => links[k].connected) || sessions.size ? '' : `<h1 class="ttl">Connect your agents</h1><p class="sub">Their questions come here, with Allow and Deny.</p><div class="acts join">${here.map(joinButton).join('')}</div>` + said;
  const l = links[ag]; if (!l || l.connected || [...sessions.values()].some(s => s.agent == ag)) return '';
  return l.installed ? `<h1 class="ttl">Connect ${full[ag]}</h1><p class="sub">${aboutLink[ag]}</p><div class="row"><p class="sub g">Buddy adds itself to ${full[ag]}'s settings and keeps a copy of the old ones.</p>${joinButton(ag)}</div>` + said
    : `<h1 class="ttl">${full[ag]} isn't on this PC</h1><p class="sub">Once you install it, you can connect it here.</p>`;
}
function quietLine() {
  if (lastStep[ag] && links[ag]?.connected && !kit.heard[ag]) return `<p class="sub">${lastStep[ag]}</p>`;
  const at = ag == 'all' ? heard : kit.heard[ag];
  return `<p class="sub">When ${full[ag] || 'an agent'} asks for permission, it shows up here.${at ? ` Last heard from it ${safe(at)}.` : ''}</p>`;
}
let accounts = {}, waitFor = 0;
const findAccounts = async () => { accounts = await invoke('accounts').catch(() => ({})); if (win && page == 'agents') draw(); };
/* Each agent keeps its own account; Buddy only opens the page and hears yes or no. */
const account = k => k == 'anti' ? 'You sign in inside Antigravity, with Google.' : accounts[k] == null ? '' : accounts[k] ? 'Signed in.' : waitFor > Date.now() ? 'Finish signing in, in your browser.' : 'Not signed in. Its own page opens in your browser; choose Google there.';
const signButton = k => k == 'anti' ? '<button class="b" data-x="signin" data-i="anti">Open</button>' : accounts[k] === false ? `<button class="b" data-x="signin" data-i="${k}">Sign in</button>` : '';
const linkPage = () => '<h1>Agents</h1>' + Object.keys(full).map(k => {
  const l = links[k] || {}, said = !l.installed ? 'Not on this PC' : !l.connected ? aboutLink[k] : kit.heard[k] ? `Connected. Last heard from it ${safe(kit.heard[k])}` : 'Connected. ' + (lastStep[k] || 'Not heard from it yet.');
  return opt(full[k], said.replace(/([^.])$/, '$1.') + (l.installed ? ' ' + account(k) : ''), !l.installed ? '' : signButton(k) + (l.connected ? `<button class="b" data-x="unlink" data-i="${k}">Disconnect</button>` : `<button class="b main" data-x="link" data-i="${k}">Connect</button>`));
}).join('') + `<p class="sub" style="margin-top:14px">${safe(linkNote || 'Without Buddy, or when Buddy is closed, each agent asks in its own window as usual.')}</p>`;
async function setLink(name, on) {
  linkNote = '';
  try { await invoke('connect_agent', { name, on }); if (on && lastStep[name]) delete kit.heard[name]; linkNote = on ? '' : `${full[name]} is disconnected.`; } catch (e) { linkNote = String(e); }
  await findLinks(); draw();
}
more.signin = k => { linkNote = ''; if (k != 'anti') waitFor = Date.now() + 3e5; invoke('sign_in', { name: k }).catch(e => { waitFor = 0; linkNote = String(e); draw(); }); };
setInterval(() => { if (win && page == 'agents' && waitFor > Date.now() && [accounts.claude, accounts.codex].includes(false)) findAccounts(); }, 4000);
Object.assign(more, { link: k => { setLink(k, true); }, unlink: k => { setLink(k, false); } });
findLinks(); setInterval(() => { if (open && tab == 'agents' && ag != 'all') findLinks(); }, 5000);
