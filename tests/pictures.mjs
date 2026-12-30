// Takes the README pictures with made-up data, using a test copy of Buddy.
// node tests/pictures.mjs <scratch folder>
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { start, w } from './app.mjs';
const out = fileURLToPath(new URL('../docs/', import.meta.url)); fs.mkdirSync(out, { recursive: true });
const { env, c, ev, until, type, go, end } = await start(process.argv[2], 'pictures', 9374);
const snap = async (name, on = '.shell') => {
  await w(900); const r = await ev(`(()=>{const r=document.querySelector('${on}').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`), m = 10;
  const { data } = await c('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r[0] - m), y: Math.max(0, r[1]), width: r[2] + 2 * m, height: r[3] + m, scale: 2 } }); fs.writeFileSync(out + name + '.png', Buffer.from(data, 'base64')); console.log(name);
};
const hook = (event, more = {}) => { const p = spawn(process.env.LOCALAPPDATA + '/BuddyIsland-build/release/buddy-hook.exe', ['claude'], { env }); p.stdin.end(JSON.stringify({ hook_event_name: event, session_id: 'demo', cwd: 'C:\\work\\weather-app', ...more })); return p; };
hook('UserPromptSubmit'); await until(`doing()?.state=='working'`); await snap('working');
await ev(`copy('Dials')`); await go('home'); await snap('home');
await go('agents'); await type('qadd', 'Write tests for the forecast page'); await type('qadd', 'Update the README'); await snap('queue');
hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'git push --force origin main', description: 'Push the rewritten history' } }); await until('asks.length==1'); await ev(`open=true;tab='agents';draw(1)`); await snap('request');
await ev('asks=[];draw()');
await ev(`said={kind:'said',text:'Why is the sky blue?',answer:'Air scatters blue light far more than red light, so blue reaches your eyes from every part of the sky.',ai:true,by:'pc',links:[]};open=true;tab='ask';draw(1)`); await snap('ask');
await go('today', 'Calendar'); for (const t of ['tomorrow 3 pm Dentist', 'every weekday 9:15 Stand-up', 'friday 6 pm Dinner with Sam']) { await type('addevent', t); await w(200); } await ev(`note='';draw()`); await snap('calendar');
process.exit(end());
