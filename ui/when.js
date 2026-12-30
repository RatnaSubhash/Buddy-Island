// Turns "tomorrow 3 pm Call Sam" or "every monday 9:00 Stand-up" into an event, and says on which days it is.
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], monthsOf = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
/** `base` is the day used when the words name none. */
function parseEvent(text, base, now = new Date()) {
  let s = ' ' + text.trim().replace(/\s+/g, ' ') + ' ', d = '', t = '', rep = '', m;
  const cut = r => { m = s.match(r); if (!m) return false; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return true; };
  const wd = '(sun|mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?)(?:day)?', dayNo = w => weekdays.findIndex(x => x.startsWith(w.toLowerCase().slice(0, 3))), next = (n, after) => iso(plus(now, ((n - now.getDay() + 7) % 7) + (after ? 7 : 0)));
  const month = '(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*', dated = (day, mon) => { const at = monthsOf.indexOf(mon.slice(0, 3).toLowerCase()); let x = new Date(now.getFullYear(), at, +day, 12); if (x.getMonth() != at) return ''; if (x < plus(now, -1)) x = new Date(now.getFullYear() + 1, at, +day, 12); return iso(x); };
  if (cut(/ (?:every ?day|daily)(?= )/i)) rep = 'day'; else if (cut(/ every (?:weekday|working day)(?= )/i)) rep = 'weekday'; else if (cut(new RegExp(` every ${wd}s?(?= )`, 'i'))) { rep = 'week'; d = next(dayNo(m[1])); }
  else if (cut(/ (?:every week|weekly)(?= )/i)) rep = 'week'; else if (cut(/ (?:every month|monthly)(?= )/i)) rep = 'month';
  if (d) { /* the weekday said it */ } else if (cut(/ (?:the )?day after tomorrow(?= )/i)) d = iso(plus(now, 2)); else if (cut(/ (?:on )?(?:tomorrow|tmrw)(?= )/i)) d = iso(plus(now, 1)); else if (cut(/ (?:today|tonight)(?= )/i)) d = iso(now);
  else if (cut(/ (?:on )?(\d{4}-\d\d-\d\d)(?= )/)) d = m[1]; else if (cut(new RegExp(` (?:on )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${month}(?= )`, 'i'))) d = dated(m[1], m[2]); else if (cut(new RegExp(` (?:on )?${month} (\\d{1,2})(?:st|nd|rd|th)?(?= )`, 'i'))) d = dated(m[2], m[1]);
  else if (cut(new RegExp(` (?:on |this |(next ))${wd}(?= )`, 'i')) || cut(new RegExp(`^( )?${wd}(?= )`, 'i')) && ((m[1] = ''), true) || cut(new RegExp(` ()${wd} $`, 'i'))) d = next(dayNo(m[2]), m[1] && dayNo(m[2]) != now.getDay() && dayNo(m[2]) > now.getDay());
  const at = (h, mm, half) => { h = +h; if (half) { if (h > 12) return ''; h = h % 12 + (/p/i.test(half) ? 12 : 0); } return h < 24 && +(mm || 0) < 60 ? String(h).padStart(2, '0') + ':' + (mm || '00') : ''; };
  const was = s; if (cut(/ (?:at )?(\d{1,2})(?:[:.](\d\d))?\s?([ap]\.?m\.?)(?= )/i) || cut(/ (?:at )?(\d{1,2})[:.](\d\d)(?= )/) || cut(/ at (\d{1,2})(?= )/i)) { t = at(m[1], m[2], m[3]); if (!t) s = was; }
  s = s.trim().replace(/^(?:to|that|about) /i, '').replace(/\s+/g, ' ');
  return { d: d || base || iso(now), t, text: (s || 'Event').slice(0, 200), ...(rep && { rep }), said: !!(d || t || rep) };
}
/** Is the event on this day? `day` is like 2027-01-31. */
function onDay(e, day) {
  if (e.d == day) return e.rep != 'weekday' || ![0, 6].includes(new Date(day + 'T12:00').getDay());
  if (!e.rep || day < e.d) return false;
  const a = new Date(e.d + 'T12:00'), b = new Date(day + 'T12:00');
  if (e.rep == 'day') return true; if (e.rep == 'weekday') return b.getDay() % 6 != 0; if (e.rep == 'week') return a.getDay() == b.getDay();
  // The 31st falls on the last day of a shorter month.
  return b.getDate() == Math.min(a.getDate(), new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate());
}
if (typeof module != 'undefined') module.exports = { parseEvent, onDay };
