// In bảng cân bằng Giữ Cổng Thiên Thư: pnpm --filter @nxt/data gate [--seeds N] [--only normal,hard] [--waves <độ khó> <ải> <tuần>]
//   [--income].
//   Mặc định: mỗi độ khó, mỗi chương từ chương mở tới 10, mẫu đúng chương và mẫu chương sau (gate-lib TARGETS): thắng, sóng dọn,
//   Cổng còn, điểm, bậc thưởng, đỉnh số đơn vị trên sân; rồi bảng tóm tắt so với mục tiêu.
//   --waves: 10 sóng của một trận (quái, cấp, sao, boss).
//   --income: Gạch Cổng mỗi tuần của người chơi chọn độ khó lời nhất theo ngày, so với giá mua sạch cửa hàng Gạch Cổng.
// Quy ước đội mẫu và mục tiêu ở đầu scripts/gate-lib.ts.
import { content, gateBattle, gateData, gateScore } from '../src';
import { formatRow, gateTable, summarize, TARGETS } from './gate-lib';
import { incomeTable, shopBuyout } from './gate-income';

declare const console: { log(...a: unknown[]): void };

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function main(args: string[]): number {
  const num = (flag: string, def: number) => {
    const i = args.indexOf(flag);
    return i >= 0 ? Number(args[i + 1]) : def;
  };
  const seeds = num('--seeds', 4);
  const wi = args.indexOf('--waves');
  if (wi >= 0) {
    const b = gateBattle(args[wi + 1] ?? 'normal', Number(args[wi + 2] ?? 60), Number(args[wi + 3] ?? 0));
    if (!b) { console.log('không có độ khó này'); return 1; }
    console.log(`${b.difficulty.id} ải gốc ${b.stage} tuần ${b.week}: Cổng ${b.gate.hp} máu, hạn giờ ${b.maxTime} giây`);
    b.waves.forEach((w, i) => console.log(
      `  sóng ${i + 1} giây ${w.at}: ${w.units.map(u => `${content.heroes[u.heroId]?.name ?? u.heroId} c${u.level} ${u.star}s${u.boss ? ' boss' : ''}`).join(', ')}`
    ));
    const s = gateData.score;
    const lose = [0, 3, 6, 9].map(k => `${k} sóng ${gateScore(b.difficulty, { waves: k, gateHp: 0, gateMaxHp: b.gate.hp, time: 60, maxTime: b.maxTime, win: false })}`);
    console.log(`  điểm thua: ${lose.join(', ')}; thắng Cổng đầy ${gateScore(b.difficulty, { waves: 10, gateHp: b.gate.hp, gateMaxHp: b.gate.hp, time: b.maxTime - 20, maxTime: b.maxTime, win: true })} (perWave ${s.perWave}, win ${s.win})`);
    return 0;
  }
  if (args.includes('--income')) {
    console.log('Gạch Cổng theo ngày (độ khó lời nhất, 2 vé mỗi ngày):');
    for (const r of incomeTable(seeds)) console.log(`  ${r.line}`);
    console.log(`Mua sạch cửa hàng Gạch Cổng một tuần (món mở ở ải 300): ${shopBuyout(300)}`);
    return 0;
  }
  const oi = args.indexOf('--only');
  const only = oi >= 0 ? args[oi + 1]!.split(',') : undefined;
  console.log(`Giữ Cổng theo chương (${seeds} hạt giống x 2 tuần boss):`);
  const rows = gateTable(seeds, gateData, only);
  for (const r of rows) console.log(`  ${formatRow(r)}`);
  console.log('Tóm tắt (trung bình mọi chương, thắng thấp nhất và cao nhất theo chương), mục tiêu:');
  for (const x of summarize(rows)) {
    const t = TARGETS[x.diff]?.[x.ahead];
    console.log(`  ${x.diff} lệch ${x.ahead}: thắng ${pct(x.win)} (${pct(x.minWin)} đến ${pct(x.maxWin)}), sóng ${x.waves.toFixed(1)}, đỉnh ${x.peak}` +
      (t ? `; mục tiêu thắng ${pct(t.min)} đến ${pct(t.max)}${t.waves ? `, sóng từ ${t.waves}` : ''}` : ''));
  }
  return 0;
}
