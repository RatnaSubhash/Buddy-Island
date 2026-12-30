// The looks of Home and the page that chooses one.
// node tests/looks.mjs <scratch folder>
import { start, w } from './app.mjs';
const { ev, shot, end, is, click, text, fits } = await start(process.argv[2], 'looks', 9386);
const inside4 = () => ev(`(()=>{const g=document.querySelector('.grid').getBoundingClientRect();return [...document.querySelectorAll('.grid>.w')].every(n=>{const r=n.getBoundingClientRect();return (!n.matches('.dl')||edit||Math.abs(r.width-r.height)<2)&&(!n.matches('.dl')||Math.abs(n.offsetWidth-n.offsetHeight)<2)&&r.left>g.left-9&&r.right<g.right+9&&r.top>g.top-9&&r.bottom<g.bottom+9})})()`);
const busy = `song={title:'Blue Hour',artist:'The Example Band',playing:true,at:80,length:200};sessions.set('x',{agent:'claude',session:'s',folder:'C:/a/shop',state:'working',at:Date.now(),since:Date.now()-74000});`;
await ev(`put(kit.tasks,'Send the invoice');clips=['a','b'];0`);
for (const s of ['Small', 'Mini', 'Large']) for (const l of ['Dials', 'Clock', 'All apps']) {
  await ev(`look.size='${s}';song=null;sessions.clear();copy('${l}');edit=false;open=true;tab='home';draw(1)`); await w(500); const name = s + '-' + l.replace(' ', ''); await shot(name); is(`${name} fits`, await inside4(), true); await fits(name);
  await ev(`${busy}draw()`); await w(250); await shot(name + '-busy'); await ev(`edit=true;draw()`); await w(250); await shot(name + '-edit'); is(`${name} fits while arranging`, await inside4(), true); await fits(name + ' arranging'); await ev('edit=false;0');
}
await ev(`look.size='Small';copy('Dials');draw(1)`); const a = await text('[data-w=agents] .v'); await w(2300); is('Claude\'s time runs', [/^1:\d\d$/.test(a), a != await text('[data-w=agents] .v')], [true, true]); await ev(`${busy}draw()`); is('the ring follows the song', await ev(`document.querySelectorAll('[data-w=music] .ring .on').length`), 24);
await click('[data-w=focus] .go2'); await w(200); is('the timer starts in its dial, Home stays', await ev('[run,tab]'), [true, 'home']); await click('[data-w=focus] .go2'); is('and pauses', await ev('run'), false);
await click('[data-w=focus]'); is('a dial opens its page', await ev('tab'), 'focus');
await ev(`tab='home';ws[1][2]='Sea';lay='My layout';draw(1)`); await click('[data-x=looks]'); await w(300); is('your own look comes first', await ev('lookNames()[looking]'), 'My layout'); await click('.look:last-child'); is('looking changes nothing', await ev('lay'), 'My layout'); await fits('choosing'); await shot('choose');
await click('[data-x=uselook].b'); is('Use this does', await ev('[lay,looking,ws[1][1]]'), ['Dials', -1, 'dl']);
await ev(`edit=true;draw()`); await click('[data-add=clock]'); is('a fourth dial', await ev('ws.map(x=>x[1]).join()+lay'), 'dl,dl,dl,dlMy layout'); is('no room for a fifth', await text('.add'), /Remove one to add another/); await click('[data-rm="0"]'); is('removed', await ev('ws.length'), 3); await ev('edit=false;0');
await ev(`song={title:'a',playing:true};kit.auto=true;kit.now=null;kit.when={music:'Music'};copy('Dials');open=false;pending='';left4='';settle();settle();settle()`); is('Home with music on it stays when music plays', await ev('lay'), 'Dials');
await ev(`sessions.clear();song=null;draw(1)`); await w(700); is('folded in it is plain black', await ev(`[getComputedStyle(document.querySelector('.glow')).display,getComputedStyle(document.querySelector('.shell')).backgroundColor]`), ['none', 'rgb(0, 0, 0)']); await shot('pill');
await ev(`look.skin='Glass';draw(1)`); await w(500); is('glass has no line and no gradient', await ev(`[getComputedStyle(document.querySelector('.shell')).boxShadow.includes('inset'),getComputedStyle(document.querySelector('.shell'),'::after').content]`), [false, 'none']);
await ev(`look.skin='Black';win=true;open=false;page='island';draw(1)`); await w(500); await shot('settings');
process.exit(end());
