// Ask can also do things: play, open and search. Plain rules turn the words into steps from a short fixed list.
// Unclear words may go to the AI on this PC, which can only suggest one of the same steps, and you click to agree.
const places = {
  youtube: ['YouTube', 'https://www.youtube.com', 'https://www.youtube.com/results?search_query='], google: ['Google', 'https://www.google.com', 'https://www.google.com/search?q='],
  spotify: ['Spotify', 'https://open.spotify.com', 'https://open.spotify.com/search/'], gmail: ['Gmail', 'https://mail.google.com', 'https://mail.google.com/mail/u/0/#search/'],
  maps: ['Google Maps', 'https://www.google.com/maps', 'https://www.google.com/maps/search/'], drive: ['Google Drive', 'https://drive.google.com', 'https://drive.google.com/drive/search?q='],
  wikipedia: ['Wikipedia', 'https://en.wikipedia.org', 'https://en.wikipedia.org/w/index.php?search='], github: ['GitHub', 'https://github.com', 'https://github.com/search?q='],
  amazon: ['Amazon', 'https://www.amazon.com', 'https://www.amazon.com/s?k='], flipkart: ['Flipkart', 'https://www.flipkart.com', 'https://www.flipkart.com/search?q='],
  linkedin: ['LinkedIn', 'https://www.linkedin.com', 'https://www.linkedin.com/search/results/all/?keywords='], reddit: ['Reddit', 'https://www.reddit.com', 'https://www.reddit.com/search/?q='],
  stackoverflow: ['Stack Overflow', 'https://stackoverflow.com', 'https://stackoverflow.com/search?q='], netflix: ['Netflix', 'https://www.netflix.com', 'https://www.netflix.com/search?q='],
  instagram: ['Instagram', 'https://www.instagram.com'], facebook: ['Facebook', 'https://www.facebook.com'], whatsapp: ['WhatsApp', 'https://web.whatsapp.com'], chatgpt: ['ChatGPT', 'https://chatgpt.com'], twitter: ['X', 'https://x.com'],
};
if (/^Asia\/(?:Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) places.amazon = places.amazon.map(x => x.replace('.com', '.in'));
const atHome = /^Asia\/(?:Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
const alsoCalled = { yt: 'youtube', utube: 'youtube', googlemaps: 'maps', googledrive: 'drive', wiki: 'wikipedia', insta: 'instagram', fb: 'facebook' };
const webBrowsers = { chrome: 'Chrome', googlechrome: 'Chrome', edge: 'Edge', microsoftedge: 'Edge', brave: 'Brave', firefox: 'Firefox', opera: 'Opera', vivaldi: 'Vivaldi' };
const closeTo = (a, b) => { let r = [...Array(b.length + 1).keys()]; for (let i = 0; i < a.length; i++) { const n = [i + 1]; for (let j = 0; j < b.length; j++) n.push(Math.min(r[j] + (a[i] != b[j]), r[j + 1] + 1, n[j] + 1)); r = n; } return r[b.length]; };
const packed = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The site someone means, also with a small typing mistake. */
const placeOf = s => { const k = packed(s); if (Object.hasOwn(alsoCalled, k)) return alsoCalled[k]; if (Object.hasOwn(places, k)) return k; return k.length > 5 ? Object.keys(places).find(p => p.length > 5 && closeTo(p, k) <= (p.length > 6 ? 2 : 1)) || '' : ''; };
const browserOf = s => { const k = packed(s); return Object.hasOwn(webBrowsers, k) ? webBrowsers[k] : ''; };
const aFile = /\.(?:pdf|txt|docx?|xlsx?|pptx?|png|jpe?g|gif|mp[34]|exe|bat|cmd|ps1|msi|lnk|js|ts|py|json|csv|zip|html?)$/i;
/** A web address, typed or spoken ("vtop dot vit dot ac dot in"), as a safe link. '' when it isn't one. */
function linkOf(s) {
  let t = s.trim(); if (/ dot /i.test(t)) t = t.replace(/ dot /gi, '.').replace(/ slash /gi, '/').replace(/\s+/g, '');
  t = t.replace(/^https?:\/\//i, ''); const m = t.match(/^((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(\/[^\s"'<>`|^\\]*|\?[^\s"'<>`|^\\]*)?$/i);
  if (!m || (!m[2] && aFile.test(m[1]))) return ''; return 'https://' + m[1].toLowerCase() + (m[2] || '');
}
const hostOf = url => url.replace(/^https:\/\/(?:www\.)?/, '').replace(/\/$/, '');
const inPlace = (p, q) => places[p][2] ? places[p][2] + encodeURIComponent(q) : '';
/** "bindaas on youtube in chrome" -> what, where and with which browser. */
function endOf(text) {
  let what = text.trim(), on = '', browser = '';
  for (let i = 0; i < 2; i++) {
    const m = what.match(/^(.+)\s+(?:on|in|using|with|from|via)\s+(the\s+)?([\w. ]+?)(?:\s+(?:app|browser|website|site))?$/i); if (!m) break;
    const b = !m[2] && !browser && browserOf(m[3]), p = !on && placeOf(m[3]); if (b) browser = b; else if (p) on = p; else break; what = m[1].trim();
  }
  return { what, on, browser };
}
const bareMusic = /^(?:the |my |some |this |that |a |next |previous |last )*(?:music|songs?|tracks?|it|this|that|next|previous)$/i;
const quickOnes = /^(?:(?:next|skip|previous|last)(?: song| track)?|(?:play|resume|pause|stop)(?: the| my)?(?: music| song)?|(?:set |turn )?(?:the )?volume .*\d.*|(?:(?:turn on|start) )?(?:work|study|sleep|game|meeting) mode(?: on)?|(?:start |begin )?(?:an? |the |my )?focus\b.*)$/i;

const calledAgent = /^(?:claude|codex|anti-?gravity)\b/i, spoken = s => s.replace(/^[ ,:]*(?:(?:saying|to say|that says|that|say)\b)?[ ,:]*/i, '').trim();
/** "message mum on whatsapp saying I'll be late" -> who and what. Only when a saved name, WhatsApp or "saying" makes it clear. */
function letterOf(t, has) {
  let m = t.match(/^send (.+) to (?:my )?(.{1,30}?) (?:on|via|in|through|using) whatsapp[.!]*$/i); if (m && !/^(?:an? |the )?(?:whatsapp )?(?:message|text)$/i.test(m[1])) return { do: 'message', name: m[2].toLowerCase(), text: m[1] };
  m = t.match(/^((?:send|write) (?:an? |the )?(?:whatsapp )?(?:message|text|whatsapp) to|message|text|whatsapp|dm|tell) (?:my )?(.+)$/i); if (!m || calledAgent.test(m[2])) return null;
  const rest = m[2], low = rest.toLowerCase(), viaIt = /whatsapp/i.test(m[1]); let who = '', text = '', x;
  const known = Object.keys(has.people || {}).filter(n => low.startsWith(n) && !/[a-z0-9]/.test(low[n.length] || ' ')).sort((a, b) => b.length - a.length)[0];
  if (known) { who = known; text = rest.slice(known.length).replace(/^ (?:on|via|in|through|using) whatsapp\b/i, ''); }
  else if (x = rest.match(/^(.+?) (?:on|via|in|through|using) whatsapp\b(.*)$/i)) { who = x[1]; text = x[2]; }
  else if (!/^tell/i.test(m[1]) && (x = rest.match(/^(.+?)(?: saying| to say| that says|:) (.+)$/i))) { who = x[1]; text = x[2]; }
  else if (viaIt && (x = rest.match(/^(?!(?:is|isn|are|was|has|does|doesn|not|won|can|keeps|web|app|desktop|business|group|status|call|calls|on|for|and|or|vs|messages?)\b)(\S+)(.*)$/i))) { who = x[1]; text = x[2]; }
  if (/^tell/i.test(m[1]) && known && !text) return null;
  return who && who.split(' ').length < 4 && !/^(?:me|him|her|them|it)$/i.test(who) ? { do: 'message', name: who.toLowerCase(), text: spoken(text) } : null;
}
/** A number WhatsApp understands: with the country, and only digits. '' when the country is missing. */
function numberOf(s) {
  const t = s.trim().replace(/[.!]+$/, ''); if (!/^(?:\+|00)?[\d\s().-]{7,22}$/.test(t)) return ''; let n = t.replace(/\D/g, '');
  if (t.startsWith('00')) n = n.slice(2); else if (!t.startsWith('+')) { if (atHome && /^0?[6-9]\d{9}$/.test(n)) n = '91' + n.slice(-10); else if (!(atHome && /^91[6-9]\d{9}$/.test(n))) return ''; }
  return n.length > 6 && n.length < 16 ? n : '';
}
const less = /^(?:lower|reduce|decrease|dim|turn down|down)$/i, step20 = (dir, by) => (less.test(dir) ? '-' : '+') + (by || '');
/** The PC's own switches. */
function switchOf(t) {
  let m; const the = '(?:the |my )?', name = s => /^b/i.test(s) ? 'bluetooth' : 'wifi', radio = '(blue ?tooth|wi-?fi)';
  if (m = t.match(new RegExp(`^(?:turn|switch) (on|off) ${the}${radio}$`, 'i'))) return { do: 'pc', what: name(m[2]), to: m[1].toLowerCase() };
  if (m = t.match(new RegExp(`^(?:(?:turn|switch) )?${the}${radio} (on|off)$`, 'i'))) return { do: 'pc', what: name(m[1]), to: m[2].toLowerCase() };
  if (m = t.match(new RegExp(`^(enable|disable) ${the}${radio}$`, 'i'))) return { do: 'pc', what: name(m[2]), to: /^e/i.test(m[1]) ? 'on' : 'off' };
  if (m = t.match(/^(?:(?:set|turn|change|put) )?(?:the |my )?(?:screen )?brightness (?:up |down )?(?:to |at )?(\d{1,3})(?: ?%| percent)?$/i)) return { do: 'pc', what: 'brightness', to: m[1] };
  if (m = t.match(/^(lower|reduce|decrease|dim|raise|increase|turn up|turn down) (?:the |my )?(screen brightness|brightness|screen|volume|sound)(?: (to|by) (\d{1,3})(?: ?%| percent)?)?$/i)) return /^screen$/i.test(m[2]) && !/^dim$/i.test(m[1]) ? null : { do: 'pc', what: /^[bs](?:r|c)/i.test(m[2]) ? 'brightness' : 'volume', to: m[3] == 'to' ? m[4] : step20(m[1], m[4]) };
  if (m = t.match(/^(?:turn )?(?:the |my )?(screen brightness|brightness|volume|sound) (up|down)(?: by (\d{1,3})(?: ?%| percent)?)?$/i)) return { do: 'pc', what: /^[bs](?:r|c)/i.test(m[1]) ? 'brightness' : 'volume', to: step20(m[2], m[3]) };
  if (m = t.match(/^(?:make )?(?:the |my )?screen (?:a bit |a little )?(brighter|dimmer|darker)$/i)) return { do: 'pc', what: 'brightness', to: /^b/i.test(m[1]) ? '+' : '-' };
  if (m = t.match(/^(un)?mute(?: (?:the |my )?(?:pc|computer|laptop|sound|volume))?$/i)) return { do: 'pc', what: 'mute', to: m[1] ? 'off' : 'on' };
  if (/^lock (?:the |my |this )?(?:pc|computer|laptop|screen)$/i.test(t)) return { do: 'pc', what: 'lock', to: '' };
  return null;
}

/** One wish as a step, or null. `has.names` are the saved names; `has.own(word)` says whether Buddy has a page of that name. */
function stepOf(t, has) {
  let m = switchOf(t); if (m) return m;
  if (m = t.match(/^(?:save|remember) (.+?)(?:'s number)? (?:as|is) (.+)$/i) || t.match(/^(.+?)(?:'s|\u2019s) (?:whatsapp |phone )?number is (.+)$/i)) {
    const digits = s => /^[+\d][\d\s().-]{6,}$/.test(s.trim()), n = digits(m[1]) ? m[1] : digits(m[2]) ? m[2] : ''; if (n) return { do: 'person', name: (n == m[1] ? m[2] : m[1]).toLowerCase().replace(/^(?:my|the) /, '').trim().slice(0, 30), phone: numberOf(n) };
  }
  if (m = t.match(/^(?:save|remember|call|name) (.+?) (?:as |by the name )(.+)$/i) || t.match(/^(?:call|name) (\S+\.\S+) (.+)$/i)) {
    const a = linkOf(m[1]), b = linkOf(m[2]), name = (a ? m[2] : m[1]).toLowerCase().replace(/^(?:my|the) /, '').trim(); return (a || b) && name.length < 31 && !linkOf(name) ? { do: 'save', name, url: a || b } : null;
  }
  if ((m = t.match(/^forget (?:the name )?(.+)$/i)) && (Object.hasOwn(has.names, m[1].toLowerCase()) || Object.hasOwn(has.people || {}, m[1].toLowerCase()))) return { do: 'forget', name: m[1].toLowerCase() };
  if (m = t.match(/^(?:play|put on|listen to|watch) (.+)$/i)) {
    const e = endOf(m[1]); if (bareMusic.test(e.what)) return e.on ? { do: 'site', url: places[e.on][1], label: places[e.on][0], browser: e.browser } : null;
    const what = e.what.replace(/^(?:the |a )?(?:song|video|track)(?: called| named)? /i, '').replace(/^that (.+) (?:song|video)$/i, '$1'); return { do: 'play', what, on: e.on == 'spotify' ? 'spotify' : 'youtube', browser: e.browser };
  }
  if ((m = t.match(/^(?:search|look)(?: on| in)? (\S+(?: \S+)?) for (.+)$/i)) && placeOf(m[1])) { const e = endOf(m[2]); return { do: 'search', what: e.what, on: placeOf(m[1]), browser: e.browser }; }
  if (m = t.match(/^(search(?: for)?|google|find) (.+)$/i)) { const e = endOf(m[2]); if (/^find/i.test(m[1]) && !e.on) return null; return { do: 'search', what: e.what, on: e.on && places[e.on][2] ? e.on : 'google', browser: e.browser }; }
  if (m = t.match(/^(?:open(?: up)?|launch|start(?: up)?|go to|take me to|pull up|bring up|visit|switch to) (?:the |my )?(.+)$/i)) {
    const e = endOf(m[1]); let what = e.what, link = linkOf(what); const asApp = / app$/i.test(what); what = what.replace(/ (?:app|website|site|page)$/i, ''); const key = what.toLowerCase();
    // "open youtube in chrome" ends in a browser; "open music on youtube" is a search there.
    if (e.on) return places[e.on][2] ? { do: 'search', what, on: e.on, browser: e.browser } : null;
    if (Object.hasOwn(has.names, key)) return { do: 'site', url: has.names[key], label: what, browser: e.browser, named: true };
    if (link) return { do: 'site', url: link, label: hostOf(link), browser: e.browser };
    if (!asApp && has.own(what)) return null;
    const p = placeOf(what); if (p) return { do: 'site', url: places[p][1], label: places[p][0], browser: e.browser, app: e.browser ? '' : places[p][0] };
    if (quickOnes.test(t) || what.split(/\s+/).length > 4 || !/[a-z0-9]/i.test(what) || /[\\/:*"<>|]/.test(what)) return null;
    return { do: 'app', what };
  }
  return null;
}
/** The steps in a sentence, or null when it isn't something to do. */
function plan(text, has) {
  const asks = /^(?:(?:hey|ok|okay|hi)[ ,]+)?(?:buddy[ ,]+)?(?:please )?(?:can|could|would|will) you /i, raw = text.trim();
  // A message keeps its own words, commas and question marks.
  const bare = raw.replace(asks, '').replace(/^(?:(?:hey|ok|okay|hi)[ ,]+)?(?:buddy[ ,]+)?(?:please[ ,]+)?/i, ''), letter = raw.length < 500 && !raw.includes('\n') && letterOf(bare, has); if (letter) return [letter];
  if (raw.length > 200 || raw.includes('\n') || (raw.endsWith('?') && !asks.test(raw))) return null;
  const t = raw.replace(/[.!?]+$/, '').replace(asks, '').replace(/^(?:(?:hey|ok|okay|hi)[ ,]+)?(?:buddy[ ,]+)?/i, '').replace(/^(?:please|just|now)[ ,]+/i, '').replace(/,? (?:please|for me)$/i, '').trim();
  // "play tom and jerry" is one wish, "open chrome and play bindaas" is two: only when every part is a wish of its own.
  const parts = t.split(/,? and then |,? then |,? and also |,? and |, /i).map(p => p.trim());
  if (parts.length > 1 && parts.length < 5) {
    const all = parts.map(p => quickOnes.test(p) ? { do: 'quick', what: p } : stepOf(p, has));
    if (all.every(Boolean) && all.some(s => s.do != 'quick') && !all.some(s => s.do == 'save' || s.do == 'forget')) {
      const out = [];
      for (const s of all) {
        const last = out.at(-1), site = last?.do == 'site' && placeOf(last.label), web = last?.do == 'app' && browserOf(last.what);
        // "open youtube and play bindaas" is one page, not two.
        if (site && !last.named && (s.do == 'play' && ['youtube', 'spotify'].includes(site) || s.do == 'search' && places[site][2] && s.on == 'google')) { out[out.length - 1] = { ...s, on: site, browser: s.browser || last.browser }; continue; }
        if (web && 'browser' in s && !s.browser) s.browser = web; out.push(s);
      }
      return out;
    }
  }
  const one = stepOf(t, has); return one && [one];
}
if (typeof module == 'object') module.exports = { plan, linkOf, placeOf, numberOf };
else {
  kit.names ||= {}; kit.people ||= {};
  const inWith = b => b ? ' in ' + b : '', short = t => { const c = t.split(/\s[|\u2022]\s|\s\|\|\s/)[0].trim(); return c.length > 46 ? c.slice(0, 44).trim() + '\u2026' : c; };
  const has = () => ({ names: kit.names, people: kit.people, own: w => Object.keys(T).some(k => T[k][0].toLowerCase() == w.toLowerCase() || k == w.toLowerCase()) || (googleOn && /^(?:e?-?mails?|gmail|inbox)$/i.test(w)) });
  const labelOf = s => ({ play: () => `Play ${s.what} on ${places[s.on][0]}`, search: () => `Search ${places[s.on][0]} for ${s.what}`, site: () => 'Open ' + s.label, app: () => 'Open ' + s.what, save: () => `Save ${s.name}`, forget: () => `Forget ${s.name}`, person: () => `Save ${cap(s.name)}`, message: () => `WhatsApp to ${cap(s.name)}${s.text ? ': ' + s.text : ''}`, pc: () => ({ bluetooth: `Turn ${s.to} Bluetooth`, wifi: `Turn ${s.to} Wi-Fi`, brightness: 'Brightness', volume: 'Volume', mute: s.to == 'on' ? 'Mute' : 'Unmute', lock: 'Lock the PC' })[s.what], quick: () => s.what[0].toUpperCase() + s.what.slice(1) }[s.do]()) + (s.browser ? inWith(s.browser) : '');
  const cap = s => s.replace(/(^| )\S/g, c => c.toUpperCase()), level2 = (now, to, by) => Math.max(0, Math.min(100, /^[+-]/.test(to) ? now + (to[0] == '-' ? -1 : 1) * (+to.slice(1) || by) : +to));
  const visit = async (url, browser) => (await invoke('do_site', { url, browser: (browser || '').toLowerCase() })) ? inWith(browser) : `. ${browser} isn\u2019t installed, so it is in your usual browser`;
  const watch = async (v, browser) => { if (song?.playing) await invoke('control', { what: 'toggle' }).catch(() => {}); return visit('https://www.youtube.com/watch?v=' + v.id, browser); };
  /* Each gives back what it did, in words. */
  const doers = {
    async play(s, mine) {
      if (s.on == 'spotify') { if (!await invoke('do_spotify', { query: s.what })) await visit(inPlace('spotify', s.what), s.browser); return `Found ${s.what} on Spotify. Press play there`; }
      const all = await invoke('find_videos', { query: s.what }).catch(() => []); if (!all.length) return `Opened YouTube\u2019s search for ${s.what}${await visit(inPlace('youtube', s.what), s.browser)}`;
      mine.videos = all; mine.now = 0; mine.browser = s.browser; return `Playing ${short(all[0].title)}${await watch(all[0], s.browser)}`;
    },
    search: async s => `Searching ${places[s.on][0]}${await visit(inPlace(s.on, s.what), s.browser)}`,
    async site(s, mine) {
      if (s.label == 'WhatsApp' && !s.browser) { if (await invoke('whatsapp_there', { page: '', appFirst: kit.via.whatsapp == 'app' }).catch(() => '') == 'tab') return 'WhatsApp was open already'; if (kit.via.whatsapp == 'web') { await visit(s.url, ''); return 'Opened WhatsApp'; } }
      if (s.app) try { const a = await invoke('do_app', { name: s.app, exact: true }); return `Opened ${a.name}`; } catch { }
      const how = await visit(s.url, s.browser), first = hostOf(s.url).split('.')[0]; if (!s.named && !placeOf(first) && !browserOf(first) && !s.app && !Object.values(kit.names).includes(s.url)) mine.offer = { name: first, url: s.url }; return `Opened ${s.label}${how}`;
    },
    async app(s) { try { const a = await invoke('do_app', { name: s.what, exact: false }); return a.was ? `${a.name} was open already` : `Opened ${a.name}`; } catch (e) { throw e == 'none' ? `There is no app called ${s.what} on this PC` : e; } },
    save: async s => { kit.names[s.name] = s.url; return `Saved. Say \u201copen ${s.name}\u201d for ${hostOf(s.url)}`; },
    async person(s) { if (!s.phone) throw 'Add the country code to the number, like +44 or +91'; kit.people[s.name] = s.phone; return `Saved. Say \u201cmessage ${cap(s.name)} saying\u2026\u201d`; },
    // Buddy only fills in the text. You read it in WhatsApp and press send.
    async message(s, mine) {
      const phone = Object.hasOwn(kit.people, s.name) ? kit.people[s.name] : s.pickThere ? '' : null; if (phone === null) { mine.need = s; return ''; }
      const done = phone ? `Opened your chat with ${cap(s.name)}. ${s.text ? 'Read it and press send' : 'Type your message'} there` : 'Choose the chat in WhatsApp, then press send';
      // Where it is open already comes first, so it never opens twice.
      const page = `https://web.whatsapp.com/send?${phone ? `phone=${phone}&` : ''}text=${encodeURIComponent(s.text).replace(/'/g, '%27')}`, there = await invoke('whatsapp_there', { page, appFirst: kit.via.whatsapp == 'app' }).catch(() => '');
      if (there != 'tab' && ((kit.via.whatsapp == 'web' && there != 'app') || !await invoke('do_message', { phone, text: s.text }))) await visit(page, ''); return done;
    },
    async pc(s) {
      if (s.what == 'bluetooth' || s.what == 'wifi') { await invoke('do_radio', { kind: s.what, on: s.to == 'on' }); return `${s.what == 'wifi' ? 'Wi-Fi' : 'Bluetooth'} is ${s.to}`; }
      if (s.what == 'brightness') return `Brightness ${await invoke('brightness', { set: level2(/^[+-]/.test(s.to) ? await invoke('brightness', { set: null }) : 0, s.to, 20) })}%`;
      if (s.what == 'volume') { level = await invoke('volume', { set: level2(await invoke('volume', { set: null }), s.to, 10) }); return `Volume ${level}%`; }
      if (s.what == 'mute') { await invoke('mute', { on: s.to == 'on' }); return s.to == 'on' ? 'Sound is off' : 'Sound is on'; }
      await invoke('lock_pc'); return 'Locked';
    },
    forget: async s => { delete kit.names[s.name]; delete kit.people[s.name]; return `Forgot ${s.name}`; },
    quick: async s => { const done = obey(s.what); if (!done) throw 'Buddy doesn\u2019t know that one'; return done; },
  };
  async function carryOut(steps, text, byVoice) {
    const mine = said = { text, kind: 'did', steps: steps.map(s => ({ ...s, title: labelOf(s), at: 'wait' })) }; note = ''; if (open) tab = 'ask'; else shout(mine.steps[0].title, { mood: 'work', wide: true, silent: true }); draw();
    let last = '';
    for (const s of mine.steps) {
      s.at = 'run'; if (open) draw();
      try { last = s.say = await doers[s.do](s, mine); s.at = 'ok'; } catch (e) { last = s.say = String(e); s.at = 'bad'; mine.failed = s; }
      if (mine.need) { s.at = 'ask'; last = `What is ${cap(s.name)}\u2019s number?`; }
      if (s.at == 'bad' || mine.need) break;
    }
    if (said != mine) return; save(); if (byVoice) speak(last);
    // The new window takes over, and Buddy folds in: then the island says it.
    setTimeout(() => { if (said == mine && !open) shout(last, { mood: mine.failed || mine.need ? 'ask' : 'done', wide: true, act: 'read', btn: mine.videos?.length > 1 ? ['Not this one', 'notthis'] : mine.failed || mine.need ? ['Open', 'read'] : undefined }); }, 350); draw();
  }
  const offRisk = { wifi: 'You will be offline until it is on again.', bluetooth: 'A Bluetooth mouse, keyboard or headphones will stop working.' };
  /** Shows the steps and waits for a click. */
  function suggest(mine, steps, why) {
    mine.guessing = false; mine.mean = steps; mine.why = why; mine.steps = steps.map(s => ({ ...s, title: labelOf(s), at: 'ask' }));
    if (!open) shout(`${why ? '' : 'Did you mean: '}${mine.steps[0].title}?`, { mood: 'ask', wide: true, act: 'read', btn: ['Yes', 'yesmean'] }); draw();
  }
  function carry(text, byVoice) {
    if (said?.need && /^\s*[+\d][\d\s().-]{6,}$/.test(text)) { const s = said.need, phone = numberOf(text); if (!phone) { note = 'Add the country code, like +44 or +91.'; typed = text; draw(); return true; } kit.people[s.name] = phone; carryOut([s], said.text, byVoice); return true; }
    const steps = plan(text, has()); if (!steps) return false;
    const risk = steps.find(s => s.do == 'pc' && s.to == 'off' && offRisk[s.what]); if (risk) { said = { text, kind: 'did', steps: [] }; note = ''; if (open) tab = 'ask'; suggest(said, steps, offRisk[risk.what]); return true; }
    carryOut(steps, text, byVoice); return true;
  }
  /** Sounds like a wish, but not in words the rules know. True when the AI on this PC is having a look. */
  function wonder(text, byVoice) {
    const t = text.trim(); if (t.length > 120 || t.endsWith('?') || /^(?:who|what|when|where|why|how|which|is|are|was|were|do|does|did|should|explain|tell|write|summar|translate|give|make|list|compare|define)\b/i.test(t) || !/\b(?:play|songs?|music|video|listen(?:ing)?|hear(?:ing)?|watch(?:ing)?|open|launch|website|app|browser|youtube|spotify|chrome)\b/i.test(t)) return false;
    const mine = said = { text, kind: 'did', steps: [], guessing: true }; busy = 'guess'; if (open) tab = 'ask'; draw(); const ask = () => { said = { text, kind: 'said', aloud: byVoice }; open = true; tab = 'ask'; think('ask'); };
    invoke('guess', { text }).then(g => { const own = g.do == 'open' && Object.keys(kit.names).find(n => (' ' + g.what.toLowerCase() + ' ').includes(' ' + n + ' ')); return g.what && plan(`${g.do} ${own || g.what}`, has()); }, () => null).then(steps => {
      busy = ''; if (said != mine) return draw(); if (!steps) { mine.guessing = false; return ask(); } suggest(mine, steps, '');
    }); return true;
  }
  const marks = { ok: 'M5 12.5l4.5 4.5L19 7.5', bad: 'M7 7l10 10M17 7L7 17', ask: 'M9.500 9.500a2.500 2.500 0 114 2c-1 .7-1.500 1.200-1.500 2.300M12 17h.01', wait: 'M12 12h.01', run: 'M12 5a7 7 0 107 7' };
  // Other pages use what starts with var.
  const others = s => s.videos.map((v, i) => i == s.now ? '' : `<button class="other" data-x="playother" data-i="${i}"><span>${safe(short(v.title))}</span><em>${safe([v.by, v.long].filter(Boolean).join(', '))}</em></button>`).join('');
  var didView = s => s.pick ? `<div class="tile ai scroll did"><p class="sub">Which one?</p>${others(s)}</div>` : s.guessing ? `<div class="tile ai"><strong>${safe(s.text)}</strong><p class="sub">Working out what you mean</p></div>`
    : `<div class="tile ai scroll did">${s.mean ? `<p class="sub">${s.why || 'Did you mean this?'}</p>` : ''}${s.steps.map(x => `<div class="step is-${x.at}">${ico(marks[x.at], 16)}<div><strong>${safe(x.say || x.title)}</strong></div></div>`).join('')}`
    + (s.need ? `<p class="sub">Type ${safe(cap(s.need.name))}\u2019s number below, with the country code. Buddy keeps it on this PC.</p>` : '') + '</div>';
  var didRow = s => s.guessing ? '' : s.pick ? small('Keep this one', 'notthis', 0) : s.mean ? '<button class="b tiny main" data-x="yesmean">Yes, do it</button>' + (s.why ? small('No', 'dropsaid', 0) : small('No, answer me', 'askinstead', 0)) + small('Change the words', 'rewords', 0)
    : s.need ? small('Choose in WhatsApp', 'pickthere', 0) + small('Change the words', 'rewords', 0) + small('Clear', 'dropsaid', 0) : (s.videos?.length > 1 ? small('Not this one', 'notthis', 0) : '') + (s.offer ? small(`Call it ${safe(s.offer.name)}`, 'callit', 0) : '') + (s.failed?.do == 'app' ? small('Search Google', 'searchinstead', 0) : '') + (s.failed ? small('Ask it as a question', 'askinstead', 0) : '') + small('Change the words', 'rewords', 0) + small('Clear', 'dropsaid', 0);
  Object.assign(more, {
    pickthere: () => { carryOut([{ ...said.need, pickThere: true }], said.text); }, googleit: () => { carryOut([{ do: 'search', what: said.text.slice(0, 200), on: 'google', browser: '' }], said.text); }, dropperson: i => { delete kit.people[Object.keys(kit.people)[i]]; },
    notthis: () => { said.pick = !said.pick; },
    playother: async i => { const s = said, v = s.videos[i]; s.now = +i; s.pick = false; const x = s.steps.find(x => x.do == 'play'); x.say = `Playing ${short(v.title)}`; draw(); await watch(v, s.browser).catch(e => { x.say = String(e); x.at = 'bad'; }); draw(); },
    callit: () => { const o = said.offer; kit.names[o.name] = o.url; said.offer = null; note = `Saved. Next time say \u201copen ${o.name}\u201d.`; }, rewords: () => { typed = said.text; said = null; note = ''; setTimeout(() => { const b = $('#say'); b?.focus(); b?.setSelectionRange(typed.length, typed.length); }, 60); },
    askinstead: () => { said = { text: said.text, kind: 'said' }; note = ''; think('ask'); }, searchinstead: () => { const what = said.failed.what; carryOut([{ do: 'search', what, on: 'google', browser: '' }], said.text); }, yesmean: () => { const s = said; if (s?.mean) carryOut(s.mean, s.text); }, dropname: i => { delete kit.names[Object.keys(kit.names)[i]]; },
  });
  act.notthis = () => { act.read(); if (said?.videos) said.pick = true; };
  act.yesmean = () => { flash = null; more.yesmean(); };
  var namesList = () => '<h3>Things you can say</h3>' + opt('Play, open, search', '\u201cPlay bindaas on youtube\u201d, \u201copen spotify\u201d, \u201csearch flights to Goa\u201d', '') + opt('Your PC', '\u201cTurn on Bluetooth\u201d, \u201clower the brightness\u201d, \u201cmute\u201d, \u201clock my PC\u201d', '') + opt('WhatsApp', '\u201cMessage Mum saying I\u2019ll be late\u201d. You read it there and press send.', '')
    + '<h3>Saved names</h3>' + opt('Websites and people', 'In Ask, say: save vtop.vit.ac.in as vtop, or: save Mum as +44 7700 900123. They stay on this PC.', '') + Object.entries(kit.names).map(([n, u], i) => opt(safe(n), safe(hostOf(u)), `<button class="b" data-x="dropname" data-i="${i}">Remove</button>`)).join('') + Object.entries(kit.people).map(([n, p], i) => opt(safe(cap(n)), '+' + safe(p), `<button class="b" data-x="dropperson" data-i="${i}">Remove</button>`)).join('');
}
