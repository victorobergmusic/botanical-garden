/* Botanical Garden – listening: the microphone, pitch detection and your own sounds. */
(function (root) {
'use strict';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const MAX_SECONDS = 6;

/* ----- pitch ----- */
// YIN on one frame. Returns [period in samples, confidence 0 to 1].
function yin(x, at, W, lo, hi) {
  const d = new Float32Array(hi + 2); let sum = 0, best = -1, low = 2, lowAt = lo;
  d[0] = 1;
  for (let t = 1; t <= hi + 1; t++) {
    let s = 0; for (let i = at, e = at + W; i < e; i++) { const q = x[i] - x[i + t]; s += q * q; }
    sum += s; d[t] = sum > 0 ? s * t / sum : 1;
  }
  for (let t = lo; t <= hi; t++) {
    if (d[t] < low) { low = d[t]; lowAt = t; }
    if (d[t] < 0.14 && d[t] <= d[t + 1]) { best = t; break; }
  }
  if (best < 0) best = lowAt;
  const conf = 1 - d[best], dip = t => { const a = d[t - 1], b = d[t], c = d[t + 1], q = a - 2 * b + c; return t + (q > 0 ? clamp(0.5 * (a - c) / q, -1, 1) : 0); };
  let p = dip(best);
  // Measure over several periods where possible: high notes have few samples per period.
  for (let m = 2; m * p < hi - 3; m *= 2) {
    const c = Math.round(m * p); let k = c; for (let t = Math.max(lo, c - 2); t <= c + 2; t++) if (d[t] < d[k]) k = t;
    if (d[k] > 1 - conf + 0.12) break;
    p = dip(k) / m;
  }
  return [p, conf];
}
// Pitch of a whole sound: the note most of its loud, steady part agrees on.
function pitch(raw, rate) {
  const n = raw.length >> 1, x = new Float32Array(n), sr = rate / 2;          // half rate is plenty up to 2 kHz
  for (let i = 1; i < n; i++) x[i] = raw[2 * i - 1] * 0.25 + raw[2 * i] * 0.5 + (raw[2 * i + 1] || 0) * 0.25;
  const hi = Math.floor(sr / 45), lo = Math.max(4, Math.floor(sr / 2200)), W = Math.floor(sr * 0.05), N = W + hi + 2, fr = [];
  if (n < N) return { midi: null, conf: 0 };
  const hop = Math.max(Math.floor(sr * 0.02), Math.floor((n - N) / 60) || 1);
  for (let a = 0; a + N <= n; a += hop) { let s = 0; for (let i = a; i < a + W; i++) s += x[i] * x[i]; fr.push({ a, e: Math.sqrt(s / W) }); }
  const top = Math.max(...fr.map(f => f.e)); if (top < 1e-4) return { midi: null, conf: 0 };
  const loud = fr.filter(f => f.e > top * 0.12), ok = [];
  let all = 0;
  for (const f of loud) { const [p, c] = yin(x, f.a, W, lo, hi); all += f.e; if (c > 0.72) ok.push({ m: 69 + 12 * Math.log2(sr / p / 440), w: f.e * (c - 0.6) , e: f.e }); }
  if (!ok.length) return { midi: null, conf: 0 };
  const mid = list => { const s = list.slice().sort((a, b) => a.m - b.m), t = s.reduce((q, f) => q + f.w, 0) / 2; let q = 0; for (const f of s) { q += f.w; if (q >= t) return f.m; } return s[0].m; };
  const m = mid(ok), near = ok.filter(f => Math.abs(f.m - m) < 0.7), conf = near.reduce((q, f) => q + f.e, 0) / all;
  return { midi: mid(near), conf };
}

/* ----- tidying a recording ----- */
// Removes rumble, cuts the silence before and after, and evens out the level.
function tidy(raw, sr) {
  const n = raw.length, x = new Float32Array(n), k = Math.exp(-2 * Math.PI * 35 / sr); let px = 0, py = 0;
  for (let i = 0; i < n; i++) { py = k * (py + raw[i] - px); px = raw[i]; x[i] = py; }
  const B = Math.floor(sr * 0.01), e = []; for (let i = 0; i + B <= n; i += B) { let s = 0; for (let j = i; j < i + B; j++) s += x[j] * x[j]; e.push(Math.sqrt(s / B)); }
  if (!e.length) return null;
  const top = Math.max(...e), floor = e.slice().sort((a, b) => a - b)[Math.floor(e.length * 0.1)];
  if (top < 0.0012) return null;                                              // nothing but silence
  const on = Math.max(top * 0.06, Math.min(floor * 2.5, top * 0.4)), off = Math.max(top * 0.012, Math.min(floor * 1.6, top * 0.3));
  const first = e.findIndex(v => v > on); let last = e.length - 1; while (last > first && e[last] < off) last--;
  const a = Math.max(0, first * B - Math.floor(sr * 0.008)), b = Math.min(n, (last + 2) * B), y = x.slice(a, b);
  if (y.length < sr * 0.03) return null;
  let pk = 0, sq = 0; for (const v of y) { pk = Math.max(pk, Math.abs(v)); sq += v * v; }
  const g = Math.min(0.62 / pk, 0.2 / Math.sqrt(sq / y.length)); for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}
// The part of a sound the engine plays, with short fades so the cuts never click.
function cut(s) {
  const n = s.data.length, a = Math.floor(clamp(s.a, 0, 0.98) * n), b = Math.max(a + Math.floor(0.02 * s.sr), Math.floor(s.b * n)), y = s.data.slice(a, Math.min(b, n)), L = y.length;
  const fi = Math.min(L >> 2, Math.floor(0.002 * s.sr)), fo = Math.min(L >> 1, Math.floor(0.04 * s.sr));
  for (let i = 0; i < fi; i++) y[i] *= i / fi; for (let i = 0; i < fo; i++) y[L - 1 - i] *= i / fo;
  return y;
}
// The key that plays the sound at its own speed. Octaves are chosen so middle C stays close to how it was recorded.
function base(s) {
  if (!s.pitched || s.midi == null) return 60 - 12 * s.oct;
  const h = s.midi + s.corr; return h + 12 * Math.round((60 - h) / 12) - 12 * s.oct;
}
function peaks(d, k) { const p = new Float32Array(k), n = d.length; for (let i = 0; i < k; i++) { let m = 0; for (let j = Math.floor(i * n / k), e = (i + 1) * n / k, q = Math.max(1, Math.floor(n / k / 200)); j < e; j += q) { const a = Math.abs(d[j]); if (a > m) m = a; } p[i] = m; } return p; }

/* ----- the microphone ----- */
async function listen(ctx, onLevel, onFull) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('none');
  const ses = navigator.audioSession, was = ses && ses.type; if (ses) try { ses.type = 'play-and-record'; } catch (e) {}
  const back = () => { if (ses) try { ses.type = was || 'playback'; } catch (e) {} if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
  let st; try { st = await navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { back(); throw e; }
  if (ctx.state !== 'running') await ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(st), mute = ctx.createGain(), parts = []; let n = 0, over = false, node; mute.gain.value = 0;
  const take = b => { if (over) return; parts.push(b); n += b.length; let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); onLevel(m, n / ctx.sampleRate); if (n >= MAX_SECONDS * ctx.sampleRate) { over = true; onFull(); } };
  try { node = new AudioWorkletNode(ctx, 'ear', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' }); node.port.onmessage = e => take(e.data); }
  catch (e) { node = ctx.createScriptProcessor(1024, 1, 1); node.onaudioprocess = v => take(v.inputBuffer.getChannelData(0).slice()); }
  src.connect(node); node.connect(mute); mute.connect(ctx.destination);
  return () => { over = true; src.disconnect(); node.disconnect(); mute.disconnect(); st.getTracks().forEach(t => t.stop()); back(); const y = new Float32Array(n); let o = 0; for (const b of parts) { y.set(b, o); o += b.length; } return y; };
}

/* ----- your sounds, kept in the browser ----- */
const bank = {
  open() { return this.p || (this.p = new Promise((res, rej) => { const q = indexedDB.open('botanical-garden-sounds', 1); q.onupgradeneeded = () => q.result.createObjectStore('sounds', { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })); },
  async run(mode, f) { try { const db = await this.open(); return await new Promise((res, rej) => { const t = db.transaction('sounds', mode), r = f(t.objectStore('sounds')); t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error); }); } catch (e) { return null; } },
  put(s) { return this.run('readwrite', o => o.put(s)); }, del(id) { return this.run('readwrite', o => o.delete(id)); }, all() { return this.run('readonly', o => o.getAll()); },
};

root.Ear = { pitch, tidy, cut, base, peaks, listen, bank, MAX_SECONDS };
if (typeof module !== 'undefined' && module.exports) module.exports = root.Ear;
})(typeof globalThis !== 'undefined' ? globalThis : this);
