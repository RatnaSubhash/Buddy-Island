// Checks voice from the download to the finished task. A sound file stands in for the microphone, which stays off.
// node tests/voice.mjs <scratch folder> <folder with base.bin, w.zip and say/0.wav to 6.wav>
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const S = process.argv[2], from = process.argv[3], B = process.env.LOCALAPPDATA + '/BuddyIsland-build/release/', port = 9350, V = S + '/voice';
for (const d of ['data-voice', 'wv-voice', 'voice']) fs.rmSync(S + '/' + d, { recursive: true, force: true }); for (const d of ['shots', 'voice']) fs.mkdirSync(S + '/' + d, { recursive: true });
// a download that broke off near the end
for (const [a, b, left] of [['base.bin', 'words.bin.part', 3e5], ['w.zip', 'engine.zip.part', 3e5]]) { const f = fs.readFileSync(from + '/' + a); fs.writeFileSync(V + '/' + b, f.subarray(0, f.length - left)); }
const env = { ...process.env, BUDDY_PIPE: '-voice', BUDDY_DATA: S + '/data-voice', BUDDY_VOICE: V, BUDDY_MIC: S + '/mic.wav', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port, WEBVIEW2_USER_DATA_FOLDER: S + '/wv-voice' };
const w = ms => new Promise(r => setTimeout(r, ms)), app = spawn(B + 'buddy-island.exe', [], { env, stdio: 'ignore' });
const stop = setTimeout(() => { console.log('TIME LIMIT'); app.kill(); process.exit(1); }, 110000);
let pg; for (let i = 0; i < 80 && !pg; i++) { await w(150); try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); } catch { } }
if (!pg) { console.log('no page'); app.kill(); process.exit(1); }
const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const q = {}, errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) q[m.id](m.result); if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description); };
const c = (method, params = {}) => new Promise(r => { q[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); }); await c('Runtime.enable');
const ev = async x => { const r = await c('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result.value; };
const shot = async f => fs.writeFileSync(`${S}/shots/v_${f}.png`, Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
let ok = 0, bad = 0; const is = (name, got, want) => { const g = JSON.stringify(got) ?? 'undefined', y = want instanceof RegExp ? want.test(g) : g === JSON.stringify(want); y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', name, y ? '' : g); };
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>');look.calls=look.away='Off';0`); await w(900);
is('no voice before you ask for it', await ev('canTalk'), false);
await ev(`talk(true)`); await w(400); await ev(`talk(false)`); await w(700); is('the key opens Ask instead', await ev('open+tab'), 'trueask');
await ev(`document.querySelector('[data-x=getvoice]').click()`); await w(1500); await shot('getting'); const t = Date.now(); while (await ev('getting!=null') && Date.now() - t < 45000) await w(200);
is('the broken-off download goes on and unpacks', [await ev('canTalk'), await ev('note'), fs.readdirSync(V).sort().join()], [true, '', 'Release,words.bin']);
const speak = async i => { fs.copyFileSync(`${from}/say/${i}.wav`, S + '/mic.wav'); const z = Date.now(); await ev(`flash=null;open=false;said=null;draw(1);talk(true)`); await w(600); if (!i) await shot('listening'); const told = await ev(`talk(false).then(()=>flash?.text||said?.text||note)`); console.log(' ', Date.now() - z - 600, 'ms:', told); return told; };
is('reminder', await speak(0), /^"(?:At|Tomorrow at) 5:00.+: call Sam"$/i); await w(500); await shot('result'); is('task', await speak(1), 'Task added: finish the machine learning assignment'); is('no chat yet', await speak(2), /No Claude chat is open/); is('focus', [await speak(3), await ev('run')], ['Focusing for 30 minutes', true]); await ev('act.run()');
is('sum', await speak(4), '12 times 14 is 168'); is('note', await speak(5), 'Note added: the router password is on the fridge');
fs.writeFileSync(S + '/mic.wav', Buffer.alloc(64044)); await ev(`open=false;draw(1);talk(true)`); await w(500); is('silence says so', await ev(`talk(false).then(()=>flash.text)`), /hear any words/);
await ev(`flash=null;talk(true)`); await w(80); await ev('talk(false)'); await w(200); is('a quick tap opens Ask', await ev('open+tab'), 'trueask'); await w(600); await shot('ready');
await ev(`invoke('voice_remove')`); is('removing takes it all away', [await ev(`invoke('voice_ready')`), fs.existsSync(V)], [false, false]);
is('no page errors', errs, []); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); ws.close(); app.kill(); process.exit(bad ? 1 : 0);
