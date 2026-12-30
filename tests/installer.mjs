// Installs, updates and removes a test copy of Buddy, under its own name and with a pretend home folder.
// node installer/build.mjs --test   then   node tests/installer.mjs <scratch folder>
import { execFileSync, spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const version = fs.readFileSync(import.meta.dirname + '/../Cargo.toml', 'utf8').match(/^version = "(.+)"/m)[1];
const S = path.resolve(process.argv[2]), L = process.env.LOCALAPPDATA, dir = L + '\\BuddyIslandTest', w = ms => new Promise(r => setTimeout(r, ms));
const setup = path.resolve(import.meta.dirname, '../dist', fs.readdirSync(import.meta.dirname + '/../dist').find(f => f.endsWith(version + '-setup-test.exe')));
if (fs.existsSync(dir)) throw Error(dir + ' is left from an earlier run. Look at it and remove it first.');
fs.rmSync(S, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); for (const d of ['home/.claude', 'home/.codex', 'data']) fs.mkdirSync(`${S}/${d}`, { recursive: true });
const port = 9394, env = { ...process.env, BUDDY_PIPE: '-installer', BUDDY_DATA: S + '\\data', BUDDY_HOME: S + '\\home', BUDDY_MIC: S + '/none', WEBVIEW2_USER_DATA_FOLDER: S + '\\pages', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` };
let ok = 0, bad = 0; const is = (what, got, want) => { const y = JSON.stringify(got) === JSON.stringify(want); y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', what, y ? '' : JSON.stringify(got)); };
const reg = (key, name) => { const r = spawnSync('reg', ['query', 'HKCU\\' + key, ...(name ? ['/v', name] : [])], { encoding: 'utf8' }); return r.status ? null : r.stdout.trim().split(/\s{4,}/).at(-1); };
const KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\BuddyIslandTest', link = process.env.APPDATA + '\\Microsoft\\Windows\\Start Menu\\Programs\\Buddy Island Test.lnk';
const install = () => spawnSync(setup, ['/S'], { env }).status, real = () => { try { return fs.statSync(L + '\\BuddyIsland\\buddy-island.exe').mtimeMs; } catch { return 0; } };
const files = () => fs.readdirSync(dir).sort(), all = ['FONT-LICENSE.txt', 'LICENSE.txt', 'buddy-hook.exe', 'buddy-island.exe', 'uninstall.exe'];
const before = [real(), reg('Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'Buddy Island'), reg('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\BuddyIsland')];
async function page(ms = 20000) {
  for (const t = Date.now(); Date.now() - t < ms; await w(200)) try {
    const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type == 'page'); if (!p) continue;
    const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, e) => { ws.onopen = r; ws.onerror = e; });
    const ev = x => new Promise(r => { ws.onmessage = e => r(JSON.parse(e.data).result?.result?.value); ws.onclose = () => r(undefined); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } })); });
    if (await ev(`document.readyState=='complete'&&typeof P=='object'&&!!P.widgets`)) return ev; ws.close();
  } catch { }
}
const stop = setTimeout(() => { console.log('TIME LIMIT'); process.exit(1); }, 110000);

is('refuses to run outside this test', spawnSync(setup, ['/S'], { env: { ...env, BUDDY_HOME: '' } }).status, 3); is('and leaves nothing', fs.existsSync(dir), false);
/* the first time */
is('installs', install(), 0); is('the files', files(), all); is('in the Start menu', fs.existsSync(link), true); is('in Installed apps', [reg(KEY, 'DisplayVersion'), reg(KEY, 'UninstallString')], [version, `"${dir}\\uninstall.exe"`]);
await w(1500); is('a silent first setup opens nothing', await page(1), undefined);
/* use it a little */
fs.writeFileSync(S + '/home/.claude/settings.json', JSON.stringify({ model: 'mine', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'other.exe' }] }] } }));
const app = spawn(dir + '\\buddy-island.exe', [], { env, stdio: 'ignore' }); let ev = await page(); is('opens', !!ev, true);
is('says which version', await ev(`P.about().includes('Buddy Island ${version.replace(/\.0$/, '')}')`), true);
for (const a of ['claude', 'codex']) await ev(`invoke('connect_agent',{name:'${a}',on:true})`); await ev(`invoke('starts',{set:true}).then(()=>1,()=>0)`);
const claude = () => fs.readFileSync(S + '/home/.claude/settings.json', 'utf8'), codex = () => fs.readFileSync(S + '/home/.codex/hooks.json', 'utf8');
is('agents use the installed copy', [JSON.parse(claude()).hooks.PermissionRequest[0].hooks[0].command, codex().includes('BuddyIslandTest\\\\buddy-hook.exe codex')], [dir + '\\buddy-hook.exe', true]);
is('starts with Windows', reg('Software\\BuddyIslandTest', 'Buddy Island'), `"${dir}\\buddy-island.exe"`);
await ev(`put(kit.notes,'keep me');draw(1);localStorage.setItem('zz','kept')`); await w(1200);
/* an update while a request is waiting */
const hook = spawn(dir + '\\buddy-hook.exe', ['claude'], { env, stdio: ['pipe', 'ignore', 'ignore'] }), gone = new Promise(r => hook.on('exit', r)), closed = new Promise(r => app.on('exit', r));
hook.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: 's', cwd: 'C:\\x', tool_name: 'Bash', tool_input: { command: 'git push' } })); await w(1200); is('a request is waiting', await ev('asks.length'), 1);
const old = fs.statSync(dir + '\\buddy-island.exe').ino; is('updates', install(), 0); is('Buddy closed by itself, without being forced', await closed, 0); await gone;
is('the same files, new ones', [files(), fs.statSync(dir + '\\buddy-island.exe').ino != old], [all, true]); await w(1000);
ev = await page(); is('and is open again', !!ev, true); is('notes are still there', await ev(`[JSON.stringify(kit.notes).includes('keep me'),localStorage.getItem('zz')]`), [true, 'kept']); is('agents are still connected', await ev(`invoke('agents').then(a=>[a.claude.connected,a.codex.connected])`), [true, true]);
/* a file that can't be replaced */
const hold = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${dir}\\buddy-hook.exe','Open','Read','Read');'held';[void][Console]::In.ReadLine();$f.Close()`], { stdio: ['pipe', 'pipe', 'ignore'] }); await new Promise(r => hold.stdout.once('data', r));
is('says so when a file is locked', install(), 1); hold.stdin.end('\n'); await w(500); is('the old Buddy is whole', files(), all); ev = await page(); is('and open', !!ev, true); is('and works', await ev(`invoke('agents').then(a=>a.claude.connected)`), true);
/* away again */
fs.writeFileSync(dir + '\\mine.txt', 'not Buddy\'s'); spawnSync(dir + '\\uninstall.exe', ['/S'], { env }); for (let i = 0; i < 100 && (reg(KEY) !== null || fs.existsSync(dir + '\\uninstall.exe')); i++) await w(200); await w(500);
is('only a file that isn\'t Buddy\'s stays', files(), ['mine.txt']); is('out of the Start menu and Installed apps', [fs.existsSync(link), reg(KEY)], [false, null]);
is('out of the agents, theirs stays', [JSON.parse(claude()), codex().includes('buddy')], [{ model: 'mine', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'other.exe' }] }] } }, false]); is('no longer starts with Windows', reg('Software\\BuddyIslandTest', 'Buddy Island'), null);
is('notes are kept for later', fs.existsSync(S + '\\pages'), true); is('nothing is left running', await page(1500), undefined);
is('the real Buddy was not touched', [real(), reg('Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'Buddy Island'), reg('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\BuddyIsland')], before);
fs.rmSync(dir + '\\mine.txt'); fs.rmdirSync(dir); spawnSync('reg', ['delete', 'HKCU\\Software\\BuddyIslandTest', '/f']);
clearTimeout(stop); console.log(ok, 'passed', bad, 'failed'); process.exit(bad ? 1 : 0);
