// Checks Buddy's own voice by writing it to files instead of playing it, and measures how deep it is.
// node tests/speak.mjs <scratch folder> <folder with engine.tar.bz2 and norman.tar.bz2>
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const S = process.argv[2], from = process.argv[3], B = process.env.LOCALAPPDATA + '/BuddyIsland-build/release/', port = 9352, V = S + '/speak', D = S + '/data-speak';
for (const d of ['data-speak', 'wv-speak', 'speak']) fs.rmSync(S + '/' + d, { recursive: true, force: true }); for (const d of ['shots', 'speak', 'data-speak']) fs.mkdirSync(S + '/' + d, { recursive: true });
fs.copyFileSync(from + '/engine.tar.bz2', V + '/engine.tar.bz2'); { const f = fs.readFileSync(from + '/norman.tar.bz2'); fs.writeFileSync(V + '/voice.tar.bz2.part', f.subarray(0, f.length - 3e5)); }
const env = { ...process.env, BUDDY_PIPE: '-speak', BUDDY_DATA: D, BUDDY_SPEAK: V, BUDDY_MIC: S + '/none', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port, WEBVIEW2_USER_DATA_FOLDER: S + '/wv-speak' };
const w = ms => new Promise(r => setTimeout(r, ms)), app = spawn(B + 'buddy-island.exe', [], { env, stdio: 'ignore' }), stop = setTimeout(() => { console.log('TIME LIMIT'); app.kill(); process.exit(1); }, 110000);
let pg; for (let i = 0; i < 80 && !pg; i++) { await w(150); try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); } catch { } }
if (!pg) { console.log('no page'); app.kill(); process.exit(1); }
const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const q = {}, errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) q[m.id](m.result); if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description); };
const c = (method, params = {}) => new Promise(r => { q[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); }); await c('Runtime.enable');
const ev = async x => { const r = await c('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result.value; };
const shot = async f => fs.writeFileSync(`${S}/shots/s_${f}.png`, Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
let ok = 0, bad = 0; const is = (name, y, more = '') => { y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', name, more); };
/* the middle pitch of the voiced parts, and how much of the sound is below 200 Hz */
function hear(file) {
  const b = fs.readFileSync(file), rate = b.readUInt32LE(24), x = new Float64Array(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - (b.length % 2)))), p = [];
  for (let i = Math.floor(rate / 3); i + 2048 < x.length; i += 1024) { let best = 0, at = 0, e = 0; for (let j = 0; j < 1024; j++) e += x[i + j] ** 2; if (e / 1024 < 4e6) continue; for (let k = Math.floor(rate / 260); k < rate / 50; k++) { let s = 0; for (let j = 0; j < 1024; j++) s += x[i + j] * x[i + j + k]; if (s > best) { best = s; at = k; } } if (best > .5 * e) p.push(rate / at); }
  let low = 0, all = 0, y = 0; const a = 1 - Math.exp(-2 * Math.PI * 200 / rate); for (const v of x) { y += a * (v - y); low += y * y; all += v * v; }
  return { pitch: Math.round(p.sort((a, b) => a - b)[p.length >> 1]), low: Math.round(low / all * 100), top: Math.max(...x) / 32768, seconds: x.length / rate };
}
const say = async (text, deep) => { fs.rmSync(D + '/said.wav', { force: true }); const t = Date.now(), e = await ev(`invoke('speak',{text:${JSON.stringify(text)},deep:'${deep}'}).then(()=>'',e=>String(e))`); const h = e ? { e } : hear(D + '/said.wav'); if (!e) fs.copyFileSync(D + '/said.wav', `${S}/${await ev('ownVoice') ? 'norman' : 'windows'}-${deep.replace(' ', '-')}.wav`); return { ...h, ms: Date.now() - t }; };
const line = 'Claude is done in your shop project, and one task is waiting for you.', show = h => JSON.stringify(h);
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>');look.calls=look.away='Off';0`); await w(800);
let a = await say(line, 'Natural'), b = await say(line, 'Deep'); is('speaks before any download, and deeper', b.pitch < a.pitch * .92, show([a, b]));
await ev(`page='voice';win=true;draw(1)`); await w(800); await shot('page'); await ev(`document.querySelector('[data-x=getspeak]').click()`); const t = Date.now(); await w(300); while (await ev('fetching!=null') && Date.now() - t < 40000) await w(200);
is('natural voice arrives and unpacks', await ev('ownVoice') === true, await ev('note')); await shot('page-ready');
/* The engine speaks a little differently every time, so the middle one of three counts. */
const middle = async deep => { const all = []; for (let i = 0; i < 3; i++) all.push(await say(line, deep)); return { ...all.sort((x, y) => x.pitch - y.pitch)[1], low: all.map(h => h.low).sort((x, y) => x - y)[1], ms: Math.min(...all.map(h => h.ms)) }; };
a = await middle('Natural'); b = await middle('Deep'); const d = await middle('Very deep'); console.log('  natural', show(a), '\n  deep', show(b), '\n  very deep', show(d));
is('each step is deeper', b.pitch < a.pitch * .92 && d.pitch < b.pitch * .95); is('and has more bass', b.low > a.low * 1.2 && d.low > a.low * 1.2); is('loud but never clipped', [a, b, d].every(h => h.top > .7 && h.top < .85)); is('ready again quickly once loaded', b.ms < 3000 && d.ms < 3000, `${a.ms} ${b.ms} ${d.ms} ms`); is('no slower than one and a half times', d.seconds < a.seconds * 1.4);
/* when it speaks */
await ev(`win=false;draw()`);
const calls = async (set, run) => { await ev(`${set};lastSaid=['',0];0`); fs.rmSync(D + '/said.wav', { force: true }); await ev(run + ';0'); for (let i = 0; i < 20; i++) { await w(200); if (fs.existsSync(D + '/said.wav')) return true; } return false; };
is('your spoken command gets an answer', await calls(`look.speak='When I talk'`, `take('add a task to buy milk',true)`)); is('typing stays silent', !await calls(`flash=null`, `take('add a task to buy bread',false)`)); is('news stays silent', !await calls(`flash=null`, `shout('Claude is done in shop')`));
is('everything includes news', await calls(`look.speak='Everything'`, `shout('Claude is done in shop')`)); is('silent in a meeting', !await calls(`more.mode('Meeting')`, `shout('Codex is done')`)); await ev(`more.mode('Meeting')`); is('off is off', !await calls(`look.speak='Off'`, `take('add a task to rest',true)`));
await ev(`accounts={claude:true,codex:false};links={claude:{installed:true,connected:true},codex:{installed:true,connected:false},anti:{installed:true,connected:true}};page='agents';open=false;win=true;draw(1)`); await w(700); await shot('accounts');
is('no page errors', !errs.length, show(errs)); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); ws.close(); app.kill(); process.exit(bad ? 1 : 0);
