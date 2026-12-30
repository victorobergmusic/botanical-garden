/* Botanical Garden – the garden as a video with a transparent background.
 *
 * Browsers cannot record transparency in a form video editors read, so this file
 * writes it: ProRes 4444 (after SMPTE RDD 36) with a 16-bit alpha channel and the
 * take's own 24-bit sound, in a QuickTime file. While recording, only the characters
 * are remembered. The pictures are drawn and coded afterwards, in workers.
 * Colour is premultiplied on black, as Apple's own programs write it.
 * The format keeps every picture whole, so files are large. Colour is coded coarsely
 * (about as fine as the eye can follow), the alpha channel without any loss.
 */
(function (root) {
'use strict';
const CW = 14, CH = 26, FPS = 15, G = 8, CHROMA = 6;   // pictures a second, pictures per piece, weight of colour against 4 for light

/* ----- bits ----- */
class Bits {
  constructor(n) { this.b = new Uint8Array(n); this.o = 0; this.a = 0; this.n = 0; }
  put(n, v) {                                      // v must fit in n bits
    if (n > 16) { this.put(n - 16, Math.floor(v / 65536)); n = 16; v &= 65535; }
    this.a = (this.a << n) | v; this.n += n;
    while (this.n >= 8) { this.n -= 8; this.b[this.o++] = this.a >>> this.n; }
    this.a &= (1 << this.n) - 1;
  }
  flush() { if (this.n) this.put(8 - this.n, 0); }
}
// Rice code up to a limit, exp-Golomb after it. A book is [rice order, exp order, limit].
function code(w, k, v) {
  const lim = k[2] << k[0];
  if (v >= lim) { v += (1 << k[1]) - lim; const e = 31 - Math.clz32(v); w.put(e - k[1] + k[2], 0); w.put(e + 1, v); }
  else { const e = v >> k[0]; w.put(e + 1, 1); if (k[0]) w.put(k[0], v & ((1 << k[0]) - 1)); }
}
const EG0 = [0, 1, 1], EG1 = [1, 2, 1], EG2 = [2, 3, 1], EG3 = [3, 4, 1], EG5 = [5, 6, 1];
const DC = [EG0, EG1, EG1, [2, 3, 2], [2, 3, 2], EG3, EG3];
const RUN = [[0, 1, 3], [0, 1, 3], [0, 1, 2], [0, 1, 2], EG0, [1, 2, 2], [1, 2, 2], [1, 2, 2], [1, 2, 2], EG1, EG1, EG1, EG1, EG1, EG1, EG2];
const LEV = [EG0, [0, 2, 3], [0, 1, 2], [0, 1, 3], EG0, EG1, EG1, EG1, EG1, EG2];
const SCAN = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

/* ----- 8 x 8 cosine transform, orthonormal ----- */
const COS = new Float64Array(64); for (let k = 0; k < 8; k++) for (let i = 0; i < 8; i++) COS[k * 8 + i] = (k ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * i + 1) * k * Math.PI / 16);
const C = [...Array(8)].map((_, k) => [0, 1, 2, 3].map(i => COS[k * 8 + i])), tmp = new Float64Array(64);
function line(s, so, ss, d, o, st) {
  const a = s[so], b = s[so + ss], c = s[so + 2 * ss], e = s[so + 3 * ss], f = s[so + 4 * ss], g = s[so + 5 * ss], h = s[so + 6 * ss], i = s[so + 7 * ss];
  const p0 = a + i, p1 = b + h, p2 = c + g, p3 = e + f, m0 = a - i, m1 = b - h, m2 = c - g, m3 = e - f, q0 = p0 + p3, q1 = p1 + p2, r0 = p0 - p3, r1 = p1 - p2;
  d[o] = C[0][0] * (q0 + q1); d[o + 4 * st] = C[4][0] * (q0 - q1); d[o + 2 * st] = C[2][0] * r0 + C[2][1] * r1; d[o + 6 * st] = C[6][0] * r0 + C[6][1] * r1;
  for (let k = 1; k < 8; k += 2) { const x = C[k]; d[o + k * st] = x[0] * m0 + x[1] * m1 + x[2] * m2 + x[3] * m3; }
}
function dct(s, d) { for (let j = 0; j < 8; j++) line(s, j * 8, 1, tmp, j * 8, 1); for (let i = 0; i < 8; i++) line(tmp, i, 8, d, i, 8); }

/* ----- pictures ----- */
// spec: { cols, rows, glyphs: Uint8Array (n x 364 coverage), inks: [[r, g, b, strength]], halos: the same for an outline in the last ink, or null }. A cell is ink << 8 | character.
class Coder {
  constructor(spec) {
    Object.assign(this, spec); this.w = this.cols * CW; this.h = this.rows * CH; this.mw = Math.ceil(this.w / 16); this.mh = Math.ceil(this.h / 16);
    this.q = spec.q || 32; this.slices = [];
    for (let y = 0; y < this.mh; y++) for (let x = 0, n = 8; x < this.mw; x += n) { while (this.mw - x < n) n >>= 1; this.slices.push({ x, y, n, was: null, out: null }); }
    this.k = this.inks.map(([r, g, b, a]) => { const L = 0.2126 * r + 0.7152 * g + 0.0722 * b, u = 2 / this.q, uc = u * 4 / CHROMA; return { a, c: [2 * 219 * L * a * u, 2 * 224 * (b - L) / 1.8556 * a * uc, 2 * 224 * (r - L) / 1.5748 * a * uc] }; });
    this.alpha = this.inks.map(i => Uint16Array.from({ length: 256 }, (_, c) => Math.round(Math.round(c * i[3]) * 257)));
    this.cov = new Uint8Array(128 * 16); this.ink = new Uint8Array(128 * 16); this.bl = [0, 1, 2].map(() => new Int32Array(32 * 64)); this.act = [];
    this.m = new Float64Array(64); this.f = new Float64Array(64); this.acc = [0, 1, 2].map(() => new Float64Array(64)); this.bits = new Bits(1 << 18);
  }
  slice(s, cells) {
    const { cols, rows, glyphs, halos, cov, ink } = this, paper = this.inks.length - 1, W = s.n * 16, X = s.x * 16, Y = s.y * 16, i0 = Math.floor(X / CW), i1 = Math.min(cols - 1, Math.floor((X + W - 1) / CW)), j0 = Math.floor(Y / CH), j1 = Math.min(rows - 1, Math.floor((Y + 15) / CH));
    // unchanged since the last picture: use the same bytes again
    const n = (i1 - i0 + 1) * (j1 - j0 + 1), was = s.was; let same = !!was, p = 0;
    if (same) for (let j = j0; j <= j1 && same; j++) for (let i = i0; i <= i1; i++) if (was[p++] !== cells[j * cols + i]) { same = false; break; }
    if (same) return s.out;
    const now = s.was = was || new Uint16Array(n); p = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) now[p++] = cells[j * cols + i];
    cov.fill(0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = cells[j * cols + i], g = (c & 255) * CW * CH, st = c >> 8; if (!g) continue;
      const ya = Math.max(Y, j * CH), yb = Math.min(Y + 16, j * CH + CH), xa = Math.max(X, i * CW), xb = Math.min(X + W, i * CW + CW);
      for (let y = ya; y < yb; y++) for (let x = xa, o = (y - Y) * W + xa - X, a = g + (y - j * CH) * CW + xa - i * CW; x < xb; x++, o++, a++) { if (glyphs[a] || !halos) { cov[o] = glyphs[a]; ink[o] = st; } else { cov[o] = halos[a]; ink[o] = paper; } }
    }
    // colour: every ink in a block is one transform, and the colour channels are multiples of it
    const { m, f, acc, bl } = this, act = this.act; act.length = 0; const black = Math.round(-224 * 8 * 2 / this.q);
    for (let b = 0; b < s.n * 4; b++) for (let q = 0; q < 3; q++) bl[q][b * 64] = q ? 0 : black;
    for (let mb = 0; mb < s.n; mb++) for (let q = 0; q < 4; q++) {
      const ox = mb * 16 + (q & 1) * 8, oy = (q >> 1) * 8; let set = 0;
      for (let y = 0; y < 8; y++) for (let x = 0, o = (oy + y) * W + ox; x < 8; x++, o++) if (cov[o]) set |= 1 << ink[o];
      if (!set) continue;
      acc[0].fill(0); acc[1].fill(0); acc[2].fill(0);
      for (let e = 0; set; e++, set >>= 1) if (set & 1) {
        for (let y = 0, d = 0; y < 8; y++) for (let x = 0, o = (oy + y) * W + ox; x < 8; x++, o++, d++) m[d] = cov[o] && ink[o] === e ? cov[o] / 255 : 0;
        dct(m, f); const k = this.k[e].c; for (let d = 0; d < 64; d++) { const v = f[d]; acc[0][d] += v * k[0]; acc[1][d] += v * k[1]; acc[2][d] += v * k[2]; }
      }
      acc[0][0] += -224 * 8 * 2 / this.q;
      const by = mb * 4 + q, bc = mb * 4 + [0, 2, 1, 3][q]; act.push(mb * 4 + q);       // chroma blocks are stored column by column
      for (let d = 0; d < 64; d++) { bl[0][by * 64 + d] = Math.round(acc[0][d]); bl[1][bc * 64 + d] = Math.round(acc[1][d]); bl[2][bc * 64 + d] = Math.round(acc[2][d]); }
    }
    const w = this.bits, size = [0, 0, 0]; w.o = 8; w.a = w.n = 0;
    const actC = act.map(b => (b & ~3) + [0, 2, 1, 3][b & 3]).sort((a, b) => a - b);
    for (let q = 0; q < 3; q++) { const o = w.o; this.plane(w, bl[q], s.n * 4, q ? actC : act); w.flush(); size[q] = w.o - o; }
    this.alphaPlane(w, W * 16); w.flush();
    const h = w.b; h[0] = 64; h[1] = this.q; for (let q = 0; q < 3; q++) { h[2 + q * 2] = size[q] >> 8; h[3 + q * 2] = size[q] & 255; }
    if (w.o > 65535) throw new Error('slice too large');
    return (s.out = w.b.slice(0, w.o));
  }
  plane(w, bl, n, act) {
    let prev = bl[0], sign = 0, k = 5; code(w, EG5, prev < 0 ? -2 * prev - 1 : 2 * prev);
    for (let b = 1; b < n; b++) { const dc = bl[b * 64]; let d = dc - prev; const ns = d < 0 ? 1 : 0; if (sign) d = -d; const c = d < 0 ? -2 * d - 1 : 2 * d; code(w, DC[k], c); k = c < 6 ? c : 6; sign = ns; prev = dc; }
    const A = act.length; if (!A) return; let pr = 4, pl = 2, run = 0;
    for (let i = 1; i < 64; i++) {
      const s = SCAN[i]; let at = 0;
      for (let q = 0; q < A; q++) { const b = act[q], v = bl[b * 64 + s]; run += b - at; at = b + 1; if (!v) { run++; continue; } const a = v < 0 ? -v : v; code(w, RUN[pr], run); code(w, LEV[pl], a - 1); w.put(1, v < 0 ? 1 : 0); pr = run < 15 ? run : 15; pl = a < 9 ? a : 9; run = 0; }
      run += n - at;
    }
  }
  alphaPlane(w, n) {                              // every value is followed by how long it lasts, the last one too: hardware decoders insist
    const { cov, ink, alpha } = this; let prev = 65535, i = 0;
    while (i < n) {
      const v = cov[i] ? alpha[ink[i]][cov[i]] : 0; let e = i + 1; while (e < n && (cov[e] ? alpha[ink[e]][cov[e]] : 0) === v) e++;
      let d = (v - prev) & 65535; if (d >= 65536 - 64) d -= 65536;
      if (d && d >= -64 && d <= 64) { w.put(1, 0); w.put(6, Math.abs(d) - 1); w.put(1, d < 0 ? 1 : 0); } else { w.put(1, 1); w.put(16, d & 65535); }
      const run = e - i - 1; if (!run) w.put(1, 1); else if (run < 16) w.put(5, run); else w.put(16, run);
      prev = v; i = e;
    }
  }
  frame(cells) {
    const S = this.slices, out = S.map(s => this.slice(s, cells)), body = out.reduce((a, b) => a + b.length, 0), pic = 8 + S.length * 2 + body, u = new Uint8Array(8 + 148 + pic), v = new DataView(u.buffer);
    v.setUint32(0, u.length); u.set([0x69, 0x63, 0x70, 0x66], 4); v.setUint16(8, 148); v.setUint16(10, 1);                      // version 1: 4:4:4 with alpha
    u.set([0x62, 0x67, 0x72, 0x64], 12); v.setUint16(16, this.w); v.setUint16(18, this.h); u[20] = 0xC0; u[22] = u[23] = u[24] = 1; u[25] = 2; u[27] = 3; u.fill(4, 28, 92); u.fill(CHROMA, 92, 156);
    u[156] = 64; v.setUint32(157, pic); v.setUint16(161, S.length); u[163] = 3 << 4;
    let t = 164, o = 164 + S.length * 2; for (const b of out) { v.setUint16(t, b.length); t += 2; u.set(b, o); o += b.length; }
    return u;
  }
}

/* ----- the QuickTime file ----- */
const cat = a => { const n = a.reduce((s, x) => s + x.length, 0), u = new Uint8Array(n); let o = 0; for (const x of a) { u.set(x, o); o += x.length; } return u; };
const n4 = (...v) => { const u = new Uint8Array(v.length * 4), d = new DataView(u.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return u; }, n2 = (...v) => { const u = new Uint8Array(v.length * 2), d = new DataView(u.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return u; };
const s4 = t => Uint8Array.from(t, c => c.charCodeAt(0)), box = (t, ...p) => { const b = cat(p); return cat([n4(b.length + 8), s4(t), b]); };
const MATRIX = [65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000];
// frames: sizes in bytes. pictures: one Blob per piece of G frames. l, r: the sound.
function movie(w, h, frames, pictures, l, r, sr) {
  const N = frames.length, A = l.length, per = Math.round(sr * G / FPS), len = Math.max(Math.round(N / FPS * sr), A), parts = [], sound = [];
  for (let a = 0; a < A; a += per) { const n = Math.min(per, A - a), u = new Uint8Array(n * 6); for (let i = 0, o = 0; i < n; i++) for (let c = 0; c < 2; c++) { let x = c ? r[a + i] : l[a + i]; x = Math.round((x < -1 ? -1 : x > 1 ? 1 : x) * 8388607); u[o++] = x >> 16; u[o++] = x >> 8; u[o++] = x; } sound.push(u); }
  const K = Math.max(pictures.length, sound.length), pic = pictures.map((_, i) => frames.slice(i * G, i * G + G).reduce((a, b) => a + b, 0));
  const stsc = (n, full, last) => (n > 1 && last !== full ? [n4(0, 2), n4(1, full, 1), n4(n, last, 1)] : [n4(0, 1), n4(1, n > 1 ? full : last, 1)]);
  const total = pic.reduce((a, b) => a + b, 0) + A * 6, big = total > 4e9;
  const co = v => (big ? box('co64', n4(0, v.length, ...v.flatMap(x => [Math.floor(x / 4294967296), x % 4294967296]))) : box('stco', n4(0, v.length, ...v)));
  const track = (id, dur, scale, vol, type, name, head, stsd, tables, W, H) => box('trak', box('tkhd', n4(3, 0, 0, id, 0, len), n4(0, 0, 0), n2(vol, 0), n4(...MATRIX, W * 65536, H * 65536)),
    box('edts', box('elst', n4(0, 1, Math.round(dur / scale * sr), 0, 65536))),
    box('mdia', box('mdhd', n4(0, 0, 0, scale, dur), n2(0x7fff, 0)), box('hdlr', n4(0), s4('mhlr' + type), n4(0, 0, 0), Uint8Array.of(name.length), s4(name)),
      box('minf', head, box('hdlr', n4(0), s4('dhlrurl '), n4(0, 0, 0), Uint8Array.of(11), s4('DataHandler')), box('dinf', box('dref', n4(0, 1, 12), s4('url '), n4(1))), box('stbl', box('stsd', n4(0, 1), stsd), ...tables))));
  const nm = 'Apple ProRes 4444', cname = new Uint8Array(32); cname[0] = nm.length; cname.set(s4(nm), 1);
  const ap4h = box('ap4h', n4(0), n2(0, 1), n2(0, 0), s4('bgrd'), n4(0, 1023), n2(w, h), n4(0x480000, 0x480000, 0), n2(1), cname, n2(32, 0xffff), box('fiel', Uint8Array.of(1, 0)), box('colr', s4('nclc'), n2(1, 1, 1)), box('pasp', n4(1, 1)));
  const in24 = box('in24', n4(0), n2(0, 1), n2(1, 0), n4(0), n2(2, 16, 0, 0), n4(sr * 65536 >>> 0), n4(1, 3, 6, 2), box('wave', box('frma', s4('in24')), box('enda', n2(0)), n4(8, 0)), box('chan', n4(0, 0x650002, 0, 0)));
  const build = (vo, ao) => box('moov', box('mvhd', n4(0, 0, 0, sr, len, 65536), n2(256, 0), n4(0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, 3)),
    track(1, N * 1000, FPS * 1000, 0, 'vide', 'VideoHandler', box('vmhd', n4(1), n2(0, 0, 0, 0)), ap4h, [box('stts', n4(0, 1, N, 1000)), box('stsc', ...stsc(pictures.length, G, N - G * (pictures.length - 1))), box('stsz', n4(0, 0, N, ...frames)), co(vo)], w, h),
    track(2, A, sr, 256, 'soun', 'SoundHandler', box('smhd', n4(0, 0)), in24, [box('stts', n4(0, 1, A, 1)), box('stsc', ...stsc(sound.length, per, A - per * (sound.length - 1))), box('stsz', n4(0, 6, A)), co(ao)], 0, 0));
  const ftyp = box('ftyp', s4('qt  '), n4(0x20050300), s4('qt  ')), hl = big ? 16 : 8, zero = n => new Array(n).fill(0), base = ftyp.length + build(zero(pictures.length), zero(sound.length)).length + hl;
  const vo = [], ao = []; let o = base; for (let i = 0; i < K; i++) { if (pictures[i]) { vo.push(o); o += pic[i]; parts.push(pictures[i]); } if (sound[i]) { ao.push(o); o += sound[i].length; parts.push(sound[i]); } }
  const head = big ? cat([n4(1), s4('mdat'), n4(Math.floor((total + 16) / 4294967296), (total + 16) % 4294967296)]) : cat([n4(total + 8), s4('mdat')]);
  return new Blob([ftyp, build(vo, ao), head, ...parts], { type: 'video/quicktime' });
}

/* ----- finished pieces wait on disk, so that a long film does not fill the memory ----- */
const shelf = {
  open() { return this.p || (this.p = new Promise((res, rej) => { const q = indexedDB.open('botanical-garden-film', 1); q.onupgradeneeded = () => q.result.createObjectStore('parts'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })); },
  async run(what, ...a) { try { const db = await this.open(); return await new Promise((res, rej) => { const t = db.transaction('parts', what === 'get' ? 'readonly' : 'readwrite'), r = t.objectStore('parts')[what](...a); t.oncomplete = () => res(r.result); t.onerror = t.onabort = () => rej(t.error); }); } catch (e) { return null; } },
  async keep(i, blob) { await this.run('put', blob, i); const b = await this.run('get', i); return b && b.size === blob.size ? b : blob; },
};

/* ----- remembering the garden while it is recorded ----- */
class Film {
  constructor(view, limit) {
    const s = view.s / CH; this.view = view; this.r0 = Math.max(0, Math.ceil(view.stage.top * s)); this.rows = Math.floor(view.h * s - view.stage.bottom * s) - this.r0; this.cols = view.cols; this.all = view.rows;
    if (this.rows < 4) throw new Error('The garden is too small to film.');
    this.max = limit * FPS; this.frames = []; const glyphs = view.glyphs(); this.spec = { cols: this.cols, rows: this.rows, glyphs, halos: view.line ? view.halos(glyphs) : null, inks: view.inks() };
  }
  grab(t) {                                       // t: seconds into the take
    const v = this.view, k = Math.min(this.max, Math.floor(t * FPS) + 1); if (k <= this.frames.length || v.cols !== this.cols || v.rows !== this.all) return;
    const c = v.cells(this.r0, this.rows); while (this.frames.length < k) this.frames.push(c);
  }
  // -> Blob. The pictures are coded in short pieces, several at once.
  async develop(l, r, sr, progress) {
    const F = this.frames, N = Math.min(this.max, Math.max(1, Math.round(l.length / sr * FPS))); if (!F.length) throw new Error('No pictures were recorded.');
    while (F.length < N) F.push(F[F.length - 1]); F.length = N;
    await shelf.run('clear'); const jobs = Math.ceil(N / G), pictures = new Array(jobs), sizes = new Array(jobs); let next = 0, done = 0;
    const got = async (i, out) => { sizes[i] = out.map(u => u.length); pictures[i] = await shelf.keep(i, new Blob(out)); for (let k = i * G; k < Math.min(N, i * G + G); k++) F[k] = null; progress && progress(++done / jobs); };
    const list = i => F.slice(i * G, i * G + G);
    const hands = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 3) - 1, jobs)); let workers = [];
    try {
      const run = () => new Promise((res, rej) => {
        const w = new Worker('js/overlay.js'); workers.push(w); w.onerror = () => rej(new Error('worker'));
        const give = () => { if (next >= jobs) return res(); const i = next++; w.job = i; w.postMessage({ cells: list(i) }); };
        w.onmessage = async e => { if (e.data.error) return rej(new Error(e.data.error)); await got(w.job, e.data.out); give(); };
        w.postMessage({ spec: this.spec }); give();
      });
      await Promise.all(Array.from({ length: hands }, run));
    } catch (e) {                                 // no workers here: code on this thread, one picture at a time
      const c = new Coder(this.spec); for (let i = 0; i < jobs; i++) if (!pictures[i]) { const out = []; for (const x of list(i)) { out.push(c.frame(x)); await new Promise(q => setTimeout(q)); } await got(i, out); }
    } finally { workers.forEach(w => w.terminate()); }
    return movie(this.cols * CW, this.rows * CH, sizes.flat(), pictures, l, r, sr);
  }
}

if (typeof document === 'undefined' && typeof importScripts === 'function') {
  let c = null; onmessage = e => { try { if (e.data.spec) c = new Coder(e.data.spec); else { const out = e.data.cells.map(x => c.frame(x)); postMessage({ out }, out.map(u => u.buffer)); } } catch (x) { postMessage({ error: String(x && x.message) }); } };
}
root.Overlay = { Coder, Film, movie, FPS, G, clear: () => shelf.run('clear') };
if (typeof module !== 'undefined') module.exports = root.Overlay;
})(typeof self !== 'undefined' ? self : globalThis);
