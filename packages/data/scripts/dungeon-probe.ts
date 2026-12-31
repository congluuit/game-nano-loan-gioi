// Thử nhanh phó bản tài nguyên: pnpm --filter @nxt/data dungeon [--seeds N] [--days] [--team <phó bản> <bậc>].
//   không tham số: mọi bậc, đội địch (cấp, sao, bonus), lực chiến so với ải mở, tỷ lệ thắng của đội tham chiếu (gateRef),
//   rồi đội mẫu ngày N đánh các bậc đã mở ở ngày đó (thấp nhất bao nhiêu phần trăm).
//   --days: chỉ bảng tài nguyên một ngày (2 vé phát cộng 2 vé mua mỗi phó bản) theo ngày 1, 2, 3, 7, 14, 21, 30.
//   --team: in đội địch của một bậc và từng trận của đội tham chiếu.
import { hashSeed, simulateBattle } from '@nxt/sim';
import { content, dungeonData, dungeonTeam, stageDef } from '../src';
import { sampleTeam } from './campaign-lib';
import { DAY_SAMPLES, dayResources, dungeonWinRate, formatDayTable, gateRef, openTiersAtDay, tierTable } from './dungeon-lib';

declare const console: { log(...a: unknown[]): void };

const f = (n: number) => Math.round(n).toLocaleString('vi-VN');
const pct = (n: number) => `${Math.round(n * 100)}%`;

function printDays(): void {
  console.log(formatDayTable(dayResources([1, 2, 3, 7, 14, 21, 30])).join('\n'));
}

export function main(args: string[]): number {
  let seeds = 40;
  for (let i = 0; i < args.length; i++) if (args[i] === '--seeds') seeds = Number(args[++i]);
  if (args.includes('--days')) {
    printDays();
    return 0;
  }
  const ti = args.indexOf('--team');
  if (ti >= 0) {
    const id = args[ti + 1]!, tier = Number(args[ti + 2] ?? 1);
    const t = dungeonData.dungeons.find(g => g.id === id)!.tiers[tier - 1]!;
    const right = dungeonTeam(id, tier);
    console.log(`${id} bậc ${tier} (ải ${stageDef(t.stage).label}): ${right.units.map(u => `${u.name ?? u.heroId} c${u.level} ${u.star}s ô${u.cell}${u.boss ? ' boss' : ''}`).join(', ')}`);
    const ref = gateRef(t.stage);
    const team = sampleTeam(ref);
    console.log(`đội tham chiếu ngày ${ref.day} (${ref.note})`);
    for (let i = 0; i < Math.min(seeds, 10); i++) {
      const log = simulateBattle({ seed: hashSeed('pho_ban', id, tier, i), maxTime: dungeonData.maxTime, left: { units: team }, right }, content);
      console.log(`hạt ${i}: ${log.winner === 0 ? 'THẮNG' : 'thua'} ${log.duration.toFixed(1)} giây, máu cuối ${JSON.stringify(log.finalHp)}`);
    }
    return 0;
  }
  console.log(`Bậc phó bản: đội tham chiếu (mẫu chương đã qua trước ải mở) thắng bao nhiêu, ${seeds} hạt giống`);
  for (const r of tierTable(seeds)) {
    const s = stageDef(r.def.stage);
    const lv = s.enemyLevel + (r.def.levelAdd ?? 0);
    console.log(
      `${r.id.padEnd(9)} bậc ${String(r.tier).padStart(2)} ải ${s.label.padEnd(5)} c${String(lv).padStart(3)} ${s.enemyStar}s bonus ${String(r.def.bonus ?? 0).padEnd(6)}` +
      `${r.def.boss ? ' boss' : '     '} lực ${f(r.power).padStart(8)} / ải ${f(r.stagePower).padStart(8)}  ngày ${String(r.ref.day).padStart(2)} thắng ${pct(r.win)}`
    );
  }
  console.log('Đội mẫu ngày N đánh mọi bậc đã mở ở ngày đó:');
  for (const smp of DAY_SAMPLES) {
    const team = sampleTeam(smp);
    const open = openTiersAtDay(smp);
    let low = 1, at = '';
    for (const { g, tier } of open) {
      const w = dungeonWinRate(team, g.id, tier, seeds);
      if (w < low) { low = w; at = `${g.id} bậc ${tier}`; }
    }
    console.log(`  ngày ${smp.day}: ${open.length} bậc mở, thấp nhất ${pct(low)}${at ? ` (${at})` : ''}`);
  }
  console.log('Tài nguyên một ngày: phó bản 2 vé phát cộng 2 vé mua (trong ngoặc chỉ vé phát) / treo máy 24 giờ ở cùng ải:');
  printDays();
  return 0;
}
