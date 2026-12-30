// The open island keeps one size on every page, and the Ask box and its buttons never move.
// node tests/steady.mjs <scratch folder>
import fs from 'node:fs'; import { start, w } from './app.mjs';
const { D, ev, until, shot, is, click, text, type, go, fits, end } = await start(process.argv[2], 'steady', 9377);
const pages = { home: [''], agents: [''], ask: [''], phone: [''], menu: [''], music: [''], today: ['Day', 'Week', 'Tasks', 'Wrap up', 'Calendar'], shelf: ['Notes', 'Clipboard', 'Snippets', 'Find', 'Files'], tools: ['Calculate', 'PC health', 'Clocks', 'Windows', 'Screen'], dev: ['Git', 'Run', 'Servers', 'Versions'], focus: ['Timer', 'Modes', 'Breaks', 'Guard'] };
const box = () => ev(`(()=>{const r=isl.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)].join('x')})()`), dock = () => ev(`(()=>{const r=document.querySelector('#dk').getBoundingClientRect();return Math.round(r.top)+'-'+Math.round(r.bottom)})()`);
for (const size of ['Mini', 'Small', 'Medium', 'Large']) {
  await ev(`look.size='${size}';open=true;tab='home';draw(1)`); await w(750); const want = await box(), bar = await dock(), odd = [], long = [];
  for (const [tab, subs] of Object.entries(pages)) for (const sub of subs) {
    await go(tab, sub, size == 'Small' ? 620 : 60); const now = [await ev(`Math.round(box.offsetHeight*Z[look.size][1])+''`), await dock()].join(); if (now != [want.split('x')[1], bar].join() || (size == 'Small' && await box() != want)) odd.push(tab + ' ' + sub + ' ' + now);
    if (await ev(`(()=>{const b=document.querySelector('.page');return b.scrollHeight>b.clientHeight+2})()`)) long.push(tab + ' ' + sub); if (size == 'Small') await shot((tab + '-' + sub).replace(/\W+$/, '').replace(' ', '-'));
  }
  is(`${size}: ${want} on every page, the bar never moves`, odd, []); console.log('  scrolls inside:', long.join(', ') || 'none');
}
/* the voice button */
await ev(`look.size='Small';canTalk=true;said=null;typed='';note=''`); await go('ask');
const at = () => ev(`['[data-talk]','[data-x=send]'].map(s=>{const r=document.querySelector(s)?.getBoundingClientRect();return r?[Math.round(r.right),Math.round(r.bottom)].join():'gone'}).join(' ')`), first = await at(), moved = [];
const see = async (name, pic = 1) => { await w(120); const now = await at(); if (now != first) moved.push(name + ' ' + now); if (pic) { await w(600); await shot('ask-' + name.replaceAll(' ', '-')); } };
await ev(`talking='on';draw()`); await see('listening'); await ev(`talking='words';draw()`); await see('working out words'); await ev(`talking='';said={kind:'said',text:'Why is the sky blue?',thinking:true};busy='ask';draw()`); await see('thinking');
await ev(`busy='';said={kind:'said',text:'Why is the sky blue?',ai:true,by:'chatgpt',answer:'Air scatters blue light more than red. '.repeat(22),links:[{title:'Example',url:'https://example.org'}]};draw()`); await see('long answer');
await ev(`said={kind:'said',text:'A',ai:true,by:'pc',answer:'Yes.',links:[]};draw()`); await see('short answer', 0); await ev(`note='I didn\\u2019t hear any words.';draw()`); await see('note', 0); await ev(`note='';said={kind:'said',text:'x',done:'Task added.'};draw()`); await see('done', 0);
await ev(`said={kind:'quick',text:'hello',name:'translate',choose:true};draw()`); await see('language', 0); await type('say', 'one\ntwo\nthree\nfour', false); await see('four lines typed'); is('voice and send stay in one place', moved, []);
/* a request still shows its buttons without scrolling, however long it is */
await ev(`said=null;typed='';asks=[{id:'q1',agent:'claude',tool:'Bash',folder:'C:/work/shop',input:{command:'echo a very long line of text\\n'.repeat(60)},risk:{level:'high',reason:'This replaces history on the server. Work that others pushed could be lost.'},at:'1'}]`); for (const s of ['Mini', 'Small', 'Large']) { await ev(`look.size='${s}'`); await go('agents'); is(s + ': Allow and Deny are in view', await ev(`(()=>{const b=document.querySelector('.page').getBoundingClientRect();return ['allow','deny'].map(k=>{const r=document.querySelector('.body [data-do='+k+']').getBoundingClientRect();return r.top>=b.top&&r.bottom<=b.bottom+1})})()`), [true, true]); if (s == 'Small') await shot('request'); } await ev(`asks=[];look.size='Small';draw()`);
/* calls, texts, WhatsApp and Instagram */
await ev(`phoneHas={calls:true,texts:true,whatsapp:true,instagram:false};kit.via={}`); await go('phone'); const opened = () => fs.existsSync(D + '/opened.txt') ? fs.readFileSync(D + '/opened.txt', 'utf8') : '';
await click('[data-i=calls]'); await until(`opening==''`); await w(200); is('Calls opens the calls page', opened(), 'ms-phone:calling'); await click('[data-i=texts]'); await w(400); is('Messages opens the texts', opened(), 'ms-phone:messages'); fs.rmSync(D + '/opened.txt');
await click('[data-x=openapp][data-i=whatsapp]'); await w(500); await shot('choose'); is('WhatsApp asks first', [await text('.choose h2'), opened()], ['Open WhatsApp in', '']); await fits('choose');
await click('[data-i="whatsapp app"]'); await w(400); is('then opens the app', opened(), /WhatsAppDesktop/); fs.rmSync(D + '/opened.txt'); await click('[data-x=openapp][data-i=whatsapp]'); await w(400); is('and remembers', [/WhatsAppDesktop/.test(opened()), await ev(`JSON.parse(localStorage.buddy).kit.via.whatsapp`)], [true, 'app']);
await click('[data-x=openapp][data-i=instagram]'); await w(200); await click('[data-i="instagram app"]'); await w(400); is('an app that is missing can be fetched', await text('.body'), /Instagram is not on this PC yet[^]*Get it, free/); await shot('missing'); await fits('missing');
await click('[data-x=choosing]'); await w(300); await shot('change'); await fits('change'); await click('[data-i="whatsapp ask"]'); await click('[data-x=choosing]'); await click('[data-x=openapp][data-i=whatsapp]'); await w(300); is('asks again when you want that', await text('.choose h2'), 'Open WhatsApp in');
process.exit(end());
