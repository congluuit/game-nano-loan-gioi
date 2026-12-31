// In bảng cân bằng Săn Boss: pnpm --filter @nxt/data boss [--seeds N] [--only <id,id>] [--ahead 0,1,2] [--chapters 4,7,10]
//   [--income] [--hp N].
//   Mặc định: mỗi boss, mỗi chương từ 4 tới 10, mẫu đúng đường cong, mẫu chương sau, mẫu hai chương sau (boss-lib TARGETS):
//   lực chiến, máu boss, phần máu lượt đầu, cộng dồn hai lượt, gục trong ngày, ngã sớm; rồi tóm tắt theo độ lệch, theo boss,
//   theo mốc ngày (3, 7, 14, 30) so với mục tiêu.
//   --hp, --exp, --sw, --atk: thử hpPerPower, hpExp, stageWeight, bonus công mọi boss khác (không ghi file).
//   --income: Vảy Boss, vàng, kim cương, Linh Thức Tỉnh mỗi ngày của người chơi đúng đường cong, so với giá mua sạch cửa hàng.
// Quy ước đội mẫu và mục tiêu ở đầu scripts/boss-lib.ts.
import { bossData } from '../src';
import type { BossData } from '../src';
import { BOSS_SPREAD, refPowerTable, bossStats, formatRow, incomeTable, refOf, refStage, shopBuyout, summarizeBy, TARGETS, bossTable } from './boss-lib';
import type { Ahead } from './boss-lib';
import { DAY_SAMPLES } from './campaign-lib';

declare const console: { log(...a: unknown[]): void };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const range = (r?: [number, number]) => (r ? `${pct(r[0])} đến ${pct(r[1])}` : 'không đặt');

export function main(args: string[]): number {
  const arg = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const seeds = Number(arg('--seeds') ?? 4);
  const d = JSON.parse(JSON.stringify(bossData)) as BossData;
  if (arg('--hp')) d.hpPerPower = Number(arg('--hp'));
  if (arg('--exp')) d.hpExp = Number(arg('--exp'));
  if (arg('--sw')) d.stageWeight = Number(arg('--sw'));
  if (!d.refPower?.length) d.refPower = refPowerTable();
  if (arg('--atk')) for (const b of d.bosses) b.bonus = [...b.bonus.filter(x => x.stat !== 'atk'), { stat: 'atk', value: Number(arg('--atk')) }];
  if (args.includes('--income')) {
    console.log(`Thu nhập Săn Boss của người chơi đúng đường cong (2 lượt mỗi ngày, trung bình 7 boss, ${seeds} hạt giống):`);
    for (const r of incomeTable(seeds, d)) {
      const buy = shopBuyout(r.stage);
      console.log(`  ${r.line}; mua sạch cửa hàng ${buy}, bằng ${(buy / r.perWeek).toFixed(2)} tuần`);
    }
    return 0;
  }
  const only = arg('--only')?.split(',');
  const aheads = arg('--ahead')?.split(',').map(Number) as Ahead[] | undefined;
  const chapters = arg('--chapters')?.split(',').map(Number);
  console.log(`Săn Boss theo chương (${seeds} hạt giống, mỗi hạt giống một ngày 2 lượt; hpPerPower ${d.hpPerPower}):`);
  const rows = bossTable(seeds, d, { only, aheads, chapters });
  for (const r of rows) console.log(`  ${formatRow(r)}`);

  console.log('Tóm tắt theo độ lệch (trung bình mọi boss, mọi chương), mục tiêu:');
  for (const x of summarizeBy(rows, r => String(r.ahead))) {
    const t = TARGETS[Number(x.key) as Ahead];
    console.log(`  lệch ${x.key}: lượt đầu ${pct(x.first)}, hai lượt ${pct(x.total)}, gục ${pct(x.kill)}, ngã sớm ${pct(x.early)}, còn sống ${x.alive.toFixed(1)}; ` +
      `mục tiêu lượt đầu ${range(t.first)}, hai lượt ${range(t.total)}, gục ${range(t.kill)}, ngã sớm dưới ${pct(t.early ?? 1)}`);
  }
  const own = rows.filter(r => r.ahead === 0);
  if (own.length) {
    const sum = summarizeBy(own, r => r.boss);
    const mean = sum.reduce((a, x) => a + x.first, 0) / sum.length;
    console.log(`Theo boss (đúng đường cong; lượt đầu trong ${pct(1 - BOSS_SPREAD)} đến ${pct(1 + BOSS_SPREAD)} của trung bình ${pct(mean)}):`);
    for (const x of sum) {
      console.log(`  ${x.key.padEnd(20)} lượt đầu ${pct(x.first).padStart(4)} (bằng ${(x.first / mean).toFixed(2)} trung bình), ` +
        `hai lượt ${pct(x.total)}, gục ${pct(x.kill)}, ngã sớm ${pct(x.early)}, lượt đầu ${x.time.toFixed(0)} giây`);
    }
  }
  if (!only && !chapters) {
    console.log('Theo mốc ngày (mẫu ngày N ở ải mốc của mình; ngày 3 tính ở ải 105 vừa mở; trung bình 7 boss):');
    for (const s of DAY_SAMPLES.filter(x => x.day >= 3)) {
      const stage = s.day === 3 ? 105 : refStage(s.chapter);
      const st = d.rotation.map(id => bossStats(id, stage, refOf(s.chapter), seeds, d));
      const avg = (f: (x: typeof st[number]) => number) => st.reduce((a, x) => a + f(x), 0) / st.length;
      console.log(`  ngày ${String(s.day).padStart(2)} (ải ${stage}): lực ${st[0]!.power}, máu ${st[0]!.maxHp}; lượt đầu ${pct(avg(x => x.first))}, ` +
        `hai lượt ${pct(avg(x => x.total))}, gục ${pct(avg(x => x.kill))}, ngã sớm ${pct(avg(x => x.early))}`);
    }
  }
  return 0;
}
