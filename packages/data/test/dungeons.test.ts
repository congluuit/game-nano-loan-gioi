import { describe, expect, it } from 'vitest';
import { MAX_ON_FIELD } from '@nxt/sim';
import { dungeonData, dungeonTeam, dungeonTextOf, equipment, heroes, itemOrder, items, MAX_STAGE, unlockById, unlockData, validateDungeons } from '../src';
import type { DungeonData } from '../src';
import { sampleTeam } from '../scripts/campaign-lib';
import {
  DAY_SAMPLES, dayResources, dungeonWinRate, equipTierAt, formatDayTable, gateRef, idleAt, openTiersAtDay, powerCapOf, stageCapPower,
  tierPower, WIN_MIN
} from '../scripts/dungeon-lib';

declare const console: { log(...a: unknown[]): void };

/** Hạt giống mỗi phép đo tỷ lệ thắng (trùng scripts/dungeon-tune.ts nên số dò ra và số test khớp nhau). */
const SEEDS = 40;
const validate = (d: DungeonData) => validateDungeons(d, new Set(itemOrder), new Set(unlockData.features.map(f => f.id)), MAX_STAGE, equipment.tiers.length);

describe('dungeons.json', () => {
  it('hợp lệ', () => {
    expect(validate(dungeonData)).toEqual([]);
  });

  it('validateDungeons bắt lỗi số liệu mới (bonus, boss, teamSize)', () => {
    const bad: DungeonData = JSON.parse(JSON.stringify(dungeonData));
    bad.dungeons[0]!.teamSize = MAX_ON_FIELD + 1;
    bad.dungeons[0]!.tiers[0]!.bonus = 5;
    bad.dungeons[1]!.tiers[0]!.boss = { heroId: 'khong_co' };
    bad.dungeons[2]!.tiers[0]!.levelAdd = 1.5;
    const errs = validate(bad);
    expect(errs.some(e => e.includes('teamSize'))).toBe(true);
    expect(errs.some(e => e.includes('bonus phải'))).toBe(true);
    expect(errs.some(e => e.includes('boss khong_co'))).toBe(true);
    expect(errs.some(e => e.includes('levelAdd'))).toBe(true);
  });

  it('vé của phó bản có daily, cap, buyGem và feature trùng phó bản', () => {
    for (const d of dungeonData.dungeons) {
      const t = items[d.ticket]!;
      expect(t.type, d.id).toBe('ticket');
      expect(t.feature, d.id).toBe(d.feature);
      expect(t.daily! > 0 && t.cap! >= t.daily! && (t.buyGem?.length ?? 0) > 0, d.id).toBe(true);
    }
  });

  it('bậc 1 mở cùng tính năng (ải mở bằng ải của feature trong unlocks.json)', () => {
    for (const d of dungeonData.dungeons) expect(d.tiers[0]!.stage, d.id).toBe(unlockById(d.feature)!.stage);
  });

  it('nền trận riêng của phó bản', () => {
    for (const d of dungeonData.dungeons) expect(d.bg, d.id).toBe(`bg/dg_${d.id}.webp`);
  });

  it('mọi phó bản có chữ', () => {
    for (const d of dungeonData.dungeons) expect(dungeonTextOf(d.id).name, d.id).not.toBe(d.id);
  });
});

describe('Đội địch phó bản (Lính Quảng Cáo biến thể)', () => {
  it('mọi bậc có đội địch đủ người, không trùng ô, ô trong lưới, tối đa MAX_ON_FIELD', () => {
    for (const d of dungeonData.dungeons) {
      d.tiers.forEach((_, i) => {
        const at = `${d.id} ${i + 1}`;
        const units = dungeonTeam(d.id, i + 1).units;
        expect(units.length, at).toBe(d.teamSize);
        expect(units.length, at).toBeLessThanOrEqual(MAX_ON_FIELD);
        expect(new Set(units.map(u => u.cell)).size, at).toBe(units.length);
        for (const u of units) {
          expect(u.cell >= 0 && u.cell <= 8, at).toBe(true);
          expect(heroes[u.heroId]?.monster, `${at} ${u.heroId}`).toBe(true);
        }
      });
    }
  });

  it('tất định theo (phó bản, bậc)', () => {
    for (const d of dungeonData.dungeons) {
      d.tiers.forEach((_, i) => expect(dungeonTeam(d.id, i + 1)).toEqual(dungeonTeam(d.id, i + 1)));
    }
    expect(dungeonTeam('khong_co', 1).units).toEqual([]);
    expect(dungeonTeam('kho_bac', 99).units).toEqual([]);
  });

  it('mỗi phó bản một mùi đội: Kho Bạc nhiều đỡ đòn, Lò Luyện nhiều khống chế đánh xa, Lò Rèn nhiều chiến binh', () => {
    const flavor: Record<string, string> = { kho_bac: 'tank', lo_luyen: 'control', lo_ren: 'warrior' };
    for (const d of dungeonData.dungeons) {
      d.tiers.forEach((_, i) => {
        const roles = dungeonTeam(d.id, i + 1).units.map(u => heroes[u.heroId]!.role);
        expect(roles.filter(r => r === flavor[d.id]).length, `${d.id} ${i + 1}`).toBeGreaterThanOrEqual(3);
      });
    }
  });

  it('đỡ đòn, chiến binh đứng hàng trước (thừa thì hàng giữa khi hàng trước đã đủ); bậc có boss thì boss ở ô 1, cờ boss, tên riêng', () => {
    for (const d of dungeonData.dungeons) {
      d.tiers.forEach((t, i) => {
        const units = dungeonTeam(d.id, i + 1).units;
        const frontFull = [0, 1, 2].every(c => units.some(u => u.cell === c));
        for (const u of units) {
          if (u.boss || !['tank', 'warrior'].includes(heroes[u.heroId]!.role)) continue;
          expect(frontFull ? [0, 1, 2, 3, 4, 5] : [0, 1, 2], `${d.id} ${i + 1} ${u.heroId}`).toContain(u.cell);
        }
        const bosses = units.filter(u => u.boss);
        expect(bosses.length, `${d.id} ${i + 1}`).toBe(t.boss ? 1 : 0);
        if (t.boss) {
          expect(bosses[0]).toMatchObject({ heroId: t.boss.heroId, cell: 1, name: t.boss.name });
        }
      });
      expect(d.tiers[d.tiers.length - 1]!.boss, `${d.id} bậc cuối có boss nhỏ`).toBeDefined();
    }
  });

  it('cấp, sao không giảm theo bậc', () => {
    for (const d of dungeonData.dungeons) {
      let lv = 0, star = 0;
      d.tiers.forEach((_, i) => {
        const u = dungeonTeam(d.id, i + 1).units.find(x => !x.boss)!;
        expect(u.level, `${d.id} ${i + 1}`).toBeGreaterThanOrEqual(lv);
        expect(u.star!, `${d.id} ${i + 1}`).toBeGreaterThanOrEqual(star);
        lv = u.level;
        star = u.star!;
      });
    }
  });
});

describe('Độ khó phó bản (đội mẫu, scripts/dungeon-lib.ts)', () => {
  it('đội tham chiếu của ải mở (mẫu chương đã qua trước ải đó) thắng mọi bậc từ WIN_MIN', { timeout: 180_000 }, () => {
    const low: string[] = [];
    for (const d of dungeonData.dungeons) {
      d.tiers.forEach((t, i) => {
        const w = dungeonWinRate(sampleTeam(gateRef(t.stage)), d.id, i + 1, SEEDS);
        if (w < WIN_MIN) low.push(`${d.id} bậc ${i + 1}: ${Math.round(w * 100)}%`);
      });
    }
    expect(low).toEqual([]);
  });

  it('đội mẫu ngày N thắng mọi bậc đã mở ở ngày đó từ WIN_MIN, bậc mở cùng tính năng thắng được ngay', { timeout: 180_000 }, () => {
    const low: string[] = [];
    for (const smp of DAY_SAMPLES) {
      const team = sampleTeam(smp);
      for (const { g, tier } of openTiersAtDay(smp)) {
        const w = dungeonWinRate(team, g.id, tier, SEEDS);
        if (w < WIN_MIN) low.push(`ngày ${smp.day} ${g.id} bậc ${tier}: ${Math.round(w * 100)}%`);
      }
    }
    expect(low).toEqual([]);
    // Ngày 1 đã mở Kho Bạc và Lò Luyện; Lò Rèn (ải 45) mở sang ngày 2.
    expect(openTiersAtDay(DAY_SAMPLES[0]!).map(x => x.g.id)).toEqual(['kho_bac', 'kho_bac', 'lo_luyen']);
  });

  it('lực địch không vượt trần của ải mở (bậc 1 chặt hơn) và không giảm theo bậc', () => {
    for (const d of dungeonData.dungeons) {
      let prev = 0;
      d.tiers.forEach((t, i) => {
        const p = tierPower(d.id, i + 1);
        expect(p.dungeon, `${d.id} ${i + 1}`).toBeLessThanOrEqual(stageCapPower(t.stage) * powerCapOf(i + 1));
        // Dung sai 1%, bậc boss 5%: boss đỡ đòn máu x3 của Kho Bạc kéo trận về hết giờ (bên thủ thắng) nên khó hơn mà lực
        // chiến thấp hơn chút; độ khó thật do phép thắng ở trên giữ.
        expect(p.dungeon, `${d.id} ${i + 1}`).toBeGreaterThanOrEqual(prev * (t.boss ? 0.95 : 0.99));
        prev = p.dungeon;
      });
    }
  });
});

describe('Thưởng phó bản', () => {
  it('tăng đơn điệu theo bậc: thưởng cố định không giảm, món chính tăng hẳn; trang bị, Bản Vẽ không lùi', () => {
    const main: Record<string, string> = { kho_bac: 'vang', lo_luyen: 'kinhnghiem', lo_ren: 'da_cuonghoa' };
    for (const d of dungeonData.dungeons) {
      for (let i = 1; i < d.tiers.length; i++) {
        const a = d.tiers[i - 1]!, b = d.tiers[i]!;
        const at = `${d.id} bậc ${i + 1}`;
        for (const r of a.reward) {
          const q = b.reward.find(x => x.item === r.item)?.qty ?? 0;
          if (r.item === main[d.id]) expect(q, at).toBeGreaterThan(r.qty);
          else expect(q, at).toBeGreaterThanOrEqual(r.qty);
        }
        if (a.equips) {
          expect(b.equips!.tier, at).toBeGreaterThanOrEqual(a.equips.tier);
          expect(b.equips!.count, at).toBeGreaterThanOrEqual(a.equips.count);
        }
        const bpTier = (t: typeof a) => Number(t.drops?.find(x => x.item.startsWith('ban_ve_t'))?.item.slice(8) ?? 0);
        expect(bpTier(b), at).toBeGreaterThanOrEqual(bpTier(a));
        if (bpTier(b) === bpTier(a) && bpTier(a) > 0) {
          expect(b.drops!.find(x => x.item.startsWith('ban_ve_t'))!.chance, at).toBeGreaterThanOrEqual(a.drops!.find(x => x.item.startsWith('ban_ve_t'))!.chance);
        }
      }
    }
  });

  it('Lò Rèn rơi Bản Vẽ và trang bị đúng bậc trang bị mở ở chương của ải mở bậc', () => {
    const g = dungeonData.dungeons.find(d => d.id === 'lo_ren')!;
    g.tiers.forEach((t, i) => {
      const tier = equipTierAt(t.stage);
      expect(t.equips?.tier, `bậc ${i + 1}`).toBe(tier);
      expect(t.drops?.some(x => x.item === `ban_ve_t${tier}`), `bậc ${i + 1}`).toBe(true);
    });
  });

  it('Kho Bạc mỗi lượt khoảng vài giờ vàng treo máy ở ải mở bậc, Lò Luyện vài giờ kinh nghiệm', () => {
    const hours = (id: string, item: string, rate: (s: number) => number) =>
      dungeonData.dungeons.find(d => d.id === id)!.tiers.map(t => t.reward.find(r => r.item === item)!.qty / (rate(t.stage) * 60));
    for (const h of hours('kho_bac', 'vang', s => idleAt(s).gold)) expect(h > 2 && h < 4.5, `vàng ${h.toFixed(2)} giờ`).toBe(true);
    for (const h of hours('lo_luyen', 'kinhnghiem', s => idleAt(s).exp)) expect(h > 2 && h < 4.5, `kinh nghiệm ${h.toFixed(2)} giờ`).toBe(true);
  });
});

/**
 * Bảng tài nguyên phó bản một ngày: mỗi phó bản 2 vé phát cộng 2 vé mua, càn quét bậc cao nhất đã mở
 * ở ải theo ngày (cùng mốc với bảng treo máy test/idle.test.ts: hết chương 1 ngày 1, chương 3 ngày 3, 5 ngày 7, 7 ngày 14,
 * 10 ngày 30). Mỗi ô: phó bản 4 vé (trong ngoặc chỉ 2 vé phát) / treo máy 24 giờ ở cùng ải; dòng dưới cộng dồn (bước nửa ngày).
 * Bản Vẽ, trang bị là kỳ vọng. In bằng --silent=false hoặc pnpm --filter @nxt/data dungeon --days. Kết quả hiện tại:
 *   ngày  ải   bậc KB,LL,LR  vàng                                kinh nghiệm                         Đá Đột Phá        Đá Cường Hóa          Bản Vẽ, trang bị
 *   1     30   2,1,0         72.000 / 144.000           56.000 / 108.000           16 (8) / 0        0 (0) / 0
 *     cộng dồn tới ngày 1:  58.000 / 114.207           28.000 / 83.793            8 (4) / 0         0 (0) / 0
 *   3     90   5,4,3         364.000 / 828.000         292.000 / 662.400         16 (8) / 14       60 (30) / 72          ban_ve_t2 2.8, trang_bi_t2 4.0
 *     cộng dồn tới ngày 3:  588.000 / 1.304.193       452.000 / 1.037.172       40 (20) / 26      94 (47) / 72
 *   7     150  7,6,5         520.000 / 1.080.000       400.000 / 864.000         20 (10) / 14      84 (42) / 101         ban_ve_t3 2.2, trang_bi_t3 4.0
 *     cộng dồn tới ngày 7:  2.430.000 / 5.238.869   1.910.000 / 4.183.821     110 (55) / 84     394 (197) / 446
 *   14    210  9,8,7         600.000 / 1.188.000       480.000 / 950.400         20 (10) / 16      108 (54) / 130        ban_ve_t4 2.2, trang_bi_t4 4.0
 *     cộng dồn tới ngày 14: 6.410.000 / 13.244.400  5.050.000 / 10.573.697  250 (125) / 192   1.084 (542) / 1.303
 *   30    300  12,12,12      760.000 / 1.548.000       640.000 / 1.238.400       24 (12) / 17      164 (82) / 187        ban_ve_t6 2.2, trang_bi_t6 8.0
 *     cộng dồn tới ngày 30: 16.930.000 / 35.173.117 13.890.000 / 28.112.897 606 (303) / 457   3.190 / 3.924
 * Đọc: vé phát cho thêm khoảng một phần tư vàng và kinh nghiệm treo máy (bù người chơi nhận treo máy không đúng giờ), mua đủ
 * vé thì khoảng một nửa. Đá Đột Phá vé phát lấp chỗ "cấp 20 chờ đá" ngày 2 của bảng treo máy (cần 25 cho đội 5, treo máy
 * 12) và nuôi tướng ngoài đội 5. Lò Rèn là nguồn trang bị đúng bậc (đồ Hiếm trở lên) và Bản Vẽ chính, Đá Cường Hóa khoảng
 * 40% treo máy.
 */
describe('Tài nguyên phó bản theo ngày', () => {
  const rows = dayResources([1, 2, 3, 7, 14, 21, 30]);
  const at = (d: number) => rows.find(r => r.day === d)!;

  it('in bảng', () => {
    console.log(formatDayTable(rows).join('\n'));
    expect(rows).toHaveLength(7);
  });

  it('Kho Bạc mở ngày 1, Lò Luyện cuối ngày 1, Lò Rèn từ ngày 2; ngày 30 đủ 12 bậc', () => {
    expect(at(1).tiers).toEqual({ kho_bac: 2, lo_luyen: 1, lo_ren: 0 });
    expect(at(2).tiers['lo_ren']).toBeGreaterThan(0);
    expect(at(30).tiers).toEqual({ kho_bac: 12, lo_luyen: 12, lo_ren: 12 });
  });

  it('vé phát cộng dồn: vàng và kinh nghiệm 15 đến 35% treo máy, mua đủ vé không quá 60%', () => {
    for (const d of [7, 14, 30]) {
      const r = at(d);
      for (const k of ['vang', 'kinhnghiem'] as const) {
        const free = (r.cumFree[k] ?? 0) / r.cumIdle[k];
        const total = (r.cumTotal[k] ?? 0) / r.cumIdle[k];
        expect(free > 0.15 && free < 0.35, `ngày ${d} ${k} vé phát ${free.toFixed(2)}`).toBe(true);
        expect(total, `ngày ${d} ${k} mua đủ`).toBeLessThan(0.6);
      }
    }
  });

  it('Đá Đột Phá: treo máy cộng vé phát đủ đột phá cấp 20 cho đội 5 vào ngày 2, vé phát không quá treo máy', () => {
    const r2 = at(2);
    expect(r2.cumIdle.da_dotpha + (r2.cumFree['da_dotpha'] ?? 0)).toBeGreaterThanOrEqual(5 * 5 * 0.9);
    const r30 = at(30);
    expect(r30.cumFree['da_dotpha'] ?? 0).toBeLessThanOrEqual(r30.cumIdle.da_dotpha);
  });

  it('Lò Rèn: Đá Cường Hóa vé phát dưới treo máy, trang bị và Bản Vẽ đúng bậc theo ngày', () => {
    for (const d of [3, 7, 14, 30]) {
      const r = at(d);
      expect(r.cumFree['da_cuonghoa'] ?? 0, `ngày ${d}`).toBeLessThan(r.cumIdle.da_cuonghoa);
      const tier = equipTierAt(r.stage);
      expect(Object.keys(r.total).some(k => k === `trang_bi_t${tier}` || k === `trang_bi_t${tier - 1}`), `ngày ${d}`).toBe(true);
    }
  });
});
