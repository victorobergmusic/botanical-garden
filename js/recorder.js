/* Botanical Garden – recording, tracks, WAV and video. */
(function () {
'use strict';

/* ----- files ----- */
function wav(l, r, sr) {                          // 24-bit stereo
  const n = l.length, b = new ArrayBuffer(44 + n * 6), v = new DataView(b), u = new Uint8Array(b);
  const s = (o, t) => { for (let i = 0; i < t.length; i++) u[o + i] = t.charCodeAt(i); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 6, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true); s(36, 'data'); v.setUint32(40, n * 6, true);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < 2; c++) {
    let x = c ? r[i] : l[i]; x = x < -1 ? -1 : x > 1 ? 1 : x; const q = Math.round(x * 8388607);
    u[o++] = q & 255; u[o++] = (q >> 8) & 255; u[o++] = (q >> 16) & 255;
  }
  return new Blob([b], { type: 'audio/wav' });
}
// Uncompressed zip. Only needed where the host does not let .wav through.
async function zip(name, blob) {
  const d = new Uint8Array(await blob.arrayBuffer()), nm = new TextEncoder().encode(name);
  const T = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xEDB88320 ^ (i >>> 1) : i >>> 1; return i; });
  let c = -1; for (let i = 0; i < d.length; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8); c = (c ^ -1) >>> 0;
  const head = (sig, extra) => { const h = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let o = 0; const w2 = x => { h.setUint16(o, x, true); o += 2; }, w4 = x => { h.setUint32(o, x, true); o += 4; };
    w4(sig); if (extra) w2(20); w2(20); w2(0x800); w2(0); w2(0); w2(0x21); w4(c); w4(d.length); w4(d.length); w2(nm.length); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(0); } return h.buffer; };
  const a = head(0x04034b50), b = head(0x02014b50, true), e = new DataView(new ArrayBuffer(22)), off = 30 + nm.length + d.length;
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, 1, true); e.setUint16(10, 1, true); e.setUint32(12, 46 + nm.length, true); e.setUint32(16, off, true);
  return new Blob([a, nm, d, b, nm, e.buffer], { type: 'application/zip' });
}
let claudeDownloads = null;
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { claudeDownloads = d; }).catch(() => {});

async function save(blob, name) {                 // -> text to show
  if (window.claude && window.claude.use) {
    if (!claudeDownloads) throw new Error('Files cannot be saved in this preview.');
    if (name.endsWith('.wav')) { blob = await zip(name, blob); name = name.replace(/\.wav$/, '.zip'); }
    await claudeDownloads.save({ filename: name, data: blob }); return `Saved ${name}`;
  }
  const f = new File([blob], name, { type: blob.type.split(';')[0] });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return `Shared ${name}`; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return `Saved ${name}`;
}

/* ----- video ----- */
class Video {
  constructor(ctx, view) { this.ctx = ctx; this.view = view; this.dest = ctx.createMediaStreamDestination(); this.cam = null; this.facing = 'environment'; }
  static mime() { return ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); }
  async camera(on) {
    if (this.cam) { this.cam.getTracks().forEach(t => t.stop()); this.cam = null; }
    if (!on) return null;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('The camera is not available here.');
    this.cam = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    return this.cam;
  }
  start(kind) {
    const mime = Video.mime(); if (!mime) throw new Error('This browser cannot record video.');
    let track;
    if (kind === 'camera') { if (!this.cam) throw new Error('The camera is not running.'); track = this.cam.getVideoTracks()[0].clone(); }
    else {
      // only the garden itself, without the areas behind the controls
      const r = this.view, y = r.stage.top * r.s, h = r.c.height - y - r.stage.bottom * r.s, k = Math.min(1, 1920 / Math.max(r.c.width, h)), c = this.canvas = document.createElement('canvas');
      this.crop = [y, h]; c.width = Math.round(r.c.width * k / 2) * 2; c.height = Math.round(h * k / 2) * 2;
      c.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.append(c);   // Safari wants the canvas in the page
      this.g = c.getContext('2d', { alpha: false });
      this.frame(''); track = c.captureStream(30).getVideoTracks()[0];
    }
    this.track = track; this.parts = [];
    const m = this.mr = new MediaRecorder(new MediaStream([track, ...this.dest.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: 12e6, audioBitsPerSecond: 256000 });
    m.ondataavailable = e => { if (e.data.size) this.parts.push(e.data); };
    this.done = new Promise(res => { m.onstop = () => { track.stop(); if (this.canvas) this.canvas.remove(); this.canvas = null; const type = mime.split(';')[0]; res(this.parts.length ? new Blob(this.parts, { type }) : null); }; });
    m.start(1000);
  }
  frame(caption) {                               // called every frame while the garden is being filmed
    if (!this.canvas) return; const c = this.canvas, g = this.g, C = this.view.colors;
    g.drawImage(this.view.c, 0, this.crop[0], this.view.c.width, this.crop[1], 0, 0, c.width, c.height);
    if (caption) { const f = Math.round(c.width / 64); g.font = `${f}px "Departure Mono", monospace`; g.textBaseline = 'middle'; const w = g.measureText(caption).width; g.fillStyle = C.ink; g.fillRect(f, f, w + f * 1.4, f * 1.8); g.fillStyle = C.bg; g.fillText(caption, f * 1.7, f * 1.92); }
  }
  async stop() { if (!this.mr) return null; const m = this.mr; this.mr = null; if (m.state !== 'inactive') m.stop(); return this.done; }
}

/* ----- storage ----- */
const store = {
  open() { return this.p || (this.p = new Promise((res, rej) => { const q = indexedDB.open('botanical-garden', 1); q.onupgradeneeded = () => q.result.createObjectStore('tracks', { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })); },
  async run(mode, f) { try { const db = await this.open(); return await new Promise((res, rej) => { const t = db.transaction('tracks', mode), r = f(t.objectStore('tracks')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); } catch (e) { return null; } },
  put(t) { const { id, name, sr, l, r, at, a, b, gain, mute, rev, fin, fout, video } = t; return this.run('readwrite', s => s.put({ id, name, sr, l, r, at, a, b, gain, mute, rev, fin, fout, video })); },
  get(id) { return this.run('readonly', s => s.get(id)); },
  del(id) { return this.run('readwrite', s => s.delete(id)); },
  all() { return this.run('readonly', s => s.getAll()); },
};

/* ----- tracks ----- */
class Tape {
  constructor() { this.tracks = []; this.MAX = 6; this.playing = null; this.undo = null; this.next = 1; }
  async load() { const a = await store.all(); if (a && a.length) { this.tracks = a.sort((x, y) => x.id - y.id); this.next = Math.max(...a.map(t => t.id)) + 1; this.tracks.forEach(t => { t.name = t.name.replace(/^frö/, 'seed'); this.peaks(t); }); } }
  add(name, chunks, sr) {
    const n = chunks.reduce((s, c) => s + c[0].length, 0), l = new Float32Array(n), r = new Float32Array(n); let o = 0;
    for (const [a, b] of chunks) { l.set(a, o); r.set(b, o); o += a.length; }
    const t = { id: this.next++, name, sr, l, r, at: 0, a: 0, b: n / sr, gain: 1, mute: false, rev: false, fin: 0, fout: 0, video: null };
    this.peaks(t); this.tracks.push(t); store.put(t); return t;
  }
  peaks(t) { const k = 600, n = t.l.length, p = t.pk = new Float32Array(k); for (let i = 0; i < k; i++) { let m = 0; for (let j = Math.floor(i * n / k), e = (i + 1) * n / k; j < e; j += 5) { const a = Math.abs(t.l[j]) + Math.abs(t.r[j]); if (a > m) m = a; } p[i] = m / 2; } }
  update(t) { clearTimeout(t.tm); t.tm = setTimeout(() => store.put(t), 500); }
  remove(t) { const i = this.tracks.indexOf(t); if (i < 0) return; this.tracks.splice(i, 1); this.undo = { t, i }; clearTimeout(t.tm); store.del(t.id); }
  restore() { if (!this.undo) return; this.tracks.splice(this.undo.i, 0, this.undo.t); store.put(this.undo.t); this.undo = null; }
  length(only) { return Math.max(0, ...this.tracks.filter(t => only ? t === only : !t.mute).map(t => t.at + t.b - t.a)); }
  graph(ctx, out, when, from, list) {
    const nodes = [];
    for (const t of list) {
      const len = t.b - t.a, end = t.at + len; if (end <= from) continue;
      if (!t.buf || t.bufRev !== t.rev) { const B = t.buf = ctx.createBuffer(2, t.l.length, t.sr); for (const [c, d] of [[0, t.l], [1, t.r]]) { const x = B.getChannelData(c); x.set(d); if (t.rev) x.reverse(); } t.bufRev = t.rev; }
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = t.buf; s.connect(g).connect(out);
      const skip = Math.max(0, from - t.at), st = when + Math.max(0, t.at - from), dur = len - skip, total = t.l.length / t.sr, a = t.rev ? total - t.b : t.a;
      const v = x => { let k = 1; if (t.fin) k = Math.min(k, x / t.fin); if (t.fout) k = Math.min(k, (len - x) / t.fout); return Math.max(0, k) * t.gain; };
      g.gain.setValueAtTime(v(skip), st);
      if (t.fin > skip) g.gain.linearRampToValueAtTime(v(t.fin), st + t.fin - skip);
      if (t.fout) { const f0 = Math.max(skip, len - t.fout); g.gain.setValueAtTime(v(f0), Math.max(st, st + f0 - skip)); g.gain.linearRampToValueAtTime(0, st + dur); }
      s.start(st, a + skip, dur); nodes.push(s);
    }
    return nodes;
  }
  play(ctx, out, from, when, only) { this.stop(); const list = only ? [only] : this.tracks.filter(t => !t.mute), len = this.length(only); if (from >= len - 0.05) from = 0; when = when || ctx.currentTime + 0.06; this.playing = { nodes: this.graph(ctx, out, when, from, list), when, from, len }; return this.playing; }
  stop() { if (this.playing) { this.playing.nodes.forEach(n => { try { n.stop(); } catch (e) {} n.disconnect(); }); this.playing = null; } }
  head(ctx) { return this.playing ? this.playing.from + Math.max(0, ctx.currentTime - this.playing.when) : null; }
  async bounce(only) {
    const list = only ? [only] : this.tracks.filter(t => !t.mute); if (!list.length) return null;
    const from = only ? only.at : 0, sr = list[0].sr, len = this.length(only) - from, off = new OfflineAudioContext(2, Math.max(1, Math.round(len * sr)), sr);
    list.forEach(t => { t.buf = null; }); this.graph(off, off.destination, 0, from, list); const b = await off.startRendering(); list.forEach(t => { t.buf = null; });
    const l = b.getChannelData(0), r = b.getChannelData(1); let pk = 0; for (let i = 0; i < l.length; i++) pk = Math.max(pk, Math.abs(l[i]), Math.abs(r[i]));
    if (pk > 0.98) for (let i = 0, k = 0.98 / pk; i < l.length; i++) { l[i] *= k; r[i] *= k; }   // a sum of tracks must never clip
    return wav(l, r, sr);
  }
}
window.Rec = { wav, zip, save, Video, Tape, store };
})();
