// Runs the real Codex engine in an empty home with a pretend model, so no account, no internet and no real settings are used.
// The pretend model asks to run one command; Codex then really asks for permission, and Buddy's hook answers it.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import net from 'node:net'; import path from 'node:path';
const S = path.resolve(process.argv[2]), engine = process.argv[3], B = process.env.LOCALAPPDATA + '\\BuddyIsland-build\\release\\', H = S + '\\codex-home', W = S + '\\codex-work';
for (const d of [H, W]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
const stop = setTimeout(() => { console.log('TIME LIMIT'); process.exit(1); }, 110000), w = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const is = (name, y, more = '') => { y ? ok++ : bad++; console.log(y ? 'pass' : 'FAIL', name, y ? '' : more); };
// Buddy's side of the pipe
const heard = []; let choice = 'allow', next = '';
net.createServer(s => { let t = ''; s.on('error', () => { }); s.on('data', d => { t += d; if (!t.includes('\n')) return; const m = JSON.parse(t.split('\n')[0]); t = ''; heard.push(m); if (m.status == 'done') { s.end(next ? JSON.stringify({ next }) + '\n' : ''); next = ''; } else if (m.status) s.end(); else setTimeout(() => s.write(choice + '\n'), 300); }); })
  .listen(`\\\\.\\pipe\\buddy-island-${process.env.USERNAME.replace(/[^\p{L}\p{N}]/gu, '-')}-codex`);
// the pretend model
let turn = 0; const asked = [];
const command = 'Set-Content -Path made.txt -Value hello', server = http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d); q.on('end', () => {
    if (!q.url.includes('/responses')) { r.writeHead(404); return r.end('{}'); }
    const body = JSON.parse(b); asked.push(body); const id = 'r' + (++turn), done = (body.input || []).at(-1)?.type?.endsWith('_output');
    const names = JSON.stringify(body.tools || []); const tool = (body.tools || []).map(t => t.name).find(n => /^(shell_command|exec_command|shell|local_shell)$/.test(n));
    const args = tool == 'exec_command' ? { cmd: command, sandbox_permissions: 'require_escalated', justification: 'Needs to write a file' } : { command: tool == 'shell' ? ['powershell', '-Command', command] : command, sandbox_permissions: 'require_escalated', justification: 'Needs to write a file' };
    if (turn == 1) console.log('tools offered:', (body.tools || []).map(t => t.name || t.type).join(', ')); void names;
    const item = done || !tool ? { type: 'message', role: 'assistant', id: 'm' + turn, content: [{ type: 'output_text', text: 'All done.' }] } : { type: 'function_call', id: 'f' + turn, call_id: 'c' + turn, name: tool, arguments: JSON.stringify(args) };
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const e of [{ type: 'response.created', response: { id } }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id, output: [item], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2, input_tokens_details: null, output_tokens_details: null } } }]) r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    r.end();
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
const env = { ...process.env, CODEX_HOME: H, BUDDY_PIPE: '-codex' }; for (const k of Object.keys(env)) if (/^(OPENAI|CODEX_API|ANTHROPIC)/i.test(k)) delete env[k];
fs.writeFileSync(H + '\\config.toml', `model = "gpt-5.1"\nmodel_provider = "pretend"\napproval_policy = "on-request"\nsandbox_mode = "read-only"\n[model_providers.pretend]\nname = "pretend"\nbase_url = "http://127.0.0.1:${port}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n[analytics]\nenabled = false\n`);
// the same entries Buddy writes when you press Connect
const one = (timeout, more) => ({ hooks: [{ type: 'command', command: `${B}buddy-hook.exe codex`, timeout, ...more }] });
fs.writeFileSync(H + '\\hooks.json', JSON.stringify({ hooks: { PermissionRequest: [one(600, { statusMessage: 'Waiting for your answer in Buddy Island' })], UserPromptSubmit: [one(5)], Stop: [one(5)], Interrupt: [one(3)], SessionEnd: [one(3)] } }));
const cx = spawn(engine, ['app-server'], { env, cwd: W }); let buf = '', n = 0; const wait = {}, seen = [];
cx.stderr.on('data', d => fs.appendFileSync(S + '\\codex-err.txt', d));
cx.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; const m = JSON.parse(l); if (m.id != null && !m.method) wait[m.id]?.(m); else { seen.push(m); if (m.id != null) cx.stdin.write(JSON.stringify({ id: m.id, result: { decision: 'decline' } }) + '\n'); } } });
const ask = (method, params) => new Promise(r => { wait[++n] = r; cx.stdin.write(JSON.stringify({ id: n, method, params }) + '\n'); });
await ask('initialize', { clientInfo: { name: 'buddy-test', title: null, version: '1' }, capabilities: null }); cx.stdin.write('{"method":"initialized"}\n');
const list = await ask('hooks/list', { cwds: [W] }), hooks = list.result?.data?.[0]?.hooks || []; is('Codex reads all five entries', hooks.length == 5, JSON.stringify(list).slice(0, 900)); console.log('without your trust they are:', [...new Set(hooks.map(h => h.trustStatus))].join());
// what the Trust button in Codex's own settings does, here only for the throwaway home
await ask('config/batchWrite', { edits: [{ keyPath: 'hooks.state', value: Object.fromEntries(hooks.map(h => [h.key, { trusted_hash: h.currentHash }])), mergeStrategy: 'upsert' }], reloadUserConfig: true });
const after = (await ask('hooks/list', { cwds: [W] })).result?.data?.[0]?.hooks || []; is('trusted once you say so', after.length == 5 && after.every(h => h.trustStatus == 'trusted'), JSON.stringify(after.map(h => h.trustStatus)));
const t = await ask('thread/start', { cwd: W, approvalPolicy: 'on-request', sandbox: 'read-only' }), threadId = t.result?.thread?.id; if (!threadId) console.log(JSON.stringify(t));
const go = async () => { const at = seen.length; await ask('turn/start', { threadId, input: [{ type: 'text', text: 'make the file', text_elements: [] }] }); for (let i = 0; i < 180 && !seen.slice(at).some(m => m.method == 'turn/completed'); i++) await w(100); return seen.slice(at); };
const made = W + '\\made.txt', own = l => l.some(m => /requestApproval$/.test(m.method));
let l = await go(); const p = heard.find(h => h.hook_event_name == 'PermissionRequest'); console.log('Codex sent:', JSON.stringify({ tool: p?.tool_name, input: p?.tool_input, mode: p?.permission_mode }));
is('Buddy was asked', !!p, JSON.stringify(l.map(m => m.method))); is('Allow runs it, without a second question', fs.existsSync(made) && !own(l), JSON.stringify(l.filter(m => /error|hook/i.test(m.method)).slice(0, 4)).slice(0, 900)); is('working and done arrive', heard.some(h => h.status == 'working') && heard.some(h => h.status == 'done'), JSON.stringify(heard.map(h => h.status)));
fs.rmSync(made, { force: true }); choice = 'deny'; l = await go(); is('Deny stops it, without a second question', !fs.existsSync(made) && !own(l)); is('Codex is told why', JSON.stringify(asked.at(-1).input).includes('denied this in Buddy Island'), JSON.stringify(asked.at(-1).input.at(-1)).slice(0, 400));
choice = 'skip'; l = await go(); is('Decide there makes Codex ask in its own window', own(l), JSON.stringify(l.map(m => m.method)));
choice = 'deny'; next = 'Second task, please'; const before = asked.length; l = await go(); is('the next task goes into the same chat', asked.slice(before).some(a => JSON.stringify(a.input).includes('Second task, please')));
cx.stdin.end(); await w(1200); cx.kill(); console.log(ok, 'passed', bad, 'failed'); clearTimeout(stop); process.exit(bad ? 1 : 0);
