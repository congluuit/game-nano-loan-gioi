// Tìm ý câu đố bằng quét ngẫu nhiên: pnpm --filter @nxt/data puzzle:scan [--n 60] [--seed 1] [--heroes 4] [--jobs 24] [--enemy 3:5]
//   Sinh n đề ngẫu nhiên từ tướng có rig (đội ta heroes tướng, địch 3 đến 5 tướng, cùng cấp 30), chạy mọi cách xếp với 2 seed,
//   chấm mỗi cách xếp bằng độ chênh máu (thắng: phần máu ta còn; thua: âm phần máu địch còn). Nhóm mạnh nhất (8% đầu) là
//   những cách sẽ thắng khi chỉnh địch mạnh lên. Đề tốt là đề mà nhóm mạnh nhất có chung một đặc điểm hiếm (tướng X ở hàng r,
//   trận pháp f, B đứng sau A, X đối diện địch Y): đó là ý câu đố có lý do. In 15 đề điểm cao nhất, ghi mọi đề vào file
//   node_modules/.cache/nxt-puzzle/scan-<seed>.json để chỉnh cấp bằng scripts/puzzle.ts --file ... --sweep.
//   --level 1|2|3 bậc ghi vào file, --top K số đề ghi (mặc định 15). Thu hẹp: --must a,b (đội ta phải có), --pool a,b,c (đội ta chỉ lấy từ đây), --emust a,b (địch phải có), --epool (địch chỉ
//   lấy từ đây), --rule tam_tai (luật bắt trận pháp), --mods '<json Modifier[]>'.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isMelee, Rng, simulateBattle } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { content, puzzleInput, puzzleNaive } from '../src';
import type { PuzzleDef, PuzzleSlot } from '../src';
import manifest from '../../../apps/game/public/rigs/manifest.json';
import { allPlacements, extraSeed, placementFeatures, placementKey, shortName } from './puzzle-lib';

declare const console: { log(...a: unknown[]): void };
declare const process: { execPath: string; cwd(): string };

const TMP = 'node_modules/.cache/nxt-puzzle';
const LEVEL = 30;

/** Chênh máu của một trận: thắng thì phần máu ta còn (0..1), thua thì âm phần máu địch còn. */
export function margin(p: PuzzleDef, pl: readonly PuzzleSlot[], seed: number): number {
  const log = simulateBattle({ ...puzzleInput(p, pl), seed }, content);
  const frac = (side: 0 | 1) => {
    let hp = 0, max = 0;
    for (const u of log.units) if (u.side === side && !u.spawn) { hp += Math.max(0, log.finalHp[u.uid] ?? 0); max += u.maxHp; }
    return max ? hp / max : 0;
  };
  return log.winner === 0 ? frac(0) : -frac(1);
}

function child(args: string[]): number {
  const [file, si, sn] = args;
  const defs = JSON.parse(readFileSync(file!, 'utf8')) as PuzzleDef[];
  const i = Number(si), n = Number(sn);
  const out: Record<string, Array<[number, number]>> = {};
  for (const p of defs) {
    const pls = allPlacements(p, content);
    const o: Array<[number, number]> = (out[p.id] = []);
    for (let j = i; j < pls.length; j += n) o.push([j, (margin(p, pls[j]!, p.seed) + margin(p, pls[j]!, extraSeed(p, 0))) / 2]);
  }
  console.log('@@' + JSON.stringify(out));
  return 0;
}

function runChild(file: string, i: number, n: number): Promise<Record<string, Array<[number, number]>>> {
  return new Promise((resolve, reject) => {
    const cp = spawn(process.execPath, ['scripts/run.mjs', 'scripts/puzzle-scan.ts', '--child', file, String(i), String(n)], { cwd: process.cwd() });
    let buf = '', err = '';
    cp.stdout.on('data', (d: Buffer) => { buf += d.toString(); });
    cp.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    cp.on('close', (code: number) => {
      const line = buf.split('\n').find(l => l.startsWith('@@'));
      if (code !== 0 || !line) reject(new Error(`con ${i} lỗi ${code}: ${err.slice(0, 2000)}`));
      else resolve(JSON.parse(line.slice(2)));
    });
  });
}

export interface FeatureScore { f: string; cover: number; freq: number }

/** Đặc điểm phủ nhiều nhất nhóm top so với tần suất trong mọi cách xếp. */
export function bestFeatures(p: PuzzleDef, pls: PuzzleSlot[][], top: Set<number>): FeatureScore[] {
  const cnt = new Map<string, { n: number; t: number }>();
  pls.forEach((pl, j) => {
    for (const f of placementFeatures(p, pl, content)) {
      const o = cnt.get(f) ?? { n: 0, t: 0 };
      o.n++; if (top.has(j)) o.t++;
      cnt.set(f, o);
    }
  });
  // Đặc điểm "ô cụ thể" quá hẹp để làm bài học, chỉ xét hàng, cột, đối diện, trận pháp, đứng sau, sâu nhất.
  const singles = [...cnt].filter(([f]) => !f.includes(' ô ')).map(([f, o]) => ({ f, cover: o.t / top.size, freq: o.n / pls.length }))
    .sort((a, b) => (b.cover - b.freq) - (a.cover - a.freq));
  // Cặp đặc điểm (cùng có): từ 12 đặc điểm phủ nhiều nhất.
  const head = singles.filter(x => x.cover >= 0.5).slice(0, 12).map(x => x.f);
  const featsOf = pls.map(pl => new Set(placementFeatures(p, pl, content)));
  const pairs: FeatureScore[] = [];
  for (let a = 0; a < head.length; a++) for (let b = a + 1; b < head.length; b++) {
    let nn = 0, t = 0;
    featsOf.forEach((fs, j) => { if (fs.has(head[a]!) && fs.has(head[b]!)) { nn++; if (top.has(j)) t++; } });
    pairs.push({ f: `${head[a]} + ${head[b]}`, cover: t / top.size, freq: nn / pls.length });
  }
  return [...singles, ...pairs].sort((a, b) => (b.cover - b.freq) - (a.cover - a.freq));
}

function pick<T>(rng: Rng, list: readonly T[], k: number): T[] {
  const a = [...list];
  const out: T[] = [];
  while (out.length < k && a.length) out.push(a.splice(Math.floor(rng.next() * a.length), 1)[0]!);
  return out;
}

interface Gen { n: number; seed: number; heroes: number; eLo: number; eHi: number; must: string[]; pool: string[]; emust: string[]; epool: string[]; rule?: string; mods?: PuzzleDef['modifiers'] }

function candidates(g: Gen): PuzzleDef[] {
  const rng = new Rng(g.seed);
  const out: PuzzleDef[] = [];
  let guard = 0;
  while (out.length < g.n && guard++ < 100000) {
    const ours = [...g.must, ...pick(rng, g.pool.filter(id => !g.must.includes(id)), g.heroes - g.must.length)];
    const melee = ours.filter(id => isMelee(content.heroes[id]!)).length;
    if (melee === 0 || melee === ours.length) continue;
    const ne = g.eLo + Math.floor(rng.next() * (g.eHi - g.eLo + 1));
    const cells = pick(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8], ne);
    const foes = [...g.emust, ...pick(rng, g.epool.filter(id => !g.emust.includes(id)), ne - g.emust.length)];
    const enemy: UnitInput[] = foes.map((id, k) => ({ heroId: id, level: LEVEL, cell: cells[k]! }));
    const p: PuzzleDef = { id: `s${g.seed}_${out.length}`, level: 2, heroes: ours.map(id => ({ heroId: id, level: LEVEL })), enemy, seed: 9000 + g.seed * 100 + out.length, solution: [] };
    if (g.rule) p.rules = [{ kind: 'requireFormation', id: g.rule }];
    if (g.mods?.length) p.modifiers = g.mods;
    out.push(p);
  }
  return out;
}

export async function main(args: string[]): Promise<number> {
  if (args[0] === '--child') return child(args.slice(1));
  const num = (flag: string, def: number) => { const i = args.indexOf(flag); return i >= 0 ? Number(args[i + 1]) : def; };
  const n = num('--n', 60), seed = num('--seed', 1), heroes = num('--heroes', 4), jobs = num('--jobs', 24);
  const str = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1]! : ''; };
  const list = (flag: string, def: string[]) => (str(flag) ? str(flag).split(',') : def);
  const ei = args.indexOf('--enemy');
  const [eLo, eHi] = ei >= 0 ? args[ei + 1]!.split(':').map(Number) as [number, number] : [3, 5];
  const roster = manifest as string[];
  const defs = candidates({
    n, seed, heroes, eLo, eHi, must: list('--must', []), pool: list('--pool', roster), emust: list('--emust', []), epool: list('--epool', roster),
    rule: str('--rule') || undefined, mods: str('--mods') ? JSON.parse(str('--mods')) : undefined
  });
  mkdirSync(TMP, { recursive: true });
  const file = path.join(TMP, `scanjob-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(defs));
  const t0 = Date.now();
  const parts = await Promise.all(Array.from({ length: jobs }, (_, i) => runChild(file, i, jobs)));
  const rows: Array<{ p: PuzzleDef; best: FeatureScore[]; topMargin: number; naiveRank: number; spread: number }> = [];
  for (const p of defs) {
    const pls = allPlacements(p, content);
    const m = new Array<number>(pls.length);
    for (const part of parts) for (const [j, v] of part[p.id]!) m[j] = v;
    const order = [...m.keys()].sort((a, b) => m[b]! - m[a]!);
    const top = new Set(order.slice(0, Math.max(3, Math.round(pls.length * 0.08))));
    const naiveKey = placementKey(puzzleNaive(p, content));
    const naiveRank = order.findIndex(j => placementKey(pls[j]!) === naiveKey) / pls.length;
    const best = bestFeatures(p, pls, top).slice(0, 4);
    rows.push({ p, best, topMargin: m[order[0]!]!, naiveRank, spread: m[order[top.size - 1]!]! - m[order[Math.floor(pls.length / 2)]!]! });
  }
  // Đề mà chỗ đứng gần như không đổi kết quả (chênh top và giữa nhỏ) thì bỏ xuống cuối.
  const score = (r: typeof rows[number]) => (r.best[0]!.cover - r.best[0]!.freq) * Math.min(1, r.spread / 0.15);
  rows.sort((a, b) => score(b) - score(a));
  for (const r of rows.slice(0, 15)) {
    console.log(`${r.p.id}: ta ${r.p.heroes.map(h => shortName(h.heroId)).join(' ')} | địch ${r.p.enemy.map(e => `${shortName(e.heroId)}@${e.cell}`).join(' ')} | top ${r.topMargin.toFixed(2)} chênh top-giữa ${r.spread.toFixed(2)} | ngây thơ hạng ${(r.naiveRank * 100).toFixed(0)}%`);
    for (const b of r.best) console.log(`    "${b.f}" phủ ${(b.cover * 100).toFixed(0)}% top, có ở ${(b.freq * 100).toFixed(0)}% mọi cách`);
  }
  // Ghi các đề điểm cao kèm key là đặc điểm tốt nhất, để chạy thẳng scripts/puzzle.ts --file ... --tune.
  const level = num('--level', 2), topN = num('--top', 15);
  const outFile = path.join(TMP, `scan-${seed}.json`);
  writeFileSync(outFile, JSON.stringify(rows.slice(0, topN).map(r => ({ ...r.p, level, key: r.best[0]!.f.split(' + ').join('&') })), null, 1));
  console.log(`\n${defs.length} đề, ${((Date.now() - t0) / 1000).toFixed(1)} giây, ghi ${outFile}`);
  return 0;
}
