// Checks Codex, Antigravity, the Ask page and what Buddy notices by itself. Uses a pretend home folder, so no agent's real settings are touched.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const S = process.argv[2], B = process.env.LOCALAPPDATA + '/BuddyIsland-build/release/', port = 9349, H = S + '/home';
for (const d of ['data-help', 'wv-help', 'home']) fs.rmSync(S + '/' + d, { recursive: true, force: true });
for (const d of ['shots', 'home/.codex', 'home/.claude', 'home/.gemini/antigravity']) fs.mkdirSync(S + '/' + d, { recursive: true });
const other = { command: 'other.exe', timeout: '5', type: 'command' }, codexBefore = JSON.stringify({ hooks: { Stop: [{ hooks: [other] }], PreToolUse: [{ hooks: [other] }] }, z: 1, a: 2 });
fs.writeFileSync(H + '/.codex/hooks.json', codexBefore); fs.writeFileSync(H + '/.claude/settings.json', '{ broken');
const env = { ...process.env, BUDDY_PIPE: '-help', BUDDY_DATA: S + '/data-help', BUDDY_HOME: H.replaceAll('/', '\\'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port, WEBVIEW2_USER_DATA_FOLDER: S + '/wv-help' }; delete env.CODEX_HOME;
const w = ms => new Promise(r => setTimeout(r, ms)), app = spawn(B + 'buddy-island.exe', [], { env, stdio: 'ignore' });
const stop = setTimeout(() => { console.log('TIME LIMIT'); app.kill(); process.exit(1); }, 110000);
let pg; for (let i = 0; i < 80 && !pg; i++) { await w(150); try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); } catch { } }
if (!pg) { console.log('no page'); app.kill(); process.exit(1); }
const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const q = {}, errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) q[m.id](m.result); if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method == 'Log.entryAdded' && m.params.entry.level == 'error') errs.push(m.params.entry.text); };
const c = (method, params = {}) => new Promise(r => { q[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
await c('Runtime.enable'); await c('Log.enable');
const ev = async x => { const r = await c('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result.value; };
const shot = async f => fs.writeFileSync(`${S}/shots/h_${f}.png`, Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const click = s => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return 'missing';e.click();return 'ok'})()`);
const type = (id, text) => ev(`(()=>{const e=document.getElementById('${id}');if(!e)return 'missing';e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 'ok'})()`);
const text = s => ev(`document.querySelector(${JSON.stringify(s)})?.innerText`), until = async (x, ms = 4000) => { const t = Date.now(); while (!await ev(x)) { if (Date.now() - t > ms) return false; await w(25); } return true; };
let ok = 0, bad = 0; const is = (name, got, want) => { const g = JSON.stringify(got) ?? 'undefined', y = want instanceof RegExp ? want.test(g) : g === JSON.stringify(want); y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', name, y ? '' : g); };
const send = (agent, event) => { const p = spawn(B + 'buddy-hook.exe', [agent], { env }); let out = ''; p.stdout.on('data', d => out += d); p.stdin.end(JSON.stringify(event)); return new Promise(r => p.on('exit', () => r(out.trim()))); };
const codex = (hook_event_name, extra = {}) => send('codex', { hook_event_name, session_id: 'cx', turn_id: 't', cwd: 'C:\\work\\shop', model: 'm', ...extra });
const anti = (hookEventName, extra = {}) => send('anti', { hookEventName, conversationId: 'av', rootConversationId: 'av', workspacePaths: ['C:\\work\\maps'], lastUserInput: 'SECRET', ...extra });
const run = (CommandLine, extra = {}) => anti('PreToolUse', { toolCall: { id: '1', name: 'run_command', args: { CommandLine, ...extra } }, stepIdx: 1 });
const decide = async d => { await until('asks.length'); await ev(`act.expand();draw();shownAt=0;decide('${d}');draw()`); };
const page = async (tab, sub) => { await ev(`flash=null;win=false;open=true;note='';tab='${tab}';${sub ? `subs['${tab}']='${sub}';` : ''}draw(1)`); await w(650); };
const fits = async name => { await shot(name.replaceAll(' ', '-')); is(name + ' fits', await ev(`(()=>{const s=document.querySelector('.shell').getBoundingClientRect(),b=document.querySelector('#in');return [s.right<=innerWidth+1,s.bottom<=innerHeight+1,b.scrollWidth<=b.clientWidth+1]})()`), [true, true, true]); };
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>');look.calls='Off';look.away='Off';look.speak='Off';0`); await w(700);

// connecting: only on the button, only Buddy's own lines
const settings = f => fs.readFileSync(H + f, 'utf8');
is('starts not connected', await ev(`Object.values(links).map(l=>[l.installed,l.connected])`), [[true, false], [true, false], [true, false]]); is('nothing was written by itself', settings('/.codex/hooks.json'), codexBefore);
await ev(`ag='codex';0`); await page('agents'); await fits('connect codex'); await click('[data-x=link]'); await until('links.codex.connected');
const cx = JSON.parse(settings('/.codex/hooks.json')); is('codex is connected', Object.keys(cx.hooks).sort(), ['Interrupt', 'PermissionRequest', 'PreToolUse', 'SessionEnd', 'Stop', 'UserPromptSubmit']);
is('other entries and their order stay', [cx.hooks.Stop[0].hooks[0], cx.hooks.Stop.length, Object.keys(cx)], [other, 2, ['hooks', 'z', 'a']]); is('a copy is kept', settings('/.codex/hooks.before-buddy.json'), codexBefore);
is('says to trust it in Codex', await text('.body'), /trust the entries named Buddy Island/); await fits('codex last step');
await ev(`setLink('codex',false)`); is('disconnecting gives the old settings back', JSON.stringify(JSON.parse(settings('/.codex/hooks.json'))), codexBefore); await ev(`setLink('codex',true)`);
await ev(`setLink('anti',true)`); const av = JSON.parse(settings('/.gemini/config/hooks.json'))['buddy-island']; is('antigravity is connected', [Object.keys(av), av.PreToolUse[0].matcher, av.PreToolUse[0].hooks[0].timeout], [['PreToolUse', 'PreInvocation', 'Stop'], 'run_command', 600]);
await ev(`setLink('claude',true)`); is('a damaged settings file is left alone', [settings('/.claude/settings.json'), await ev('linkNote')], ['{ broken', "Buddy can't read that settings file, so nothing was changed."]);
await ev(`page='agents';win=true;open=false;draw(1)`); await w(800); await shot('settings-agents'); await ev(`page='helps';draw()`); await w(300); await shot('settings-help'); await ev(`win=false;linkNote='';draw(1)`);

// Codex
await codex('UserPromptSubmit', { prompt: 'SECRET' }); await w(200); is('codex works', await text('.pill'), /Working/);
let r = codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm install left-pad', description: 'Needs the <b>network</b>' } }); await until('asks.length'); await ev(`act.expand();draw(1)`); await w(650); await fits('codex ask'); is('its reason is shown as text', await text('.what'), /Codex says: Needs the <b>network<\/b>/); await decide('allow'); is('codex gets allow', JSON.parse(await r), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
r = codex('PermissionRequest', { tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: src/a.js\n@@\n-old\n+new\n*** End Patch' } }); await until('asks.length'); await ev(`act.expand();draw(1)`); await w(500); await fits('codex patch'); is('a patch is understood', await text('.body'), /wants to change files[^]*Some risk/); await decide('deny'); is('codex gets deny', JSON.parse(await r).hookSpecificOutput.decision.behavior, 'deny');
r = codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } }); await decide('skip'); is('decide there gives codex no answer', await r, '');
await ev(`ag='codex';open=true;tab='agents';draw(1)`); await type('qadd', 'Write the readme'); await w(500); await fits('codex queue'); r = JSON.parse(await codex('Stop', { last_assistant_message: 'All done.' }) || '{}'); is('codex gets the next task', [r.decision, /Write the readme$/.test(r.reason)], ['block', true]); is('then it may stop', await codex('Stop', { last_assistant_message: 'ok' }), ''); await codex('SessionEnd');
// Antigravity
await anti('PreInvocation', { invocationNum: 0 }); await w(200); is('antigravity works', await ev('doing().agent+doing().state'), 'antiworking');
is('harmless command goes straight back', await run('git status'), '{}'); is('and never shows', await ev('asks.length'), 0);
r = run('npm test'); await until('asks.length'); await ev(`act.expand();draw(1)`); await w(500); await fits('antigravity ask'); await decide('allow'); is('antigravity gets approve', JSON.parse(await r), { decision: 'auto_approve' });
r = run('ls', { BypassSandbox: true }); await until('asks.length'); is('outside the sandbox is high risk', await ev('asks[0].risk.level'), 'high'); await decide('deny'); is('antigravity gets deny', JSON.parse(await r).decision, 'deny');
await ev(`ag='anti';open=true;tab='agents';draw(1)`); await type('qadd', 'Add a map'); is('says it can not see questions', await text('.body'), /can.t see if it asked/); r = JSON.parse(await anti('Stop', { terminationReason: 'NO_TOOL_CALL', fullyIdle: true })); is('antigravity gets the next task', r.decision, 'continue');
await anti('Stop', { terminationReason: 'ERROR', fullyIdle: true }); await until("doing()?.state=='error'"); is('its error shows', await ev('doing().state'), 'error');
// hidden: agents that show nothing themselves must not wait
r = codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } }); await until('asks.length'); await ev(`invoke('hide',{hidden:true})`); is('hiding hands the question back', await r, ''); is('hidden: next one goes straight back', await run('npm test'), '{}'); await ev(`invoke('hide',{hidden:false})`); await w(200); is('nothing left waiting', await ev('asks.length'), 0);

// copied errors
await ev(`sessions.clear();flash=null;ag='all';open=false;draw(1);copied({text:'just some words about an error',secret:false,sequence:0})`); is('plain text is left alone', await ev('!!flash'), false);
const errors = ["TypeError: Cannot read properties of undefined (reading 'x')\n    at run (C:\\app\\a.js:3:9)", 'Traceback (most recent call last):\n  File "a.py", line 1\nKeyError: 1', 'error[E0382]: borrow of moved value: `a`', "npm ERR! code ENOENT", "'foo' is not recognized as an internal or external command", 'src/a.ts(3,5): error TS2322: Type', "thread 'main' panicked at src/main.rs:2:5:"]; is('errors are recognised', await ev(`${JSON.stringify(errors)}.map(isError)`), errors.map(() => true));
await ev(`copied({text:${JSON.stringify(errors[0])},secret:false,sequence:0})`); await w(600); await shot('error-pill'); is('offers to explain', await text('.pill'), /You copied an error[^]*Explain/); await ev(`flash=null;copied({text:${JSON.stringify(errors[0])},secret:false,sequence:0})`); is('once is enough', await ev('!!flash'), false);
await ev(`said={text:${JSON.stringify(errors[0])},kind:'error',ai:true,answer:${JSON.stringify('The code reads "x" from something that does not exist yet. '.repeat(9))}};0`); await page('ask'); await fits('ask error');
// focus guard
await ev(`var real=guard;guard=n=>n&&real(n);flash=null;open=false;run=true;guard('YouTube');0`); is('passing by is fine', await ev('!!flash'), false); await ev(`guard('YouTube');0`); await w(600); await shot('guard'); is('staying is noticed', await text('.pill'), /YouTube\? You're focusing/); await click('[data-do=fine]'); is('and can be fine', await ev(`fine.has('YouTube')&&!flash`), true); await ev('guard=real;0');
await ev(`run=false;guard(null);0`); is('forgotten after focus', await ev('fine.size'), 0); await page('focus', 'Guard'); await fits('focus guard'); await type('addsite', 'Pinterest'); is('site added', await ev('kit.sites.at(-1)'), 'Pinterest');
is('looks at this PC', await ev(`invoke('news',{names:['X']}).then(n=>[typeof n.idle,typeof n.call])`), ['number', 'boolean']);
// calls and coming back
await ev(`flash=null;open=false;look.calls='On';kit.mode='';call(true);call(true);0`); is('a short voice message is no call', await ev('kit.mode'), ''); await ev('call(true);0'); is('a call turns meeting mode on', await ev('kit.mode'), 'Meeting'); await ev('call(false);0'); is('and off again', await ev('kit.mode+look.size'), 'Small');
await ev(`kit.mode='';more.mode('Work');call(true);call(true);call(true);call(false);0`); is('your own mode is kept', await ev('kit.mode'), 'Work'); await ev(`more.mode('Work');look.calls='Off';flash=null;look.away='On';gone=0;back(320);meanwhile('done');meanwhile('done');meanwhile('error');back(400);back(1);0`); await w(600); await shot('away'); is('tells what you missed', await text('.pill'), 'While you were away: 2 done, 1 with an error'); await ev(`look.away='Off';flash=null;0`);
// starting with Windows, in a test key
is('starts with Windows only when asked', await ev(`(async()=>[await invoke('starts',{set:null}),await invoke('starts',{set:true}),await invoke('starts',{set:false})])()`), [false, true, false]);
// words
const words = [['Add a task to buy milk.', 'Task added: buy milk'], ['Take a note that the door code changed', 'Note added: the door code changed'], ['Hey Buddy, start a focus timer for twenty five minutes', 'Focusing for 25 minutes'], ['stop the timer', 'Timer paused'], ['Remind me in ten minutes to stretch', /^(?:At|Tomorrow at) .+: stretch$/], ['Remind me to call Sam at 5 pm.', /^(?:At|Tomorrow at) 5:00.+: call Sam$/i], ['remind me at 7:45 to leave', /^(?:At|Tomorrow at) 7:45.+: leave$/i], ['Meeting mode', 'Meeting mode'], ["What's 12 times 14?", '12 times 14 is 168'], ['5 km in miles', /^5 km in miles is 3.106856 miles$/], ['open the music page', 'Music'], ['Tell Claude to run the tests', 'No Claude chat is open. Send it one message first.'], ['Why is the sky blue?', ''], ['I like 7', ''], ['note', ''], ['', '']];
for (const [a, b] of words) is(`"${a}"`, await ev(`obey(${JSON.stringify(a)})`), b instanceof RegExp ? new RegExp(b.source.replace('^', '^"').replace('$', '"$'), b.flags) : b);
await ev(`if(kit.mode)more.mode(kit.mode);run&&act.run();0`); is('10 minute reminder waits', await ev(`(()=>{const e=kit.events[0];return Math.round((e.again-Date.now())/6e4)})()`), 10);
r = codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } }); await until('asks.length'); await ev(`shownAt=0;0`); is('a voice can not allow', [await ev(`obey('allow it')`), await ev('asks.length')], ['Allowing needs your click, so a voice in the room can\u2019t do it', 1]); is('a voice can deny', await ev(`shownAt=0,obey('deny it')`), 'Denied'); is('and it is denied', await r, /deny/);
await codex('UserPromptSubmit'); await w(150); await ev(`obey('tell codex to add <b>tests</b>')`); is('task for an agent', await ev('kit.queue.at(-1).text'), 'add <b>tests</b>'); await ev(`kit.queue=[];tellQueue();0`);
await ev('said=null;0'); await page('ask'); await fits('ask empty');
await ev(`clips=['Total due: 1,240 rupees by 4 January','x'];0`); await page('shelf', 'Clipboard'); await click('[data-x=askclip]'); await w(500); await fits('ask about text'); is('text is asked about, not sent by itself', [await ev('said.kind+busy'), await text('.askmid .path')], ['text', 'Total due: 1,240 rupees by 4 January']); await ev('said=null;0');
await page('menu'); await fits('menu with ask'); is('nothing private reaches the island', await ev(`(document.documentElement.outerHTML+JSON.stringify(localStorage)).includes('SECRET')`), false);
app.kill(); await w(400); is('closed: antigravity carries on', await run('npm test'), '{}'); is('closed: codex carries on', await codex('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } }), '');
is('no page errors', errs, []); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); ws.close(); process.exit(bad ? 1 : 0);
