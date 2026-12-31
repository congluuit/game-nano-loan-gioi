// Đấu trường bậc thang với 90 tướng (tướng mới, duyên mới không đẩy đội nào vượt trần Đấu trường).
// Chạy: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/arena-s2.ts [--n 64]
//   1. Đội mẫu ngày N (SEAT_SAMPLES) thắng bot ghế cùng ngày (sameDayWin, đích arena-seats-balance 40 tới 60%), hai hồ tướng bot:
//      trước Mùa 2 (không tướng hẹn giờ nào) và tuần game --week (mặc định 2027-02-01, đủ 90 tướng; Mùa 2 con-lai: tướng hẹn giờ vào
//      hồ bot từ tuần game sau tuần ra mắt, botHeroReady).
//   2. Đội mẫu ngày 45, 60 thay tướng cùng vai bằng tướng Mùa 2 (cùng sao SSR của mẫu, thức tỉnh): tỷ lệ thắng bot cùng ngày không hơn
//      đội gốc quá 12 điểm (trần ô khó của ur-modes-balance).
import { content, gameWeekStartOfDay } from '../src';
import { sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';
import { SEAT_DAYS, sameDayWin, seatSampleOf, winVsDay, WIN_TAGS } from './arena-seats-lib';

declare const console: { log(...a: unknown[]): void };

/** Mẫu ngày day thay tướng theo swap (id cũ -> id mới), tướng mới sao SSR của mẫu, thức tỉnh. */
function swapped(s: DaySample, swap: Record<string, string>): DaySample {
  const star = s.star.SSR!;
  const base = sampleTeam(s);
  return { ...s, lineup: base.map(u => (swap[u.heroId] ? { heroId: swap[u.heroId]!, cell: u.cell, star, awakened: true } : { heroId: u.heroId, cell: u.cell, ...(u.star ? { star: u.star } : {}), ...(u.awakened ? { awakened: true } : {}) })) };
}

export function main(args: string[]): number {
  let n = 64;
  let week = '2027-02-01';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--n') n = Number(args[++i]);
    else if (args[i] === '--week') week = String(args[++i]);
  }
  const ws = gameWeekStartOfDay(week);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  console.log(`Đội mẫu ngày N thắng bot ghế cùng ngày (${WIN_TAGS.length} nhóm x ${n} bot), hồ trước Mùa 2 | hồ tuần ${week}:`);
  for (const day of SEAT_DAYS) console.log(`  ngày ${day}: ${pct(sameDayWin(day, n))} | ${pct(sameDayWin(day, n, undefined, undefined, ws))}`);
  // Mỗi ca: tướng Mùa 2 và các đối chứng là SSR cùng vai có từ mùa 1 thay cùng ô cùng sao (như ur-modes-balance: trần là không hơn
  // mức cao hơn của đội gốc và đối chứng quá 12 điểm; đổi một SR lấy một SSR sao cao hơn tự nó đã mạnh hơn).
  const cases: { name: string; from: string[]; s2: string; ctl: string[] }[] = [
    { name: 'Hằng Nga (hồi máu) thay Lưu Bị', from: ['luu_bi'], s2: 'hang_nga', ctl: ['ni_co_nga_mi'] },
    { name: 'Thái Bạch Kim Tinh (hỗ trợ SR) thay Lưu Bị', from: ['luu_bi'], s2: 'thai_bach_kim_tinh', ctl: ['luu_bi'] },
    { name: 'Ông Táo (đỡ đòn) thay Trư Bát Giới', from: ['tru_bat_gioi'], s2: 'ong_tao', ctl: ['son_tinh', 'lo_tri_tham', 'bang_chu_an_xin'] },
    { name: 'Thân Công Báo (khống chế) thay ô 6', from: ['chu_du', 'giao_chu_livestream'], s2: 'than_cong_bao', ctl: ['tu_ma_y', 'ho_tam_nuong', 'bach_cot_tinh'] },
    { name: 'Đại Hiệp Đòi Nợ (chiến binh R) thay Lữ Bố', from: ['lu_bo'], s2: 'dai_hiep_doi_no', ctl: ['lu_bo'] }
  ];
  const sw = (from: string[], to: string) => Object.fromEntries(from.map(f => [f, to]));
  for (const day of [45, 60]) {
    const s = seatSampleOf(day);
    const win = (team: ReturnType<typeof sampleTeam>) => WIN_TAGS.reduce((a, tag) => a + winVsDay(team, day, n, undefined, tag), 0) / WIN_TAGS.length;
    const base = win(sampleTeam(s));
    console.log(`Ngày ${day} (${sampleTeam(s).map(u => u.heroId).join(', ')}): đội gốc ${pct(base)}`);
    const all: Record<string, string> = {};
    let ctlAll = base;
    for (const c of cases) {
      const w = win(sampleTeam(swapped(s, sw(c.from, c.s2))));
      const ctl = c.ctl.map(id => ({ id, w: id === c.from[0] ? base : win(sampleTeam(swapped(s, sw(c.from, id)))) }));
      const ref = Math.max(base, ...ctl.map(x => x.w));
      if (c.s2 === 'hang_nga' || c.s2 === 'ong_tao' || c.s2 === 'than_cong_bao') { Object.assign(all, sw(c.from, c.s2)); ctlAll = Math.max(ctlAll, ref); }
      console.log(`  ${c.name}: ${pct(w)}; đối chứng ${ctl.map(x => `${x.id} ${pct(x.w)}`).join(', ')}; hơn mức cao hơn ${Math.round((w - ref) * 100)} điểm${w - ref > 0.12 ? ' VƯỢT TRẦN' : ''}`);
    }
    const w3 = win(sampleTeam(swapped(s, all)));
    console.log(`  ba SSR Mùa 2 cùng lúc: ${pct(w3)} (hơn mức cao nhất của từng ca ${Math.round((w3 - ctlAll) * 100)} điểm)`);
  }
  void content;
  return 0;
}
