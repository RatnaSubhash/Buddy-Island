// What each agent session is doing: working, question, done, error or stopped.
const sessions = new Map(), says = { question: 'Question', error: 'Error', working: 'Working', done: 'Done', stopped: 'Stopped' };
const why = { rate_limit: 'reached its limit', authentication_failed: 'needs you to sign in', billing_error: 'has a billing problem', limit: 'stopped at its limit', server_error: 'lost its server for now' };
/* the one that matters most; a session with no news for 2 hours was probably closed */
function doing() {
  for (const [k, s] of sessions) if (Date.now() - s.at > 72e5) sessions.delete(k);
  const all = [...sessions.values()].sort((a, b) => b.at - a.at);
  for (const state of ['question', 'error', 'working', 'done']) { const s = all.find(s => s.state == state && !s.seen); if (s) return s; }
}
const feels = () => ({ working: 'work', question: 'ask', error: 'ask' })[doing()?.state] || 'rest';
const took = s => { const m = Math.round((Date.now() - s.since) / 6e4); return m < 1 ? 'under a minute' : m + ' min'; };
const sessionList = () => list([...sessions.values()].filter(s => ag == 'all' || s.agent == ag).sort((a, b) => b.at - a.at).slice(0, 4).map(s => item(`<strong>${safe(project(s) || agent(s))}</strong>`, '', `<i class="st ${s.state}"></i>${says[s.state]}${s.state == 'working' ? ', ' + took(s) : s.ran ? ', took ' + s.ran : ''}`)), '');
listen('status', e => {
  const p = e.payload; hear(p.agent); const id = p.agent + p.session, old = sessions.get(id);
  if (p.status == 'closed') { sessions.delete(id); return draw(); }
  if (!says[p.status]) return;
  const s = { agent: p.agent, session: p.session, folder: p.folder, state: p.status, at: Date.now(), since: old && old.state != 'done' && old.state != 'error' && old.state != 'stopped' ? old.since : Date.now() };
  if (old && ['done', 'error', 'stopped'].includes(s.state)) s.ran = took(old);
  if (open && tab == 'agents' && s.state == 'done') s.seen = true;
  sessions.set(id, s);
  meanwhile(s.state);
  if (p.started) { kit.queue = kit.queue.filter(t => t.id != p.started); s.since = Date.now(); return shout('Next task started', { mood: 'work', act: 'agents' }); }
  const name = agent(s), where = project(s) ? ' in ' + project(s) : '';
  if (s.state == 'done') { happyUntil = Date.now() + 4000; setTimeout(draw, 4100); tone([[659, 0], [523, .14]]); shout(p.held ? `${name} asked you something` : `${name} is done${where}`, { mood: 'done', act: 'agents' }); }
  else if (s.state == 'question') { tone(); shout(`${name} has a question`, { act: 'agents' }); }
  else if (s.state == 'error') { tone([[392, 0], [311, .16]]); shout(`${name} ${why[p.error] || 'hit an error'}`, { act: 'agents' }); }
  else draw();
});
act.agents = () => { flash = null; act.expand(); tab = 'agents'; };
/* once you have looked at the list, "Done" and "Error" have done their job */
setInterval(() => { if (open && tab == 'agents') for (const s of sessions.values()) if (s.state == 'done' || s.state == 'error') s.seen = true; }, 1000);
