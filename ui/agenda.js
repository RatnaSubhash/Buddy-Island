// The agenda: what is coming, the month, repeats, and a word before each event. Kept on this PC.
let gcal = [], month = new Date(), chosen = key(new Date()), agenda = 'Coming up';
const at12 = d => new Date(d + 'T12:00'), hourOf = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'All day';
const dayName = d => { const n = Math.round((at12(d) - at12(key(new Date()))) / 864e5); return n == 0 ? 'Today' : n == 1 ? 'Tomorrow' : at12(d).toLocaleDateString([], n > 0 && n < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }); };
const every = { day: 'every day', weekday: 'on weekdays', week: 'every week', month: 'every month' };
const onThe = d => [...kit.events, ...gcal].filter(e => onDay(e, d)).sort((a, b) => a.t.localeCompare(b.t));
const begins = (e, d) => +new Date(d + 'T' + (e.t || '00:00'));
/* A repeating event is told once a day; Google's own are remembered by their number. */
const toldOf = (e, d) => e.g ? kit.seenG.includes(e.id + d) : e.rep ? e.told == d : !!e.told;
const tellDone = (e, d) => { if (e.g) kit.seenG = [...kit.seenG, e.id + d].slice(-200); else e.told = e.rep ? d : true; e.again = 0; };
function comingUp(days = 21, most = 25) {
  const out = [], n = Date.now(), had = new Set(); // a repeating event is listed once, on its next day
  for (let i = 0; i < days && out.length < most; i++) { const d = iso(plus(new Date(), i)); for (const e of onThe(d)) if ((!e.t || begins(e, d) > n - 18e5) && !had.has(e)) { out.push([e, d]); if (e.rep) had.add(e); } }
  return out.slice(0, most);
}
const eventRow = ([e, d], withDay) => item(`<strong>${safe(e.text)}</strong>`, e.g ? (e.link ? small('Join', 'join', safe(e.id)) : '<i class="dot" style="--k:#7ea6e0" title="From Google Calendar"></i>') : cross('dropevent', kit.events.indexOf(e)), [withDay && dayName(d), hourOf(e.t), every[e.rep]].filter(Boolean).join(', '));
today2.Calendar = () => {
  const y = month.getFullYear(), m = month.getMonth(), lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), now = key(new Date());
  const views = `<div class="pick">${['Coming up', 'Month'].map(v => `<button data-x="agenda" data-i="${v}" aria-pressed="${agenda == v}">${v}</button>`).join('')}</div>`;
  if (agenda == 'Coming up') { const rows = comingUp().map(x => eventRow(x, true)); return `<div class="row">${field('addevent', 'Tomorrow 3 pm Call Sam')}${views}</div>${list(rows, 'Nothing planned. You can also type: every monday 9:00 Stand-up.')}${typeof googleOn != 'undefined' && !googleOn ? `<div class="acts">${small('Add Google Calendar', 'gopen', 0)}</div>` : ''}`; }
  const cells = Array.from({ length: n }, (_, i) => { const d = key(new Date(y, m, i + 1)); return `<button data-x="day" data-i="${d}" aria-pressed="${d == chosen}" class="${d == now ? 'now' : ''} ${onThe(d).length ? 'has' : ''}">${i + 1}</button>`; }).join(''), day = onThe(chosen);
  return `<div class="split month"><div><div class="cal">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<span>${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${cells}</div></div><div><div class="row"><b class="g">${month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><button class="ico xs" data-x="month" data-i="-1" aria-label="Previous month">${ico('M15 5l-7 7 7 7', 14)}</button><button class="ico xs" data-x="month" data-i="1" aria-label="Next month">${ico('M9 5l7 7-7 7', 14)}</button></div>${views}${field('addevent', `Add on ${at12(chosen).toLocaleDateString([], { day: 'numeric', month: 'short' })}, 3:30 pm Call`)}${day.length ? list(day.map(e => eventRow([e, chosen])), '') : '<p class="sub">Nothing on this day.</p>'}</div></div>`;
};
Object.assign(more, { agenda: v => { agenda = v; }, day: d => { chosen = d; }, month: i => { month = new Date(month.getFullYear(), month.getMonth() + +i, 1); }, dropevent: i => kit.events.splice(i, 1), join: id => { const e = gcal.find(e => e.id == id); if (e?.link) go('open_link', { url: e.link }); } });
enter.addevent = t => { const { said: _, ...e } = parseEvent(t, agenda == 'Month' ? chosen : key(new Date())); kit.events.push({ ...e, c: Date.now() }); chosen = e.d; month = at12(e.d); };

function soon() {
  // In a meeting the next one still matters, so it shows without a sound.
  if (flash || asks.length || (calm() && kit.mode != 'Meeting')) return;
  const n = Date.now(), early = (parseInt(look.lead) || 0) * 6e4;
  for (const d of [key(new Date()), iso(plus(new Date(), 1))]) for (const e of onThe(d)) {
    if (toldOf(e, d)) continue; const s = begins(e, d);
    if (!e.t) { if (d == key(new Date()) && new Date().getHours() >= 8 && !(e.c && key(new Date(e.c)) == d)) { tellDone(e, d); return shout('Today: ' + e.text, { act: 'agenda' }); } continue; }
    if (e.c > s) continue; const due = e.again || s - early, late = Math.max(s, e.again || 0) + 18e5;
    if (n > due && n < late) return shout(`${hourOf(e.t)} ${e.text}`, { kind: 'event', event: e, day: d, mood: 'ask', silent: calm(), act: 'agenda' });
    if (n >= late && n < s + 432e5) { tellDone(e, d); return shout(`Earlier, ${hourOf(e.t)}: ${e.text}`, { act: 'agenda', wide: true, silent: calm() }); }
  }
}
act.agenda = () => { flash = null; open = true; tab = 'today'; subs.today = 'Calendar'; agenda = 'Coming up'; };
const didIt = act.did, snoozeIt = act.snooze;
act.did = () => { if (flash?.event) { tellDone(flash.event, flash.day); flash = null; } else didIt(); };
act.snooze = () => { if (flash?.event) { flash.event.again = Date.now() + 6e5; flash = null; } else snoozeIt(); };
setInterval(soon, 1500);

Object.assign(N, { next: 'Next event' }); opens.next = 'today';
inside.next = z => { const x = comingUp(8, 1)[0]; return !x ? (z == 'sm' ? num('0', 'events') : two('Nothing planned', 'Next event')) : z == 'sm' ? two(safe(x[0].text), x[1] == key(new Date()) ? hourOf(x[0].t) : dayName(x[1])) : two(safe(x[0].text), `${dayName(x[1])}, ${hourOf(x[0].t).toLowerCase()}`); };
