// Test-renders a postcard without a browser:  node tools/render.js 338 75 out.wav [param=value ...]
// mixed=0,5,9 chooses which instruments play in Mixed (voice=4), voice=9 plays one alone
const fs = require('fs'), path = require('path');
const Engine = require(path.join(__dirname, '../js/engine.js'));
const [seed, secs, file, ...kv] = process.argv.slice(2);
const sr = 48000, e = new Engine(sr, +seed || 427), L = [], R = [];
e.message({ k: 'params', values: Engine.seedling(+seed || 427) });
for (const a of kv) { const [k, v] = a.split('='); if (k === 'mixed') { e.players(v.split(',').map(Number)); continue; } e.message({ k: 'param', name: k, value: +v }); }
e.reseed(+seed || 427);
let done = false, most = 0, hits = 0;
e.recOut = (l, r, end) => { if (end) done = true; else { L.push(l); R.push(r); } };
e.message({ k: 'rec', seconds: +secs || 75 });
const a = new Float32Array(128), b = new Float32Array(128), t0 = process.hrtime.bigint();
while (!done) { e.process(a, b, 128); if (e.pos % 1536 === 0) { const s = e.snapshot(); hits += s.hits.length / 2; most = Math.max(most, e.plants.length); } }
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
const n = L.reduce((x, y) => x + y.length, 0), buf = Buffer.alloc(44 + n * 6);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 6, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 6, 28); buf.writeUInt16LE(6, 32); buf.writeUInt16LE(24, 34); buf.write('data', 36); buf.writeUInt32LE(n * 6, 40);
let o = 44; L.forEach((l, k) => { for (let i = 0; i < l.length; i++) for (const x of [l[i], R[k][i]]) { buf.writeIntLE(Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607))), o, 3); o += 3; } });
if (file) fs.writeFileSync(file, buf);
console.log(`seed ${seed}: ${(n / sr).toFixed(3)} s, ${hits} grains, at most ${most} plants, ${(ms / (n / sr) / 10).toFixed(1)} % CPU`);
