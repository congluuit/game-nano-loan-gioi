// Bảng cân bằng Đấu trường bậc thang (lý do số ở đầu scripts/arena-seats-lib.ts và $comment của arena.json khóa seats).
// pnpm --filter @nxt/data arena:seats [số bot mỗi nhóm, mặc định 64] [--tune] [--leo <số seed>]
//   --tune dò lại scale của từng dòng dayRef (đội mẫu ngày N thắng bot cùng ngày 50%) và in dayRef mới để chép vào arena.json.
import { teamPower } from '@nxt/sim';
import { arenaData, content, seatBot, seatBotDay, seatBotUr, seatOfDay, shopById } from '../src';
import { takeFlag } from './arena-lib';
import {
  bandOf, bestGemsToTop, climb, measureDayRef, sameDayWin, SEAT_DAYS, seatSampleOf, seatTeamAt, steadyWeek, tuneScale, weeklyCoins, WIN_TAGS,
  winVsDay, withScale
} from './arena-seats-lib';
import { sampleTeam } from './campaign-lib';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function main(args: string[]) {
  args = [...args];
  const tune = args.includes('--tune');
  if (tune) args.splice(args.indexOf('--tune'), 1);
  const seeds = Number(takeFlag(args, 'leo') ?? 3) || 3;
  const n = Number(args[0] ?? 64) || 64;
  let d = arenaData;

  console.log('dayRef đo từ đội mẫu (lực chiến, cấp, sao trung bình), so với arena.json:');
  for (const day of SEAT_DAYS) {
    const m = measureDayRef(day);
    const cur = d.seats.dayRef.find(r => r.day === day);
    console.log(`  ngày ${day}: lực ${m.power}, cấp ${m.level}, sao ${m.star}${m.ur ? ', có UR' : ''}; arena.json ${cur ? `${cur.power}, ${cur.level}, ${cur.star}, scale ${cur.scale ?? 1}` : 'thiếu'}` +
      ` (${seatSampleOf(day).note})`);
  }
  if (tune) {
    d = { ...d, seats: { ...d.seats, dayRef: SEAT_DAYS.map(day => ({ ...measureDayRef(day), scale: 1 })) } };
    for (const day of SEAT_DAYS) {
      const r = tuneScale(day, n, 0.5, 0.7, 1.7, 9, d);
      d = withScale(d, day, Math.round(r.scale * 100) / 100);
    }
    console.log(`dayRef mới: ${JSON.stringify(d.seats.dayRef)}`);
  }

  console.log(`\nđội mẫu ngày N đánh bot cùng ngày (${WIN_TAGS.length} nhóm x ${n} bot, như test): ${SEAT_DAYS.map(x => `ngày ${x} ${pct(sameDayWin(x, n, d))}`).join(', ')}`);
  console.log(`đội mẫu ngày N (hàng) đánh ${n} bot dựng ở ngày M (cột ${SEAT_DAYS.join(', ')}):`);
  for (const day of SEAT_DAYS) {
    const team = sampleTeam(seatSampleOf(day));
    console.log(`  ngày ${String(day).padStart(2)}: ${SEAT_DAYS.map(b => pct(winVsDay(team, b, n, d, 7)).padStart(5)).join('')}`);
  }
  console.log('\nđội đúng đường cong ngày N + k đánh bot ngày N (k = 0, 1, 2, 3, 7):');
  for (const day of SEAT_DAYS.slice(0, -1)) {
    const row = [0, 1, 2, 3, 7].map(k => pct(winVsDay(seatTeamAt(day + k, d), day, n, d, 9)).padStart(5));
    console.log(`  bot ngày ${String(day).padStart(2)} (ghế ${seatOfDay(day, d)}): ${row.join('')}`);
  }

  console.log('\nbot ghế thật (seatBot): ghế, ngày, lực chiến, số UR');
  for (const seat of [1, 2, 3, 5, 10, 11, 50, 100, 200, 500, 1000]) {
    const b = seatBot(seat, d.seats.openDay, d);
    const ur = b.team.filter(u => content.heroes[u.heroId]!.rarity === 'UR').length;
    console.log(`  ghế ${String(seat).padStart(4)}: ngày ${seatBotDay(seat, d).toFixed(1)}, lực ${b.power}, cấp ${b.level}, UR ${ur} (seatBotUr ${seatBotUr(seatBotDay(seat, d), d)}), ${b.name}`);
  }
  const names = new Set(Array.from({ length: d.seats.size }, (_, i) => seatBot(i + 1, d.seats.openDay, d).name));
  console.log(`  tên khác nhau trong top ${d.seats.size}: ${names.size}`);

  console.log(`\nleo từ ngoài bảng ngày 3, 5 vé mỗi ngày, ${seeds} seed (hạng cuối ngày; đúng đường cong là seatOfDay):`);
  const marks = [7, 14, 21, 30, 33];
  console.log(`  đường cong: ${marks.map(x => `ngày ${x} hạng ${seatOfDay(x, d)}`).join(', ')}`);
  for (let s = 1; s <= seeds; s++) {
    const c = climb(3, 35, s, 'learn', d);
    const at = (x: number) => c.days.find(r => r.day === x)!;
    const wins = c.days.reduce((a, r) => a + r.wins, 0), jumps = c.days.reduce((a, r) => a + r.jumps, 0);
    const bestGems = c.days.slice(0, 30).reduce((a, r) => a + r.bestGems, 0), dailyGems = c.days.slice(0, 30).reduce((a, r) => a + r.dailyGems, 0);
    console.log(`  seed ${s}: ${marks.map(x => `${at(x).rank} (${bandOf(at(x).rank, d)})`).join(', ')}; thắng ${wins}/${c.days.length * 5}, nhảy cóc ${jumps}; ` +
      `Danh Vọng từng tuần ${weeklyCoins(c).join(', ')}; kim cương 30 ngày: kỷ lục ${bestGems}, thưởng ngày ${dailyGems}`);
  }
  const pol = climb(3, 35, 1, 1.25, d);
  console.log(`  chọn ô theo lực chiến (ô xa nhất không quá 1,25 lần lực mình), seed 1: ${marks.map(x => pol.days.find(r => r.day === x)!.rank).join(', ')}; ` +
    `Danh Vọng từng tuần ${weeklyCoins(pol).join(', ')}`);

  console.log('\nngười đứng yên ở một hạng, thắng 50%, 30% trận thắng là nhảy cóc: Danh Vọng mỗi tuần');
  console.log(`  ${[1, 5, 30, 100, 300, 800, 1500].map(r => `hạng ${r} ${steadyWeek(r, 0.5, 0.3, d)}`).join(', ')}`);
  const buyout = shopById['danh_vong']!.pool.reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
  console.log(`  cửa hàng Danh Vọng mua sạch ${buyout}, bằng ${(buyout / 860).toFixed(2)} tuần 860`);
  console.log(`kim cương kỷ lục từ ngoài bảng lên hạng 1: ${bestGemsToTop(d)}`);
  console.log(`lực chiến đội mẫu ngày 3, 33: ${Math.round(teamPower(seatTeamAt(3, d), content))}, ${Math.round(teamPower(seatTeamAt(33, d), content))}`);
  return 0;
}
