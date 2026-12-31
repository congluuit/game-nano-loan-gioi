// Vét cạn câu đố Thử Thách Trận Pháp: pnpm --filter @nxt/data puzzle [tham số]
//   không tham số: mọi câu trong puzzles.json, bảng: số cách xếp, số cách thắng (seed của đề), tỷ lệ, số cách thắng chắc
//     (thắng cả phần lớn seed phụ), cách xếp ngây thơ thắng hay thua, họ ngây thơ thắng bao nhiêu, lời giải mẫu thắng không
//     và thắng bao nhiêu seed phụ, thời gian. Cuối bảng in các lỗi so với chỉ tiêu (dễ dưới 30%, vừa dưới 15%, khó dưới 5%;
//     vừa và khó thì cách xếp ngây thơ phải thua; lời giải mẫu phải thắng chắc).
//   --id p03,p04      chỉ các câu này.
//   --file <json>     câu thử từ file khác (mảng PuzzleDef hoặc { puzzles: [...] }), để thiết kế mà chưa sửa puzzles.json.
//   --sweep a:b       thử thêm cấp địch từ a tới b (ví dụ -4:6) để chọn độ khó; in tỷ lệ theo từng mức.
//   --key "a&b"       đặc điểm bài học (từ vựng của placementFeatures, nhiều đặc điểm nối bằng &, nhiều phương án nối bằng |):
//                     in tỷ lệ thắng khi có và khi không có. Câu trong file có trường key thì dùng key đó.
//   --refine <out>    (cùng --file các câu đã chỉnh) chọn lại lời giải mẫu gần cách ngây thơ nhất, in --why, ghi ra out.
//   --why             với lời giải mẫu: dời từng tướng sang mỗi ô trống còn lại, đếm bao nhiêu chỗ vẫn thắng (tướng nào
//                     dời đi đâu cũng thua là vị trí mấu chốt, dùng để viết lesson). Không chạy vét cạn.
//   --wins N          in N cách thắng chắc đầu tiên (lưới 3x3, hàng trước ở trên) cùng thống kê ô theo tướng.
//   --fresh           bỏ qua đệm kết quả (node_modules/.cache/nxt-puzzle/cache), tính lại mọi câu.
//   --seeds K         số seed phụ (mặc định 3). --jobs J số tiến trình con (mặc định 24).
//   --tune <out.json> (cùng --file) quét cấp địch -10 tới +24, chọn mức có tỷ lệ gần mức nhắm nhất trong chỉ tiêu (cách ngây thơ thua
//                     ở mọi bậc), lời giải mẫu là cách thắng chắc nhất trên 10 seed phụ; ghi các câu đã chỉnh ra out.json.
// Chạy song song bằng tiến trình con (mỗi con một phần cách xếp của mọi câu). Logic ở puzzle-lib.ts.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { activeFormations } from '@nxt/sim';
import { content, puzzleData, puzzleNaive, puzzlePlacementErrors } from '../src';
import type { PuzzleDef, PuzzleSlot } from '../src';
import { allPlacements, evaluate, extraSeed, gridOf, isNaiveFamily, placementFeatures, placementKey, shortName, solid, winsWith } from './puzzle-lib';

declare const console: { log(...a: unknown[]): void; error(...a: unknown[]): void };
declare const process: { argv: string[]; execPath: string; cwd(): string };

/** Chỉ tiêu tỷ lệ thắng tối đa theo độ khó. */
const MAX_RATE: Record<number, number> = { 1: 0.3, 2: 0.15, 3: 0.05 };
const TMP = 'node_modules/.cache/nxt-puzzle';
/** --fresh: bỏ qua đệm, tính lại hết (để đo thời gian thật). */
let FRESH = false;

interface ShardOut {
  [id: string]: { total: number; wins: Array<[number, number]>; famTotal: number; famWins: number };
}

function child(args: string[]): number {
  const [file, si, sn, seeds] = args;
  const defs = JSON.parse(readFileSync(file!, 'utf8')) as PuzzleDef[];
  const i = Number(si), n = Number(sn), k = Number(seeds);
  const out: ShardOut = {};
  for (const p of defs) {
    const pls = allPlacements(p, content);
    const o = (out[p.id] = { total: pls.length, wins: [] as Array<[number, number]>, famTotal: 0, famWins: 0 });
    for (let j = i; j < pls.length; j += n) {
      const pl = pls[j]!;
      const fam = isNaiveFamily(p, pl, content);
      if (fam) o.famTotal++;
      const win = winsWith(p, pl, content);
      if (!win) continue;
      if (fam) o.famWins++;
      let extra = 0;
      for (let s = 0; s < k; s++) if (winsWith(p, pl, content, extraSeed(p, s))) extra++;
      o.wins.push([j, extra]);
    }
  }
  console.log('@@' + JSON.stringify(out));
  return 0;
}

function runChild(file: string, i: number, n: number, seeds: number): Promise<ShardOut> {
  return new Promise((resolve, reject) => {
    const cp = spawn(process.execPath, ['scripts/run.mjs', 'scripts/puzzle.ts', '--child', file, String(i), String(n), String(seeds)], { cwd: process.cwd() });
    let buf = '';
    let err = '';
    cp.stdout.on('data', (d: Buffer) => { buf += d.toString(); });
    cp.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    cp.on('close', (code: number) => {
      const line = buf.split('\n').find(l => l.startsWith('@@'));
      if (code !== 0 || !line) reject(new Error(`con ${i} lỗi ${code}: ${err.slice(0, 2000)}`));
      else resolve(JSON.parse(line.slice(2)) as ShardOut);
    });
  });
}

/** Khóa đệm của một câu: mọi thứ ảnh hưởng kết quả (tướng, địch, seed, luật, luật chung, số seed phụ). */
function cacheKey(p: PuzzleDef, seeds: number): string {
  const { heroes, enemy, seed, maxTime, modifiers, rules } = p;
  return createHash('sha1').update(JSON.stringify([heroes, enemy, seed, maxTime, modifiers, rules, puzzleData.baseModifiers, seeds])).digest('hex');
}

/** Vét cạn các câu (song song), có đệm theo câu trong TMP/cache để chạy lại chỉ tính câu mới. */
async function crunch(defs: PuzzleDef[], jobs: number, seeds: number) {
  mkdirSync(path.join(TMP, 'cache'), { recursive: true });
  const merged: ShardOut = {};
  const todo: PuzzleDef[] = [];
  for (const p of defs) {
    const f = path.join(TMP, 'cache', `${cacheKey(p, seeds)}.json`);
    if (!FRESH && existsSync(f)) merged[p.id] = JSON.parse(readFileSync(f, 'utf8'));
    else todo.push(p);
  }
  if (todo.length === 0) return merged;
  const fresh = await crunchRaw(todo, jobs, seeds);
  for (const p of todo) {
    merged[p.id] = fresh[p.id]!;
    writeFileSync(path.join(TMP, 'cache', `${cacheKey(p, seeds)}.json`), JSON.stringify(fresh[p.id]));
  }
  return merged;
}

async function crunchRaw(defs: PuzzleDef[], jobs: number, seeds: number) {
  const file = path.join(TMP, `job-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(defs));
  const parts = await Promise.all(Array.from({ length: jobs }, (_, i) => runChild(file, i, jobs, seeds)));
  const merged: ShardOut = {};
  for (const part of parts) {
    for (const [id, o] of Object.entries(part)) {
      const m = (merged[id] ??= { total: o.total, wins: [], famTotal: 0, famWins: 0 });
      m.wins.push(...o.wins); m.famTotal += o.famTotal; m.famWins += o.famWins;
    }
  }
  for (const m of Object.values(merged)) m.wins.sort((a, b) => a[0] - b[0]);
  return merged;
}

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '-');

function loadDefs(args: string[]): PuzzleDef[] {
  const fi = args.indexOf('--file');
  let defs: PuzzleDef[] = puzzleData.puzzles;
  if (fi >= 0) {
    const raw = JSON.parse(readFileSync(args[fi + 1]!, 'utf8')) as PuzzleDef[] | { puzzles: PuzzleDef[] };
    defs = Array.isArray(raw) ? raw : raw.puzzles;
  }
  const ii = args.indexOf('--id');
  if (ii >= 0) {
    const ids = new Set(args[ii + 1]!.split(','));
    defs = defs.filter(p => ids.has(p.id));
  }
  return defs;
}

function withOffset(p: PuzzleDef, d: number): PuzzleDef {
  return { ...p, id: d ? `${p.id}${d > 0 ? '+' : ''}${d}` : p.id, enemy: p.enemy.map(u => ({ ...u, level: Math.max(1, u.level + d) })) };
}

export async function main(args: string[]): Promise<number> {
  if (args[0] === '--child') return child(args.slice(1));
  FRESH = args.includes('--fresh');
  const num = (flag: string, def: number) => { const i = args.indexOf(flag); return i >= 0 ? Number(args[i + 1]) : def; };
  const seeds = num('--seeds', 3), jobs = num('--jobs', 24), showWins = num('--wins', 0);
  const base = loadDefs(args);
  if (args.includes('--why')) { for (const p of base) why(p); return 0; }
  const ri = args.indexOf('--refine');
  if (ri >= 0) return refine(base, args[ri + 1]!, jobs, seeds);
  const ti = args.indexOf('--tune');
  const li = args.indexOf('--levels');
  if (ti >= 0) return tune(base, args[ti + 1]!, jobs, seeds, li >= 0 ? args[li + 1]!.split(',').map(Number) : null);
  const si = args.indexOf('--sweep');
  const [lo, hi] = si >= 0 ? args[si + 1]!.split(':').map(Number) as [number, number] : [0, 0];
  const defs = base.flatMap(p => Array.from({ length: hi - lo + 1 }, (_, k) => withOffset(p, lo + k)));
  const t0 = Date.now();
  const res = await crunch(defs, jobs, seeds);
  const sec = (Date.now() - t0) / 1000;

  const problems: string[] = [];
  console.log('câu      bậc tướng  cách  thắng   tỷ lệ  chắc  ngây thơ  họ ngây thơ   mẫu     mẫu seed phụ   có key      không key');
  const ki = args.indexOf('--key');
  for (const p of defs) {
    const r = res[p.id]!;
    const key = ki >= 0 ? args[ki + 1]! : (p as PuzzleDef & { key?: string }).key;
    const ks = key ? keyStats(p, key, new Set(r.wins.map(([j]) => j))) : '';
    const solidN = r.wins.filter(([, e]) => e * 3 >= seeds * 2).length;
    const naive = puzzleNaive(p, content);
    const naiveWin = winsWith(p, naive, content);
    const sol = p.solution.length ? evaluate(p, p.solution, content, 10) : { win: false, extra: 0 };
    const rate = r.wins.length / r.total;
    console.log(`${p.id.padEnd(8)} ${String(p.level).padEnd(3)} ${String(p.heroes.length).padEnd(5)} ${String(r.total).padStart(5)} ${String(r.wins.length).padStart(5)} ${pct(r.wins.length, r.total).padStart(7)} ${String(solidN).padStart(5)}  ${(naiveWin ? 'THẮNG' : 'thua').padEnd(8)}  ${`${r.famWins}/${r.famTotal}`.padStart(11)}   ${(sol.win ? 'THẮNG' : 'thua').padEnd(6)}  ${sol.extra}/10   ${ks}`);
    if (rate > MAX_RATE[p.level]!) problems.push(`${p.id}: tỷ lệ ${pct(r.wins.length, r.total)} vượt ${MAX_RATE[p.level]! * 100}%`);
    if (r.wins.length === 0) problems.push(`${p.id}: không có lời giải`);
    if (p.level > 1 && naiveWin) problems.push(`${p.id}: cách xếp ngây thơ thắng`);
    if (!solid({ win: sol.win, extra: sol.extra }, 10)) problems.push(`${p.id}: lời giải mẫu không thắng chắc (${sol.win ? 'thắng' : 'thua'}, ${sol.extra}/10 seed phụ)`);
    if (showWins > 0) {
      const pls = allPlacements(p, content);
      const good = r.wins.filter(([, e]) => e * 3 >= seeds * 2).map(([j]) => pls[j]!);
      console.log(`  ngây thơ: ${placementKey(naive)}`);
      printConditions(p, pls, new Set(r.wins.map(([j]) => j)));
      printWins(p, good, showWins);
    }
  }
  console.log(`\n${defs.length} câu, ${Object.values(res).reduce((s, r) => s + r.total, 0)} cách xếp, ${sec.toFixed(1)} giây (${jobs} tiến trình, ${seeds} seed phụ)`);
  if (si < 0) {
    if (problems.length) console.log(`\nChưa đạt:\n  ${problems.join('\n  ')}`);
    else console.log('\nMọi câu đạt chỉ tiêu.');
  }
  return 0;
}

/** Cách xếp có đặc điểm bài học không: key dạng "a&b|c" (hoặc của các nhóm, mỗi nhóm cần đủ mọi đặc điểm). */
export function hasKey(p: PuzzleDef, pl: readonly PuzzleSlot[], key: string): boolean {
  const fs = new Set(placementFeatures(p, pl, content));
  return key.split('|').some(g => g.split('&').every(f => fs.has(f.trim())));
}

function keyStats(p: PuzzleDef, key: string, wins: Set<number>): string {
  const pls = allPlacements(p, content);
  let n = 0, w = 0;
  pls.forEach((pl, j) => { if (hasKey(p, pl, key)) { n++; if (wins.has(j)) w++; } });
  return `${w}/${n} (${pct(w, n)})  ${wins.size - w}/${pls.length - n} (${pct(wins.size - w, pls.length - n)})`;
}

/** Khác cách xếp ngây thơ bao nhiêu: số tướng đổi ô (nặng) cộng tổng chênh hàng, cột (nhẹ). */
function naiveDistance(p: PuzzleDef, pl: readonly PuzzleSlot[]): number {
  const naive = new Map(puzzleNaive(p, content).map(s => [s.heroId, s.cell]));
  let d = 0;
  for (const s of pl) {
    const c = naive.get(s.heroId)!;
    if (c !== s.cell) d += 100 + Math.abs(Math.floor(c / 3) - Math.floor(s.cell / 3)) * 10 + Math.abs((c % 3) - (s.cell % 3));
  }
  return d;
}

/**
 * Lời giải mẫu: trong các cách thắng cả seed phụ (và thỏa key), lấy cách gần cách xếp ngây thơ nhất mà thắng ít nhất 8/10
 * seed phụ khác, để lời giải chỉ ra đúng thay đổi mấu chốt so với cách người chơi hay xếp.
 */
function chooseSolution(p: PuzzleDef, cands: PuzzleSlot[][]): { sol: PuzzleSlot[]; rob: number } | null {
  const sorted = [...cands].sort((a, b) => naiveDistance(p, a) - naiveDistance(p, b));
  let fallback: { sol: PuzzleSlot[]; rob: number } | null = null;
  for (const pl of sorted.slice(0, 80)) {
    const rob = evaluate(p, pl, content, 10).extra;
    if (rob >= 8) return { sol: pl, rob };
    if (rob >= 7 && !fallback) fallback = { sol: pl, rob };
  }
  return fallback;
}

/** Chọn lại lời giải mẫu cho các câu đã chỉnh cấp (không đổi địch), in phân tích --why. */
async function refine(base: PuzzleDef[], outFile: string, jobs: number, seeds: number): Promise<number> {
  const res = await crunch(base, jobs, seeds);
  const out: PuzzleDef[] = [];
  for (const p of base) {
    const pls = allPlacements(p, content);
    const key = (p as PuzzleDef & { key?: string }).key;
    const cands = res[p.id]!.wins.filter(([j, e]) => e === seeds && (!key || hasKey(p, pls[j]!, key))).map(([j]) => pls[j]!);
    const c = chooseSolution(p, cands);
    if (!c) { console.log(`${p.id}: không có lời giải chắc`); continue; }
    const q = { ...p, solution: c.sol };
    out.push(q);
    why(q);
  }
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  return 0;
}

function why(p: PuzzleDef) {
  console.log(`${p.id}: lời giải ${placementKey(p.solution)} ${winsWith(p, p.solution, content) ? 'thắng' : 'THUA'}, ngây thơ ${placementKey(puzzleNaive(p, content))}`);
  for (const pl of [p.solution]) for (const row of gridOf(pl, shortName)) console.log(`     ${row}`);
  const used = new Set(p.solution.map(s => s.cell));
  for (const s of p.solution) {
    const ok: number[] = [];
    const free = [...Array(9).keys()].filter(c => !used.has(c));
    for (const c of free) {
      const pl = p.solution.map(x => (x === s ? { ...x, cell: c } : x));
      if (p.rules?.length && puzzlePlacementErrors(p, pl, content).length) continue;
      if (winsWith(p, pl, content)) ok.push(c);
    }
    // Đổi chỗ với từng đồng đội.
    const swaps = p.solution.filter(x => x !== s).filter(o => {
      const pl = p.solution.map(x => (x === s ? { ...x, cell: o.cell } : x === o ? { ...x, cell: s.cell } : x));
      return (!p.rules?.length || !puzzlePlacementErrors(p, pl, content).length) && winsWith(p, pl, content);
    }).map(o => shortName(o.heroId));
    console.log(`  ${shortName(s.heroId).padEnd(7)} ô ${s.cell}: dời sang ô trống còn thắng ở [${ok.join(' ')}] / ${free.length}; đổi chỗ còn thắng với [${swaps.join(' ')}]`);
  }
}

/** Tỷ lệ tối thiểu khi chỉnh (để câu không quá khó so với bậc) và tỷ lệ nhắm tới. */
const MIN_RATE: Record<number, number> = { 1: 0.08, 2: 0.02, 3: 0.002 };
const TARGET_RATE: Record<number, number> = { 1: 0.16, 2: 0.07, 3: 0.025 };

async function tune(base: PuzzleDef[], outFile: string, jobs: number, seeds: number, levels: number[] | null): Promise<number> {
  const offsets = Array.from({ length: 35 }, (_, k) => k - 10);
  const defs = base.flatMap(p => offsets.map(d => withOffset(p, d)));
  const t0 = Date.now();
  const res = await crunch(defs, jobs, seeds);
  // Kết quả theo id có hậu tố mức cấp, dùng chung cho mọi bậc thử (--levels 2,3 chọn riêng cho từng bậc từ cùng một lần tính).
  const out: PuzzleDef[] = [];
  const bases = levels ? base.flatMap(p => levels.map(l => ({ ...p, level: l as 1 | 2 | 3, id: `${p.id}_L${l}`, src: p.id }))) : base.map(p => ({ ...p, src: p.id }));
  for (const lp of bases) {
    const p: PuzzleDef = { ...lp, id: lp.src };
    const pls = allPlacements(p, content);
    let chosen: { d: number; v: PuzzleDef; rate: number; sol: PuzzleSlot[]; rob: number; cover: number; score: number } | null = null;
    // Các mức trong chỉ tiêu mà ngây thơ thua (nếu cần) và có lời giải chắc (thỏa key nếu có). Có key thì chọn mức mà key phủ
    // nhiều cách thắng nhất (lời giải có lý do), không thì mức gần tỷ lệ nhắm tới nhất.
    const key = (p as PuzzleDef & { key?: string }).key;
    for (const d of offsets) {
      const v = withOffset(p, d);
      const r = res[v.id]!;
      const rate = r.wins.length / r.total;
      if (rate > MAX_RATE[p.level]! || rate < MIN_RATE[p.level]!) continue;
      if (winsWith(v, puzzleNaive(v, content), content)) continue;
      const keyed = r.wins.filter(([j]) => !key || hasKey(v, pls[j]!, key));
      const cover = keyed.length / Math.max(1, r.wins.length);
      const pick = chooseSolution(v, keyed.filter(([, e]) => e === seeds).map(([j]) => pls[j]!));
      if (!pick) continue;
      const best = pick.sol, rob = pick.rob;
      const score = (key ? cover : 0) - Math.abs(rate - TARGET_RATE[p.level]!);
      if (!chosen || score > chosen.score) chosen = { d, v, rate, sol: best, rob, cover, score };
    }
    if (!chosen) { console.log(`${lp.id}: không tìm được mức cấp đạt chỉ tiêu`); continue; }
    const { v } = chosen;
    console.log(`${lp.id}: địch ${chosen.d >= 0 ? '+' : ''}${chosen.d} cấp, tỷ lệ ${(chosen.rate * 100).toFixed(1)}%, key phủ ${(chosen.cover * 100).toFixed(0)}% cách thắng, lời giải ${placementKey(chosen.sol)} (${chosen.rob}/10 seed phụ), ngây thơ ${placementKey(puzzleNaive(v, content))}`);
    const kk = (p as PuzzleDef & { key?: string }).key;
    if (kk) console.log(`  key "${kk}": ${keyStats(v, kk, new Set(res[v.id]!.wins.map(([j]) => j)))}`);
    printConditions(v, pls, new Set(res[v.id]!.wins.map(([j]) => j)));
    out.push({ ...p, id: lp.id, enemy: v.enemy, solution: chosen.sol, rate: chosen.rate, cover: chosen.cover } as PuzzleDef);
  }
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  console.log(`
${base.length} câu, ${((Date.now() - t0) / 1000).toFixed(1)} giây, ghi ${outFile}`);
  return 0;
}

/** In các đặc điểm phủ gần hết cách thắng (điều kiện gần như cần) cùng tỷ lệ thắng khi có và khi không có. */
function printConditions(p: PuzzleDef, pls: PuzzleSlot[][], wins: Set<number>) {
  const has = new Map<string, { n: number; w: number }>();
  pls.forEach((pl, j) => {
    for (const f of placementFeatures(p, pl, content)) {
      const o = has.get(f) ?? { n: 0, w: 0 };
      o.n++; if (wins.has(j)) o.w++;
      has.set(f, o);
    }
  });
  const rows = [...has].map(([f, o]) => ({ f, ...o, cover: o.w / Math.max(1, wins.size), rest: (wins.size - o.w) / Math.max(1, pls.length - o.n) }))
    .filter(x => x.cover >= 0.75 && x.n < pls.length).sort((a, b) => b.cover - a.cover || a.n - b.n).slice(0, 12);
  for (const x of rows) console.log(`  điều kiện "${x.f}": phủ ${(x.cover * 100).toFixed(0)}% cách thắng, có thì thắng ${pct(x.w, x.n)}, không có thì ${(x.rest * 100).toFixed(1)}%`);
}

function printWins(p: PuzzleDef, good: PuzzleSlot[][], n: number) {
  // Thống kê ô của từng tướng trong các cách thắng chắc: thấy ngay tướng nào phải đứng đâu.
  for (const h of p.heroes) {
    const cnt = Array(9).fill(0) as number[];
    for (const pl of good) cnt[pl.find(s => s.heroId === h.heroId)!.cell]!++;
    console.log(`  ${shortName(h.heroId).padEnd(7)} ô: ${cnt.map((c, i) => `${i}:${c}`).join(' ')}`);
  }
  const forms = new Map<string, number>();
  for (const pl of good) for (const f of activeFormations(pl.map(s => s.cell), content.formations)) forms.set(f.id, (forms.get(f.id) ?? 0) + 1);
  console.log(`  trận pháp trong ${good.length} cách thắng chắc: ${[...forms].map(([k, v]) => `${k} ${v}`).join(', ') || 'không'}`);
  for (const pl of good.slice(0, n)) {
    console.log(`  ${placementKey(pl)}`);
    for (const row of gridOf(pl, shortName)) console.log(`     ${row}`);
  }
  // In lại lời giải nằm trong puzzleInput để chép vào json.
  if (good[0]) console.log(`  json: ${JSON.stringify(good[0])}`);
}
