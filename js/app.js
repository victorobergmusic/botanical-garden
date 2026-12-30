/* Botanical Garden – the interface. */
(function () {
'use strict';
const E = window.GardenEngine, $ = id => document.getElementById(id);
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SCALES = ['minor pentatonic', 'major pentatonic', 'dorian', 'lydian', 'open'];
const VOICES = { 0: ['Piano', 'muted with felt'], 1: ['String', 'plucked harp'], 2: ['Kalimba', 'metal on wood'], 3: ['Flute', 'breath, long notes'], 5: ['Sine', 'one pure tone'], 6: ['Analog', '24 dB low-pass'], 7: ['Pad', 'analog, slow'], 8: ['Bowl', 'crystal, long ring'], 9: ['Claves', 'two wood sticks'], 10: ['Tingsha', 'small cymbals'], 11: ['Log drum', 'hollow and low'], 12: ['Rattle', 'seeds in a pod'], 4: ['Mixed', ''] };
const KINDS = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12];
const TYPES = ['Vine', 'Bamboo', 'Dandelion', 'Water lily', 'Fern', 'Moss', 'Orchid'];
const HABIT = ['Micro-loop. Winds around the same cutting.', 'Stutter. One joint for every repeat.', 'Grains. Scatters the cutting on the wind.', 'Freeze. Floats and holds the note.', 'Tape. Unrolls the cutting backwards, or stops it.', 'Clicks. Crackle a few milliseconds long.', 'Spectral. The partials of the cutting open one by one.'];
const PAGES = [['garden', 'Garden'], ['source', 'Source'], ['plants', 'Plants'], ['climate', 'Climate'], ['herbarium', 'Herbarium']];
const MODES = [['ensemble', 'Instruments'], ['sampler', 'Sampler'], ['file', 'File']];
const LENS = [[60, '1:00'], [75, '1:15'], [90, '1:30'], [0, 'Free'], [-1, 'File']];
// The transparent video is a .mov written by this page, which claude.ai does not let through, so it is only offered outside of it.
const FILM = [['off', 'Audio'], ['garden', '+ garden'], ...(window.claude ? [] : [['overlay', '+ overlay']]), ['camera', '+ camera']], OVERLAY_MAX = 120;
const pct = v => Math.round(v * 100) + '', clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, props, ...kids) => { const n = document.createElement(tag); for (const k in props || {}) { if (k === 'class') n.className = props[k]; else if (k.startsWith('on')) n.addEventListener(k.slice(2), props[k]); else if (k in n && k !== 'role') n[k] = props[k]; else n.setAttribute(k, props[k]); } n.append(...kids.filter(k => k != null)); return n; };

/* ----- state ----- */
const KEY = 'botanical-garden-1';
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
const S = Object.assign({ seed: 338, auto: true, page: 'garden', night: false, trans: 0.16, bloom: 0.4, over: 0.8, place: 'middle', line: false, len: 75, film: 'off', layers: false, mode: 'ensemble', sound: null, added: [], mix: null, p: null }, saved, { film: 'off', page: 'garden' });
if (!Array.isArray(S.mix)) S.mix = [0, 1, 2, 3, ...S.added.map(i => 100 + i)];      // what plays in Mixed: built-in kinds, and 100 + the number of your own sounds
if (S.mode === 'file') S.mode = 'ensemble';        // a file is not kept between visits
if (S.len < 0) S.len = 75;
// Settings saved by the first, Swedish version keep working.
const OLD = { regn: 'rain', strom: 'stream', klipp: 'cutting', vaxt: 'growth', vind: 'wind', kretslopp: 'cycle', svaj: 'sway', dis: 'mist', eko: 'echo', host: 'autumn', volym: 'volume', natur: 'nature', vandring: 'wander', direkt: 'direct', slang: 'swing', ton: 'light' };
if (S.p) for (const k in OLD) if (k in S.p) { S.p[OLD[k]] = S.p[k]; delete S.p[k]; }
S.p = Object.assign({}, E.DEFAULTS, S.p || E.seedling(S.seed));
let saveT; const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, 300); };
const live = { plants: [], heads: [], sel: null, playing: false, clk: 1, arc: 0, level: 0, step: 0, touches: new Map(), at: 0 };
const arcSeconds = () => (S.len > 0 ? S.len : S.len < 0 && file ? file.sec : 75);

/* ----- audio ----- */
let ctx = null, node = null, send = () => {}, video = null, out = null, engineLocal = null;
let recState = null;
const tape = new Rec.Tape();
const garden = new Garden($('garden'));

async function audio() {
  if (ctx) { if (ctx.state !== 'running') await ctx.resume(); return; }
  if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch (e) {}  // audible even when the iPad is muted
  const AC = window.AudioContext || window.webkitAudioContext;
  ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 });
  const resumed = ctx.resume();
  out = ctx.createGain(); out.connect(ctx.destination);
  try {
    if (!ctx.audioWorklet) throw 0;
    try { await ctx.audioWorklet.addModule('js/engine.js'); }
    catch (e) { const src = await (await fetch('js/engine.js')).text(); await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); }
    node = new AudioWorkletNode(ctx, 'garden', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { seed: S.seed } });
    node.port.onmessage = e => receive(e.data); send = (m, t) => node.port.postMessage(m, t || []);
    node.onprocessorerror = () => toast('The sound engine stopped. Reload the page.');
  } catch (e) {                                   // fallback: the same engine on the main thread
    const eng = engineLocal = new E(ctx.sampleRate, S.seed); node = ctx.createScriptProcessor(2048, 0, 2);
    eng.recOut = (l, r, end) => receive(end ? { rec: 'end' } : { rec: 'data', l, r });
    node.onaudioprocess = ev => { eng.process(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1), 2048); receive({ s: eng.snapshot() }); };
    send = m => { if (m.k === 'rec' && m.time) m.at = eng.pos + Math.max(0, Math.round((m.time - ctx.currentTime) * ctx.sampleRate)); eng.message(m); };
  }
  node.connect(out); garden.colSec = 1024 / ctx.sampleRate;
  try { video = new Rec.Video(ctx, garden); out.connect(video.dest); } catch (e) { video = null; }
  send({ k: 'params', values: S.p }); send({ k: 'seed', seed: S.seed }); send({ k: 'auto', on: S.auto }); send({ k: 'arc', seconds: arcSeconds() }); sounds.forEach(sendSound); sendMode();
  await resumed;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume(); });

function receive(m) {
  if (m.rec === 'data') { if (recState) { recState.chunks.push([m.l, m.r]); recState.n += m.l.length; } return; }
  if (m.rec === 'end') { finishRec(); return; }
  const s = m.s; garden.push(s.env);
  for (let i = 0; i < s.hits.length; i += 2) garden.hit(s.hits[i], s.hits[i + 1]);
  for (let i = 0; i < s.notes.length; i += 2) { const n = Math.round(s.notes[i]); garden.note(NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1), s.notes[i + 1], n); }
  live.level = Math.max(live.level * 0.8, s.level); live.clk = s.clk; live.heads = s.heads; live.arc = s.arc; live.at = s.file;
  if (s.playing !== live.playing) { live.playing = s.playing; paintTop(); }
  if (s.plants) { live.plants = s.plants; if (live.sel && !s.plants.some(e => e.id === live.sel)) live.sel = null; paintPlants(); }
}
const setP = (name, value) => { S.p[name] = value; send({ k: 'param', name, value }); persist(); };

/* ----- sliders ----- */
const sliders = [];
function slider(root, o) {                        // o: name, get, set, min, max, step, fmt, note
  const min = o.min || 0, max = o.max == null ? 1 : o.max, fmt = o.fmt || pct;
  root.classList.add('sl'); if (o.note) root.classList.add('note');
  Object.entries({ role: 'slider', tabindex: 0, 'aria-label': o.name, 'aria-valuemin': min, 'aria-valuemax': max }).forEach(([k, v]) => root.setAttribute(k, v));
  const val = el('output'), bar = el('i'); root.replaceChildren(el('span', {}, o.name), val, bar, o.note ? el('small', {}, o.note) : '');
  const paint = () => { const v = o.get(); bar.style.setProperty('--f', clamp((v - min) / (max - min), 0, 1)); val.textContent = fmt(v); root.setAttribute('aria-valuenow', v); root.setAttribute('aria-valuetext', fmt(v)); };
  const put = v => { if (o.step) v = Math.round(v / o.step) * o.step; o.set(clamp(v, min, max)); paint(); };
  let d = null;
  root.addEventListener('pointerdown', e => { root.setPointerCapture(e.pointerId); const b = bar.getBoundingClientRect(); d = { x: e.clientX, v: o.get(), w: b.width, id: e.pointerId, moved: false, left: b.left }; root.classList.add('drag'); });
  root.addEventListener('pointermove', e => { if (!d || d.id !== e.pointerId) return; if (Math.abs(e.clientX - d.x) > 3) d.moved = true; if (d.moved) put(d.v + (e.clientX - d.x) / d.w * (max - min)); });
  const end = e => { if (!d) return; if (!d.moved && e.type === 'pointerup') put(min + clamp((e.clientX - d.left) / d.w, 0, 1) * (max - min)); d = null; root.classList.remove('drag'); };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  root.addEventListener('keydown', e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); put(o.get() + k * (o.step || (max - min) / 50)); } });
  root.paint = paint; paint(); return root;
}
const clockName = v => ['1/8', '1/6', '1/4', '1/3', '3/8', '1/2', '2/3', '3/4', '1/1'][Math.round(v * 8)];
const cuttingName = v => Math.round(16 * Math.pow(42, clamp(v * 0.75 + 0.125, 0, 1))) + ' ms';
const PARAMS = {
  tempo: { name: 'Tempo', min: 40, max: 140, step: 1, fmt: v => Math.round(v) + '' },
  rain: { name: 'Rain' }, cutting: { name: 'Cutting', fmt: cuttingName, note: 'How long a cutting the plants take from the stream.' },
  stream: { name: 'Stream', step: 0.125, fmt: clockName, note: 'The speed of time. Slow it down and pitch and resolution drop, while the echo gets longer.' },
  growth: { name: 'Growth', note: 'How fast the plants sprout, bloom and choose something new.' },
  cycle: { name: 'Cycle', note: 'What you hear flows back into the stream and can be drunk again.' },
  wind: { name: 'Wind', note: 'Slow waves mix the plants for you. Each one comes and goes in its own time.' },
  mist: { name: 'Mist', note: 'The space around you. More mist makes it larger and more blurred.' }, echo: { name: 'Echo', note: 'A dotted eighth that follows the stream and bounces from side to side.' },
  sway: { name: 'Sway', note: 'The pitch drifts, as on a worn tape.' }, autumn: { name: 'Autumn', note: 'The sound sheds its leaves: dropouts, skips and hiss.' }, volume: { name: 'Volume', note: 'Output level, in recordings too.' },
  register: { name: 'Register', step: 0.5, fmt: v => ['low', 'middle', 'high'][Math.round(v * 2)] }, light: { name: 'Light' }, nature: { name: 'Nature' }, wander: { name: 'Wander' },
  direct: { name: 'Source level' }, swing: { name: 'Swing' },
};
function pSlider(name, root, noNote) { const c = Object.assign({}, PARAMS[name], { get: () => S.p[name], set: v => { setP(name, v); if (name === 'tempo' || name === 'register') { paintMeta(); if (name === 'register') paintKeys(); } sliders.forEach(s => s !== root && s.pname === name && s.paint()); } }); if (noNote) delete c.note; root = slider(root || el('div'), c); root.pname = name; sliders.push(root); return root; }

/* ----- header ----- */
PAGES.forEach(([id, name], i) => $('tabs').append(el('button', { id: 't-' + id, onclick: () => go(id) }, el('b', {}, String(i + 1)), name)));
function go(id) { S.page = id; PAGES.forEach(([p]) => { $('p-' + p).hidden = p !== id; $('t-' + p).setAttribute('aria-current', p === id ? 'page' : 'false'); }); if (id === 'herbarium') paintTape(); if (id === 'plants') paintPlants(); stage(); }
// How the garden looks. While the overlay's own slider is moved, the screen shows the overlay's look for a moment.
let peek = 0, peekT; const view = () => garden.setLook({ bloom: peek ? S.over : S.bloom, over: S.over, place: S.place, line: S.line });
function paintLook() {
  const river = v => (v < 0.02 ? 'river' : v > 0.98 ? 'full bloom' : pct(v)), sl = o => slider(el('div'), o);
  $('look').replaceChildren(
    sl({ name: 'Bloom', get: () => S.bloom, set: v => { S.bloom = v; peek = 0; view(); persist(); }, fmt: river, note: 'From river to flowers. It changes the picture, never the sound.' }),
    sl({ name: 'Bloom in the overlay', get: () => S.over, set: v => { S.over = v; peek = 1; clearTimeout(peekT); peekT = setTimeout(() => { peek = 0; view(); }, 2500); view(); persist(); }, fmt: river, note: 'For + overlay. The garden shows it while you move this.' }),
    el('div', { class: 'lab' }, el('span', {}, 'Stream'), el('div', { class: 'seg' }, ...['low', 'middle', 'high'].map(p => el('button', { class: S.place === p ? 'on' : '', 'aria-pressed': S.place === p, disabled: !!recState, onclick: () => { S.place = p; view(); persist(); paintLook(); } }, p)))),
    el('div', { class: 'lab' }, el('span', {}, 'Outline in the overlay'), el('button', { class: 'b', 'aria-pressed': S.line, onclick: () => { S.line = !S.line; view(); persist(); paintLook(); } }, S.line ? 'on' : 'off')),
    sl({ name: 'Transparency of the pages', max: 0.8, get: () => S.trans, set: v => { S.trans = v; look(); persist(); }, fmt: v => Math.round(v * 100) + '%' }));
}
function openLook(on) { $('look').hidden = !on; $('view').setAttribute('aria-expanded', on); $('view').setAttribute('aria-pressed', on); if (on) paintLook(); }
$('view').onclick = () => openLook($('look').hidden);
addEventListener('pointerdown', e => { if (!$('look').hidden && !e.target.closest('#look, #view')) { openLook(false); if (e.target === $('garden')) e.stopPropagation(); } }, true);   // that tap only closes the panel
LENS.forEach(([v, t]) => $('len').append(el('button', { onclick: () => { S.len = v; send({ k: 'arc', seconds: arcSeconds() }); paintTop(); persist(); } }, t)));
FILM.forEach(([v, t]) => $('film').append(el('button', { onclick: () => setFilm(v) }, t)));
['rain', 'stream', 'cutting', 'growth', 'cycle', 'mist'].forEach(n => $('macros').append(pSlider(n, null, true)));

$('auto').onclick = () => { S.auto = !S.auto; send({ k: 'auto', on: S.auto }); paintTop(); persist(); };
$('play').onclick = $('start').onclick = async () => { await audio(); tape.stop(); if (recState) return stopRec(); send({ k: 'play', on: !live.playing }); $('start').hidden = true; };
$('night').onclick = () => { S.night = !S.night; look(); persist(); };
$('seed').onclick = async () => { S.seed = 1 + Math.floor(Math.random() * 9998); Object.assign(S.p, E.seedling(S.seed), { volume: S.p.volume }); S.added = []; S.mix = S.mix.filter(k => k < 100); if (S.p.voice !== 4 && !S.mix.includes(S.p.voice)) S.p.voice = 4; sendMode(); send({ k: 'params', values: S.p }); garden.clear(); send({ k: 'clear' }); send({ k: 'seed', seed: S.seed }); live.sel = null; persist(); paintAll(); await audio(); if (!live.playing && !recState) { $('start').hidden = true; tape.stop(); send({ k: 'play', on: true }); } };
$('rec').onclick = () => (recState ? stopRec() : startRec());

function paintTop() {
  $('top').classList.toggle('file', S.mode === 'file');
  $('auto').setAttribute('aria-pressed', S.auto); $('play').textContent = live.playing ? 'Stop' : 'Play'; $('play').setAttribute('aria-pressed', live.playing);
  [...$('len').children].forEach((b, i) => { b.classList.toggle('on', LENS[i][0] === S.len); b.setAttribute('aria-pressed', LENS[i][0] === S.len); b.hidden = LENS[i][0] < 0 && S.mode !== 'file'; });
  [...$('film').children].forEach((b, i) => { b.classList.toggle('on', FILM[i][0] === S.film); b.setAttribute('aria-pressed', FILM[i][0] === S.film); });
  $('rec').classList.toggle('live', !!recState); if (!recState) $('rec').textContent = 'Record';
  if (live.playing) $('start').hidden = true;
}
function paintMeta() { $('meta').replaceChildren(`Seed ${String(S.seed).padStart(4, '0')}`, el('span', {}, `, ${S.mode === 'file' && file ? 'a file' : S.mode === 'sampler' && sound() ? sound().name.toLowerCase() : voiceName().toLowerCase()} in ${NOTES[S.p.root]}, ${SCALES[S.p.scale]}`)); }
function look() {
  const r = document.documentElement; r.classList.toggle('night', S.night); r.style.setProperty('--t', Math.round((1 - S.trans) * 100) + '%'); $('night').setAttribute('aria-pressed', S.night);
  const c = getComputedStyle(r), g = k => c.getPropertyValue(k).trim(); garden.setColors({ night: S.night, bg: g('--bg'), ink: g('--ink'), water: g('--water'), leaf: g('--leaf'), soil: g('--soil'), red: g('--hot'), yel: g('--yel'), vio: g('--vio') }); view();
  document.querySelector('meta[name=theme-color]').content = g('--bg'); if ($('p-herbarium').hidden === false) paintTape();
}
function paintAll() { sliders.forEach(s => s.paint()); paintTop(); paintMeta(); paintSource(); paintKeys(); paintPlants(); }

/* ----- the garden: tap, drag, hold ----- */
const cv = $('garden'), drags = new Map();
cv.addEventListener('pointerdown', async e => {
  if (S.page !== 'garden' || e.clientY < $('top').offsetHeight) return;
  cv.setPointerCapture(e.pointerId); const hit = garden.near(e.clientX, e.clientY, live.plants), r = garden.toStream(e.clientX, e.clientY);
  const d = { x: e.clientX, y: e.clientY, t: performance.now(), plant: hit && hit.id, moved: false, r, touch: false }; drags.set(e.pointerId, d);
  if (!hit && r.inside) d.timer = setTimeout(() => hand(e.pointerId, d), 230);
});
function hand(pid, d) { d.touch = true; live.touches.set(pid, d.r); send({ k: 'touch', tid: pid, on: true, u: d.r.u, v: d.r.w }); }
cv.addEventListener('pointermove', e => {
  const d = drags.get(e.pointerId); if (!d) return; d.r = garden.toStream(e.clientX, e.clientY); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true;
  if (d.plant && d.moved) { const q = live.plants.find(x => x.id === d.plant); if (q) { q.u = d.r.u; q.v = d.r.v; send({ k: 'set', id: q.id, values: { u: q.u, v: q.v } }); } }
  else if (d.touch) { live.touches.set(e.pointerId, d.r); send({ k: 'touch', tid: e.pointerId, on: true, u: d.r.u, v: d.r.w }); }
  else if (d.moved && d.r.inside && !d.plant) { clearTimeout(d.timer); hand(e.pointerId, d); }
});
const up = async e => {
  const d = drags.get(e.pointerId); if (!d) return; drags.delete(e.pointerId); clearTimeout(d.timer);
  if (d.touch) { live.touches.delete(e.pointerId); send({ k: 'touch', tid: e.pointerId, on: false }); return; }
  if (e.type === 'pointercancel') return;
  if (d.plant) { if (d.moved) send({ k: 'capture', id: d.plant }); else { live.sel = live.sel === d.plant ? null : d.plant; paintPlants(); } return; }
  if (live.sel) { live.sel = null; paintPlants(); return; }
  if (live.plants.length >= E.MAX_PLANTS) return toast('There is room for eight plants. Dig one up first.');
  if (!ctx) { await audio(); send({ k: 'play', on: true }); $('start').hidden = true; }
  send({ k: 'add', u: d.r.u, v: d.r.v, type: null });
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());

/* ----- plants ----- */
const setE = (e, values) => { Object.assign(e, values); send({ k: 'set', id: e.id, values }); };
const semiToV = s => (E.PITCHES.indexOf(s) + 0.5) / E.PITCHES.length;
function pitchBox(e) { const o = el('output', {}, semiText(e.semi)), mv = d => { const i = clamp(E.PITCHES.indexOf(e.semi) - d, 0, E.PITCHES.length - 1); e.semi = E.PITCHES[i]; setE(e, { v: semiToV(e.semi) }); o.textContent = semiText(e.semi); }; return el('div', { class: 'pm' }, el('button', { onclick: () => mv(-1), 'aria-label': 'Lower' }, '-'), o, el('button', { onclick: () => mv(1), 'aria-label': 'Higher' }, '+')); }
const semiText = s => (s > 0 ? '+' : '') + s;
function lenBox(e) { const o = el('output', {}, e.len16), mv = d => { setE(e, { len16: clamp(e.len16 + d, 2, 16) }); o.textContent = e.len16; paintPlants(true); }; return el('div', { class: 'pm' }, el('button', { onclick: () => mv(-1), 'aria-label': 'Shorter' }, '-'), o, el('button', { onclick: () => mv(1), 'aria-label': 'Longer' }, '+')); }
function steps(e) { const box = el('div', { class: 'steps' }); box.eid = e.id; for (let i = 0; i < 16; i++) box.append(el('button', { class: (e.pat[i] ? 'hit ' : '') + (i >= e.len16 ? 'off' : ''), 'aria-label': 'Step ' + (i + 1), 'aria-pressed': !!e.pat[i], onclick: ev => { e.pat[i] = e.pat[i] ? 0 : 1; ev.currentTarget.classList.toggle('hit'); setE(e, { pat: e.pat }); } })); return box; }
let busy = false, stale = false; addEventListener('pointerdown', e => { busy = !!e.target.closest('.sl, #insp, #p-plants'); }, true);
const release = () => setTimeout(() => { busy = false; if (stale) paintPlants(); }, 60); addEventListener('pointerup', release, true); addEventListener('pointercancel', release, true);
function paintPlants(force) {
  if (busy && !force) { stale = true; return; }  // never redraw under a finger, or the tap is lost
  stale = false;
  const box = $('insp'), e = live.plants.find(x => x.id === live.sel); const wasHidden = box.hidden; box.hidden = !e;
  if (e && S.page === 'garden') {
    const n = live.plants.indexOf(e) + 1, top = box.scrollTop;
    const sl = (name, k, max) => slider(el('div'), { name, max: max || 1, get: () => e[k], set: v => setE(e, { [k]: v }) });
    box.replaceChildren(
      el('header', {}, el('h2', {}, `${n} ${TYPES[e.type]}`), el('button', { class: 'b', onclick: () => { live.sel = null; paintPlants(true); } }, 'Close')),
      e.wait ? el('p', { class: 'wave' }, 'Waiting for the next sound in the stream') : el('div', { class: 'wave', 'aria-hidden': 'true' }, ...(e.wave || []).map(w => { const u = el('u'); u.style.height = clamp(Math.sqrt(w) * 130, 4, 100) + '%'; return u; })),
      el('div', { class: 'types' }, ...TYPES.map((t, i) => el('button', { class: i === e.type ? 'on' : '', 'aria-pressed': i === e.type, onclick: () => { setE(e, { type: i }); paintPlants(true); } }, t))), el('p', { class: 'habit' }, HABIT[e.type]),
      el('div', { class: 'lab' }, el('span', {}, 'Pitch'), pitchBox(e)), steps(e), el('div', { class: 'lab' }, el('span', {}, 'Steps in the cycle'), lenBox(e)),
      sl('Length', 'size'), sl('Chance', 'prob'), sl('Drinks anew', 'renew'), sl('Level', 'level'), sl('Pan', 'pan'),
      el('div', { class: 'btns' }, el('button', { class: 'b', onclick: () => send({ k: 'capture', id: e.id }) }, 'Drink again'), el('button', { class: 'b', onclick: () => send({ k: 'shuffle', id: e.id }) }, 'New rhythm'),
        el('button', { class: 'b', 'aria-pressed': e.mute, onclick: () => { setE(e, { mute: !e.mute }); paintPlants(true); } }, 'Mute'), el('button', { class: 'b', onclick: () => send({ k: 'remove', id: e.id }) }, 'Dig up')),
      S.auto ? el('button', { class: 'b', style: 'width:100%;margin-top:8px', 'aria-pressed': !e.held, onclick: () => { if (e.held) send({ k: 'free', id: e.id }); else setE(e, {}); } }, e.held ? 'Let it grow wild' : 'Growing wild') : null);
    box.scrollTop = top;
  }
  if (wasHidden !== box.hidden) stage();
  if (S.page === 'plants') {
    const t = el('div', { class: 'tbl' }, ...['', 'Species', 'Pitch', 'Chance', 'Level', 'Steps', 'Pattern', ''].map(h => el('div', { class: 'h' }, h)));
    for (const e of live.plants) t.append(
      el('div', {}, el('button', { class: 'chk', 'aria-pressed': !e.mute, 'aria-label': 'On', onclick: () => { setE(e, { mute: !e.mute }); paintPlants(true); } }, e.mute ? '' : 'x')),
      el('div', {}, el('button', { class: 'b', style: 'width:100%', onclick: () => { setE(e, { type: (e.type + 1) % 7 }); paintPlants(true); } }, TYPES[e.type])),
      el('div', {}, pitchBox(e)), slider(el('div'), { name: '', get: () => e.prob, set: v => setE(e, { prob: v }) }), slider(el('div'), { name: '', get: () => e.level, set: v => setE(e, { level: v }) }),
      el('div', {}, lenBox(e)), steps(e), el('button', { class: 'x', 'aria-label': 'Dig up', onclick: () => send({ k: 'remove', id: e.id }) }, '×'));
    if (!live.plants.length) t.append(el('div', { class: 'empty' }, 'Nothing grows here yet. Tap in the garden, or plant something here.'));
    $('p-plants').replaceChildren(el('h2', {}, 'Plants'), el('div', { class: 'scroll' }, t), el('div', { class: 'bar', style: 'margin-top:14px' }, el('button', { class: 'b', disabled: live.plants.length >= E.MAX_PLANTS, onclick: async () => { await audio(); send({ k: 'add', u: 0.1 + Math.random() * 0.6, v: 0.56, type: null }); } }, 'Plant'), el('button', { class: 'b', onclick: () => send({ k: 'clear' }) }, 'Clear the garden')));
  }
}

/* ----- source ----- */
const source = $('p-source'), voiceBox = el('div', { class: 'voices' }), rootBox = el('div', { class: 'pick' }), scaleBox = el('div', { class: 'pick' }), keyBox = el('div', { class: 'keys' });
const modeBox = el('div', { class: 'seg modes', role: 'group', 'aria-label': 'What flows into the stream' });
source.append(el('div', {}, el('h2', {}, 'Source'), modeBox, voiceBox), el('div', {}, rootBox, scaleBox, el('div', { class: 'grid2' }, ...['rain', 'wander', 'nature', 'register', 'light', 'direct', 'tempo', 'swing'].map(n => pSlider(n, null, true)))), keyBox);
function paintSource() {
  modeBox.replaceChildren(...MODES.map(([m, t]) => el('button', { class: S.mode === m ? 'on' : '', 'aria-pressed': S.mode === m, onclick: () => setMode(m) }, t)));
  if (S.mode === 'sampler') paintSampler(); else if (S.mode === 'file') paintFile();
  else {
    // The name plays an instrument alone. The box decides whether it takes part in Mixed.
    const own = sounds.filter(s => S.added.includes(s.id)), all = [...KINDS, ...own.map(s => 100 + s.id)], n = all.filter(k => S.mix.includes(k)).length, alone = v => () => { setP('voice', v); paintSource(); paintMeta(); };
    const row = (v, a, b) => { const on = S.mix.includes(v), sel = S.p.voice === v; return el('div', { class: 'vrow' + (sel ? ' on' : '') }, el('button', { class: 'tick', role: 'checkbox', 'aria-checked': on, 'aria-label': `${a} in Mixed`, onclick: () => { S.mix = on ? S.mix.filter(k => k !== v) : [...S.mix, v]; if (S.p.voice !== 4) setP('voice', 4); sendMode(); persist(); paintSource(); paintMeta(); } }, on ? '[x]' : '[ ]'), el('button', { 'aria-pressed': sel, onclick: alone(v) }, el('b', {}, a), b)); };
    voiceBox.replaceChildren(el('div', { class: 'vrow all' + (S.p.voice === 4 ? ' on' : '') }, el('button', { 'aria-pressed': S.p.voice === 4, onclick: alone(4) }, el('b', {}, 'Mixed'), n ? `${n} of ${all.length} play together` : 'none ticked, only nature')), el('div', { class: 'vlist' }, ...KINDS.map(k => row(k, ...VOICES[k])), ...own.map(s => row(100 + s.id, s.name, s.pitched ? 'yours, tuned' : 'yours'))));
  }
  rootBox.replaceChildren(...NOTES.map((n, i) => el('button', { class: S.p.root === i ? 'on' : '', onclick: () => { setP('root', i); paintSource(); paintMeta(); paintKeys(); } }, n)));
  scaleBox.replaceChildren(...SCALES.map((n, i) => el('button', { class: S.p.scale === i ? 'on' : '', onclick: () => { setP('scale', i); paintSource(); paintMeta(); paintKeys(); } }, n)));
}
function paintKeys() { const sc = E.SCALES[S.p.scale]; keyBox.replaceChildren(...Array.from({ length: 15 }, (_, d) => { const k = el('button', { class: d % sc.length === 0 ? 'root' : '' }, NOTES[(S.p.root + sc[d % sc.length]) % 12]); k.deg = d; return k; })); }
const held = new Map();
const strike = async (e, first) => { const k = document.elementFromPoint(e.clientX, e.clientY), b = k && k.closest('.keys button'), old = held.get(e.pointerId); if (b === old && !first) return; if (old) old.classList.remove('hit'); held.set(e.pointerId, b); if (!b) return; b.classList.add('hit'); await audio(); send({ k: 'note', deg: b.deg, vel: 0.6 + 0.35 * clamp((e.clientY - b.getBoundingClientRect().top) / b.offsetHeight, 0, 1) }); };
keyBox.addEventListener('pointerdown', e => { keyBox.setPointerCapture(e.pointerId); strike(e, true); }); keyBox.addEventListener('pointermove', e => { if (held.has(e.pointerId)) strike(e); });
['pointerup', 'pointercancel'].forEach(t => keyBox.addEventListener(t, e => { const b = held.get(e.pointerId); if (b) b.classList.remove('hit'); held.delete(e.pointerId); }));

/* ----- the sampler: your own sound from the microphone ----- */
let sounds = [], mic = null, file = null;
const sound = () => sounds.find(s => s.id === S.sound) || null;
const noteName = m => NOTES[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);
function setMode(m) { if (mic || recState && S.len < 0) return; S.mode = m; if (m !== 'file' && S.len < 0) S.len = 75; sendMode(); persist(); paintSource(); paintMeta(); paintTop(); }
const voiceName = () => { const v = S.p.voice, s = v >= 100 && sounds.find(q => q.id === v - 100); return s ? s.name : (VOICES[v] || VOICES[4])[0]; };
function sendMode() { send({ k: 'use', current: S.sound || 0, added: S.added.filter(i => S.mix.includes(100 + i)), mixed: S.mix.filter(k => k < 100) }); send({ k: 'mode', mode: S.mode === 'file' && file ? 2 : S.mode === 'sampler' && sound() ? 1 : 0 }); }
function sendSound(s) { const d = Ear.cut(s); send({ k: 'sound', sound: s.id, data: d, sr: s.sr, base: Ear.base(s), hold: s.hold }, [d.buffer]); }
let soundT; const changed = s => { sendSound(s); clearTimeout(soundT); soundT = setTimeout(() => Ear.bank.put(s), 400); };
async function sample() {
  if (mic) return mic.stop && mic.stop();
  if (recState) return toast('Finish the recording first.');
  if (sounds.length >= 6) return toast('There is room for six sounds. Delete one first.');
  mic = { level: 0, sec: 0, stop: null }; const wasPlaying = live.playing; await audio(); tape.stop(); send({ k: 'play', on: false }); out.gain.value = 0; paintSource();
  const done = msg => { mic = null; out.gain.value = 1; if (wasPlaying) send({ k: 'play', on: true }); paintSource(); if (msg) toast(msg); };
  let end; const finish = () => {
    if (!end) return; const raw = end(); end = null; const data = Ear.tidy(raw, ctx.sampleRate);
    if (!data) return done('Nothing was heard. Try again, a little closer.');
    const p = Ear.pitch(data, ctx.sampleRate), pitched = p.midi != null && p.conf >= 0.4, id = Math.max(0, ...sounds.map(s => s.id)) + 1;
    const s = { id, name: `Sound ${id}`, data, sr: ctx.sampleRate, midi: p.midi, pitched, corr: 0, oct: 0, a: 0, b: 1, hold: clamp(data.length / ctx.sampleRate, 0.1, 2.5) };
    sounds.push(s); S.sound = id; S.mode = 'sampler'; Ear.bank.put(s); sendSound(s); sendMode(); persist(); done(); paintMeta(); hear();
  };
  try { end = await Ear.listen(ctx, (l, t) => { if (mic) { mic.level = Math.max(l, mic.level * 0.8); mic.sec = t; } }, finish); mic.stop = finish; paintSource(); }
  catch (e) { done(e && e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this page and tap Sample again.' : 'No microphone is available here. Open the instrument in Safari.'); }
}
const hear = () => { audio(); send({ k: 'note', midi: 60, vel: 1, kind: 100 + S.sound }); };
// Adding a sound puts it among the instruments of this patch. A new seed starts from the built-in ones again.
function toggleAdded(s) {
  const has = S.added.includes(s.id); S.added = has ? S.added.filter(i => i !== s.id) : [...S.added, s.id]; S.mix = S.mix.filter(k => k !== 100 + s.id); if (!has) S.mix.push(100 + s.id);
  if (has) { if (S.p.voice === 100 + s.id) setP('voice', 4); } else { setP('voice', 100 + s.id); S.mode = 'ensemble'; }
  sendMode(); persist(); paintSource(); paintMeta(); paintTop(); toast(has ? `${s.name} is no longer an instrument here.` : `${s.name} is now an instrument in this patch. Choose Mixed to hear it with the others.`);
}
function wave(d, a, b) { const p = Ear.peaks(d, 60); return el('div', { class: 'wave', 'aria-hidden': 'true' }, ...[...p].map((v, i) => { const u = el('u'); u.style.height = clamp(Math.sqrt(v) * 120, 4, 100) + '%'; if (i / 60 < a || i / 60 >= b) u.style.opacity = 0.25; return u; })); }
function stepper(text, get, mv) { const o = el('output', {}, get()); return el('div', { class: 'lab' }, el('span', {}, text), el('div', { class: 'pm' }, el('button', { 'aria-label': `${text} down`, onclick: () => { mv(-1); o.textContent = get(); } }, '-'), o, el('button', { 'aria-label': `${text} up`, onclick: () => { mv(1); o.textContent = get(); } }, '+'))); }
function paintSampler() {
  const s = sound(), kids = [];
  if (mic) kids.push(el('p', { class: 'habit' }, mic.stop ? 'Make a sound: a hum, a glass, a spoon. One clear note works best.' : 'Waiting for the microphone.'), el('div', { class: 'meter' }, el('u', { id: 'mic' })), el('button', { class: 'b rec wide', disabled: !mic.stop, onclick: sample }, 'Done'), el('p', { class: 'habit', id: 'mict' }, ''));
  else {
    kids.push(el('button', { class: 'b rec wide', onclick: sample }, s ? 'Sample a new sound' : 'Sample a sound'));
    if (!s) kids.push(el('p', { class: 'habit' }, 'Record up to six seconds with the microphone. The silence is trimmed, the pitch is found and the sound is tuned, so C on the keys is a true C. The garden goes quiet while you record.'));
    else {
      const cents = s.midi == null ? 0 : Math.round((s.midi - Math.round(s.midi)) * 100), say = el('p', { class: 'habit' });
      const tell = () => { say.textContent = !s.pitched ? 'Played without tuning. Middle C is the sound as you recorded it.' : `Heard ${noteName(s.midi + s.corr)}${Math.abs(cents) > 2 ? `, ${Math.abs(cents)} cents ${cents > 0 ? 'sharp' : 'flat'}` : ''}. Tuned so that C is a true C.`; }; tell();
      if (sounds.length > 1) kids.push(el('div', { class: 'pick' }, ...sounds.map(q => el('button', { class: q === s ? 'on' : '', 'aria-pressed': q === s, onclick: () => { S.sound = q.id; sendMode(); persist(); paintSource(); paintMeta(); hear(); } }, q.name))));
      const w = el('div', {}, wave(s.data, s.a, s.b)), trim = () => w.replaceChildren(wave(s.data, s.a, s.b)), sec = s.data.length / s.sr, at = v => (v * sec).toFixed(2) + ' s';
      kids.push(w, say, el('div', { class: 'btns', style: 'margin:0 0 6px' }, el('button', { class: 'b', onclick: hear }, 'Hear C'), s.midi == null ? el('button', { class: 'b', disabled: true }, 'No clear pitch') : el('button', { class: 'b', 'aria-pressed': s.pitched, onclick: () => { s.pitched = !s.pitched; changed(s); paintSource(); hear(); } }, 'Tuned')),
        el('button', { class: 'b wide', 'aria-pressed': S.added.includes(s.id), onclick: () => toggleAdded(s) }, S.added.includes(s.id) ? 'Remove from instruments' : 'Add to instruments'),
        s.pitched ? stepper('Heard note', () => noteName(s.midi + s.corr), d => { s.corr = clamp(s.corr + d, -12, 12); changed(s); tell(); hear(); }) : null,
        stepper('Octave', () => semiText(s.oct), d => { s.oct = clamp(s.oct + d, -3, 3); changed(s); hear(); }),
        slider(el('div'), { name: 'Start', max: 0.95, fmt: at, get: () => s.a, set: v => { s.a = Math.min(v, s.b - 0.03); changed(s); trim(); } }), slider(el('div'), { name: 'End', min: 0.05, fmt: at, get: () => s.b, set: v => { s.b = Math.max(v, s.a + 0.03); changed(s); trim(); } }),
        slider(el('div'), { name: 'Note length', min: 0.05, max: 6, fmt: v => v.toFixed(2) + ' s', get: () => s.hold, set: v => { s.hold = v; changed(s); } }),
        el('button', { class: 'b wide', onclick: () => { const was = S.added.includes(s.id), voice = S.p.voice; sounds = sounds.filter(q => q !== s); clearTimeout(soundT); Ear.bank.del(s.id); S.sound = sounds.length ? sounds[sounds.length - 1].id : null; S.added = S.added.filter(i => i !== s.id); if (voice === 100 + s.id) setP('voice', 4); send({ k: 'sound', sound: s.id, data: null }); sendMode(); persist(); paintSource(); paintMeta(); toast(`${s.name} deleted.`, [['Undo', () => { sounds.push(s); sounds.sort((a, b) => a.id - b.id); Ear.bank.put(s); S.sound = s.id; if (was) { S.added.push(s.id); setP('voice', voice); } sendSound(s); sendMode(); persist(); paintSource(); paintMeta(); }]]); } }, 'Delete this sound'));
    }
  }
  voiceBox.replaceChildren(...kids.filter(Boolean));
}

/* ----- a file, played through the garden ----- */
const picker = el('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.m4a,.aac,.aif,.aiff,.flac', hidden: true, id: 'picker' }); document.body.append(picker);
picker.onchange = () => { const f = picker.files[0]; picker.value = ''; if (f) load(f); };
async function load(f) {
  await audio(); if (recState) return toast('Finish the recording first.');
  toast(`Opening ${f.name}.`, null, 60000); let b;
  try { b = await ctx.decodeAudioData(await f.arrayBuffer()); } catch (e) { return toast('That file could not be read. Try an MP3 or WAV.'); }
  if (b.duration > 480) return toast('The file is longer than eight minutes. Choose a shorter one.');
  const n = b.length, L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L, l = new Int16Array(n), r = new Int16Array(n); let pk = 0, sq = 0;
  for (let i = 0; i < n; i++) { const x = L[i], y = R[i], m = Math.max(Math.abs(x), Math.abs(y)); if (m > pk) pk = m; sq += (x * x + y * y) / 2; l[i] = clamp(x, -1, 1) * 32767; r[i] = clamp(y, -1, 1) * 32767; }
  if (pk < 0.0005) return toast('That file is silent.');
  file = { name: f.name.replace(/\.[^.]+$/, ''), sec: b.duration, start: 0, pk: Ear.peaks(L, 400), loop: file ? file.loop : true, along: file ? file.along : false };
  send({ k: 'file', l, r, loop: file.loop, along: file.along, gain: Math.min(0.72 / pk, 0.11 / Math.sqrt(sq / n)) }, [l.buffer, r.buffer]);
  S.mode = 'file'; live.at = 0; sendMode(); send({ k: 'play', on: true }); $('start').hidden = true; hideToast(); paintSource(); paintMeta(); paintTop();
}
function paintFile() {
  const pick = el('button', { class: 'b wide' + (file ? '' : ' rec'), onclick: () => (recState ? toast('Finish the recording first.') : picker.click()) }, file ? 'Choose another file' : 'Choose a file');
  if (!file) return voiceBox.replaceChildren(pick, el('p', { class: 'habit' }, 'An MP3 or WAV, up to eight minutes. It takes the place of the ensemble: it flows down the stream, and the plants and the climate work on it. The file stays on your iPad.'));
  const c = el('canvas', { id: 'fwave', class: 'fwave', 'aria-label': 'Tap to choose where the file starts' }), t = v => mmss(v);
  c.onclick = e => { if (recState) return; file.start = clamp(e.offsetX / c.clientWidth, 0, 0.995) * file.sec; live.at = file.start; send({ k: 'seek', at: file.start }); };
  const flip = (name, k) => el('button', { class: 'b', 'aria-pressed': file[k], onclick: () => { file[k] = !file[k]; send({ k: 'fileset', values: { [k]: file[k] } }); paintSource(); } }, name);
  voiceBox.replaceChildren(el('p', { class: 'fname' }, file.name), c, el('p', { class: 'habit', id: 'ftime' }, t(live.at)), slider(el('div'), { name: 'Dry / wet', fmt: v => (v <= 0.004 ? 'dry' : v >= 0.996 ? 'wet' : Math.round(v * 100) + '% wet'), get: () => S.p.mix, set: v => setP('mix', v < 0.01 ? 0 : v > 0.99 ? 1 : v) }), el('p', { class: 'habit' }, 'Dry is the file as it is, past the whole garden. Wet is only what the plants make of it.'), el('div', { class: 'btns', style: 'margin:0 0 10px' }, flip('Loop', 'loop'), flip('Ensemble joins', 'along')), pick,
    el('p', { class: 'habit' }, 'Tap the waveform to set where it starts. Choose File as the length to record it to the end.'));
  drawFile();
}
function drawFile() {
  const c = $('fwave'); if (!c || !file) return; const w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d'), cs = getComputedStyle(document.documentElement);
  if (c.width !== w * 2) { c.width = w * 2; c.height = h * 2; } g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = cs.getPropertyValue('--ink');
  for (let x = 0; x < w; x += 3) { const v = Math.max(1, Math.sqrt(file.pk[Math.floor(x / w * 400)]) * (h - 8)); g.globalAlpha = x / w * file.sec < file.start ? 0.3 : 1; g.fillRect(x, (h - v) / 2, 2, v); }
  g.globalAlpha = 1; g.fillRect(file.start / file.sec * w, 0, 2, h); g.fillStyle = cs.getPropertyValue('--hot'); g.fillRect(live.at / file.sec * w, 0, 2, h);
  const q = $('ftime'), s = `${mmss(live.at)} of ${mmss(file.sec)}`; if (q && q.textContent !== s) q.textContent = s;
}

/* ----- climate ----- */
const meter = el('u'), mistBox = el('div', { class: 'order' });
function paintMist() { const on = !!S.p.mistLast; mistBox.replaceChildren(el('button', { class: 'b', 'aria-pressed': on, onclick: () => { setP('mistLast', on ? 0 : 1); paintMist(); } }, 'Mist last')); }
paintMist();
$('p-climate').append(el('h2', {}, 'Climate'), el('div', { class: 'meter', 'aria-hidden': 'true' }, meter), el('div', { class: 'grid2' }, ...['stream', 'cutting', 'growth', 'wind', 'cycle', 'echo', 'mist', 'sway', 'autumn', 'volume'].map(n => (n === 'mist' ? el('div', {}, pSlider(n), mistBox) : pSlider(n)))));

/* ----- recording ----- */
async function setFilm(v) {
  if (recState) return; await audio();
  if (v !== 'off' && v !== 'overlay' && (!video || !Rec.Video.mime())) return toast('This browser cannot record video.');
  const cam = $('cam');
  if (v === 'camera') { try { cam.srcObject = await video.camera(true); cam.hidden = false; await cam.play().catch(() => {}); } catch (e) { cam.hidden = true; S.film = 'off'; paintTop(); return toast('The camera is not available here. Allow it in the browser, or film the garden instead.'); } }
  else { if (video) video.camera(false); cam.hidden = true; cam.srcObject = null; }
  S.film = v; paintTop();
}
$('cam').onclick = () => { if (recState) return; video.facing = video.facing === 'user' ? 'environment' : 'user'; setFilm('camera'); };
let wake = null;
async function startRec() {
  if (mic) return; await audio(); if (recState) return; hideToast();
  const secs = S.len < 0 ? file.sec - file.start + 6 : S.len;
  if (tape.tracks.length >= tape.MAX) return toast('All six tracks are full. Remove one in the Herbarium.', [['Open', () => go('herbarium')]]);
  recState = { chunks: [], n: 0, len: secs, video: false, over: S.layers && tape.tracks.some(t => !t.mute) };
  const at = ctx.currentTime + 0.12;
  if (S.film === 'overlay') { try { recState.ov = new Overlay.Film(garden, OVERLAY_MAX); recState.at = at; if (!secs || secs > OVERLAY_MAX) toast('The overlay video covers the first two minutes. The sound records to the end.', null, 8000); } catch (e) { toast('The overlay could not start. Audio is recording as usual.'); } }
  else if (S.film !== 'off' && video) { try { video.start(S.film); recState.video = true; } catch (e) { toast('The video could not start. Audio is recording as usual.'); } }
  garden.meadow = []; paintLook();                 // a postcard begins with an empty meadow
  tape.stop(); if (recState.over) tape.play(ctx, out, 0, at);
  send({ k: 'rec', time: at, seconds: secs, file: S.len < 0 }); $('start').hidden = true; paintTop();
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}
}
function stopRec() { if (recState && !recState.stopping) { recState.stopping = true; send({ k: 'recstop' }); } }
async function finishRec() {
  const r = recState; if (!r) return; recState = null; paintLook(); tape.stop(); if (wake) { wake.release().catch(() => {}); wake = null; }
  if (!S.layers) tape.tracks.forEach(t => { t.mute = true; });
  const t = tape.add(`seed ${String(S.seed).padStart(4, '0')}`, r.chunks, ctx.sampleRate); live.track = t; paintTop();
  if (r.video) { await new Promise(q => setTimeout(q, 250)); t.video = await video.stop(); Rec.store.put(t); }
  if (r.ov) developing = developing.then(() => develop(t, r.ov));
  if (S.page === 'herbarium') paintTape();
  if (!r.ov) toast(`Recorded, ${mmss(t.b)}.`, [['Listen', () => { go('herbarium'); playTape(t); }], ['Save WAV', () => exportWav(t)], t.video && ['Save video', () => exportVideo(t)]].filter(Boolean), 20000);
}
// The pictures of a transparent video are made after the take. One at a time.
let developing = Promise.resolve();
async function develop(t, film) {
  let awake = null; try { awake = await navigator.wakeLock.request('screen'); } catch (e) {}      // a sleeping iPad stops the work
  const say = p => { if (!recState) toast(`Recorded, ${mmss(t.b)}. Making the overlay video, ${Math.round(p * 100)}%. Keep the garden open.`, null, 30000); }; say(0);
  try {
    t.video = await film.develop(t.l, t.r, t.sr, say); await Rec.store.put(t);
    const kept = await Rec.store.get(t.id); if (kept && kept.video && kept.video.size === t.video.size) { t.video = kept.video; Overlay.clear(); } if (S.page === 'herbarium') paintTape();
    toast(`The overlay video is ready, ${Math.max(1, Math.round(t.video.size / 1e6))} MB.`, [['Save overlay', () => exportVideo(t)], ['Save WAV', () => exportWav(t)]], 30000);
  } catch (e) { toast('The overlay video could not be made. The sound is in the Herbarium.'); }
  if (awake) awake.release().catch(() => {});
}
const fname = (t, ext) => `botanical-garden-${(t ? t.name : 'mix').replace(/\s+/g, '-')}-${new Date().toLocaleDateString('sv-SE')}${t ? '-' + t.id : ''}.${ext}`;
const why = e => (e && (e.name === 'AbortError' || e.code === 'declined') ? 'Nothing was saved.' : e && e.name === 'NotAllowedError' ? 'Your file is ready.' : (e && !e.code && !(e instanceof DOMException) && e.message) || 'The file could not be saved.');
async function deliver(blob, name) { try { toast(await Rec.save(blob, name)); } catch (e) { toast(why(e), [[e && e.name === 'NotAllowedError' ? 'Save' : 'Try again', () => deliver(blob, name)]]); } }
async function exportWav(t) { const plain = t && !t.a && !t.fin && !t.fout && !t.rev && t.gain === 1 && t.b >= t.l.length / t.sr - 0.001; const b = plain ? Rec.wav(t.l, t.r, t.sr) : await tape.bounce(t); if (!b) return toast('No track is switched on.'); return deliver(b, fname(t, 'wav')); }
const exportVideo = t => deliver(t.video, fname(t, t.video.type.includes('quicktime') ? 'mov' : t.video.type.includes('mp4') ? 'mp4' : 'webm'));

/* ----- tracks ----- */
let headAt = 0, only = null;
async function playTape(t) { await audio(); if (live.playing && !recState) send({ k: 'play', on: false }); only = t || null; tape.play(ctx, out, t ? t.at : headAt, 0, t); paintTape(); }
function spanSec() { return Math.max(95, Math.ceil((Math.max(0, ...tape.tracks.map(t => t.at + t.b - t.a)) + 6) / 15) * 15); }
function paintTape() {
  const p = $('p-herbarium'), sel = live.track && tape.tracks.includes(live.track) ? live.track : (live.track = tape.tracks[tape.tracks.length - 1] || null), playing = !!tape.playing;
  const lanes = el('div', { id: 'lanes' });
  if (tape.tracks.length) lanes.append(el('div', { class: 'lane', style: 'height:26px' }, el('div'), el('canvas', { id: 'ruler' })));
  for (const t of tape.tracks) {
    const c = el('canvas'); c.track = t;
    lanes.append(el('div', { class: 'lane' + (t === sel ? ' sel' : '') }, el('div', {}, el('button', { class: 'chk', 'aria-pressed': !t.mute, 'aria-label': 'On', onclick: () => { t.mute = !t.mute; tape.update(t); paintTape(); } }, t.mute ? '' : 'x'), el('button', { class: 'nm', onclick: () => { live.track = t; paintTape(); } }, `${t.id} ${t.name}`)), c));
    laneDrag(c, t);
  }
  p.replaceChildren(el('h2', {}, 'Herbarium'),
    el('div', { class: 'bar' }, el('button', { class: 'b', disabled: !tape.tracks.length, onclick: () => { if (tape.playing) { headAt = 0; tape.stop(); paintTape(); } else playTape(); } }, playing ? 'Stop tracks' : 'Play tracks'),
      el('button', { class: 'b', 'aria-pressed': S.layers, onclick: () => { S.layers = !S.layers; persist(); paintTape(); } }, 'Layer takes'),
      el('button', { class: 'b', disabled: !tape.tracks.some(t => !t.mute), onclick: () => exportWav(null) }, 'Save mix as WAV'),
      tape.undo ? el('button', { class: 'b', onclick: () => { tape.restore(); paintTape(); } }, 'Undo removal') : null,
      el('span', { style: 'color:var(--mute)' }, S.layers ? 'Tracks that are on play along while you record the next one.' : 'Each recording is pressed as a postcard of its own.')),
    tape.tracks.length ? lanes : el('p', { class: 'empty' }, 'Your recordings are pressed here. Tap Record at the top right.'),
    sel ? el('div', { class: 'clip' }, ...[['Level', 'gain', 1.5, pct], ['Fade in', 'fin', 10, v => v.toFixed(1) + ' s'], ['Fade out', 'fout', 15, v => v.toFixed(1) + ' s'], ['Starts at', 'at', 60, v => v.toFixed(1) + ' s']].map(([name, k, max, fmt]) => slider(el('div'), { name, max, fmt, get: () => sel[k], set: v => { sel[k] = v; tape.update(sel); drawLanes(); } })),
      el('div', { class: 'btns' }, el('button', { class: 'b', onclick: () => playTape(sel) }, 'Listen'), el('button', { class: 'b', onclick: () => exportWav(sel) }, 'Save WAV'), sel.video ? el('button', { class: 'b', onclick: () => exportVideo(sel) }, 'Save video') : null,
        el('button', { class: 'b', 'aria-pressed': sel.rev, onclick: () => { sel.rev = !sel.rev; tape.update(sel); paintTape(); } }, 'Reverse'), el('button', { class: 'b', onclick: () => { Object.assign(sel, { a: 0, b: sel.l.length / sel.sr, fin: 0, fout: 0 }); tape.update(sel); paintTape(); } }, 'Reset clip'),
        el('button', { class: 'b', onclick: () => { tape.stop(); tape.remove(sel); live.track = null; paintTape(); } }, 'Remove'))) : '');
  drawLanes();
}
function laneDrag(c, t) {
  let d = null;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); live.track = t; const w = c.clientWidth, s = spanSec(), x = e.offsetX / w * s, a = t.at, b = t.at + t.b - t.a, tol = 26 / w * s; d = { x0: x, s, w, at: t.at, a: t.a, b: t.b, mode: Math.abs(x - a) < tol ? 'l' : Math.abs(x - b) < tol ? 'r' : x > a && x < b ? 'm' : 'h', moved: false }; });
  c.addEventListener('pointermove', e => { if (!d) return; const dx = e.offsetX / d.w * d.s - d.x0; if (Math.abs(dx) * d.w / d.s > 5) d.moved = true; if (!d.moved) return; const full = t.l.length / t.sr;
    if (d.mode === 'm') t.at = Math.max(0, d.at + dx); else if (d.mode === 'l') { const k = clamp(dx, Math.max(-d.a, -d.at), d.b - d.a - 0.2); t.a = d.a + k; t.at = d.at + k; } else if (d.mode === 'r') t.b = clamp(d.b + dx, d.a + 0.2, full); drawLanes(); });
  c.addEventListener('pointerup', () => { if (!d) return; if (d.moved) tape.update(t); else headAt = d.x0; const pl = tape.playing; d = null; if (pl) playTape(only); else paintTape(); });
}
function drawLanes() {
  const cs = getComputedStyle(document.documentElement), ink = cs.getPropertyValue('--ink'), hot = cs.getPropertyValue('--hot'), sp = spanSec(), h = tape.playing ? tape.head(ctx) : headAt;
  document.querySelectorAll('#lanes canvas').forEach(c => {
    const w = c.clientWidth, H = c.clientHeight, g = c.getContext('2d'); if (c.width !== w * 2) c.width = w * 2; if (c.height !== H * 2) c.height = H * 2; g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, w, H); g.fillStyle = ink; const X = s => s / sp * w, t = c.track;
    if (!t) { g.font = '11px "Departure Mono"'; for (let s = 0; s < sp; s += 5) { g.fillRect(X(s), s % 15 ? 20 : 14, 1, 12); if (s % 15 === 0) g.fillText(mmss(s), X(s) + 4, 12); } return; }
    const x0 = X(t.at), x1 = X(t.at + t.b - t.a), full = t.l.length / t.sr; g.globalAlpha = t.mute ? 0.35 : 1;
    for (let x = Math.ceil(x0 / 3) * 3; x < x1; x += 3) { let s = t.a + (x / w * sp - t.at); const r = s - t.a, len = t.b - t.a; if (t.rev) s = t.a + t.b - s; let k = t.gain; if (t.fin) k *= Math.min(1, r / t.fin); if (t.fout) k *= clamp((len - r) / t.fout, 0, 1); const v = Math.max(1, Math.pow(t.pk[clamp(Math.floor(s / full * 600), 0, 599)] * k, 0.6) * (H - 14)); g.fillRect(x, (H - v) / 2, 1.5, Math.min(H - 8, v)); }
    g.fillRect(x0, 4, 3, H - 8); g.fillRect(x1 - 3, 4, 3, H - 8); g.globalAlpha = 1; g.fillStyle = hot; g.fillRect(X(h), 0, 2, H);
  });
}

/* ----- messages and help ----- */
let toastT; const hideToast = () => { $('toast').hidden = true; };
function toast(text, acts, ms) { const t = $('toast'); t.replaceChildren(el('span', {}, text), ...(acts || []).map(([n, f]) => el('button', { class: 'b', onclick: () => { hideToast(); f(); } }, n)), acts ? el('button', { class: 'b', 'aria-label': 'Close', onclick: hideToast }, '×') : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(hideToast, ms || (acts ? 12000 : 4500)); }
$('help').onclick = () => { $('info').replaceChildren(el('h2', {}, 'How to tend the garden'), el('p', {}, 'A small ensemble plays at the source. The sound flows downstream to the right and is gone after eight seconds. Every leaf is a note. The plants drink whatever drifts past their roots, and they are what you hear.'),
  el('dl', {}, ...[['Tap', 'in the garden to plant. The root drinks the sound at that spot: further right is older sound. In the stream the pitch is unchanged, above it the plant sounds higher and below it lower, in four even steps each way.'], ['Drag', 'a plant to a new place and it drinks new sound.'], ['Hold', 'a finger in the water and move it: you play the stream directly.'], ['Self-seeding', 'the garden plants and digs up by itself. Whatever you touch is left alone.'], ['Instruments', 'on the Source page: tap a name to hear it alone, or Mixed to hear all that are ticked.'], ['Sampler', 'on the Source page: record your own sound with the microphone. It is tuned, and you can add it to the instruments of this patch.'], ['File', 'on the Source page: play an MP3 or WAV through the garden instead of the ensemble, with a dry / wet control.'], ['Growth', 'plants sprout, bloom and then choose something new: they reseed, get pruned or change pitch.'], ['Stream', 'the speed of time. Try slowing it down in the middle of a piece.'], ['Cycle', 'what you hear flows back and is drunk again.'], ['1:00 – 1:30', 'the recording stops by itself, with a fade.']].flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])), el('button', { class: 'b', onclick: () => $('info').close() }, 'Close')); $('info').showModal(); };
addEventListener('keydown', e => { if (e.target.closest('dialog') || e.metaKey || e.ctrlKey) return; if (e.key === ' ') { e.preventDefault(); $('play').click(); } else if (e.key === 'r') $('rec').click(); else if (e.key >= '1' && e.key <= '5') go(PAGES[e.key - 1][0]); });

/* ----- drawing ----- */
function stage() { const m = $('main').getBoundingClientRect(), ins = $('insp').hidden || S.page !== 'garden' ? 0 : 292; garden.setStage({ top: m.top, bottom: innerHeight - m.bottom + (innerWidth < 700 && ins ? m.height * 0.62 : 0), right: innerWidth < 700 ? 0 : ins }); }
function size() { document.documentElement.style.setProperty('--top', $('top').offsetHeight + 'px'); garden.resize(); stage(); if (S.page === 'herbarium') drawLanes(); }
addEventListener('resize', size);
let lastDraw = 0;
function frame(now) {
  requestAnimationFrame(frame); if (now - lastDraw < 30) return; lastDraw = now;
  garden.draw(now, { playing: live.playing, clk: live.clk, cycle: S.p.cycle, wind: S.p.wind, sway: S.p.sway, plants: live.plants, sel: live.sel, labels: S.page === 'garden', names: TYPES, touches: [...live.touches.values()] });
  if (recState && recState.ov) recState.ov.grab(ctx.currentTime - recState.at);
  if (recState) { const s = recState.n / ctx.sampleRate; $('rec').textContent = recState.len ? `■ ${mmss(s)} / ${mmss(recState.len)}` : `■ ${mmss(s)}`; if (recState.video) video.frame(`botanical garden  seed ${String(S.seed).padStart(4, '0')}  ${mmss(s)}`); }
  if (S.page === 'source' && mic && $('mic')) { $('mic').style.width = clamp(Math.sqrt(mic.level) * 110, 0, 100) + '%'; $('mict').textContent = mic.stop ? `${mic.sec.toFixed(1)} of ${Ear.MAX_SECONDS} s` : ''; }
  if (S.page === 'source' && S.mode === 'file') drawFile();
  if (S.page === 'climate') { meter.style.width = clamp(live.level * 100, 0, 100) + '%'; live.level *= 0.94; }
  if (S.page === 'plants' || !$('insp').hidden) document.querySelectorAll('.steps').forEach(b => { const i = live.plants.findIndex(e => e.id === b.eid), h = live.playing ? live.heads[i] : -1; if (b.h !== h) { if (b.children[b.h]) b.children[b.h].classList.remove('now'); if (b.children[h]) b.children[h].classList.add('now'); b.h = h; } });
  if (tape.playing) { if (tape.head(ctx) >= tape.playing.len && !recState) { tape.stop(); headAt = 0; if (S.page === 'herbarium') paintTape(); } else if (S.page === 'herbarium') drawLanes(); }
}
window.garden = { S, live, tape, view: garden, send: m => send(m) };
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('33px "Departure Mono"', 'A≈█♣│'), document.fonts.load('14px "Spline Mono"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  size(); look(); paintAll(); go('garden'); requestAnimationFrame(frame);
  sounds = ((await Ear.bank.all()) || []).sort((a, b) => a.id - b.id); if (S.sound && !sound()) S.sound = null; S.added = S.added.filter(i => sounds.some(s => s.id === i)); if (S.p.voice >= 100 && !S.added.includes(S.p.voice - 100)) S.p.voice = 4; if (ctx) { sounds.forEach(sendSound); sendMode(); } paintSource(); paintMeta();
  await tape.load(); if (S.page === 'herbarium') paintTape();
  if ('serviceWorker' in navigator && !window.claude && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
