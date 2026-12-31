// Dò số địch của tower.json và faction_towers.json: pnpm --filter @nxt/data tower:tune [--bands] [--main] [--faction] [--write].
//   --bands: hệ số lực TowerBand.power của từng khoảng luật. Trên 10 tầng của khoảng, tìm hệ số x0 để đội mẫu không luật
//   thắng trung bình BAND_WIN, rồi x1 để đội mẫu theo luật (ruleLineup) thắng bằng chừng đó; power = x1 / x0 (không quá 1).
//   Mẫu theo tầng: tới tầng mục tiêu nào thì dùng mẫu ngày đó, quá mục tiêu cuối dùng mẫu cuối.
//   Tháp chính: mốc tầng 1 lấy FIRST_FLOOR_CAP lần lực đội địch ải thường mạnh nhất tới ải mở tháp (stageCapPower của
//   dungeon-lib, như bậc 1 phó bản), người vừa mở tháp thắng chắc; mỗi mốc sau (tầng của MAIN_TARGETS) chia đôi lực lớn
//   nhất mà đội mẫu ngày đó leo (tower-lib climb) qua được đúng tầng mục tiêu (tầng boss). Tháp Phe: mốc tầng 1 sao cho đội
//   mẫu phe yếu nhất ngày mở qua được FACTION_FIRST_FLOORS tầng đầu, các mốc sau theo trung vị số tầng 5 đội mẫu phe leo
//   được. Mỗi mốc còn phải để đội mẫu của mốc sau leo tới mục tiêu của nó (tunePoint), và chỉ xét tầng tới mục tiêu, nên
//   một lượt theo thứ tự tầng tăng dần là hội tụ. In số mới và tầng leo được của từng ngày; --write ghi vào file json.
import { readFileSync, writeFileSync } from 'node:fs';
import { factionTowerData, MAIN_TOWER, towerData, unlockById } from '../src';
import type { LineupRule } from '@nxt/sim';
import type { FactionTowerData, TowerData } from '../src';
import { stageCapPower } from './dungeon-lib';
import { climb, FACTION_TARGETS, fight, floorOf, MAIN_TARGETS, ruleLineup, sampleOfDay } from './tower-lib';

declare const console: { log(...a: unknown[]): void };

export const FIRST_FLOOR_CAP = 0.8;
const FACTION_FIRST_FLOORS = 2;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const round = (n: number) => Math.floor(n / 100) * 100;

/**
 * Chia đôi trên log lực trong [lo, hi]: ok(p) true nghĩa là lực p còn dễ (cần tăng). Trả giá trị cuối cùng còn ok (làm tròn
 * xuống), vì sim gần như tất định nên điểm giữa lo và hi có thể đã rơi sang phía không đạt.
 */
function bisect(lo: number, hi: number, ok: (p: number) => boolean, steps = 11, snap: (n: number) => number = round): number {
  for (let i = 0; i < steps; i++) {
    const mid = Math.sqrt(lo * hi);
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return snap(lo);
}

/**
 * Mốc sau ít nhất ngần này lần mốc trước. Với 1,01 thì mốc 30 dò lên sát giới hạn ngày 14 và đoạn 30 đến 60 gần như phẳng
 * (117.500 rồi 118.700); 1,15 giữ đường cong tăng đều mà mốc sau vẫn có lời giải.
 */
const MIN_STEP = 1.15;

/** Mốc lực của đường cong (enemy.points). */
interface Point { floor: number; power: number }

/**
 * Dò lực mốc pts[i]: lực lớn nhất trong [lo, lo x 8] (lo là MIN_STEP lần mốc trước) thỏa cả hai điều kiện:
 *   - reach(): đội mẫu của mốc này leo qua đúng tầng mục tiêu của mốc (chỉ đánh tới đó);
 *   - nextReach() (nếu mốc sau có mục tiêu): khi mốc sau thấp nhất cho phép (MIN_STEP lần mốc này), đội mẫu của mốc sau vẫn
 *     leo tới tầng mục tiêu của nó, tức các tầng boss giữa hai mốc không chặn cứng.
 * Cả hai chỉ xét tầng tới mục tiêu nên chỉ phụ thuộc mốc này và các mốc trước: dò theo thứ tự tầng tăng dần là xong ngay ở
 * lượt đầu, và điều kiện thứ hai bảo đảm mốc sau luôn có lời giải (ở lo của nó đội mẫu đã leo tới).
 * Bản cũ (đến) đòi leo quá mục tiêu + 2 tầng mà không đánh mốc sau: tầng sau mốc nằm ở khoảng luật kế (tầng 31, 32
 * cấm Tam Quốc) và nội suy với mốc sau chưa dò, nên mỗi lượt ra số khác (mốc 30: 92.400 rồi 93.600); bỏ hẳn hai tầng dư thì
 * mốc 30 lên 123.700 và tầng boss 40 chặn cứng đội ngày 14 ở mọi lực của mốc 60. Mốc tầng mục tiêu không đạt ngay cả ở lo
 * (mốc trước đã quá cao) thì giữ lo và in cảnh báo.
 */
function tunePoint(pts: Point[], i: number, lo: number, reach: () => boolean, nextReach: (() => boolean) | null, label: string): number {
  const next = pts[i + 1];
  const ok = (p: number): boolean => {
    pts[i]!.power = p;
    if (!reach()) return false;
    if (!next || !nextReach) return true;
    const keep = next.power;
    next.power = p * MIN_STEP;
    const r = nextReach();
    next.power = keep;
    return r;
  };
  const floorLo = Math.ceil(lo / 100) * 100;
  if (!ok(lo)) {
    console.log(`  cảnh báo ${label}: ở lực thấp nhất ${floorLo} vẫn không đạt mục tiêu (mốc trước quá cao hay khoảng luật quá khó)`);
    return floorLo;
  }
  return Math.max(floorLo, bisect(lo, lo * 8, ok));
}

export const BAND_WIN = 0.6;
const BAND_SEEDS = 4;

/** Thắng trung bình của đội mẫu ngày day (theo luật rules) trên các tầng from đến to khi khoảng có hệ số x. */
function bandWin(d: TowerData, band: number, x: number, rules: readonly LineupRule[], day: number): number {
  const b = d.bands[band]!;
  const keep = b.power;
  b.power = x;
  const s = sampleOfDay(day);
  const team = ruleLineup(rules, s);
  let w = 0, n = 0;
  for (let f = b.from; f <= b.to; f++) {
    const def = floorOf(MAIN_TOWER, f, { main: d })!;
    for (let i = 0; i < BAND_SEEDS; i++, n++) if (fight(team, def, 100 + i)) w++;
  }
  b.power = keep;
  return w / n;
}

/** Ngày của mẫu dùng cho tầng floor: mục tiêu đầu có tầng không nhỏ hơn floor, quá hết thì mục tiêu cuối. */
const dayForFloor = (floor: number) => (MAIN_TARGETS.find(t => t.floor >= floor) ?? MAIN_TARGETS[MAIN_TARGETS.length - 1]!).day;

function tuneBands(d: TowerData): void {
  d.bands.forEach((b, i) => {
    const day = dayForFloor(b.from);
    // ok(x) true: hệ số x còn dễ (thắng từ BAND_WIN), tăng x.
    const x0 = bisect(0.1, 10, x => bandWin(d, i, x, [], day) >= BAND_WIN, 9, x => x);
    const x1 = bisect(0.1, 10, x => bandWin(d, i, x, b.rules, day) >= BAND_WIN, 9, x => x);
    b.power = Math.min(1, Math.round((x1 / x0) * 20) / 20);
    console.log(`  khoảng ${b.from} đến ${b.to} (ngày ${day}): không luật ${x0.toFixed(2)}, theo luật ${x1.toFixed(2)}, power ${b.power}`);
  });
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

function tuneMain(d: TowerData): void {
  const pts = d.enemy.points;
  const reachOf = (j: number) => {
    const t = MAIN_TARGETS.find(x => x.floor === pts[j]?.floor);
    return t ? () => climb(MAIN_TOWER, sampleOfDay(t.day), t.floor, { main: d }) >= t.floor : null;
  };
  pts[0]!.power = round(FIRST_FLOOR_CAP * stageCapPower(unlockById(d.feature)!.stage));
  for (let i = 1; i < pts.length; i++) {
    const reach = reachOf(i);
    if (!reach) continue;
    pts[i]!.power = tunePoint(pts, i, pts[i - 1]!.power * MIN_STEP, reach, reachOf(i + 1), `tháp chính mốc tầng ${pts[i]!.floor}`);
    console.log(`  tháp chính mốc tầng ${pts[i]!.floor}: lực ${pts[i]!.power}`);
  }
  for (const t of MAIN_TARGETS) console.log(`  ngày ${t.day} leo ${climb(MAIN_TOWER, sampleOfDay(t.day), 400, { main: d })} (mục tiêu ${t.floor})`);
}

function tuneFaction(d: FactionTowerData): void {
  const pts = d.enemy.points;
  const climbs = (day: number, limit: number) => d.towers.map(t => climb(t.faction, sampleOfDay(day), limit, { faction: d }));
  // Mốc tầng 1: ngày mở (mục tiêu đầu) đội mẫu phe yếu nhất vẫn qua được FACTION_FIRST_FLOORS tầng đầu. Mốc sau: trung vị.
  const reachOf = (j: number) => {
    if (j === 0) return () => Math.min(...climbs(FACTION_TARGETS[0]!.day, FACTION_FIRST_FLOORS)) >= FACTION_FIRST_FLOORS;
    const t = FACTION_TARGETS.find(x => x.floor === pts[j]?.floor);
    return t ? () => median(climbs(t.day, t.floor)) >= t.floor : null;
  };
  for (let i = 0; i < pts.length; i++) {
    const reach = reachOf(i);
    if (!reach) continue;
    const lo = i === 0 ? 20000 : pts[i - 1]!.power * MIN_STEP;
    pts[i]!.power = tunePoint(pts, i, lo, reach, reachOf(i + 1), `Tháp Phe mốc tầng ${pts[i]!.floor}`);
    console.log(`  Tháp Phe mốc tầng ${pts[i]!.floor}: lực ${pts[i]!.power}`);
  }
  for (const t of FACTION_TARGETS) console.log(`  ngày ${t.day} leo ${climbs(t.day, d.floors).join(', ')} (mục tiêu trung vị ${t.floor})`);
}

/** Ghi power của từng khoảng vào tower.json (thêm hay thay khóa "power" cuối dòng khoảng, 1 thì bỏ). */
function writeBands(d: TowerData): void {
  const path = new URL('../src/tower.json', import.meta.url);
  let text = readFileSync(path, 'utf8');
  for (const b of d.bands) {
    const re = new RegExp(String.raw`(\{ "from": ${b.from}, "to": ${b.to}, "rules": \[.*?\])(, "power": [0-9.]+)? \}`);
    text = text.replace(re, (_m, head: string) => `${head}${b.power !== undefined && b.power < 1 ? `, "power": ${b.power}` : ''} }`);
  }
  writeFileSync(path, text);
}

function write(file: string, points: { floor: number; stage: number; power: number }[]): void {
  // Chỉ thay khối points, giữ nguyên cách trình bày phần còn lại của file.
  const path = new URL(`../src/${file}`, import.meta.url);
  const block = points.map(p => `      { "floor": ${p.floor}, "stage": ${p.stage}, "power": ${p.power} }`).join(',\n');
  const text = readFileSync(path, 'utf8').replace(/"points": \[[\s\S]*?\n {4}\]/, `"points": [\n${block}\n    ]`);
  writeFileSync(path, text);
}

export function main(args: string[]): number {
  const all = !args.includes('--main') && !args.includes('--faction') && !args.includes('--bands');
  if (all || args.includes('--bands')) {
    const d = clone(towerData);
    tuneBands(d);
    if (args.includes('--write')) writeBands(d);
  }
  if (all || args.includes('--main')) {
    const d = clone(towerData);
    tuneMain(d);
    console.log('tower.json enemy.points:', JSON.stringify(d.enemy.points));
    if (args.includes('--write')) write('tower.json', d.enemy.points);
  }
  if (all || args.includes('--faction')) {
    const d = clone(factionTowerData);
    tuneFaction(d);
    console.log('faction_towers.json enemy.points:', JSON.stringify(d.enemy.points));
    if (args.includes('--write')) write('faction_towers.json', d.enemy.points);
  }
  return 0;
}
