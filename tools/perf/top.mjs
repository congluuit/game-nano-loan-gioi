// Tóm tắt hồ sơ CPU (.cpuprofile do tools/perf/run.mjs --profile ghi): hàm tốn nhiều thời gian tự thân nhất và tổng
// (gồm hàm con), gom theo tên hàm và file. Dùng để tìm chỗ nóng trước khi sửa.
//   node tools/perf/top.mjs perf-out/prof-battle-4x-dpr2.cpuprofile [--n 30] [--filter battle/]
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) { console.log('Cách dùng: node tools/perf/top.mjs <file.cpuprofile> [--n 30] [--filter chuỗi]'); process.exit(1); }
const argv = process.argv.slice(3);
const get = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const N = Number(get('n', 30));
const FILTER = get('filter', '');
const prof = JSON.parse(readFileSync(file, 'utf8'));
const byId = new Map(prof.nodes.map(n => [n.id, n]));
const parent = new Map();
for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const self = new Map();
const dts = prof.timeDeltas;
for (let i = 0; i < prof.samples.length; i++) self.set(prof.samples[i], (self.get(prof.samples[i]) ?? 0) + (dts[i] ?? 0));
const total = dts.reduce((a, b) => a + b, 0);
const key = n => {
  const cf = n.callFrame;
  const url = cf.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '');
  return `${cf.functionName || '(ẩn danh)'} ${url ? `${url}:${cf.lineNumber + 1}` : ''}`.trim();
};
const selfBy = new Map(), totalBy = new Map();
for (const n of prof.nodes) {
  const t = self.get(n.id) ?? 0;
  if (!t) continue;
  const k = key(n);
  selfBy.set(k, (selfBy.get(k) ?? 0) + t);
  // Tổng: cộng cho mọi tổ tiên khác tên (mỗi tên một lần trên một đường).
  const seen = new Set();
  for (let id = n.id; id !== undefined; id = parent.get(id)) {
    const kk = key(byId.get(id));
    if (seen.has(kk)) continue;
    seen.add(kk);
    totalBy.set(kk, (totalBy.get(kk) ?? 0) + t);
  }
}
const pct = t => `${(t / total * 100).toFixed(1).padStart(5)}%`;
const show = (title, m) => {
  console.log(`\n${title}`);
  [...m].filter(([k]) => !FILTER || k.includes(FILTER)).sort((a, b) => b[1] - a[1]).slice(0, N)
    .forEach(([k, t]) => console.log(`${pct(t)} ${(t / 1000).toFixed(0).padStart(6)} ms  ${k}`));
};
console.log(`Tổng ${(total / 1000).toFixed(0)} ms mẫu`);
show('Tự thân:', selfBy);
show('Tổng (gồm hàm con):', totalBy);
