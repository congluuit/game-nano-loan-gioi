// Dò độ khó Giữ Cổng (gate.json): pnpm --filter @nxt/data gate:tune [--seeds N] [--curve] [--diff hard,nightmare] [--format] [--write].
// --curve: mỗi điểm của waves.curve (ải c x 30, c từ 2 tới 10) lấy bonus lớn nhất (bước 0,01) sao cho mẫu tham chiếu chương c
//   (gate-lib refOf, người vừa qua trọn chương c) thắng Thường ít nhất CURVE_TARGET. Thắng theo bonus gần như đơn điệu nên tìm
//   nhị phân, rồi lùi từng bước nếu nhiễu làm tỷ lệ tụt dưới mục tiêu.
// --diff: bonus của độ khó (một số cho mọi chương, sau khi curve đã chốt) lớn nhất sao cho tỷ lệ thắng trung bình (mọi chương,
//   mọi độ lệch mẫu trong DIFF_TARGET[id].ahead) ít nhất DIFF_TARGET[id].win. Khó lấy trung bình mẫu đúng chương và mẫu chương
//   sau ở khoảng 45% để mẫu đúng chương thường thua còn mẫu chương sau thường thắng; Ác Mộng lấy hai mẫu đó ở khoảng 6%.
// Không cờ nào thì chạy cả hai (curve trước). --write ghi vào src/gate.json (formatGateJson); không có thì chỉ in.
// --format --write: không dò, chỉ ghi lại gate.json theo bố cục chuẩn (sau khi sửa tay).
import { readFileSync, writeFileSync } from 'node:fs';
import { gateData } from '../src';
import type { GateData } from '../src';
import { gateStats, openChapter, refOf, refStage } from './gate-lib';
import type { Ahead } from './gate-lib';

declare const console: { log(...a: unknown[]): void };
declare const process: { cwd(): string };

/** Tỷ lệ thắng Thường của mẫu tham chiếu ở mỗi điểm curve. */
export const CURVE_TARGET = 0.85;
/** Mục tiêu dò bonus độ khó: trung bình thắng của các mẫu lệch ahead chương (mọi chương có mẫu) là win. */
export const DIFF_TARGET: Readonly<Record<string, { ahead: Ahead[]; win: number }>> = {
  hard: { ahead: [0, 1], win: 0.45 },
  nightmare: { ahead: [0, 1], win: 0.06 }
};

const LO = -0.85, HI = 4;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Bonus lớn nhất trong [LO, HI] có rate(b) >= target (rate giảm theo b). */
function search(rate: (b: number) => number, target: number): { b: number; won: number } {
  if (rate(LO) < target) return { b: LO, won: rate(LO) };
  if (rate(HI) >= target) return { b: HI, won: rate(HI) };
  let lo = LO, hi = HI;
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    if (rate(mid) >= target) lo = mid;
    else hi = mid;
  }
  let b = Math.floor(lo * 100) / 100;
  let won = rate(b);
  while (b > LO && won < target) { b = r2(b - 0.01); won = rate(b); }
  return { b, won };
}

export function tuneCurve(d: GateData, seeds: number): void {
  const normal = d.difficulties.find(x => x.id === 'normal')!;
  for (const p of d.waves.curve) {
    const c = Math.round(p.stage / 30);
    const ref = refOf(c);
    const { b, won } = search(b => {
      p.bonus = r2(b);
      return gateStats(normal.id, p.stage, ref, seeds, d).win;
    }, CURVE_TARGET);
    p.bonus = b;
    console.log(`curve ải ${p.stage} (mẫu ngày ${ref.day}): bonus ${b}, Thường thắng ${Math.round(won * 100)}%`);
  }
}

export function tuneDiff(d: GateData, id: string, seeds: number): void {
  const diff = d.difficulties.find(x => x.id === id)!;
  const t = DIFF_TARGET[id]!;
  const pairs: [number, Ahead][] = [];
  for (let c = openChapter(diff); c <= 10; c++) for (const a of t.ahead) if (c + a <= 10) pairs.push([c, a]);
  const { b, won } = search(b => {
    diff.bonus = r2(b);
    return pairs.reduce((x, [c, a]) => x + gateStats(id, refStage(c), refOf(c + a), seeds, d).win, 0) / pairs.length;
  }, t.win);
  diff.bonus = b;
  console.log(`${id}: bonus ${b}, mẫu lệch ${t.ahead.join(', ')} chương thắng trung bình ${Math.round(won * 100)}% (${pairs.length} cặp chương, mẫu)`);
}

/** gate.json theo bố cục của file: mỗi điểm curve, mỗi boss, mỗi bậc thưởng một dòng. */
export function formatGateJson(d: GateData & { $comment?: string }): string {
  const j = JSON.stringify;
  const pretty = (x: unknown) => j(x).replace(/([:,])(?=[^\s])/g, '$1 ').replace(/\{(?=")/g, '{ ').replace(/(?<=[^{])\}/g, ' }');
  const w = d.waves;
  const lines = ['{'];
  if (d.$comment) lines.push(`  "$comment": ${j(d.$comment)},`);
  for (const k of ['feature', 'ticket', 'currency', 'epoch'] as const) lines.push(`  ${j(k)}: ${j(d[k])},`);
  lines.push('  "waves": {');
  for (const k of ['count', 'first', 'interval', 'tail'] as const) lines.push(`    ${j(k)}: ${j(w[k])},`);
  lines.push(`    "size": ${pretty(w.size)},`, `    "levelPerWave": ${w.levelPerWave},`, '    "curve": [');
  w.curve.forEach((p, i) => lines.push(`      ${pretty(p)}${i < w.curve.length - 1 ? ',' : ''}`));
  lines.push('    ],', '    "gateHpCurve": [');
  w.gateHpCurve.forEach((p, i) => lines.push(`      ${pretty(p)}${i < w.gateHpCurve.length - 1 ? ',' : ''}`));
  lines.push('    ],', `    "pool": ${pretty(w.pool)},`, '    "bosses": [');
  w.bosses.forEach((b, i) => lines.push(`      ${pretty(b)}${i < w.bosses.length - 1 ? ',' : ''}`));
  lines.push('    ]', '  },', `  "score": ${pretty(d.score)},`, '  "difficulties": [');
  d.difficulties.forEach((x, di) => {
    lines.push('    {');
    for (const k of ['id', 'unlockStage', 'gateHp', 'levelAdd', 'starAdd', 'bonus', 'scoreMult'] as const) lines.push(`      ${j(k)}: ${j(x[k])},`);
    lines.push('      "rewards": [');
    x.rewards.forEach((t, i) => lines.push(`        ${pretty(t)}${i < x.rewards.length - 1 ? ',' : ''}`));
    lines.push('      ]', `    }${di < d.difficulties.length - 1 ? ',' : ''}`);
  });
  lines.push('  ]', '}', '');
  return lines.join('\n');
}

export function main(args: string[]): number {
  const i = args.indexOf('--seeds');
  const seeds = i >= 0 ? Number(args[i + 1]) : 6;
  const di = args.indexOf('--diff');
  const fmt = args.includes('--format');
  const doCurve = !fmt && (args.includes('--curve') || di < 0);
  const diffs = fmt ? [] : di >= 0 ? args[di + 1]!.split(',') : args.includes('--curve') ? [] : Object.keys(DIFF_TARGET);
  const d = JSON.parse(JSON.stringify(gateData)) as GateData;
  if (doCurve) tuneCurve(d, seeds);
  for (const id of diffs) tuneDiff(d, id, seeds);
  if (args.includes('--write')) {
    const file = `${process.cwd().replace(/\\/g, '/')}/src/gate.json`;
    readFileSync(file, 'utf8');
    writeFileSync(file, formatGateJson(d));
    console.log(`đã ghi ${file}`);
  }
  return 0;
}
