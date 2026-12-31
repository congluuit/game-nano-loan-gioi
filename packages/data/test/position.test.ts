// Đo xem vị trí trên lưới 3x3 ảnh hưởng thắng thua bao nhiêu: cùng một đội, xếp hợp lý (đỡ đòn đứng trước,
// đánh xa và hồi máu đứng sau) so với xếp ngược (đảo hàng trước và hàng sau), qua 50 ải rải đều chiến dịch và nhiều seed.
// In bảng: `pnpm --filter @nxt/data test -- position --silent=false`.
import { describe, expect, it } from 'vitest';
import { hashSeed, isMelee, lineupAdvice, simulateBattle } from '@nxt/sim';
import type { BattleLog, Content, UnitInput } from '@nxt/sim';
import { campaign, content, DEFAULT_LINEUP, heroes, MAX_STAGE, progression, stageDef, stageNumber } from '../src';

declare const console: { log(...a: unknown[]): void };

const TEAMS: Record<string, string[]> = {
  'mặc định': ['tru_bat_gioi', 'lu_bo', 'gia_cat_luong', 'chu_du', 'luu_bi'],
  'hai chiến binh': ['vo_tong', 'thanh_giong', 'duong_tang', 'chu_cuoi', 'chu_du'],
  'sát thủ': ['tru_bat_gioi', 'ton_ngo_khong', 'tao_thao', 'gia_cat_luong', 'luu_bi'],
  'hỗn hợp': ['lu_bo', 'nguy_quan_tu', 'tao_thao', 'chu_du', 'duong_tang']
};
const SEEDS = 4;

/** Xếp hợp lý: cận chiến lên hàng trước (sát thủ hàng giữa), đánh xa xuống hàng sau, điền từ cột giữa ra. */
export function sensible(ids: string[]): UnitInput[] {
  const rowOf = (id: string) => {
    const d = heroes[id]!;
    if (d.role === 'assassin') return 1;
    return isMelee(d) ? 0 : 2;
  };
  const used = new Set<number>();
  return ids.map(heroId => {
    const r = rowOf(heroId);
    const order = [r, 1, 2 - r, 0, 2].filter((x, i, a) => a.indexOf(x) === i);
    for (const row of order) for (const c of [1, 0, 2]) {
      const cell = row * 3 + c;
      if (!used.has(cell)) { used.add(cell); return { heroId, level: 1, cell }; }
    }
    throw new Error('hết ô');
  });
}

/** Xếp ngược: đảo hàng trước với hàng sau, giữ cột. */
export const inverted = (team: UnitInput[]) => team.map(u => ({ ...u, cell: (2 - Math.floor(u.cell / 3)) * 3 + (u.cell % 3) }));

/** Chênh lệch máu còn lại: dương là ta thắng đậm, âm là thua đậm. */
function margin(log: BattleLog) {
  const left = log.units.filter(u => u.side === 0), right = log.units.filter(u => u.side === 1);
  const pct = (us: typeof left) => us.reduce((s, u) => s + log.finalHp[u.uid]!, 0) / us.reduce((s, u) => s + u.maxHp, 0);
  return pct(left) - pct(right);
}

export interface Tally { wins: number; battles: number; margin: number; time: number }

/**
 * 50 ải thường rải đều cả chiến dịch (6, 12, ..., 300; ải boss chia hết cho 10 lùi về ải trước, vì boss máu x3 hay kéo trận
 * tới hết giờ làm nhòe ảnh hưởng của vị trí). Trước lấy ải 1 đến 50, nhưng sau khi cân đường cong
 * 10 chương các ải đầu dễ với đội sát thủ ở cùng cấp (hợp lý 99% lệch máu 0,75, ngược 96% lệch máu 0,73) nên vị trí không
 * còn đo được. Lấy rải đều: sát thủ hợp lý 84% lệch máu 0,80, ngược 78% lệch máu 0,71; tổng chênh 12%.
 */
// Bỏ các ải mở đầu (campaign.opening, luồng người mới): địch ít và yếu cố ý cho đội hai tướng nên vị trí ít quyết định.
// Lấy mẫu dày hơn một chút (55 điểm) để sau khi bỏ vẫn còn khoảng 50 ải như trước.
// Đo trên 10 chương mùa 1 (ải 1 đến 300) như trước đây: chương mùa 2 cân theo người mới ngày 36 tới 56 nên đội cùng cấp kém
// một sao thắng gần hết, vị trí không đo được (rải trên 450 ải thì tổng chênh còn 6%).
const SPAN = Math.min(MAX_STAGE, stageNumber(10, 30));
export const STAGES = Array.from({ length: 55 }, (_, i) => {
  const n = Math.round(((i + 1) * SPAN) / 55);
  return n % 10 === 0 ? n - 1 : n;
}).filter(n => n > campaign.opening.length);

/**
 * Đội ta cùng cấp với địch, sao kém địch STAR_GAP (không dưới sao khởi điểm, không vượt trần bậc). Từ chiến dịch cân
 * cho người mới ít sao hơn địch (scripts/campaign-lib.ts NEWBIE_REFS: chương 5 địch 4 đến 5 sao, người mới 3 sao; chương 10 địch
 * 7 đến 8 sao, người mới 4 đến 5 sao) nên đội cùng sao thắng gần hết và vị trí không còn đo được (tổng chênh còn 9,75%).
 * Kém 1 sao: tổng chênh 10% (mặc định 95% và 83%, sát thủ 93% và 83%); kém 2 sao thì đội hỗn hợp, hai chiến binh thua gần hết
 * nên chênh cũng chỉ 9%.
 */
const STAR_GAP = 1;
export function run(team: UnitInput[], c: Content, seeds = SEEDS): Tally {
  const t: Tally = { wins: 0, battles: 0, margin: 0, time: 0 };
  for (const n of STAGES) {
    const s = stageDef(n);
    const units = team.map(u => {
      const r = heroes[u.heroId]!.rarity;
      return { ...u, level: s.enemyLevel, star: Math.max(progression.starStart[r], Math.min(s.enemyStar - STAR_GAP, progression.starMax[r])) };
    });
    for (let k = 0; k < seeds; k++) {
      const log = simulateBattle({ seed: k === 0 ? s.seed : hashSeed('pos', n, k), left: { units }, right: s.team }, c);
      t.battles++; if (log.winner === 0) t.wins++;
      t.margin += margin(log); t.time += log.duration;
    }
  }
  return t;
}

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);

describe('Vị trí trên lưới quyết định thắng thua', () => {
  // Bỏ trận pháp để chỉ đo riêng vị trí (đảo hàng có thể bật tắt Nhạn Hành). Bỏ cả Chiêu Thiên Mệnh: chiêu tự nhắm
  // theo máu hay kẻ vừa đánh, không theo ô, mà từ khi Tào Tháo, Ngộ Không lên UR thì họ có chiêu này từ 1 sao ở cả đội ta lẫn địch
  // chương 1, 2, 4, làm nhòe phần do vị trí (tổng chênh 11% còn 8%).
  const noForm: Content = {
    ...content, formations: [],
    heroes: Object.fromEntries(Object.entries(content.heroes).map(([id, h]) => { const { transcend: _t, ...rest } = h; return [id, rest]; }))
  };
  const rows: string[] = [];
  let good = 0, bad = 0, all = 0;

  for (const [name, ids] of Object.entries(TEAMS)) {
    it(`đội ${name}`, () => {
      const g = run(sensible(ids), noForm), b = run(inverted(sensible(ids)), noForm);
      good += g.wins; bad += b.wins; all += g.battles;
      rows.push(`${name.padEnd(15)} hợp lý ${pct(g.wins / g.battles)} (lệch máu ${(g.margin / g.battles).toFixed(2)}), ngược ${pct(b.wins / b.battles)} (lệch máu ${(b.margin / b.battles).toFixed(2)}), ${(g.time / g.battles).toFixed(1)} giây`);
      // Đội nào cũng phải đánh tốt hơn khi xếp hợp lý.
      expect(g.margin / g.battles).toBeGreaterThan(b.margin / b.battles + 0.05);
      expect(g.wins).toBeGreaterThanOrEqual(b.wins);
    }, 60_000);
  }

  it('tổng hợp', () => {
    console.log(rows.join('\n'));
    console.log(`tổng: hợp lý thắng ${pct(good / all)}, ngược thắng ${pct(bad / all)}, chênh ${pct((good - bad) / all)}`);
    expect((good - bad) / all).toBeGreaterThan(0.1);
  });
});

describe('Lời khuyên ở màn Xếp trận khớp với số đo', () => {
  it('xếp hợp lý không bị cảnh báo, xếp ngược bị cảnh báo', () => {
    const levels = (t: UnitInput[]) => lineupAdvice(t, content).map(a => a.level);
    expect(levels(DEFAULT_LINEUP)).toContain('good');
    for (const ids of Object.values(TEAMS)) {
      expect(levels(sensible(ids))).not.toContain('warn');
      expect(levels(inverted(sensible(ids)))).toContain('warn');
    }
  });
  it('báo sát thủ địch nhảy vào ai', () => {
    const tips = lineupAdvice(DEFAULT_LINEUP, content, [{ heroId: 'tao_thao', level: 1, cell: 4 }]);
    const t = tips.find(a => a.text.includes('Tào Tháo'));
    expect(t?.cells).toEqual([6, 8]);   // Chu Du và Lưu Bị cùng hàng sau
  });
});
