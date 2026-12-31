// Đi Công Tác: dữ liệu hợp lệ, bảng đơn tất định, thưởng theo ải và yêu cầu; dò thưởng một ngày theo scripts/expedition-lib.
import { describe, expect, it } from 'vitest';
import { expeditionBoard, expeditionData, expeditionMatches, expeditionMission, expeditionReward, factions, itemOrder, MAX_STAGE, unlockData, validateExpeditions } from '../src';
import { expeditionDay, idleDayMaterials, sampleStages, TARGET_IDLE_HOURS } from '../scripts/expedition-lib';

const ROLES = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];

describe('expeditions.json', () => {
  it('validateExpeditions sạch', () => {
    expect(validateExpeditions(expeditionData, itemOrder, Object.keys(factions), ROLES)).toEqual([]);
  });

  it('bảng đơn tất định, đủ số đơn, mẫu không trùng', () => {
    const a = expeditionBoard(42), b = expeditionBoard(42);
    expect(a).toEqual(b);
    expect(a).toHaveLength(expeditionData.board);
    expect(new Set(a.map(o => o.mission)).size).toBe(a.length);
    for (const o of a) expect(expeditionData.durations.some(d => d.hours === o.hours)).toBe(true);
  });

  it('thưởng tăng theo ải, đủ yêu cầu nhân metMult', () => {
    const m = expeditionMission('datviet')!;
    const gold = (r: { item: string; qty: number }[]) => r.find(x => x.item === 'vang')?.qty ?? 0;
    expect(gold(expeditionReward(m, 4, 150, false))).toBeGreaterThan(gold(expeditionReward(m, 4, 10, false)));
    expect(gold(expeditionReward(m, 4, 150, true))).toBeGreaterThan(gold(expeditionReward(m, 4, 150, false)));
    expect(expeditionMatches(m.need, ['thanh_giong', 'lu_bo'])).toBe(1);
  });
});

describe('expeditions.json: dò thưởng (core-expedition)', () => {
  const d = expeditionData;
  const open = unlockData.features.find(f => f.id === d.feature)!.stage;
  const stages = sampleStages(open, MAX_STAGE);

  it('một ngày chơi đều (3 ô x 8 giờ) cho vàng, kinh nghiệm trong khoảng mục tiêu giờ treo máy ở mọi chương', () => {
    for (const s of stages) {
      for (const met of [false, true]) {
        const day = expeditionDay(s, met);
        const [lo, hi] = met ? TARGET_IDLE_HOURS.met : TARGET_IDLE_HOURS.miss;
        for (const h of [day.goldHours, day.expHours]) {
          expect(h, `ải ${s} met ${met}`).toBeGreaterThanOrEqual(lo);
          expect(h, `ải ${s} met ${met}`).toBeLessThanOrEqual(hi);
        }
      }
    }
  });

  it('đủ yêu cầu lời rõ: khoảng 1,5 lần vàng và vật liệu', () => {
    expect(d.metMult).toBeGreaterThanOrEqual(1.4);
    expect(d.metMult).toBeLessThanOrEqual(1.6);
    const miss = expeditionDay(open, false), met = expeditionDay(open, true);
    for (const id of Object.keys(miss.items)) expect((met.items[id] ?? 0) / miss.items[id]!, id).toBeGreaterThanOrEqual(1.3);
  });

  it('vật liệu: Đá Đột Phá một ngày dưới nửa lượng treo máy 24 giờ, có vật liệu ngoài vàng và kinh nghiệm', () => {
    for (const s of stages) {
      const day = expeditionDay(s, true);
      const idle = idleDayMaterials(s);
      expect(day.items['da_dotpha'] ?? 0).toBeGreaterThan(0);
      if (idle['da_dotpha']! > 0) expect(day.items['da_dotpha']!).toBeLessThan(idle['da_dotpha']! / 2);
      expect(Object.keys(day.items).filter(id => id !== 'vang' && id !== 'kinhnghiem').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('mọi đơn ra vật phẩm của mẫu ngay cả đơn ngắn nhất không đủ yêu cầu; đơn dài hơn không ít hơn', () => {
    const hours = d.durations.map(x => x.hours).sort((a, b) => a - b);
    for (const m of d.missions) {
      for (const met of [false, true]) {
        let prev: Record<string, number> = {};
        for (const h of hours) {
          const r = Object.fromEntries(expeditionReward(m, h, open, met).map(x => [x.item, x.qty]));
          for (const it of m.perHour.items) expect(r[it.item] ?? 0, `${m.id} ${h} giờ ${it.item}`).toBeGreaterThanOrEqual(1);
          for (const [id, q] of Object.entries(prev)) expect(r[id] ?? 0, `${m.id} ${h} giờ ${id}`).toBeGreaterThanOrEqual(q);
          prev = r;
        }
      }
    }
  });

  it('mẫu nhiều tướng trả mỗi giờ không ít hơn mẫu ít tướng; đổi đơn trả kim cương tăng dần', () => {
    const by = (n: number) => d.missions.filter(m => m.heroes === n).map(m => m.perHour.idleMinutes);
    for (let n = 2; n <= d.heroesMax; n++) {
      if (by(n).length && by(n - 1).length) expect(Math.min(...by(n))).toBeGreaterThanOrEqual(Math.max(...by(n - 1)));
    }
    expect(d.refresh.gem.length).toBeGreaterThan(0);
    for (let i = 1; i < d.refresh.gem.length; i++) expect(d.refresh.gem[i]!).toBeGreaterThan(d.refresh.gem[i - 1]!);
  });
});
