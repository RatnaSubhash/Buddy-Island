// Calculator with money, PC health, network, alerts, city clocks, and moving windows.

/* ---- calculator: one list of rates a day, so the rate service never sees what you work out ---- */
Object.assign(kit, { rates: kit.rates || null, sums: kit.sums || [], seenG: kit.seenG || [] });
let rating = false, rateBad = '', rateWait;
const figure = v => Number(v.toPrecision(12)).toLocaleString(undefined, { maximumFractionDigits: 8 });
const rated = ([n, a, b]) => { const r = kit.rates?.rates; return r && r[a] && r[b] ? n / r[a] * r[b] : null; };
const freshRates = () => kit.rates && Date.now() - kit.rates.got < 432e5;
const answer = () => {
  const w = work(sumText); if (!w) return ''; if (!w.money) return `${figure(w.value)} ${w.unit || ''}`;
  const v = rated(w.money);
  if (v != null) { rate = `${v.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${w.money[2]}`; return `${rate}<small> rate of ${safe(kit.rates.date)}${rateBad ? ', no internet for a newer one' : ''}</small>`; }
  return rate = rating ? 'Looking it up' : kit.rates ? 'No rate for that' : rateBad || 'Looking it up';
};
const showSum = () => { const r = $('#res'); if (r) r.innerHTML = answer(); };
async function getRates() {
  if (rating || freshRates()) return showSum(); rating = true; showSum();
  try { const r = await (await fetch('https://api.frankfurter.dev/v1/latest?base=EUR')).json(); kit.rates = { date: r.date, got: Date.now(), rates: { ...r.rates, EUR: 1 } }; rateBad = ''; } catch { rateBad = 'Needs the internet once'; }
  rating = false; showSum(); save();
}
more.rate = getRates;
document.addEventListener('input', e => { if (e.target.id != 'sum') return; clearTimeout(rateWait); if (work(sumText)?.money && !freshRates()) rateWait = setTimeout(getRates, 500); });
enter.sum = t => { const w = work(t); if (!w) return; if (w.money && rated(w.money) == null) return getRates(); const a = w.money ? rated(w.money).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' ' + w.money[2] : `${figure(w.value)} ${w.unit || ''}`.trim(); kit.sums = [[t, a], ...kit.sums.filter(s => s[0] != t)].slice(0, 5); };
tools.Calculate = () => field('sum', '500 + 18%, 5 km in miles, $20 in rupees', sumText) + `<div class="row sum"><div class="ttl huge g" id="res">${answer()}</div>${small('Copy', 'copysum', 0)}${buddy('rest', 78)}</div>` + (kit.sums.length ? `<div class="list short">${kit.sums.map((s, i) => item(`<button class="clip" data-x="oldsum" data-i="${i}" title="Use again">${safe(s[0])}</button>`, `<b class="when">${safe(s[1])}</b>`)).join('')}</div>` : '<p class="sub">Also 20% off 80, sqrt(144), 5 lakh in dollars. Press Enter to keep a sum.</p>') + (note ? `<p class="sub">${safe(note)}</p>` : '');
more.copysum = () => { const w = work(sumText), v = !w ? null : w.money ? rated(w.money) : w.value; if (v == null) { note = 'Type a sum first.'; return; } say(invoke('copy', { text: String(w.money ? +v.toFixed(2) : +v.toPrecision(12)) })); };
more.oldsum = i => { sumText = kit.sums[i][0]; };

/* ---- PC health ---- */
let net = null, top3 = null, topAt = 0, netWas = null, netBad = 0, hot = 0;
const span = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m + ' min';
const meter = (n, v, extra = '') => `<div><div class="row"><span class="g">${n}</span><span>${extra}</span><b class="when">${v == null ? '' : v + '%'}</b></div><div class="bar"><i class="${v >= 90 && !n.startsWith('Battery') ? 'full' : ''}" style="width:${v || 0}%"></i></div></div>`;
const netLine = () => !net ? 'Checking the connection' : net.state == 'no' ? 'No connection' : `${net.wifi ? 'Wi-Fi ' : 'Cable '}<b>${safe(net.name)}</b>${net.bars == null ? '' : ', ' + ['very weak', 'weak', 'weak', 'fair', 'good', 'strong'][net.bars] + ' signal'}, ${net.state == 'yes' ? 'internet works' : 'but no internet'}`;
tools['PC health'] = () => `<div class="two">${meter('Processor', pc.cpu)}${meter('Memory', pc.memory, pc.total ? `${pc.used} / ${pc.total} GB` : '')}${(pc.disks || []).map(d => meter('Disk ' + d.name, d.used, d.free + ' GB free')).join('')}${pc.battery == null ? '' : meter('Battery', pc.battery, pc.charging ? 'charging' : pc.left ? span(pc.left) + ' left' : '')}</div>`
  + (top3 ? `<div>${top3.slice(0, 3).map(p => `<div class="line pc"><strong>${safe(p.name)}</strong><span>${p.cpu}% processor</span><span>${p.memory >= 1000 ? (p.memory / 1024).toFixed(1) + ' GB' : p.memory + ' MB'}</span></div>`).join('')}</div>` : '<p class="sub">Looking at what is busy</p>') + `<div class="row"><p class="sub g">${netLine()}</p>${small('Alerts', 'alerts', 0)}</div>`;
more.alerts = () => { win = true; open = false; page = 'alerts'; };
act.pc = () => { flash = null; open = true; tab = 'tools'; subs.tools = 'PC health'; };
async function lookPc() {
  if (!(open && tab == 'tools' && subs.tools == 'PC health')) { topAt = 0; return; }
  if (Date.now() - topAt < 4500) return; topAt = Date.now();
  const r = await invoke('busiest').catch(() => null); if (r) top3 = r; if (open && tab == 'tools' && !flash) draw();
}
setInterval(lookPc, 1000);

/* ---- alerts: each says it once, until the trouble is over ---- */
for (const [k, v] of Object.entries({ low: '20%', charged: 'Off', cpuA: 'On', memA: '92%', diskA: '95%', netA: 'On', lead: '10 min' })) look[k] ??= v;
const warn = (k, on, text, o = {}) => {
  if (!on) { warned[k] = false; return; }
  // In a quiet mode it waits; only a nearly empty battery can't.
  if (warned[k] || (calm() && !o.always) || (flash && !o.always)) return;
  warned[k] = true; shout(text, { act: 'pc', wide: text.length > 30, silent: calm(), ...o });
};
const limit = k => look[k] == 'Off' ? 1e3 : parseInt(look[k]);
async function alerts(p) {
  const low = limit('low'), draining = p.battery != null && !p.charging, rest = p.left ? `, about ${span(p.left)} left` : '';
  warn('empty', draining && p.battery <= 7 && low < 1e3, `Battery at ${p.battery}%. Plug in now`, { always: true, mood: 'tired' });
  warn('battery', draining && p.battery <= low && low < 1e3 && p.battery > 7, `Battery at ${p.battery}%${rest}`, { mood: 'tired' });
  warn('charged', p.battery != null && p.charging && p.battery >= limit('charged'), `Battery at ${p.battery}%. You can unplug`, { mood: 'done' });
  hot = p.cpu >= 90 ? hot + 1 : 0; const full = p.memory >= limit('memA'), busyNow = hot >= 2 && look.cpuA == 'On';
  const who = (busyNow && !warned.cpu) || (full && !warned.memory) ? await invoke('busiest').catch(() => []) : [], most = k => [...who].sort((a, b) => b[k] - a[k])[0]?.name;
  warn('cpu', busyNow, `Processor at ${p.cpu}%${who[0] ? ', mostly ' + most('cpu') : ''}`); warn('memory', full, `Memory is ${p.memory}% full${who[0] ? ', mostly ' + most('memory') : ''}`);
  for (const d of p.disks || []) warn('disk' + d.name, d.used >= limit('diskA'), `Disk ${d.name} is ${d.used}% full, ${d.free} GB left`);
}
const check = async () => { pc = await invoke('health'); await alerts(pc); };
function network(n) {
  if (!n) return; net = n; netBad = n.state == 'yes' ? 0 : netBad + 1; if (look.netA != 'On') return;
  // Two looks in a row, so a short hiccup says nothing.
  if (netBad >= 2 && netWas != n.state) { if (calm() || flash) return; netWas = n.state; shout(n.state == 'no' ? 'You are offline' : 'Connected, but there is no internet', { act: 'pc', wide: n.state != 'no' }); }
  else if (!netBad && netWas) { if (flash) return; netWas = null; if (!calm()) shout('Back online', { mood: 'done' }); }
}
check(); setInterval(check, 60000);
P.alerts = () => '<h1>Alerts</h1>' + opt('Battery low', 'And once more at 7%, even in a quiet mode', pick('low', ['Off', '10%', '20%', '30%'])) + opt('Battery charged', 'Unplugging early is kinder to the battery', pick('charged', ['Off', '80%', '100%'])) + opt('Processor busy', 'Over 90% for two minutes, and which program it is', pick('cpuA', ['On', 'Off'])) + opt('Memory full', 'With the program that uses the most', pick('memA', ['Off', '85%', '92%', '96%'])) + opt('Disk full', 'Every disk in this PC', pick('diskA', ['Off', '90%', '95%'])) + opt('No internet', 'Also when the Wi-Fi is fine but the internet is gone', pick('netA', ['On', 'Off'])) + opt('Before an event', 'How early Buddy tells you', pick('lead', ['On time', '5 min', '10 min', '30 min', '60 min']));
Object.assign(N, { battery: 'Battery' }); opens.battery = 'tools';
inside.battery = z => pc.battery == null ? num('', 'No battery') : num(pc.battery + '%', pc.charging ? 'charging' : pc.left && z != 'sm' ? span(pc.left) + ' left' : 'battery');

/* ---- clocks: a place is a time zone, with the city you typed when it isn't the zone's own ---- */
const cities = { mumbai: 'Asia/Kolkata', delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', bangalore: 'Asia/Kolkata', bengaluru: 'Asia/Kolkata', chennai: 'Asia/Kolkata', hyderabad: 'Asia/Kolkata', pune: 'Asia/Kolkata', kolkata: 'Asia/Kolkata', ahmedabad: 'Asia/Kolkata', vellore: 'Asia/Kolkata', india: 'Asia/Kolkata', 'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', 'san jose': 'America/Los_Angeles', 'san diego': 'America/Los_Angeles', 'las vegas': 'America/Los_Angeles', california: 'America/Los_Angeles', 'silicon valley': 'America/Los_Angeles', boston: 'America/New_York', washington: 'America/New_York', miami: 'America/New_York', atlanta: 'America/New_York', philadelphia: 'America/New_York', austin: 'America/Chicago', dallas: 'America/Chicago', houston: 'America/Chicago', montreal: 'America/Toronto', ottawa: 'America/Toronto', beijing: 'Asia/Shanghai', shenzhen: 'Asia/Shanghai', china: 'Asia/Shanghai', japan: 'Asia/Tokyo', osaka: 'Asia/Tokyo', korea: 'Asia/Seoul', 'abu dhabi': 'Asia/Dubai', uae: 'Asia/Dubai', doha: 'Asia/Qatar', munich: 'Europe/Berlin', frankfurt: 'Europe/Berlin', hamburg: 'Europe/Berlin', germany: 'Europe/Berlin', barcelona: 'Europe/Madrid', milan: 'Europe/Rome', geneva: 'Europe/Zurich', edinburgh: 'Europe/London', manchester: 'Europe/London', uk: 'Europe/London', england: 'Europe/London', france: 'Europe/Paris', islamabad: 'Asia/Karachi', lahore: 'Asia/Karachi', canberra: 'Australia/Sydney', 'rio de janeiro': 'America/Sao_Paulo', 'cape town': 'Africa/Johannesburg', kathmandu: 'Asia/Kathmandu', kyiv: 'Europe/Kiev', yangon: 'Asia/Rangoon', bali: 'Asia/Makassar', hanoi: 'Asia/Bangkok', utc: 'UTC', gmt: 'UTC' };
const zoneOf = z => z.split('|')[0], zoneName = z => z.split('|')[1] || zoneOf(z).split('/').pop().replaceAll('_', ' ');
const ahead = (z, d = new Date()) => { const at = o => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { ...o, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); }; return [(at({ timeZone: z }) - at({})) / 6e4, Math.round((Math.floor(at({ timeZone: z }) / 864e5) - Math.floor(at({}) / 864e5)))]; };
const differs = z => { const [m, d] = ahead(z), h = Math.abs(m); return [d ? (d > 0 ? 'Tomorrow' : 'Yesterday') : '', m ? `${Math.floor(h / 60) ? Math.floor(h / 60) + ' h' : ''}${h % 60 ? ' ' + h % 60 + ' min' : ''} ${m > 0 ? 'ahead' : 'behind'}`.trim() : 'Same time'].filter(Boolean).join(', '); };
tools.Clocks = () => field('addzone', 'Add a city, like Tokyo or San Francisco') + (kit.zones.length ? `<div class="cities">${kit.zones.map((z, i) => `<div class="tile city"><strong>${safe(zoneName(z))}</strong><b>${place2time(zoneOf(z))}</b><span>${differs(zoneOf(z))}</span>${cross('dropzone', i)}</div>`).join('')}</div>` : nothing('No cities yet. Add one to see its time next to yours.')) + (note ? `<p class="sub">${safe(note)}</p>` : '');
enter.addzone = t => {
  const w = t.trim().toLowerCase(), known = Intl.supportedValuesOf('timeZone'), own = known.find(z => z.toLowerCase().split('/').pop() == w.replaceAll(' ', '_')) || cities[w] || known.find(z => w.length > 3 && z.toLowerCase().split('/').pop().startsWith(w.replaceAll(' ', '_')));
  if (!own) { note = 'No city by that name. Try a bigger one nearby.'; return; }
  const title = w.length < 4 ? w.toUpperCase() : w.replace(/(^| )\w/g, c => c.toUpperCase()), z = !cities[w] || zoneName(own).toLowerCase() == w ? own : own + '|' + title;
  note = ''; if (!kit.zones.includes(z)) kit.zones.push(z);
};

/* ---- moving windows ---- */
const shapes = { left: ['Left half', 0, 0, 50, 100], right: ['Right half', 50, 0, 50, 100], full: ['Full', 0, 0, 100, 100], centre: ['Middle', 22, 0, 56, 100], next: ['Next screen'], topleft: ['Top left', 0, 0, 50, 50], topright: ['Top right', 50, 0, 50, 50], bottomleft: ['Low left', 0, 50, 50, 50], bottomright: ['Low right', 50, 50, 50, 50], back: ['Put back'] };
tools.Windows = () => `<div class="snaps">${Object.entries(shapes).map(([k, [n, ...r]]) => `<button data-x="snap" data-i="${k}" ${k == 'next' && screenCount < 2 ? 'disabled title="There is only one screen"' : ''}><i>${r.length ? `<b style="left:${r[0]}%;top:${r[1]}%;width:${r[2]}%;height:${r[3]}%"></b>` : ico(k == 'back' ? 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10' : 'M5 12h14M13 6l6 6-6 6', 17)}</i>${n}</button>`).join('')}</div><p class="sub">${safe(note) || 'Moves the window you used last. From any app: Ctrl + Alt + arrows.'}</p>`;
more.snap = how => { note = ''; invoke('snap', { how }).catch(e => { note = String(e); draw(); }); };
