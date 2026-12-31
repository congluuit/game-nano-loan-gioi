// Sinh kho màn rút chốt cho vòng chơi hằng ngày. Chạy trong apps/game:
//   node src/minigame/gen/run-gen.mjs                 (sinh lại kho 90 màn, ghi pool/pool.json và packages/data/src/pinpull_pool.json)
//   node src/minigame/gen/run-gen.mjs --stats 200     (chỉ thử 200 seed mỗi bậc, in lý do bị loại, không ghi file)
// Mỗi bậc quét một dải seed cố định, chia cho nhiều tiến trình con; kết quả xếp theo seed nên chạy lại ra đúng kho cũ.
// Dùng vite ssrLoadModule để đọc thẳng TypeScript như check-levels.mjs.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';

const here = fileURLToPath(import.meta.url);
const root = resolve(here, '../../../..');
const repo = resolve(root, '../..');

/** Bậc: số chốt, số màn cần, dải seed quét. */
const TIERS = [
  { tier: 1, pins: 2, need: 30, seeds: 400 },
  { tier: 2, pins: 3, need: 36, seeds: 1500 },
  { tier: 3, pins: 4, need: 24, seeds: 3500 }
];
const EVAL = { maxWinRatio: 0.35, fastSettle: 1.5, rushSettle: 0.5, goalRatio: 0.8 };

async function loadModules() {
  const { createServer } = await import(pathToFileURL(resolve(root, 'node_modules/vite/dist/node/index.js')).href);
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  const gen = await server.ssrLoadModule('/src/minigame/gen/generate.ts');
  const names = await server.ssrLoadModule('/src/minigame/gen/names.ts');
  return { server, gen, names };
}

// Tiến trình con: chấm một phần dải seed
if (process.argv[2] === '--worker') {
  const [pins, from, to, step] = process.argv.slice(3).map(Number);
  const { server, gen } = await loadModules();
  try {
    for (let seed = from; seed < to; seed += step) {
      const g = gen.generate(seed * 7919 + pins, pins);
      if (!g) { process.send({ seed, skip: true }); continue; }
      const t0 = Date.now();
      const e = gen.evaluate(g, EVAL);
      process.send({ seed, ok: e.ok, why: e.why, ms: Date.now() - t0, nondet: e.nondeterministic, ...(e.ok ? { level: e.level, wins: e.wins, family: e.family, features: e.features, orders: e.orders } : {}) });
    }
  } finally {
    await server.close();
  }
  process.exit(0);
}

// Tiến trình chính
const statsIdx = process.argv.indexOf('--stats');
const statsSeeds = statsIdx > 0 ? Number(process.argv[statsIdx + 1] ?? 200) : 0;
const dumpIdx = process.argv.indexOf('--dump');
const dumpDir = dumpIdx > 0 ? process.argv[dumpIdx + 1] : '';
const onlyIdx = process.argv.indexOf('--tier');
const onlyTier = onlyIdx > 0 ? Number(process.argv[onlyIdx + 1]) : 0;
const workers = Math.max(1, Math.min(24, availableParallelism() - 2));

function scan(pins, seeds) {
  return new Promise((done, fail) => {
    const results = [];
    let alive = workers;
    for (let w = 0; w < workers; w++) {
      const child = fork(here, ['--worker', String(pins), String(w), String(seeds), String(workers)], { cwd: root, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      child.on('message', m => results.push(m));
      child.on('exit', code => {
        if (code) return fail(new Error(`tiến trình con thoát mã ${code}`));
        if (--alive === 0) done(results.sort((a, b) => a.seed - b.seed));
      });
    }
  });
}

const signature = r => `${r.family}|${r.features.filter(f => f !== 'mirror').join(',')}|${r.level.solution.length}|${r.wins.length}`;

const picked = [];
const report = [];
const nondetAll = [];
for (const t of TIERS) {
  if (onlyTier && t.tier !== onlyTier) continue;
  const seeds = statsSeeds || t.seeds;
  const t0 = Date.now();
  const results = await scan(t.pins, seeds);
  for (const r of results) if (r.nondet?.length) nondetAll.push({ tier: t.tier, seed: r.seed, orders: r.nondet });
  const ok = results.filter(r => r.ok);
  if (statsSeeds) {
    const why = {};
    for (const r of results) if (!r.ok) { const k = r.skip ? 'hình học hỏng' : r.why.replace(/ \(.*$/, ''); why[k] = (why[k] ?? 0) + 1; }
    const fam = {};
    for (const r of ok) { const k = signature(r); fam[k] = (fam[k] ?? 0) + 1; }
    console.log(`Bậc ${t.tier}: ${ok.length}/${results.length} đạt, ${((Date.now() - t0) / 1000).toFixed(0)} giây`);
    console.log('  bị loại:', why);
    console.log('  kiểu đạt:', fam);
    if (dumpDir) writeFileSync(resolve(dumpDir, `tier${t.tier}.json`), JSON.stringify(ok.map(r => ({ ...r.level, id: String(r.seed), title: signature(r) }))));
    continue;
  }
  // Chia màn đạt theo kiểu (họ, thứ có trong màn, độ dài lời giải, số thứ tự thắng) rồi lấy xoay vòng từng kiểu cho đỡ trùng.
  const bySig = new Map();
  for (const r of ok) { const s = signature(r); if (!bySig.has(s)) bySig.set(s, []); bySig.get(s).push(r); }
  const groups = [...bySig.values()];
  const chosen = [];
  for (let round = 0; chosen.length < t.need && groups.some(g => g.length > round); round++) {
    for (const g of groups) if (g[round] && chosen.length < t.need) chosen.push(g[round]);
  }
  if (chosen.length < t.need) throw new Error(`Bậc ${t.tier} chỉ có ${chosen.length}/${t.need} màn đạt, tăng dải seed`);
  chosen.sort((a, b) => a.seed - b.seed);
  for (const r of chosen) picked.push({ ...r, tier: t.tier });
  const ratio = chosen.reduce((s, r) => s + r.wins.length / r.orders, 0) / chosen.length;
  report.push({ tier: t.tier, count: chosen.length, avgWinRatio: ratio, scanned: results.length, passed: ok.length, seconds: (Date.now() - t0) / 1000 });
}

if (nondetAll.length) console.log('CẢNH BÁO: có màn chạy lại ra khác kết quả', JSON.stringify(nondetAll.slice(0, 10)));
if (statsSeeds) process.exit(0);

// Đặt id, tiêu đề, gợi ý rồi ghi file.
const { server, names } = await loadModules();
try {
  const pool = picked.map((r, i) => {
    const id = 'p' + String(i + 1).padStart(3, '0');
    const { title, hint } = names.nameLevel(i, r.level, r.features);
    return { ...r, level: { ...r.level, id, title, hint } };
  });
  mkdirSync(resolve(root, 'src/minigame/pool'), { recursive: true });
  writeFileSync(resolve(root, 'src/minigame/pool/pool.json'), JSON.stringify(pool.map(r => r.level), null, 1) + '\n');
  const compact = pool.map(r => ({ id: r.level.id, title: r.level.title, tier: r.tier, pins: r.level.pins.map(p => p.id), wins: r.wins }));
  writeFileSync(resolve(repo, 'packages/data/src/pinpull_pool.json'), JSON.stringify(compact) + '\n');
} finally {
  await server.close();
}
for (const r of report) console.log(`Bậc ${r.tier}: ${r.count} màn (đạt ${r.passed}/${r.scanned} seed), tỉ lệ thứ tự thắng trung bình ${(r.avgWinRatio * 100).toFixed(1)}%, ${r.seconds.toFixed(0)} giây`);
