// Sums, units and money, worked out here without running the text as code.
const big = { thousand: 1e3, lakh: 1e5, lac: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };
const words = t => t.toLowerCase().replace(/(\d[\d.,]*)\s*(thousand|lakh|lac|million|crore|billion)s?\b/g, (_, n, w) => `(${n}*${big[w]})`)
  .replace(/([\d.]+)\s*%\s*off\s+/g, '(1-$1/100)*').replace(/%\s*(?:of|on)\b/g, '%*').replace(/\btimes\b|\bmultiplied by\b/g, '*').replace(/\bdivided by\b|\bover\b/g, '/').replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-')
  .replace(/√|\bsquare root(?: of)?\b|\broot(?: of)?\b/g, 'sqrt').replace(/π/g, 'pi').replace(/\bsquared\b|²/g, '^2').replace(/\bcubed\b|³/g, '^3');
function sum(text) {
  const t = words(text).replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '').replace(/=\s*$/, '').match(/\d+\.?\d*|\.\d+|sqrt|round|pi|[-+*/()%^]|\S/g) || []; let i = 0;
  const atom = () => {
    const c = t[i++];
    if (c == '-') return -power(); if (c == '+') return power();
    if (c == '(') { const v = add(); if (t[i++] != ')') throw 0; return v; }
    if (c == 'pi') return Math.PI; if (c == 'sqrt') return Math.sqrt(atom()); if (c == 'round') return Math.round(atom());
    if (!/^[\d.]/.test(c || '')) throw 0; return +c;
  };
  const post = () => { let v = atom(); while (t[i] == '%' && !/^[\d(.]/.test(t[i + 1] || '')) { i++; v /= 100; } return v; };
  const power = () => { const v = post(); if (t[i] == '^') { i++; return v ** power(); } return v; };
  const mul = () => { let v = power(); while ('*/%'.includes(t[i] || '!')) { const o = t[i++], b = power(); v = o == '*' ? v * b : o == '/' ? v / b : v % b; } return v; };
  const add = () => {
    let v = mul();
    // 500 + 18% means 18% of the 500, the way a shop calculator does it.
    while ('+-'.includes(t[i] || '!')) { const minus = t[i++] == '-', from = i, r = mul(), part = i - from == 2 && t[i - 1] == '%' ? v * r : r; v = minus ? v - part : v + part; }
    return v;
  };
  try { const v = add(); return i == t.length && Number.isFinite(v) ? v : null; } catch { return null; }
}
/* word -> [kind, how many of the smallest]; one word can be of two kinds, like pounds */
const unit = {};
const learn = (kind, list) => Object.entries(list).forEach(([names, v]) => names.split(' ').forEach(k => { (unit[k.replaceAll('_', ' ')] ||= []).push([kind, v]); }));
learn('length', { 'mm millimeter millimeters millimetre millimetres': .001, 'cm centimeter centimeters centimetre centimetres': .01, 'm meter meters metre metres': 1, 'km kilometer kilometers kilometre kilometres kms': 1000, 'in inch inches': .0254, 'ft foot feet': .3048, 'yd yard yards': .9144, 'mi mile miles': 1609.344, 'nautical_miles nautical_mile': 1852 });
learn('weight', { 'mg milligrams': .001, 'g gram grams gm': 1, 'kg kilo kilos kilogram kilograms kgs': 1000, 'oz ounce ounces': 28.349523125, 'lb lbs pound pounds': 453.59237, 'stone stones st': 6350.29318, 't ton tons tonne tonnes': 1e6 });
learn('data', { 'b byte bytes': 1, 'kb': 1e3, 'mb megabytes': 1e6, 'gb gigabytes': 1e9, 'tb terabytes': 1e12, 'kib': 1024, 'mib': 1024 ** 2, 'gib': 1024 ** 3 });
learn('time', { 'ms milliseconds': .001, 's sec secs second seconds': 1, 'min mins minute minutes': 60, 'h hr hrs hour hours': 3600, 'day days': 86400, 'week weeks': 604800, 'year years': 31557600 });
learn('speed', { 'km/h kmh kph kmph km_per_hour': 1 / 3.6, 'mph miles_per_hour': .44704, 'm/s': 1, 'knots knot': .514444 });
learn('volume', { 'ml milliliters millilitres': .001, 'l liter liters litre litres': 1, 'cup cups': .2365882365, 'tbsp tablespoon tablespoons': .01478676478, 'tsp teaspoon teaspoons': .00492892159, 'gal gallon gallons': 3.785411784, 'pint pints': .473176473, 'fl_oz': .0295735296 });
learn('area', { 'm2 sqm sq_m square_meters square_metres square_meter square_metre': 1, 'ft2 sqft sq_ft square_feet square_foot': .09290304, 'acre acres': 4046.8564224, 'hectare hectares ha': 1e4, 'km2 sq_km square_kilometers square_kilometres': 1e6, 'cent cents': 40.468564224 });
const heat = { c: 'c', celsius: 'c', centigrade: 'c', f: 'f', fahrenheit: 'f', k: 'k', kelvin: 'k' };
const toC = { c: x => x, f: x => (x - 32) / 1.8, k: x => x - 273.15 }, fromC = { c: x => x, f: x => x * 1.8 + 32, k: x => x + 273.15 };
const coin = {};
Object.entries({ USD: '$ dollar dollars bucks us_dollars', EUR: '€ euro euros', GBP: '£ pound pounds sterling', INR: '₹ rs rupee rupees indian_rupees', JPY: '¥ yen', CNY: 'yuan rmb', KRW: '₩ won', CHF: 'francs', AUD: 'a$ australian_dollars', CAD: 'c$ canadian_dollars', SGD: 's$ singapore_dollars', THB: 'baht', TRY: 'lira', BRL: 'reais', ZAR: 'rand', MYR: 'ringgit', IDR: 'rupiah', PHP: 'pesos' }).forEach(([k, v]) => v.split(' ').forEach(w => { coin[w.replaceAll('_', ' ')] = k; }));
const money = w => coin[w] || (/^[a-z]{3}$/.test(w) ? w.toUpperCase() : '');
/** Returns { value, unit }, { money: [amount, from, to] } or null. */
function work(text) {
  const t = text.trim().toLowerCase().replace(/[?=]+$/, '').trim();
  for (const m of t.matchAll(/ (?:in|to|as|into)(?= )/g)) {
    const a = t.slice(0, m.index).trim(), b = t.slice(m.index + m[0].length).trim().replace(/^(?:°|degrees? )/, '');
    const p = a.match(/^((?:[a-z]?[$€£₹¥₩])|rs\.?)?\s*(.*?\d[\d.,)%]*(?:\s*(?:thousand|lakh|lac|million|crore|billion)s?\b)?)\s*(?:°|degrees? )?\s*([a-z$€£₹¥₩/²³ 2]*)$/); if (!p) continue;
    const n = sum(p[2]), from = (p[3] || p[1] || '').replace('.', '').replace('²', '2').trim(), to = b.replace('²', '2'); if (n == null || !from) continue;
    if (heat[from] && heat[to]) return { value: fromC[heat[to]](toC[heat[from]](n)), unit: heat[to].toUpperCase() };
    for (const [kind, v] of unit[from] || []) { const same = (unit[to] || []).find(u => u[0] == kind); if (same) return { value: n * v / same[1], unit: to }; }
    // Two words that are both units, but of different kinds, have no answer.
    if (unit[from] && unit[to] && !(coin[from] && coin[to])) return null;
    if (money(from) && money(to)) return { money: [n, money(from), money(to)] };
  }
  const v = sum(t); return v == null ? null : { value: v };
}
if (typeof module != 'undefined') module.exports = { sum, work };
