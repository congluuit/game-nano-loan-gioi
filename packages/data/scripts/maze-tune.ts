// Bảng cân bằng Mê Cung (cách bot đi ở đầu scripts/maze-lib.ts, số ghi ở $comment của maze.json).
// pnpm --filter @nxt/data maze:tune [số lượt, mặc định 100] [--ngay 14] [--do]
//   In tỷ lệ qua tầng 1, 2, 3 của ba kiểu chơi (smart, randomRelic, random), xu mỗi lượt, số trận, thua ở đâu.
//   In thêm từng mùa (bốn tầng, có ô sự kiện); --t4 1.2,1.3 dò sức địch tầng mùa.
//   --do: quét power.floor của tầng 3 và power.boss quanh số hiện tại (smart, cùng số lượt) để chọn số mới.
import { content, mazeData, mazeDataFor, mazeSeasonData, shopById } from '../src';
import { takeFlag } from './arena-lib';
import { mazeBasePower, mazeSampleTeam, mazeStats, withPower } from './maze-lib';
import type { MazePolicy, MazeStats } from './maze-lib';
import { teamPower } from '@nxt/sim';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const line = (p: string, s: MazeStats) =>
  `${p.padEnd(12)} tầng 1 ${pct(s.floorRate[0]!)}, tầng 2 ${pct(s.floorRate[1]!)}, tầng 3 ${pct(s.floorRate[2]!)}; xu ${Math.round(s.coins)} (qua hết ${Math.round(s.coinsFull)}, tiêu ${Math.round(s.spent)}), ` +
  `${s.fights.toFixed(1)} trận, ${s.relics.toFixed(1)} di vật; thua: ${Object.entries(s.lostBy).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`;

export function main(args: string[]) {
  args = [...args];
  const tune = args.includes('--do');
  if (tune) args.splice(args.indexOf('--do'), 1);
  const day = Number(takeFlag(args, 'ngay') ?? 14) || 14;
  const he = takeFlag(args, 'he');
  const t4Arg = takeFlag(args, 't4');
  const n = Number(args[0] ?? 100) || 100;
  const team = mazeSampleTeam(day);
  console.log(`đội mẫu ngày ${day}: lực chiến ${teamPower(team, content)}, lực chiến gốc Mê Cung (mazePower) ${mazeBasePower(team)}`);
  console.log(`power: tầng ${mazeData.power.floor.join(', ')}, elite ${mazeData.power.elite}, boss ${mazeData.power.boss}; ${n} lượt mỗi kiểu`);
  const t0 = Date.now();
  for (const p of ['smart', 'randomRelic', 'random'] as MazePolicy[]) {
    const s = mazeStats(n, p, 1, team);
    console.log(line(p, s));
    if (p === 'smart') console.log(`  ô mỗi tầng của lượt qua hết: ${Object.entries(s.pathPerFloor).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} giây)`);
  const shop = shopById[mazeData.shop]!;
  console.log(`Tiệm Mê Cung mua sạch ${shop.pool.reduce((s, g) => s + g.price.qty * g.limit, 0)} xu`);
  // Từng mùa, --t4 a,b,c dò sức địch tầng mùa.
  const t4 = t4Arg?.split(',').map(Number);
  for (const se of mazeSeasonData.seasons) {
    const d0 = mazeDataFor(se.id);
    for (const p4 of t4 ?? [se.power]) {
      const d = withPower(d0, { floor: [...mazeData.power.floor, p4] });
      for (const p of ['smart', 'randomRelic', 'random'] as MazePolicy[]) {
        const s = mazeStats(n, p, 1, team, d);
        console.log(`mùa ${se.id} x${p4}: ${line(p, s)}; tầng 4 ${pct(s.floorRate[3]!)}${p === 'smart' ? `; ô ${JSON.stringify(s.pathPerFloor)}` : ''}`);
      }
    }
  }
  if (he) {
    // --he a,b,c: nhân cả power.floor với từng hệ số (dò thô).
    for (const k of he.split(',').map(Number)) {
      const d = withPower(mazeData, { floor: mazeData.power.floor.map(x => Math.round(x * k * 1000) / 1000) });
      console.log(`x${k} (tầng ${d.power.floor.join(', ')}): ${line('smart', mazeStats(n, 'smart', 1, team, d))}`);
      console.log(`x${k} (tầng ${d.power.floor.join(', ')}): ${line('randomRelic', mazeStats(n, 'randomRelic', 1, team, d))}`);
    }
  }
  if (tune) {
    const f = mazeData.power.floor;
    for (const f2 of [f[2]! - 0.1, f[2]! - 0.05, f[2]!, f[2]! + 0.05, f[2]! + 0.1]) {
      for (const boss of [mazeData.power.boss - 0.1, mazeData.power.boss, mazeData.power.boss + 0.1]) {
        const d = withPower(mazeData, { floor: [f[0]!, f[1]!, Math.round(f2 * 100) / 100], boss: Math.round(boss * 100) / 100 });
        console.log(`tầng 3 ${d.power.floor[2]}, boss ${d.power.boss}: ${line('smart', mazeStats(n, 'smart', 1, team, d))}`);
      }
    }
  }
  return 0;
}
