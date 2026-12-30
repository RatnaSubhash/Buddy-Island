// Checks the everyday tools in the real app. Never touches the volume, the music or the clipboard.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const S = process.argv[2], B = process.env.LOCALAPPDATA + '/BuddyIsland-build/release/', port = 9347;
const env = { ...process.env, BUDDY_PIPE: '-tools', BUDDY_DATA: S + '/data-tools', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port, WEBVIEW2_USER_DATA_FOLDER: S + '/wv-tools' };
for (const d of ['data-tools', 'wv-tools']) fs.rmSync(S + '/' + d, { recursive: true, force: true });
fs.mkdirSync(S + '/shots', { recursive: true });
const w = ms => new Promise(r => setTimeout(r, ms)), app = spawn(B + 'buddy-island.exe', [], { env, stdio: 'ignore' });
const stop = setTimeout(() => { console.log('TIME LIMIT'); app.kill(); process.exit(1); }, 110000);
let pg; for (let i = 0; i < 80 && !pg; i++) { await w(150); try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); } catch { } }
if (!pg) { console.log('no page'); app.kill(); process.exit(1); }
const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const q = {}, errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) q[m.id](m.result); if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method == 'Log.entryAdded' && m.params.entry.level == 'error') errs.push(m.params.entry.text); };
const c = (method, params = {}) => new Promise(r => { q[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
await c('Runtime.enable'); await c('Log.enable');
const ev = async x => { const r = await c('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result.value; };
const shot = async f => fs.writeFileSync(`${S}/shots/t_${f}.png`, Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const click = s => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return 'missing';e.click();return 'ok'})()`);
const type = (id, text) => ev(`(()=>{const e=document.getElementById('${id}');if(!e)return 'missing';e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 'ok'})()`);
const text = s => ev(`document.querySelector(${JSON.stringify(s)})?.innerText`);
const until = async (x, ms = 5000) => { const t = Date.now(); while (!await ev(x)) { if (Date.now() - t > ms) return false; await w(25); } return true; };
const hook = command => { const p = spawn(B + 'buddy-hook.exe', ['claude'], { env }); let out = ''; p.stdout.on('data', d => out += d); p.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: 't', cwd: 'C:\\work', tool_name: 'Bash', tool_input: { command } })); return new Promise(r => p.on('exit', () => r(out.trim()))); };
let ok = 0, bad = 0; const is = (name, got, want) => { const g = JSON.stringify(got) ?? 'undefined', y = want instanceof RegExp ? want.test(g) : g === JSON.stringify(want); y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', name, y ? '' : g); };
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>')`); await w(900);
const go = async (tab, sub) => { await ev(`win=false;open=true;tab='${tab}';${sub ? `subs['${tab}']='${sub}';` : ''}note='';draw(1)`); await w(650); };

is('new pages loaded', await ev('typeof more'), 'object');
// every page fits its window, with nothing cut off or overlapping the bar
const pages = { menu: [''], music: [''], shelf: ['Notes', 'Clipboard', 'Snippets', 'Files', 'Find'], tools: ['Calculate', 'PC health', 'Clocks'], dev: ['Git', 'Run', 'Servers', 'Versions'], focus: ['Timer', 'Modes', 'Breaks'], today: ['Day', 'Week', 'Tasks', 'Calendar', 'Wrap up'] };
await ev(`kit.notes=[{text:'Ask about the login bug',done:false},{text:'Read chapter 4',done:true}];kit.tasks=[{text:'Send the report',done:false}];clips=['git commit -m "x"','<img src=x onerror=window.hacked=1>'];kit.snips=[{text:'SELECT 1',lang:'SQL'}];kit.files=['C:\\\\work\\\\report.pdf'];kit.zones=['UTC','Asia/Tokyo'];stats[key(new Date())]={...today(),focus:45};0`);
for (const [tab, subs] of Object.entries(pages)) for (const sub of subs) {
  await go(tab, sub); const name = (tab + ' ' + sub).trim(); await shot(name.replaceAll(' ', '-'));
  is(name + ' fits', await ev(`(()=>{const s=document.querySelector('.shell').getBoundingClientRect();return [s.right<=innerWidth+1,s.bottom<=innerHeight+1,document.querySelector('#in').scrollWidth<=document.querySelector('#in').clientWidth+1]})()`), [true, true, true]);
}
is('copied text stays text', await ev(`!!window.hacked||!!document.querySelector('.clip img')`), false);
// notes, tasks, snippets
await go('shelf', 'Notes'); await type('addnote', 'Buy milk <b>now</b>'); is('note added as text', await text('.it .ck'), 'Buy milk <b>now</b>');
await type('addnote', '! Call the bank'); is('! makes a task', await ev('kit.tasks[0].text'), 'Call the bank');
await click('[data-x=note]'); is('note ticked', await ev('kit.notes[0].done'), true);
await click('[data-x=template]'); is('template added', await ev('kit.notes.length'), 6);
await go('shelf', 'Clipboard'); await click('[data-x=keep]'); is('kept with its language', await ev('kit.snips[0].lang'), 'Shell');
await go('shelf', 'Snippets'); await type('find', 'select'); is('snippet search', await ev(`document.querySelectorAll('.it').length`), 1); is('search keeps the keyboard', await ev('document.activeElement.id'), 'find');
is('password is left out', await ev(`copied({text:'Tr0ub4dor&3xyz',secret:false,sequence:0});copied({text:null,secret:true,sequence:0});clips.length`), 2);
await ev(`dropped(['C:\\\\a\\\\one.txt','C:\\\\a\\\\two.txt'])`); await w(300); is('dropped files listed', await ev('kit.files.length'), 3);
await ev('fileGone=[];draw()'); await click('[data-x=showfile]'); await w(300); is('missing file is explained', await text('.body'), /isn't there any more/);
// tools
await go('tools', 'Calculate'); await type('sum', '1450 * 12'); is('calculator', await text('#res'), /17,?400/); await type('sum', '5 km in miles'); is('units', await text('#res'), /3\.10685/);
await type('sum', '20 usd in inr'); await until(`/INR|internet|No rate/.test(rate)`, 9000); console.log('currency answer:', await text('#res')); is('currency answers', await text('#res'), /INR/);
await go('tools', 'PC health'); await w(2300); is('PC numbers are real', await ev('pc.memory>0&&pc.memory<=100&&pc.disk>0&&pc.cpu!=null'), true); console.log('PC', JSON.stringify(await ev('pc')));
await go('tools', 'Clocks'); await type('addzone', 'new york'); is('city added', await ev('kit.zones.at(-1)'), 'America/New_York'); await type('addzone', 'nowhereville'); is('unknown city is explained', await text('.body'), /No city/);
console.log('volume can be read:', typeof await ev(`invoke('volume',{set:null})`), '; music can be asked for:', JSON.stringify(await ev(`invoke('music',{known:''}).then(m=>m?'playing':'quiet',e=>'ERR '+e)`)));
// modes
await go('focus', 'Modes'); const was = await ev('look.sound+look.rest'); await click('[data-i=Meeting]'); is('meeting is silent', await ev('look.sound+look.size'), 'OffMini'); await click('[data-i=Game]'); await click('[data-i=Game]'); is('turning a mode off restores your look', await ev('look.sound+look.rest'), was);
// reminders
await go('focus', 'Breaks'); await click('[data-i=Stretch]'); await ev(`kit.remind.Stretch=1;open=false;draw(1);remind()`); await w(600); await shot('reminder'); is('reminder shows', await text('.pill'), /Stretch/);
await click('[data-do=snooze]'); is('snooze is ten minutes', await ev('Math.round((kit.remind.Stretch-Date.now())/6e4)'), 10); await ev('kit.remind={};0');
// today
await go('today', 'Wrap up'); for (let i = 0; i < 3; i++) await click(`[data-x=wrap][data-i="${i}"]`); is('wrap up finishes', await text('.body'), /Done for today/);
// a request while typing keeps the words
await go('shelf', 'Notes'); await ev(`(()=>{const e=document.getElementById('addnote');e.focus();e.value='half a sen'})()`); let h = hook('ls'); await until('asks.length'); await w(300); is('typing survives a request', await ev(`document.getElementById('addnote')?.value??'gone'`), 'half a sen');
await ev(`act.expand();draw();shownAt=0;decide('allow');draw()`); is('and it can be allowed', await h, /allow/);
// denied when nobody answers
await ev(`invoke('deny_after',{seconds:2})`); const t = Date.now(); h = await hook('npm test'); is('unanswered request is denied', JSON.parse(h || '{}').hookSpecificOutput?.decision.behavior, 'deny'); console.log('denied after', Date.now() - t, 'ms'); await w(200); is('and leaves the island', await ev('asks.length'), 0); await ev('tell()');
// opening by shortcut and by resting the mouse on it
await ev(`open=false;draw(1);press('capture')`); await w(200); is('quick note shortcut is ready to type', await ev('document.activeElement.id'), 'addnote'); await ev(`press('home')`); is('home shortcut folds it in', await ev('open'), false);
await ev(`isl.dispatchEvent(new MouseEvent('mouseenter'))`); await w(400); is('resting on it does nothing by default', await ev('open'), false);
await ev(`look.opens='On hover';isl.dispatchEvent(new MouseEvent('mouseenter'))`); await w(400); is('hover opens when chosen', await ev('open'), true); await ev(`document.activeElement?.blur();isl.dispatchEvent(new MouseEvent('mouseleave'))`); await w(1000); is('and folds in after', await ev('open'), false); await ev(`look.opens='On click'`);
await go('menu'); is('menu lights no page', await ev(`document.querySelector('#dk .th').offsetWidth`), 0);
await ev(`page='safety';win=true;open=false;draw(1)`); await w(800); await shot('settings-safety'); await ev(`page='keys';draw()`); await w(200); await shot('settings-keys'); await ev('win=false;draw()');
// remembered after a restart of the page
await ev('save()'); await c('Page.reload'); await w(1800); is('everything is remembered', await ev('[kit.files.length,kit.zones.length,kit.notes.length>5]'), [3, 3, true]);
// what the agent is doing, sent the way Claude Code sends it
const tellIsland = (hook_event_name, extra = {}) => { const p = spawn(B + 'buddy-hook.exe', ['claude'], { env }), z = Date.now(); let out = ''; p.stdout.on('data', d => out += d); p.stdin.end(JSON.stringify({ hook_event_name, session_id: 'one', cwd: 'C:\\work\\weather-app', prompt: 'SECRET', last_assistant_message: 'SECRET', ...extra })); return new Promise(r => p.on('exit', code => r({ out, code, ms: Date.now() - z }))); };
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>');flash=null;open=false;win=false;draw(1)`); await w(500);
const pillText = () => text('.pill'); let s = await tellIsland('UserPromptSubmit'); await w(700); await shot('working'); console.log('status took', s.ms, 'ms');
is('says nothing back to Claude', [s.out, s.code], ['', 0]); is('working shows', await pillText(), /Working/);
await tellIsland('PermissionRequest', { tool_name: 'AskUserQuestion', tool_input: {} }); await w(300); is('question shows', await pillText(), /has a question/); await ev('flash=null;draw()'); is('and stays', await pillText(), /Question/);
await tellIsland('PostToolUse', { tool_name: 'AskUserQuestion' }); await w(300); is('working again after the answer', await pillText(), /Working/);
await tellIsland('Stop'); await w(700); await shot('done'); is('done is announced', await pillText(), /Claude is done in weather-app/); await ev('flash=null;draw()'); await w(600); await shot('done-rest');
await ev(`act.agents();draw(1)`); await w(1300); await shot('sessions'); is('session is listed', await text('.body'), /weather-app[^]*Done, took under a minute/); await ev('open=false;draw(1)'); await w(200); is('done is gone once seen', await pillText(), /^(?!.*Done)/);
await tellIsland('StopFailure', { error: 'rate_limit' }); await w(300); is('error says why', await pillText(), /reached its limit/); await ev('flash=null;0');
await tellIsland('Interrupt'); await w(300); is('stopping is quiet', await ev('!!flash||!!doing()'), false); // the task queue
await tellIsland('UserPromptSubmit'); await w(200); await ev('flash=null;act.agents();draw(1)'); await w(300); await type('qadd', 'Write the <b>tests</b>'); await type('qadd', 'Then update the README'); await w(700); await shot('queue');
is('tasks are listed as text', await text('.body'), /Write the <b>tests<\/b>[^]*Then update the README[^]*Waits if it asks/); await ev('open=false;draw(1)'); await w(200); is('pill counts them', await pillText(), /Working \+2/);
s = await tellIsland('Stop', { last_assistant_message: 'Done.\n\nShall I push it?' }); await w(200); is('a question holds the queue', [s.out, await ev('kit.queue.length')], ['', 2]); is('and says so', await pillText(), /asked you something/);
await tellIsland('Stop', { session_id: 'another' }).then(r => is('another chat gets nothing', r.out, '')); await tellIsland('SessionEnd', { session_id: 'another' });
s = await tellIsland('Stop', { last_assistant_message: 'All finished.' }); const go1 = JSON.parse(s.out || '{}'); is('first task goes to Claude', [go1.decision, /Write the <b>tests<\/b>$/.test(go1.reason)], ['block', true]); await w(200); is('it leaves the list', await ev('kit.queue.map(t=>t.text)'), ['Then update the README']); is('still working', await ev('doing().state'), 'working'); console.log('handing over took', s.ms, 'ms');
await ev('more.qhold();0'); s = await tellIsland('Stop'); is('paused gives nothing', s.out, ''); await ev('more.qhold();0'); s = await tellIsland('Stop'); is('resumed gives the next', s.out, /README/); s = await tellIsland('Stop'); await w(200); is('empty queue lets Claude stop', [s.out, await ev('kit.queue.length')], ['', 0]); await ev('flash=null;0');
await tellIsland('SessionEnd'); await w(300); is('closed session leaves', await ev('sessions.size'), 0);
is('nothing that was said reaches the island', await ev(`(document.documentElement.outerHTML+JSON.stringify(localStorage)).includes('SECRET')`), false);
is('no page errors', errs, []); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); ws.close(); app.kill(); process.exit(bad ? 1 : 0);
