// Tasks that start by themselves when the agent finishes the one before.
let queueTo = '';
const live = () => [...sessions.values()].filter(s => ag == 'all' || s.agent == ag).sort((a, b) => b.at - a.at);
const target = () => live().find(s => s.session == queueTo) || live()[0];
const tellQueue = () => invoke('set_queue', { tasks: kit.hold ? [] : kit.queue.map(t => [t.id, t.session, t.text]) });
const waiting = s => kit.hold ? 0 : kit.queue.filter(t => t.session == s.session).length;
function queueView() {
  const l = live(), to = target(), name = to ? agent(to) : ''; if (!to && !kit.queue.length) return '';
  return (to ? field('qadd', `Next task ${project(to) ? 'in ' + project(to) : 'for ' + name}`) : '')
    + (l.length > 1 ? `<div class="acts">${l.slice(0, 4).map(s => `<button class="b tiny ${s == to ? 'main' : ''}" data-x="qto" data-i="${safe(s.session)}">${safe(project(s) || 'Chat')}, ${took(s)}</button>`).join('')}</div>` : '')
    + (kit.queue.length ? list(kit.queue.map((t, i) => { const s = l.find(s => s.session == t.session); return item(`<span class="task">${safe(t.text)}</span>`, (s || !to ? '' : small('Move here', 'qmove', i)) + cross('qdrop', i), s ? (l.length > 1 ? safe(project(s)) : '') : 'chat closed'); }), '')
      + `<div class="row"><span class="g sub">${kit.hold ? 'Paused. Nothing starts by itself.' : to && to.state != 'working' ? `Starts after ${name} finishes your next message.` : !to ? '' : `Starts when ${name} is done. ${to.agent == 'anti' ? 'Buddy can\u2019t see if it asked you something.' : 'Waits if it asks you.'}`}</span><button class="b tiny" data-x="qhold">${kit.hold ? 'Resume' : 'Pause'}</button></div>` : '');
}
Object.assign(more, {
  qto: s => { queueTo = s; }, qdrop: i => { kit.queue.splice(i, 1); tellQueue(); }, qhold: () => { kit.hold = !kit.hold; tellQueue(); },
  qmove: i => { const s = target(); Object.assign(kit.queue[i], { session: s.session, folder: s.folder }); tellQueue(); },
});
enter.qadd = t => { const s = target(); if (!s) return; kit.queue.push({ id: Date.now(), session: s.session, folder: s.folder, text: t.slice(0, 4000) }); tellQueue(); };
tellQueue();
