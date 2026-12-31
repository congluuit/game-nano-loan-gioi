// Săn Boss: dữ liệu hợp lệ, boss xoay theo thứ, máu theo lực chiến, trận boss chạy trọn bằng sim, thưởng lượt và mốc,
// số đã dò bằng sim theo đội mẫu ngày N (scripts/boss-lib.ts) và cửa hàng Vảy Boss theo thu nhập tuần.
import { describe, expect, it } from 'vitest';
import { simulateBattle } from '@nxt/sim';
import {
  bossBattle, bossData, bossDayIndex, bossDef, bossFightReward, bossHpPower, bossMaxHp, bossMaxHpAt, bossRefPower, bossMilestoneHp, bossMilestoneReward, bossMilestonesReached,
  bossOfDay, bossPct, bossTextOf, bossWeekday, content, DEFAULT_LINEUP, heroes, itemOrder, shopById, unlockData, validateBosses
} from '../src';
import type { BossData } from '../src';
import { BOSS_SPREAD, bossTable, EARLY_WIPE, incomeTable, refPowerTable, shopBuyout, summarizeBy, TARGETS } from '../scripts/boss-lib';
import type { Ahead } from '../scripts/boss-lib';

const itemIds = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));

describe('bosses.json', () => {
  it('validateBosses sạch', () => {
    expect(validateBosses(bossData, itemIds, features)).toEqual([]);
  });

  it('validateBosses bắt mốc không tăng và epoch không phải thứ Hai', () => {
    const d = JSON.parse(JSON.stringify(bossData)) as BossData;
    d.milestones = [{ pct: 0.5, reward: [], goldMinutes: 0 }, { pct: 0.3, reward: [], goldMinutes: 0 }];
    d.epoch = '2026-01-06';
    const errs = validateBosses(d, itemIds, features);
    expect(errs.some(e => e.includes('không tăng'))).toBe(true);
    expect(errs.some(e => e.includes('thứ Hai'))).toBe(true);
  });

  it('7 boss xoay theo thứ: thứ Hai là rotation[0], tuần sau lặp lại', () => {
    expect(bossWeekday('2026-01-05')).toBe(0);
    expect(bossOfDay('2026-01-05')).toBe(bossData.rotation[0]);
    expect(bossOfDay('2026-01-11')).toBe(bossData.rotation[6]);
    expect(bossOfDay('2026-01-12')).toBe(bossData.rotation[0]);
    expect(bossDayIndex('hỏng')).toBe(0);
    expect(new Set(bossData.rotation).size).toBe(7);
    for (const id of bossData.rotation) {
      expect(heroes[id]?.monster).toBe(true);
      expect(heroes[id]?.phases?.length ?? 0).toBeGreaterThan(0);
      expect(bossTextOf().bosses[id]).toBeDefined();
    }
  });

  it('máu theo lực chiến, có sàn minHp, tăng chậm hơn lực chiến theo hpExp', () => {
    const ref = bossData.hpRef ?? 100_000;
    expect(bossMaxHp(ref)).toBe(Math.max(bossData.minHp, Math.round(ref * bossData.hpPerPower)));
    expect(bossMaxHp(0)).toBe(bossData.minHp);
    expect(bossMaxHp(200_000)).toBeGreaterThan(bossMaxHp(100_000));
    const e = bossData.hpExp ?? 1;
    expect(bossHpPower(4 * ref) / bossHpPower(ref)).toBeCloseTo(Math.pow(4, e), 6);
    const d = JSON.parse(JSON.stringify(bossData)) as BossData;
    delete d.hpExp;
    expect(bossMaxHp(150_000, d)).toBe(Math.round(150_000 * d.hpPerPower));
  });

  it('bossMaxHpAt: đúng mức tham chiếu của ải thì bằng bossMaxHp, mạnh hơn mức của ải thì máu thấp hơn, ải cao hơn thì máu cao hơn', () => {
    const [stage, ref] = bossData.refPower![4]!;
    expect(bossRefPower(stage)).toBe(ref);
    expect(bossMaxHpAt(ref, stage)).toBe(bossMaxHp(ref));
    expect(bossMaxHpAt(ref * 1.3, stage)).toBeLessThan(bossMaxHpAt(ref, stage));
    expect(bossMaxHpAt(ref, stage + 30)).toBeGreaterThan(bossMaxHpAt(ref, stage));
    // Nội suy theo log giữa hai điểm, kẹp hai đầu.
    const [s0, p0] = bossData.refPower![0]!;
    const [s1, p1] = bossData.refPower![1]!;
    expect(bossRefPower((s0 + s1) / 2)).toBe(Math.round(Math.sqrt(p0 * p1)));
    expect(bossRefPower(1)).toBe(p0);
    expect(bossRefPower(99_999)).toBe(bossData.refPower![bossData.refPower!.length - 1]![1]);
    // stageWeight 0 là bossMaxHp.
    const d = JSON.parse(JSON.stringify(bossData)) as BossData;
    d.stageWeight = 0;
    expect(bossMaxHpAt(ref * 2, stage, d)).toBe(bossMaxHp(ref * 2, d));
  });

  it('refPower khớp lực chiến đội mẫu (đổi đội mẫu thì chạy lại boss:tune)', () => {
    expect(bossData.refPower).toEqual(refPowerTable());
  });

  it('trận boss chạy trọn 60 giây bằng sim với đội khởi điểm, sát thương không vượt máu lúc vào trận', () => {
    const maxHp = 5_000_000;
    const def = bossBattle(bossData.rotation[3]!, 30, maxHp, 1_200_000)!;
    expect(def.hp).toBe(1_200_000);
    expect(def.unit.boss).toBe(true);
    expect(def.unit.maxHp).toBe(maxHp);
    const log = simulateBattle({
      seed: 11, mode: 'boss', maxTime: def.maxTime, modifiers: def.modifiers,
      left: { units: DEFAULT_LINEUP.map(u => ({ ...u, level: 30 })) }, right: { units: [def.unit] }
    }, content);
    expect(log.mode).toBe('boss');
    const dmg = log.score?.bossDamage ?? 0;
    expect(dmg).toBeGreaterThan(0);
    expect(dmg).toBeLessThanOrEqual(def.hp);
    expect(log.duration).toBeLessThanOrEqual(def.maxTime + 0.1);
  });

  it('thưởng lượt tăng theo phần trăm máu bào được, mốc đạt theo sát thương cộng dồn', () => {
    const maxHp = 1_000_000;
    expect(bossPct(250_000, maxHp)).toBe(25);
    expect(bossPct(2 * maxHp, maxHp)).toBe(100);
    const qty = (r: { item: string; qty: number }[]) => r.find(x => x.item === bossData.currency)?.qty ?? 0;
    expect(qty(bossFightReward(400_000, maxHp, 120))).toBeGreaterThan(qty(bossFightReward(100_000, maxHp, 120)));
    const ms = bossData.milestones;
    expect(bossMilestonesReached(0, maxHp)).toEqual([]);
    expect(bossMilestonesReached(bossMilestoneHp(ms[0]!, maxHp), maxHp)).toEqual([0]);
    expect(bossMilestonesReached(maxHp, maxHp)).toEqual(ms.map((_, i) => i));
    expect(ms[ms.length - 1]!.pct).toBe(1);
    expect(bossMilestoneReward(0, 120).length).toBeGreaterThan(0);
    expect(bossMilestoneReward(99, 120)).toEqual([]);
  });

  it('mỗi boss có nền, cửa hàng Vảy Boss bán bằng xu_boss', () => {
    for (const id of bossData.rotation) expect(bossDef(id)!.bg).toMatch(/^bg\//);
    const shop = shopById['vay_boss'];
    expect(shop?.feature).toBe(bossData.feature);
    for (const g of shop!.pool) expect(g.price.item).toBe(bossData.currency);
  });
});

// Số đã dò (pnpm --filter @nxt/data boss, boss:tune). Một hạt giống mỗi ô cho nhanh: sim gần như tất định với đội mẫu.
describe('bosses.json theo đội mẫu ngày N', () => {
  const rows = bossTable(1, bossData, { aheads: [0] });
  const pct = (x: number) => Math.round(x * 100);

  it('đúng đường cong: lượt đầu bào 15 đến 35%, hai vé qua mốc 30%, không gục, đội sống trọn trận', () => {
    const t = TARGETS[0];
    const [s] = summarizeBy(rows, () => 'all');
    expect(pct(s!.first)).toBeGreaterThanOrEqual(pct(t.first![0]));
    expect(pct(s!.first)).toBeLessThanOrEqual(pct(t.first![1]));
    expect(s!.total).toBeGreaterThanOrEqual(t.total![0]);
    expect(s!.total).toBeLessThanOrEqual(t.total![1]);
    expect(s!.kill).toBeLessThanOrEqual(t.kill![1]);
    expect(s!.early).toBeLessThanOrEqual(t.early!);
    // Từng ô (boss, chương) cũng không lệch xa: lượt đầu 12 đến 40%, không ô nào cả đội ngã trước EARLY_WIPE giây ở lượt đầu.
    for (const r of rows) {
      expect(r.stats.first, `${r.boss} chương ${r.chapter}`).toBeGreaterThan(0.12);
      expect(r.stats.first, `${r.boss} chương ${r.chapter}`).toBeLessThan(0.4);
      expect(r.stats.days[0]!.fights[0]!.time, `${r.boss} chương ${r.chapter}`).toBeGreaterThanOrEqual(EARLY_WIPE);
    }
  });

  it('phẳng theo chương: lượt đầu ở mốc ngày 7, 14, 30 lệch nhau không quá 1,5 lần', () => {
    const at = (c: number) => summarizeBy(rows.filter(r => r.chapter === c), () => 'c')[0]!.first;
    const xs = [5, 7, 10].map(at);
    expect(Math.max(...xs) / Math.min(...xs)).toBeLessThan(1.5);
  });

  it('các boss không lệch nhau quá BOSS_SPREAD', () => {
    const by = summarizeBy(rows, r => r.boss);
    const mean = by.reduce((a, x) => a + x.first, 0) / by.length;
    for (const x of by) {
      expect(x.first / mean, x.key).toBeGreaterThan(1 - BOSS_SPREAD);
      expect(x.first / mean, x.key).toBeLessThan(1 + BOSS_SPREAD);
    }
  });

  it('lệch đường cong (máu pha theo ải gốc): yếu hơn một chương vẫn qua mốc 10%, mạnh hơn một chương qua mốc 70%, hai chương gục', () => {
    const lag = bossTable(1, bossData, { aheads: [-1, 1, 2], chapters: [5, 7, 8] });
    for (const x of summarizeBy(lag, r => String(r.ahead))) {
      const t = TARGETS[Number(x.key) as Ahead];
      if (t.total) expect(x.total, `lệch ${x.key}`).toBeGreaterThanOrEqual(t.total[0]);
      if (t.total) expect(x.total, `lệch ${x.key}`).toBeLessThanOrEqual(t.total[1]);
      if (t.kill) expect(x.kill, `lệch ${x.key}`).toBeGreaterThanOrEqual(t.kill[0]);
      if (t.kill) expect(x.kill, `lệch ${x.key}`).toBeLessThanOrEqual(t.kill[1]);
      if (t.early !== undefined) expect(x.early, `lệch ${x.key}`).toBeLessThanOrEqual(t.early);
    }
    // Từng ô của đội yếu hơn một chương vẫn qua mốc 10%.
    for (const r of lag.filter(x => x.ahead === -1)) expect(r.stats.total, `${r.boss} chương ${r.chapter}`).toBeGreaterThanOrEqual(0.1);
  });

  it('cửa hàng Vảy Boss: mua sạch một tuần tốn 1 đến 2 tuần thu nhập; kim cương vừa phải, Linh Thức Tỉnh chỉ ở mốc cao', () => {
    for (const r of incomeTable(1, bossData, rows)) {
      const weeks = shopBuyout(r.stage) / r.perWeek;
      expect(weeks, r.line).toBeGreaterThanOrEqual(1);
      expect(weeks, r.line).toBeLessThanOrEqual(2);
      // Kim cương miễn phí mục tiêu 500 đến 700 một ngày: Săn Boss chỉ là phần nhỏ.
      expect(r.perDay.kc, r.line).toBeLessThanOrEqual(80);
    }
    const ms = bossData.milestones;
    ms.forEach((m, i) => {
      if (m.reward.some(x => x.item === 'linh_thucthinh')) expect(m.pct, `mốc ${i}`).toBeGreaterThanOrEqual(0.7);
    });
    expect(ms[ms.length - 1]!.reward.some(x => x.item === 'linh_thucthinh')).toBe(true);
  });
});
