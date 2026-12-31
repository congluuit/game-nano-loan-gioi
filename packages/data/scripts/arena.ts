// Bảng cân bằng Đấu trường theo ngày mẫu (lý do số ở đầu scripts/arena-lib.ts và $comment của arena.json).
// pnpm --filter @nxt/data arena [số hạt giống] [ngày,ngày] [--luat none|def80|def60|noheal]
import { arenaData, arenaLadder } from '../src';
import { DAYS, dayReport, formatDay, formatSeason, seasonReport, SEEDS, takeFlag, withRule } from './arena-lib';
import type { TierStats } from './arena-lib';

export function main(args: string[]) {
  args = [...args];
  const d = withRule(takeFlag(args, 'luat'));
  const seeds = Number(args[0] ?? SEEDS) || SEEDS;
  const days = args[1] ? args[1].split(',').map(Number) : DAYS;
  console.log(`Đấu trường: ${seeds} bộ đối thủ mỗi ô mỗi hạng, trận ${arenaData.maxTime} giây, luật ${JSON.stringify(d.modifiers)}`);
  const grids = new Map<number, TierStats[][]>();
  for (const day of days) {
    const r = dayReport(day, seeds, d);
    grids.set(day, r.grid);
    console.log(formatDay(r, d));
  }
  if (grids.has(DAYS[0]!) && grids.has(30)) console.log(formatSeason(seasonReport(grids, d), d));
  const ladder = arenaLadder(1, 1500);
  console.log(`bảng xếp hạng mùa 1 quanh 1.500: ${ladder.length} bot, ${ladder[0]!.points} tới ${ladder[ladder.length - 1]!.points}, ` +
    `tên khác nhau ${new Set(ladder.map(r => r.name)).size}; năm dòng đầu ${ladder.slice(0, 5).map(r => `${r.name} ${r.points}`).join(', ')}`);
  return 0;
}
