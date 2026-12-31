// Dò Săn Boss (bosses.json): pnpm --filter @nxt/data boss:tune [--seeds N] [--exp] [--def] [--hp] [--format] [--write].
// Đo bằng boss-lib (đội mẫu đúng đường cong, chương 4 tới 10, mỗi hạt giống một ngày hai lượt). Trước khi dò luôn đặt:
//   refPower: lực chiến của mẫu tham chiếu chương 1 tới 10 ở ải c x 30 (refPowerTable), để bossMaxHpAt pha máu theo ải gốc.
//   stageWeight STAGE_WEIGHT: máu theo lực chiến^(1 - w) x refPower(ải)^w. Sát thương của hai đội ở cùng ải gốc chỉ chênh theo
//     công (mẫu chương sau gây khoảng 1,3 lần mẫu đúng đường cong), nên w = 1 (thuần theo ải) chỉ cho mẫu chương sau 65% hai
//     lượt. w = 3 làm máu giảm khi đội vượt mức của ải (chừng tỷ lệ nghịch với lực chiến sau hpExp): mẫu chương trước khoảng 30%
//     hai lượt (qua mốc 10, 20%), mẫu chương sau khoảng 85% (qua mốc 70%, đôi khi gục), mẫu hai chương sau gục chắc. w = 4,5 cũng
//     chỉ đưa mẫu chương sau lên 94% (gục 31%) mà lực chiến lệch 10% đã đổi phần trăm bào gần 30%, nên giữ 3.
//   công ATK_BONUS (+100%, Đại Bàng Tinh +30%): đội yếu hơn một chương thỉnh thoảng mất một người, đội đúng đường cong vẫn đủ 5 người
//     (công +200% trở lên là vách đứng: cả đội ngã cùng lúc ở vài boss, vài chương).
// Thứ tự dò khi không cờ nào:
//   --exp: hpExp sao cho lượt đầu ở chương 4 và chương 10 bằng nhau (trung bình 7 boss). Sát thương của đội tăng chậm hơn lực
//     chiến (lực chiến tính cả máu, thủ), nên máu boss tuyến tính theo lực chiến làm phần trăm bào tụt dần theo chương.
//   --def: bonus thủ của từng boss (bước 0,01, âm được) sao cho lượt đầu trung bình các chương của boss đó bằng FIRST_TARGET.
//     Thủ là đòn bẩy chính: công boss gần như không đổi phần trăm bào cho tới khi đủ lớn để cả đội ngã cùng lúc (sim cho thấy công
//     +800% ở chương 4 thì đội ngã giây 18, +400% vẫn sống trọn), nên không dùng công để cân.
//   --hp: hpPerPower (bước 0,5) sao cho lượt đầu trung bình 7 boss gần FIRST_TARGET nhất.
// --write ghi src/bosses.json (formatBossJson); --format --write chỉ ghi lại bố cục chuẩn.
import { readFileSync, writeFileSync } from 'node:fs';
import { bossData } from '../src';
import type { BossData } from '../src';
import { bossStats, refOf, refPowerTable, refStage } from './boss-lib';

declare const console: { log(...a: unknown[]): void };
declare const process: { cwd(): string };

/** Phần máu tối đa mà lượt đầu của đội đúng đường cong bào được, giữa khoảng 15 đến 35%. */
export const FIRST_TARGET = 0.26;
export const STAGE_WEIGHT = 3;
/** Công cộng thêm theo boss (mặc định ATK_BONUS.default). Đại Bàng Tinh mổ hàng sau rất đau: +100% thì đội yếu hơn một chương
 *  ở chương 4 ngã hết ngay đầu trận, +30% thì mất hai người mà vẫn bào khoảng 20%. */
export const ATK_BONUS: Readonly<Record<string, number>> = { default: 1, dai_bang_tinh: 0.3 };
export const CHAPTERS: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Lượt đầu trung bình của boss id qua các chương (mẫu đúng đường cong). */
export function firstOf(id: string, d: BossData, seeds: number, chapters: readonly number[] = CHAPTERS): number {
  return chapters.reduce((a, c) => a + bossStats(id, refStage(c), refOf(c), seeds, d).first, 0) / chapters.length;
}

const meanFirst = (d: BossData, seeds: number, chapters?: readonly number[]) =>
  d.rotation.reduce((a, id) => a + firstOf(id, d, seeds, chapters), 0) / d.rotation.length;

/** Giá trị x trong [lo, hi] có f(x) gần target nhất, f giảm theo x (chia đôi tới bước step). */
function bisect(f: (x: number) => number, target: number, lo: number, hi: number, step: number): number {
  while (hi - lo > step) {
    const mid = (lo + hi) / 2;
    if (f(mid) > target) lo = mid;
    else hi = mid;
  }
  return Math.abs(f(lo) - target) <= Math.abs(f(hi) - target) ? lo : hi;
}

export function tuneExp(d: BossData, seeds: number): void {
  const ratio = (e: number) => {
    d.hpExp = r2(e);
    return meanFirst(d, seeds, [10]) / meanFirst(d, seeds, [4]);
  };
  // Mũ nhỏ thì máu ở chương cao thấp đi, phần trăm chương 10 so với chương 4 tăng: ratio giảm theo e.
  const e = r2(bisect(ratio, 1, 0.3, 1, 0.01));
  d.hpExp = e;
  console.log(`hpExp ${e}: lượt đầu chương 10 bằng ${ratio(e).toFixed(2)} lần chương 4`);
}

export function tuneDef(d: BossData, seeds: number): void {
  for (const b of d.bosses) {
    const rest = b.bonus.filter(x => x.stat !== 'def');
    const f = (v: number) => {
      const r = r2(v);
      b.bonus = r === 0 ? rest : [...rest, { stat: 'def', value: r }];
      return firstOf(b.id, d, seeds);
    };
    const v = r2(bisect(f, FIRST_TARGET, -0.6, 2, 0.01));
    const got = f(v);
    console.log(`${b.id}: thủ ${v >= 0 ? '+' : ''}${Math.round(v * 100)}%, lượt đầu ${Math.round(got * 100)}%`);
  }
}

export function tuneHp(d: BossData, seeds: number): void {
  // Phần trăm bào gần như tỷ lệ nghịch với máu: nhân hpPerPower theo tỷ số rồi làm tròn bước 0,5.
  for (let i = 0; i < 3; i++) {
    const m = meanFirst(d, seeds);
    d.hpPerPower = Math.max(0.5, Math.round((d.hpPerPower * m) / FIRST_TARGET * 2) / 2);
  }
  console.log(`hpPerPower ${d.hpPerPower}: lượt đầu trung bình ${Math.round(meanFirst(d, seeds) * 100)}%`);
}

/** bosses.json theo bố cục của file: mỗi boss, mỗi mốc một dòng. */
export function formatBossJson(d: BossData & { $comment?: string }): string {
  const j = JSON.stringify;
  const pretty = (x: unknown) => j(x).replace(/([:,])(?=[^\s])/g, '$1 ').replace(/\{(?=")/g, '{ ').replace(/(?<=[^{])\}/g, ' }');
  const lines = ['{'];
  if (d.$comment) lines.push(`  "$comment": ${j(d.$comment)},`);
  const keys = ['feature', 'ticket', 'currency', 'epoch', 'maxTime', 'hpPerPower', 'hpExp', 'hpRef', 'stageWeight', 'minHp', 'powerTop', 'levelAdd', 'starAdd'] as const;
  const rec = d as unknown as Record<string, unknown>;
  for (const k of keys) if (rec[k] !== undefined) lines.push(`  ${j(k)}: ${j(rec[k])},`);
  if (d.refPower) lines.push(`  "refPower": ${j(d.refPower).replace(/,(?=\[)/g, ', ')},`);
  lines.push(`  "rotation": ${pretty(d.rotation)},`, '  "bosses": [');
  d.bosses.forEach((b, i) => lines.push(`    ${pretty(b)}${i < d.bosses.length - 1 ? ',' : ''}`));
  lines.push('  ],', '  "fight": {');
  lines.push(`    "reward": ${pretty(d.fight.reward)},`, `    "perPct": ${pretty(d.fight.perPct)},`, `    "goldMinutes": ${d.fight.goldMinutes}`);
  lines.push('  },', '  "milestones": [');
  d.milestones.forEach((m, i) => lines.push(`    ${pretty(m)}${i < d.milestones.length - 1 ? ',' : ''}`));
  lines.push('  ]', '}', '');
  return lines.join('\n');
}

export function main(args: string[]): number {
  const i = args.indexOf('--seeds');
  const seeds = i >= 0 ? Number(args[i + 1]) : 2;
  const fmt = args.includes('--format');
  const any = ['--exp', '--def', '--hp'].some(f => args.includes(f));
  const d = JSON.parse(JSON.stringify(bossData)) as BossData;
  d.refPower = refPowerTable();
  if (!fmt) {
    d.stageWeight = STAGE_WEIGHT;
    for (const b of d.bosses) b.bonus = [...b.bonus.filter(x => x.stat !== 'atk'), { stat: 'atk', value: ATK_BONUS[b.id] ?? ATK_BONUS.default! }];
    if (!any || args.includes('--exp')) tuneExp(d, seeds);
    if (!any || args.includes('--hp')) tuneHp(d, seeds);
    if (!any || args.includes('--def')) tuneDef(d, seeds);
    if (!any) tuneHp(d, seeds);
  }
  if (args.includes('--write')) {
    const file = `${process.cwd().replace(/\\/g, '/')}/src/bosses.json`;
    readFileSync(file, 'utf8');
    writeFileSync(file, formatBossJson(d));
    console.log(`đã ghi ${file}`);
  }
  return 0;
}
