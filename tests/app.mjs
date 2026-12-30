// Starts a test copy of Buddy and talks to its page. Shared by the newer suites.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
export const w = ms => new Promise(r => setTimeout(r, ms));
export async function start(S, name, port, extra = {}, flags = '', limit = 110000) {
  const D = `${S}/data-${name}`; for (const d of [`data-${name}`, `wv-${name}`]) fs.rmSync(S + '/' + d, { recursive: true, force: true, maxRetries: 15, retryDelay: 300 }); for (const d of ['shots', `data-${name}`]) fs.mkdirSync(S + '/' + d, { recursive: true });
  const env = { ...process.env, BUDDY_PIPE: '-' + name, BUDDY_DATA: D, BUDDY_MIC: S + '/none', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} ${flags}`, WEBVIEW2_USER_DATA_FOLDER: `${S}/wv-${name}`, ...extra };
  const app = spawn(process.env.LOCALAPPDATA + '/BuddyIsland-build/release/buddy-island.exe', [], { env, stdio: 'ignore' }), stop = setTimeout(() => { console.log('TIME LIMIT'); app.kill(); process.exit(1); }, limit);
  process.on('exit', () => app.kill());
  let pg; for (let i = 0; i < 80 && !pg; i++) { await w(150); try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); } catch { } }
  if (!pg) { console.log('no page'); app.kill(); process.exit(1); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const q = {}, errs = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) q[m.id](m.result); if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const c = (method, params = {}) => new Promise(r => { q[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); }); await c('Runtime.enable');
  const ev = async x => { const r = await c('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result.value; };
  const until = async (x, ms = 8000) => { const t = Date.now(); while (await ev(x) !== true) { if (Date.now() - t > ms) return false; await w(40); } return true; };
  const shot = async f => fs.writeFileSync(`${S}/shots/${name}_${f}.png`, Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  let ok = 0, bad = 0; const is = (what, got, want) => { const g = JSON.stringify(got) ?? 'undefined', y = want instanceof RegExp ? want.test(g) : g === JSON.stringify(want); y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', what, y ? '' : g); };
  const click = s => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return 'missing';e.click();return 'ok'})()`), text = s => ev(`document.querySelector(${JSON.stringify(s)})?.innerText`);
  const type = (id, t, enter = true) => ev(`(()=>{const e=document.getElementById('${id}');if(!e)return 'missing';e.focus();e.value=${JSON.stringify(t)};e.dispatchEvent(new Event('input',{bubbles:true}));${enter ? `e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));` : ''}return 'ok'})()`);
  const go = async (tab, sub, ms = 650) => { await ev(`win=false;open=true;edit=false;tab='${tab}';${sub ? `subs['${tab}']='${sub}';` : ''}note='';draw(1)`); await w(ms); };
  // Nothing may stick out of the island, and no two buttons may lie on top of each other.
  const fits = async what => is(what + ' fits', await ev(`(()=>{const p=document.querySelector('.shell').getBoundingClientRect(),b=[...document.querySelectorAll('.pan button,.pan input,.pan label')].filter(n=>!n.closest('.list,.scroll,.chips,[inert]')).map(n=>[n.getBoundingClientRect(),(n.dataset.x||n.dataset.tab||n.dataset.sub||n.dataset.do||n.id)+'']),out=[];if(p.bottom>innerHeight+1||p.right>innerWidth+1)out.push('window');for(const n of document.querySelectorAll('.body *')){const r=n.getBoundingClientRect();if(r.width&&(r.right>p.right-4||r.left<p.left+4)&&!n.closest('.list,.cov,.w,svg,.chips,.looks'))out.push('wide '+n.className+n.tagName)}for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){const x=b[i][0],y=b[j][0];if(x.width&&y.width&&Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)out.push(b[i][1]+' on '+b[j][1])}return out.slice(0,4)})()`), []);
  const end = () => { is('no page errors', errs, []); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); ws.close(); app.kill(); return bad ? 1 : 0; };
  await until(`document.readyState=='complete'&&typeof P=='object'&&!!P.widgets`, 15000);
  await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>');window.addEventListener('blur',e=>e.stopImmediatePropagation(),true);look.calls=look.away='Off';look.speak='Off';look.netA='Off';0`); await w(500);
  return { D, env, app, c, ev, until, shot, is, click, text, type, go, fits, end, errs };
}
