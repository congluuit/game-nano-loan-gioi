// Dò lực chiến bot Đấu trường: quét hệ số lực chiến bot so với đội mẫu ở từng ngày, in tỷ lệ thắng và phần trận hết giờ, rồi
// gợi ý tiers.power (ô dễ, vừa, khó) để tỷ lệ thắng gộp các ngày gần TARGET_WIN nhất. Lý do số ở đầu scripts/arena-lib.ts.
// pnpm --filter @nxt/data arena:tune [số hạt giống] [--luat none|def80|def60|noheal]
import { arenaData } from '../src';
import type { ArenaData } from '../src';
import { DAYS, sampleOf, SEEDS, takeFlag, TARGET_WIN, tierStats, withRule } from './arena-lib';

export const MULTS: readonly number[] = [0.7, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.3, 1.4, 1.6];

/** Tỷ lệ thắng và hết giờ của mẫu ngày day khi bot ô vừa có lực chiến m x đội mẫu (hạng khởi điểm). */
export function scan(day: number, seeds: number, d: ArenaData): { m: number; win: number; timeout: number }[] {
  return MULTS.map(m => {
    const dm: ArenaData = { ...d, tiers: d.tiers.map((t, i) => (i === 1 ? { ...t, power: m } : t)) };
    const s = tierStats(sampleOf(day), 1, d.startPoints, seeds, dm);
    return { m, win: s.win, timeout: s.timeout };
  });
}

export function main(args: string[]) {
  args = [...args];
  const d = withRule(takeFlag(args, 'luat'), arenaData);
  const seeds = Number(args[0] ?? SEEDS) || SEEDS;
  console.log(`quét lực chiến bot (x đội mẫu), ${seeds} bộ mỗi điểm, luật ${JSON.stringify(d.modifiers)}`);
  const rows = DAYS.map(day => ({ day, pts: scan(day, seeds, d) }));
  for (const r of rows) {
    console.log(`ngày ${String(r.day).padStart(2)}: ${r.pts.map(p => `x${p.m} ${Math.round(p.win * 100)}%${p.timeout > 0 ? `(hg ${Math.round(p.timeout * 100)})` : ''}`).join(' ')}`);
  }
  // Mỗi mục tiêu: hệ số có sai số bình phương gộp các ngày nhỏ nhất.
  const pick = TARGET_WIN.map(target => {
    let best = MULTS[0]!, err = Infinity;
    for (const [i, m] of MULTS.entries()) {
      const e = rows.reduce((a, r) => a + (r.pts[i]!.win - target) ** 2, 0);
      if (e < err) { err = e; best = m; }
    }
    return { target, m: best, rms: Math.sqrt(err / rows.length) };
  });
  console.log(`gợi ý tiers.power: ${pick.map(p => `${Math.round(p.target * 100)}% -> x${p.m} (lệch trung bình ${Math.round(p.rms * 100)} điểm %)`).join(', ')}`);
  return 0;
}
