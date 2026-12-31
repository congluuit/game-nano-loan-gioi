// Sinh món trang bị (rollEquip), chỉ số món (equipBonuses), trang bị của tướng (heroGear), điểm so sánh (gearScore).
import { describe, expect, it } from 'vitest';
import { Rng } from '@nxt/sim';
import { EQUIP_RARITIES, EQUIP_SLOTS, equipDefId } from '@nxt/data';
import type { EquipRarity, EquipSlot } from '@nxt/data';
import { defaultContent } from '../src';
import type { EquipState, PlayerState } from '../src';
import { equipBonuses, gearScore, heroGear, mainValue, rollEquip } from '../src/equipment/generate';
import { setup } from './helpers';

const content = defaultContent();
const data = content.equipment;
const ctxOf = (seed: number) => ({ rng: new Rng(seed), content });

describe('rollEquip', () => {
  const N = 10000;
  const ctx = ctxOf(12345);
  const items: EquipState[] = [];
  for (let i = 0; i < N; i++) items.push(rollEquip({ tier: 1 + (i % data.tiers.length), source: 'idle' }, ctx));

  it('tỷ lệ phẩm nguồn idle sát trọng số (lệch tuyệt đối không quá 1,5 điểm phần trăm)', () => {
    // Độ lệch chuẩn của tỷ lệ với p = 0,5 và N = 10.000 là 0,5%, nên 1,5% là khoảng 3 sigma cho phẩm phổ biến nhất.
    const w = data.drops.rarityWeights.idle;
    const total = EQUIP_RARITIES.reduce((a, r) => a + w[r], 0);
    const count: Record<string, number> = {};
    for (const eq of items) count[eq.rarity] = (count[eq.rarity] ?? 0) + 1;
    for (const r of EQUIP_RARITIES) {
      const expected = w[r] / total;
      const got = (count[r] ?? 0) / N;
      expect(Math.abs(got - expected), `phẩm ${r}: ${got} so với ${expected}`).toBeLessThanOrEqual(0.015);
    }
    expect(count.legendary ?? 0).toBeGreaterThan(0);
  });

  it('bộ và ô ra đều (mỗi bộ, mỗi ô trong khoảng 20% quanh kỳ vọng)', () => {
    const normal = data.sets.filter(s => !s.event);
    const bySet: Record<string, number> = {};
    const bySlot: Record<string, number> = {};
    for (const eq of items) {
      bySet[eq.set] = (bySet[eq.set] ?? 0) + 1;
      const slot = data.defs[eq.def]!.slot;
      bySlot[slot] = (bySlot[slot] ?? 0) + 1;
    }
    for (const s of normal) expect(Math.abs((bySet[s.id] ?? 0) / (N / normal.length) - 1)).toBeLessThan(0.2);
    for (const slot of EQUIP_SLOTS) expect(Math.abs((bySlot[slot] ?? 0) / (N / 4) - 1)).toBeLessThan(0.2);
  });

  it('mọi món hợp lệ', () => {
    for (const eq of items) {
      const def = data.defs[eq.def];
      expect(def, eq.def).toBeDefined();
      expect(def!.set).toBe(eq.set);
      const slotDef = data.slots.find(s => s.id === def!.slot)!;
      expect(eq.main.stat).toBe(slotDef.main);
      expect(eq.main.value).toBe(mainValue(def!.slot, eq.tier, eq.rarity, data));
      expect(eq.plus).toBe(0);
      expect(eq.owner).toBeNull();
      const rDef = data.rarities.find(r => r.id === eq.rarity)!;
      expect(eq.subs.length).toBe(rDef.subs);
      const stats = eq.subs.map(b => b.stat);
      expect(new Set(stats).size).toBe(stats.length);
      expect(stats).not.toContain(eq.main.stat);
      const g = Math.pow(data.subGrowth, eq.tier - 1);
      for (const b of eq.subs) {
        const [min, max] = data.subs[b.stat];
        expect(b.value).toBeGreaterThanOrEqual(min * g - 1e-4);
        expect(b.value).toBeLessThanOrEqual(max * g + 1e-4);
        expect(Math.round(b.value * 10000) / 10000).toBe(b.value);
      }
    }
  });

  it('không bao giờ ra bộ sự kiện (Nạp Đầu) khi không ghi set', () => {
    const events = new Set(data.sets.filter(s => s.event).map(s => s.id));
    expect(events.has('napdau')).toBe(true);
    for (const eq of items) expect(events.has(eq.set)).toBe(false);
  });

  it('cùng seed cho cùng kết quả', () => {
    const a = ctxOf(777);
    const b = ctxOf(777);
    for (let i = 0; i < 200; i++) {
      const opts = { tier: 1 + (i % 8), source: 'forge' as const };
      expect(rollEquip(opts, a)).toEqual(rollEquip(opts, b));
    }
  });

  it('tôn trọng rarity, set, slot ghi sẵn và nguồn forge không ra Thường', () => {
    const ctx2 = ctxOf(9);
    const eq = rollEquip({ tier: 3, source: 'idle', rarity: 'legendary', set: 'napdau', slot: 'boots' }, ctx2);
    expect(eq.def).toBe(equipDefId('napdau', 'boots'));
    expect(eq.rarity).toBe('legendary');
    expect(eq.subs.length).toBe(4);
    for (let i = 0; i < 2000; i++) expect(rollEquip({ tier: 1, source: 'forge' }, ctx2).rarity).not.toBe('common');
  });

  it('bậc ngoài khoảng thì ném lỗi', () => {
    const ctx2 = ctxOf(1);
    expect(() => rollEquip({ tier: 0, source: 'idle' }, ctx2)).toThrow(/Bậc/);
    expect(() => rollEquip({ tier: data.tiers.length + 1, source: 'idle' }, ctx2)).toThrow(/Bậc/);
    expect(() => rollEquip({ tier: 1.5, source: 'idle' }, ctx2)).toThrow(/Bậc/);
  });
});

describe('equipBonuses', () => {
  it('chính đã cường hóa rồi các dòng phụ', () => {
    const eq = rollEquip({ tier: 2, source: 'idle', rarity: 'rare', slot: 'weapon' }, ctxOf(5));
    const plus5 = { ...eq, plus: 5 };
    const out = equipBonuses(plus5, data);
    expect(out[0]!.stat).toBe('atk');
    expect(out[0]!.value).toBeCloseTo(eq.main.value * (1 + data.enhance.rate * 5), 4);
    expect(out.slice(1)).toEqual(eq.subs);
  });
});

/** Trạng thái có một tướng mặc các món đã cho (đặt id e1, e2... theo thứ tự ô). */
function wear(pieces: { set: string; slot: EquipSlot; owner?: string }[]) {
  const { state } = setup();
  const heroId = Object.keys(state.heroes)[0]!;
  const equipment: Record<string, EquipState> = {};
  const equip: (string | null)[] = [null, null, null, null, null];
  pieces.forEach((p, i) => {
    const id = `e${i + 1}`;
    const slot = EQUIP_SLOTS.indexOf(p.slot);
    equipment[id] = {
      def: equipDefId(p.set, p.slot), tier: 1, rarity: 'common', set: p.set,
      main: { stat: data.slots[slot]!.main, value: mainValue(p.slot, 1, 'common', data) },
      subs: [], plus: 0, owner: p.owner ?? heroId
    };
    equip[slot] = id;
  });
  const s: PlayerState = { ...state, equipment, heroes: { ...state.heroes, [heroId]: { ...state.heroes[heroId]!, equip } } };
  return { state: s, heroId };
}

describe('heroGear', () => {
  it('4 món Văn Phòng: passive battleStart rage 30 và bonus rageGain 0,1', () => {
    const { state, heroId } = wear(EQUIP_SLOTS.map(slot => ({ set: 'vanphong', slot })));
    const g = heroGear(state, heroId, content);
    expect(g.sets).toEqual([{ id: 'vanphong', count: 4 }]);
    expect(g.passives).toEqual([{ kind: 'battleStart', effects: [{ kind: 'rage', target: 'self', value: 30 }] }]);
    expect(g.bonus).toContainEqual({ stat: 'rageGain', value: 0.1 });
    // 4 chỉ số chính rồi phần 2 món.
    expect(g.bonus.slice(0, 4).map(b => b.stat)).toEqual(['atk', 'hp', 'def', 'spd']);
  });

  it('2 món chỉ có phần 2 món', () => {
    const { state, heroId } = wear([{ set: 'vanphong', slot: 'weapon' }, { set: 'vanphong', slot: 'boots' }, { set: 'phongbat', slot: 'armor' }]);
    const g = heroGear(state, heroId, content);
    expect(g.passives).toEqual([]);
    expect(g.bonus.filter(b => b.stat === 'rageGain')).toEqual([{ stat: 'rageGain', value: 0.1 }]);
    expect(g.bonus.some(b => b.stat === 'crit')).toBe(false);
    expect(g.sets).toEqual([{ id: 'vanphong', count: 2 }, { id: 'phongbat', count: 1 }]);
  });

  it('món có owner lệch hoặc id không có thì bị bỏ', () => {
    const { state, heroId } = wear([
      { set: 'vanphong', slot: 'weapon' },
      { set: 'vanphong', slot: 'armor', owner: 'khac' },
      { set: 'vanphong', slot: 'helmet' }
    ]);
    const hero = state.heroes[heroId]!;
    const s2: PlayerState = { ...state, heroes: { ...state.heroes, [heroId]: { ...hero, equip: [...hero.equip.slice(0, 3), 'e99', null] } } };
    const g = heroGear(s2, heroId, content);
    expect(g.sets).toEqual([{ id: 'vanphong', count: 2 }]);
    expect(g.bonus.map(b => b.stat)).toEqual(['atk', 'def', 'rageGain']);
  });

  it('tướng không có món trả rỗng', () => {
    const { state } = setup();
    const heroId = Object.keys(state.heroes)[0]!;
    expect(heroGear(state, heroId, content)).toEqual({ bonus: [], passives: [], sets: [] });
    expect(heroGear(state, 'khong_co', content)).toEqual({ bonus: [], passives: [], sets: [] });
  });
});

describe('gearScore', () => {
  it('dương và đơn điệu theo bậc, phẩm, plus (cùng ô, cùng dòng phụ)', () => {
    const subs = [{ stat: 'crit' as const, value: 0.01 }];
    const make = (slot: EquipSlot, tier: number, rarity: EquipRarity, plus: number): EquipState => ({
      def: equipDefId('vanphong', slot), tier, rarity, set: 'vanphong',
      main: { stat: data.slots.find(s => s.id === slot)!.main, value: mainValue(slot, tier, rarity, data) },
      subs, plus, owner: null
    });
    for (const slot of EQUIP_SLOTS) {
      let prevTier = -Infinity;
      for (let t = 1; t <= data.tiers.length; t++) {
        let prevRarity = -Infinity;
        for (const r of EQUIP_RARITIES) {
          let prevPlus = -Infinity;
          for (let p = 0; p <= data.enhance.maxPlus; p++) {
            const sc = gearScore(make(slot, t, r, p), data);
            expect(sc).toBeGreaterThan(0);
            expect(sc).toBeGreaterThanOrEqual(prevPlus);
            prevPlus = sc;
          }
          const s0 = gearScore(make(slot, t, r, 0), data);
          expect(s0).toBeGreaterThanOrEqual(prevRarity);
          prevRarity = s0;
        }
        const st = gearScore(make(slot, t, 'common', 0), data);
        expect(st).toBeGreaterThanOrEqual(prevTier);
        prevTier = st;
      }
    }
  });

  it('dòng phụ cộng điểm, kể cả rageGain', () => {
    const eq = rollEquip({ tier: 1, source: 'idle', rarity: 'common', slot: 'weapon' }, ctxOf(3));
    const base = gearScore(eq, data);
    expect(gearScore({ ...eq, subs: [{ stat: 'rageGain', value: 0.02 }] }, data)).toBeGreaterThan(base);
    expect(gearScore({ ...eq, subs: [{ stat: 'dodge', value: 0.01 }] }, data)).toBeGreaterThan(base);
  });
});
