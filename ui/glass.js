// The glass look. The page is a see-through dark tint; Windows blurs what is behind it, in the island's shape.
/* how much of the tint covers the blur, and how light the quiet text must be on it */
const clears = { Deep: [.86, '#b4b4bd'], Dark: [.76, '#c8c8d0'], Medium: [.66, '#dadae0'], Clear: [.56, '#ececf0'] };
for (const [k, v] of Object.entries({ skin: 'Black', clearer: 'Dark' })) look[k] ??= v;
let blurs = true, sending = false, again = false, frosted = false;
/** A command you must judge is always on solid black. */
const glassy = () => look.skin == 'Glass' && !(open && tab == 'agents' && current());
async function shapeGlass() {
  const on = glassy(); if (!on && !frosted) return;
  if (sending) { again = true; return; } sending = true;
  const r = isl.getBoundingClientRect(), k = devicePixelRatio, joined = look.form != 'Floating', round = parseFloat(getComputedStyle($('.shell')).borderBottomLeftRadius) || 0;
  const was = blurs;
  try { blurs = await invoke('frost', on ? { width: r.width * k, height: r.height * k, top: r.y * k, round: round * k, joined } : { width: 0, height: 0, top: 0, round: 0, joined }) || !on; } catch { blurs = false; }
  frosted = on; sending = false; if (was != blurs) tintGlass();
  if (again) { again = false; shapeGlass(); }
}
function tintGlass() {
  const st = document.body.style, on = glassy(), [cover, quiet] = clears[look.clearer] || clears.Dark;
  document.body.classList.toggle('glass', on);
  // Without a blur, sharp letters behind the island would mix with ours, so it turns nearly solid.
  if (on) { st.setProperty('--bg', `rgb(10 10 13/${blurs ? cover : .95})`); st.setProperty('--mut', quiet); } else st.removeProperty('--mut');
}
drawn.push(() => { tintGlass(); shapeGlass(); });
new ResizeObserver(shapeGlass).observe(isl); isl.addEventListener('transitionend', shapeGlass);
setInterval(() => { if (glassy()) shapeGlass(); }, 5000); // the battery saver may have come on
const glassRows = () => opt('Island', 'Black, or glass that softly shows the screen behind it', pick('skin', ['Black', 'Glass']))
  + (look.skin == 'Glass' ? opt('How clear', blurs ? 'Deep is easiest to read, Clear shows the most. Agent requests stay solid.' : 'Windows isn\u2019t blurring now, so Buddy stays nearly solid. Turn on Transparency effects in Windows, or turn off its battery saver.', pick('clearer', Object.keys(clears))) : '');
const looks = P.look; P.look = () => looks().replace('<h1>Look</h1>', '<h1>Look</h1>' + glassRows());
