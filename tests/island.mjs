import {spawn,execFileSync} from 'node:child_process';import fs from 'node:fs';
const S=process.argv[2],B=process.env.LOCALAPPDATA+'/BuddyIsland-build/release/',port=9346;
const env={...process.env,BUDDY_PIPE:'-test',BUDDY_DATA:S+'/data-test',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port,WEBVIEW2_USER_DATA_FOLDER:S+'/wv-test'};
fs.rmSync(S+'/data-test',{recursive:true,force:true});fs.rmSync(S+'/wv-test',{recursive:true,force:true});fs.mkdirSync(S+'/work',{recursive:true});const w=ms=>new Promise(r=>setTimeout(r,ms)),t0=Date.now();
const app=spawn(B+'buddy-island.exe',[],{env,stdio:'ignore'});let died=null;app.on('exit',c=>died=c);
const stop=setTimeout(()=>{console.log('TIME LIMIT');app.kill();process.exit(1)},110000);
let pg;for(let i=0;i<60&&!pg;i++){await w(150);try{pg=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type=='page')}catch{}}
if(!pg){console.log('no page; exit',died);app.kill();process.exit(1)}
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const q={},errs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)q[m.id](m.result);if(m.method=='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description);if(m.method=='Log.entryAdded')errs.push(m.params.entry.text)};
const c=(method,params={})=>new Promise(r=>{q[++n]=r;ws.send(JSON.stringify({id:n,method,params}))});
await c('Runtime.enable');await c('Log.enable');
const ev=async x=>{const r=await c('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});return r.exceptionDetails?'ERR '+r.exceptionDetails.exception?.description:r.result.value};
const shot=async f=>fs.writeFileSync(S+'/shots/a_'+f+'.png',Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));
const click=s=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return 'missing';e.click();return 'ok'})()`);
const size=()=>ev(`innerWidth+'x'+innerHeight+' island '+Math.round(document.querySelector('.shell').getBoundingClientRect().width)+'x'+Math.round(document.querySelector('.shell').getBoundingClientRect().height)`);
const hook=(tool_name,tool_input,extra={})=>{const p=spawn(B+'buddy-hook.exe',['claude'],{env});let out='';p.stdout.on('data',d=>out+=d);p.stdin.end(JSON.stringify({hook_event_name:'PermissionRequest',session_id:'t',cwd:'C:\\work\\weather-app',tool_name,tool_input,...extra}));return {p,done:new Promise(r=>p.on('exit',code=>r({out:out.trim(),code})))}};
let ok=0,bad=0;const is=(name,got,want)=>{const g=JSON.stringify(got),y=want instanceof RegExp?want.test(g):g===JSON.stringify(want);y?ok++:bad++;console.log(y?'pass':'FAIL',name,y?'':g)};
await ev(`document.head.insertAdjacentHTML('beforeend','<style>html,html *{pointer-events:none!important}</style>')`);await w(1200);console.log('ready after',Date.now()-t0,'ms; resting',await size());await shot('rest');
is('pill shows time',await ev(`document.querySelector('#pt').textContent`),/\d:\d\d/);
// 1 risky command: pill, deny from pill
let h=hook('Bash',{command:'git push --force origin main'});let t=Date.now();while(!await ev('asks.length'))await w(5);console.log('request on screen after about',Date.now()-t,'ms');
await w(750);await shot('ask');console.log('asking',await size());is('pill has no Allow',await ev(`!!document.querySelector('.pill [data-do=allow]')`),false);
await click('[data-do=deny]');let r=await h.done;is('deny comes back',r.out,/deny/);is('deny exit',r.code,0);
// 2 review and allow
h=hook('Bash',{command:'git push --force origin main'});while(!await ev('asks.length'))await w(5);await click('.pill [data-do=expand]');
await click('[data-do=allow]');is('too-fast click ignored',await ev('asks.length'),1);await w(750);await shot('review');console.log('open',await size());
is('high risk shown',await ev(`document.querySelector('.risk').textContent`),'High risk');await click('[data-do=allow]');r=await h.done;is('allow comes back',JSON.parse(r.out||'{}').hookSpecificOutput?.decision,{behavior:'allow'});
// 3 edit shows both sides, text can't inject
h=hook('Edit',{file_path:'C:\\work\\weather-app\\login.ts',old_string:'<img src=x onerror=window.hacked=1>',new_string:'const ok = true;\n'.repeat(30)});while(!await ev('asks.length'))await w(5);await w(700);await shot('edit');
is('html stays text',await ev(`!!window.hacked||!!document.querySelector('.what img')`),false);is('all text present',await ev(`document.querySelector('.plus').textContent.split('\\n').length`),31);
await click('[data-do=skip]');r=await h.done;is('decide there gives no answer',r,{out:'',code:0});
// 4 answered elsewhere: bridge killed
h=hook('Read',{file_path:'a.txt'});while(!await ev('asks.length'))await w(5);h.p.kill();await w(300);is('request leaves when answered elsewhere',await ev('asks.length'),0);
// 5 three at once keep order and answers separate
const three=['ls','npm test','rm -rf x'].map(x=>hook('Bash',{command:x}));while(await ev('asks.length')<3)await w(20);const order=await ev('asks.map(a=>a.input.command)');await w(500);
const want={};for(const [i,x] of order.entries()){const d=i==1?'deny':'allow';want[x]=d;await w(500);await click(`[data-do=${d}]`)}
const res=await Promise.all(three.map(x=>x.done));is('three separate answers',res.map((x,i)=>JSON.parse(x.out).hookSpecificOutput.decision.behavior),['ls','npm test','rm -rf x'].map(x=>want[x]));
// 6 not for Buddy
r=await hook('AskUserQuestion',{questions:[]}).done;is('questions stay in Claude',r,{out:'',code:0});
await w(300);await shot('answered');
for(const x of ['home','focus']){await click(`#dk [data-tab=${x}]`);await w(750);await shot(x);console.log(x,await size())}
// no two buttons may touch, and none may leave the island, at any size
const crowded=`(()=>{const p=document.querySelector('.pan').getBoundingClientRect(),out=[];for(const q of ['.dock button','.top button,.top b,.dl']){const all=[...document.querySelectorAll(q)].map(n=>[n.dataset.tab||n.dataset.do||n.dataset.x||n.textContent,n.getBoundingClientRect()]).filter(([,r])=>r.width);all.forEach(([a,r],i)=>{if(r.left<p.left||r.right>p.right)out.push(a+' is outside');for(const [b,o] of all.slice(i+1))if(r.right>o.left+.5&&o.right>r.left+.5&&r.bottom>o.top&&o.bottom>r.top)out.push(a+' on '+b)})}return out})()`;
for(const z of ['Mini','Small','Medium','Large'])for(const x of ['home','agents','focus']){await ev(`look.size='${z}';tab='${x}';open=true;draw(1)`);await w(750);is(`${z} ${x}: buttons have room`,await ev(crowded),[]);if(x=='home')await shot('bar_'+z)}
await click('#isl [data-tab=home]');await click('[data-x=looks]');await w(300);is('the pencil shows the looks',await ev('looking>=0'),true);await click('[data-do=edit]');is('and from there arranging',await ev('edit'),true);await ev(`edit=false;look.size='Small';tab='focus';draw(1)`);await w(700);
await click('[data-do=run]');await w(2200);is('timer runs',await ev(`document.querySelector('#clk').textContent`),/24:5[789]/);await click('[data-do=run]');
await click('[data-do=settings]');await w(900);await shot('settings');console.log('settings',await size());await click('[data-do=settings]');await w(900);console.log('back to rest',await size());

const until=async(x,ms=5000)=>{const t=Date.now();while(!await ev(x)){if(Date.now()-t>ms)return false;await w(20)}return true};
const decide=async d=>{await ev(`act.expand();draw();shownAt=0;decide('${d}');draw()`)};
// answered in VS Code: Claude's log says the action started
const log=S+'/work/log.jsonl',use=(id,input)=>JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',id,name:'Bash',input}]}})+'\n';
fs.writeFileSync(log,use('t1',{command:'npm test'}));h=hook('Bash',{command:'npm test'},{transcript_path:log});await until('asks.length');await w(700);is('stays while unanswered',await ev('asks.length'),1);
fs.appendFileSync(log,JSON.stringify({type:'call-started',toolUseId:'t1',name:'Bash',input:{command:'npm test'}})+'\n');is('leaves when allowed in VS Code',await until('!asks.length',1500),true);is('and gives no answer',(await h.done).out,'');
fs.writeFileSync(log,use('t2',{command:'npm test'}));h=hook('Bash',{command:'npm test'},{transcript_path:log});await until('asks.length');fs.appendFileSync(log,JSON.stringify({type:'user',message:{content:[{type:'tool_result',tool_use_id:'t2',is_error:true}]}})+'\n');is('leaves when denied in VS Code',await until('!asks.length',1500),true);
// undo
const file=(S+'/work/a.txt').replaceAll('/','\\'),made=(S+'/work/new.txt').replaceAll('/','\\');fs.writeFileSync(file,'old text');fs.rmSync(made,{force:true});
h=hook('Edit',{file_path:file,old_string:'old',new_string:'new'});await until('asks.length');await decide('allow');await h.done;fs.writeFileSync(file,'new text');await w(200);
h=hook('Write',{file_path:made,content:'hi'});await until('asks.length');await decide('allow');await h.done;fs.writeFileSync(made,'hi');await w(700);await shot('undo');
await click('[data-undo]');await w(400);is('undo removes a new file',fs.existsSync(made),false);await click('[data-undo]');await w(400);is('undo brings the old text back',fs.readFileSync(file,'utf8'),'old text');
// rules
const allowed=async(cmd,folder)=>{const h=hook('Bash',{command:cmd},folder?{cwd:folder}:{});if(await until('asks.length',900)){await decide('deny');return (await h.done,'asked')}return /allow/.test((await h.done).out)?'by rule':'nothing'};
for(let i=0;i<3;i++){h=hook('Bash',{command:'npm run lint'});await until('asks.length');await decide('allow');await h.done}
await w(700);is('offers a rule after 3',await ev('!!offer'),true);await shot('offer');is('no rule before the user says so',await allowed('npm run lint'),'asked');
await ev(`offer={agent:'claude',tool:'Bash',input:{command:'npm run lint'},folder:'C:\\\\work\\\\weather-app'};act.always();draw()`);await w(400);
is('exact command goes by rule',await allowed('npm run lint'),'by rule');is('longer command still asks',await allowed('npm run lint && npm test'),'asked');is('other folder still asks',await allowed('npm run lint','C:\\other'),'asked');
is('high risk can never be a rule',await ev(`invoke('add_rule',{ask:{agent:'claude',tool:'Bash',input:{command:'rm -rf x'},folder:'C:\\\\work'}}).then(()=>'added',e=>'refused')`),'refused');
await ev(`page='rules';act.settings();load()`);await w(900);await shot('rules');await click('[data-unrule]');await w(300);is('removing it asks again',await allowed('npm run lint'),'asked');
// today, card
await ev(`win=false;open=true;tab='today';draw(1)`);await w(800);await shot('today');console.log('card button',await click('[data-do=card]'),await ev('open+tab'));{const z=Date.now();await until("note",4000);console.log('picture saved in',Date.now()-z,'ms',await ev('note'))}const pics=fs.readdirSync(S+'/data-test').filter(f=>f.endsWith('.png'));is('day picture saved',pics.length,1);if(pics[0])fs.copyFileSync(S+'/data-test/'+pics[0],S+'/shots/a_card.png');
is('no quiz left',await ev(`!!document.querySelector('[data-tab=study]')||'quiz' in act`),false);
await ev(`open=false;win=false;draw(1)`);await w(1500);
// memory and processor at rest
const ps=`$all=Get-CimInstance Win32_Process;$ids=@(${app.pid});do{$n=$ids.Count;$ids+=@($all|?{$ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId}|%{$_.ProcessId})}while($ids.Count -gt $n);function cpu{($ids|%{(Get-Process -Id $_ -EA 0).CPU}|measure -Sum).Sum};$a=cpu;Start-Sleep 5;$b=cpu;$m=(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process|?{$ids -contains $_.IDProcess}|measure WorkingSetPrivate -Sum).Sum/1MB;"processes $($ids.Count), private memory $([math]::Round($m)) MB, processor $([math]::Round(($b-$a)/5*100,2))% of one core"`;
is('really resting',await ev('open||win||run'),false);console.log('AT REST:',execFileSync('powershell',['-NoProfile','-Command',ps]).toString().trim());
// 7 island closed: Claude is never blocked
ws.close();app.kill();await w(500);t=Date.now();r=await hook('Bash',{command:'ls'}).done;is('island closed: no answer, no wait',[r.out,r.code,Date.now()-t<1500],['',0,true]);
console.log('page errors',JSON.stringify(errs));console.log(ok,'passed',bad,'failed');clearTimeout(stop);process.exit(bad?1:0);
