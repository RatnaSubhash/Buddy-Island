// The first start step by step, the glass look, what sits beside Buddy, and Quit asking first.
// node tests/welcome.mjs <scratch folder>
import { start, w } from './app.mjs';
const S = process.argv[2], { ev, shot, end, is, click, text, until, fits } = await start(S, 'welcome', 9384, { BUDDY_WELCOME: '1', BUDDY_HOME: S + '/nohome' });
is('opens by itself', [await until('open&&greeting()'), await ev('kit.hi')], [true, 0]);
for (const size of ['Small', 'Mini', 'Large']) {
  await ev(`look.size='${size}';more.hi(0);draw(1)`); await w(800); const h = await ev('isl.offsetHeight');
  for (let i = 0; i < 6; i++) { await w(450); await shot(size + i); await fits(`${size} step ${i}`); is(`${size} step ${i} shows everything, same size`, await ev(`(()=>{const p=document.querySelector('.page');return [p.scrollHeight-p.clientHeight<3,isl.offsetHeight]})()`), [true, h]); await click('.hifoot .main'); }
  is('ends on Home', await ev('kit.hi+tab+open'), '-1hometrue');
}
await ev(`more.hi(2);draw(1)`); await w(300); await click('[data-look=skin][data-v=Glass]'); await w(500); is('a choice shows at once', await ev(`document.body.classList.contains('glass')`), true);
await ev(`open=false;draw(1);act.expand();draw(1)`); await w(400); is('goes on where you were', await ev('greeting()&&kit.hi'), 2);
await ev(`asks=[{id:'q1',agent:'claude',tool:'Bash',folder:'C:/work/shop',input:{command:'git push --force'},risk:{level:'high',reason:'x'},at:'1'}];act.expand();draw(1)`); await w(800);
is('a request comes before the welcome, on solid black', [await text('h2'), await ev(`[frosted,getComputedStyle(document.querySelector('.shell')).backgroundColor]`)], ['Claude wants to run a command', [false, 'rgb(0, 0, 0)']]);
await ev(`asks=[];kit.hi=-1;tab='home';draw(1)`);
for (const v of ['Deep', 'Dark', 'Medium', 'Clear']) { await ev(`look.clearer='${v}';draw(1)`); await w(400); is(v + ' glass', await ev(`[frosted,Math.round(100*getComputedStyle(document.querySelector('.shell')).backgroundColor.match(/[\\d.]+\\)$/)[0].slice(0,-1))==Math.round(100*(blurs?clears['${v}'][0]:.95))]`), [true, true]); }
await ev(`open=false;draw(1)`); await w(800); is('folded in it is glass too', await ev(`frosted&&document.body.classList.contains('glass')`), true);
await ev(`look.skin='Black';look.left='Battery';look.right='Processor';draw(1);readSides(true)`); await w(900); is('both sides', await text('.pill'), /CPU \d+%/); await shot('sides'); is('black again', await ev('frosted'), false);
await ev(`look.left=look.right='Nothing';draw(1)`); await w(800); is('only Buddy', [await text('.pill'), await ev('isl.offsetWidth')], ['', 52]);
await ev(`look.right='Time';sessions.set('x',{agent:'claude',session:'s',folder:'C:/a/shop',state:'working',at:Date.now(),since:Date.now()});draw(1)`); await w(300); is('working is said in words, without a coloured edge', [await text('.pill'), await ev(`isl.className.includes('edge')`)], /Working.*false/); await shot('working');
await ev(`sessions.clear();open=true;tab='focus';subs.focus='Timer';draw(1)`); await w(600); await click('[data-min="45"]'); is('45 minutes', [await text('#clk'), await text('#till')], /45:00.*Done at \d/); await fits('focus');
await ev(`tab='menu';draw(1)`); await click('[data-do=quit]'); await w(300); is('Quit asks first', await text('.quit'), 'Sure?'); await w(4300); is('and forgets it', await text('.quit'), 'Quit');
process.exit(end());
