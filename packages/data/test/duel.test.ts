import { describe, expect, it } from 'vitest';
import {
  content, duelBoardParts, duelBoardScore, duelBotTeam, duelData, duelModifiers, duelOffer, duelPacks, duelPlace, duelPool, duelRelicIds, duelRelics,
  duelText, isFront, itemOrder, shopData, standardData, unlockData, validateDuel, validateStandard, heroOrder
} from '../src';
import type { DuelData, DuelTeam } from '../src';

const items = new Set(itemOrder);
const features = new Set<string>(unlockData.features.map(f => f.id));
const shops = new Set(shopData.shops.map(s => s.id));
const check = (d: DuelData) => validateDuel(items, features, shops, d);
const WEEKS = ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-02-08'];
const hero = (id: string) => content.heroes[id]!;

describe('duel.json', () => {
  it('hợp lệ', () => {
    expect(check(duelData)).toEqual([]);
    expect(validateStandard(standardData, heroOrder)).toEqual([]);
    expect(duelRelicIds).toHaveLength(36);
  });
  it('bắt lỗi dữ liệu', () => {
    expect(check({ ...duelData, runMedals: [1, 2] })).toHaveLength(1);
    expect(check({ ...duelData, relicOff: ['bang_ca_nhan'] })).toHaveLength(2);
    expect(check({ ...duelData, relicScale: { khong_co: 1 } })).toHaveLength(1);
    expect(check({ ...duelData, medal: 'khong_co', milestones: [] })).toHaveLength(1);
    expect(check({ ...duelData, odds: [{ from: 2, R: 1, SR: 0, SSR: 0, UR: 0 }] })).toHaveLength(1);
  });
  it('chữ không có gạch dài, ba chấm, ký hiệu trang trí hay từ kỹ thuật', () => {
    const all: string[] = [];
    const walk = (x: unknown) => { if (typeof x === 'string') all.push(x); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') walk(v); };
    walk(duelText);
    for (const s of all) expect(s, s).not.toMatch(/[–—]|--|…|\.\.\.|\p{Extended_Pictographic}|\bbot\b|server|reset|pity/u);
  });
});

describe('bể tướng tuần', () => {
  it('36 tướng, đủ năm phe, bốn độ hiếm, có đỡ đòn và hồi máu, đổi theo tuần, tất định', () => {
    for (const w of WEEKS) {
      const p = duelPool(w);
      expect(new Set(p).size, w).toBe(36);
      for (const f of Object.keys(content.factions)) {
        expect(p.filter(id => hero(id).faction === f).length, `${w} ${f}`).toBeGreaterThanOrEqual(6);
      }
      for (const r of ['R', 'SR', 'SSR', 'UR']) expect(p.some(id => hero(id).rarity === r), `${w} ${r}`).toBe(true);
      expect(p.filter(id => hero(id).role === 'tank').length, w).toBeGreaterThanOrEqual(duelData.pool.minTank);
      expect(duelPool(w)).toEqual(p);
    }
    expect(duelPool(WEEKS[0]!)).not.toEqual(duelPool(WEEKS[1]!));
  });
  it('tướng không được vào thì không có', () => {
    const ok = heroOrder.filter(id => id !== 'lu_bo' && id !== 'ong_tao');
    for (const w of WEEKS) expect(duelPool(w, ok).some(id => id === 'lu_bo' || id === 'ong_tao')).toBe(false);
  });
});

describe('gói và Quầy Tuyển', () => {
  const pool = duelPool(WEEKS[0]!);
  it('ba gói không trùng tướng, trùng di vật, gói nào cũng có người đứng trước', () => {
    for (let seed = 1; seed < 200; seed++) {
      const packs = duelPacks(seed, pool);
      expect(packs).toHaveLength(3);
      expect(new Set(packs.flatMap(p => p.heroes)).size).toBe(9);
      expect(new Set(packs.map(p => p.relic)).size).toBe(3);
      for (const p of packs) expect(p.heroes.some(isFront), `${seed}`).toBe(true);
    }
  });
  it('bốn món không trùng, không bán tướng đủ bậc, không quá số di vật, giữ món khóa ở ô đầu', () => {
    for (let seed = 1; seed < 200; seed++) {
      const up = { [pool[0]!]: duelData.maxUp, [pool[1]!]: 0 };
      const goods = duelOffer(seed, seed % 11, seed % 3, pool, up, [], { kind: 'hero', id: pool[5]! });
      expect(goods).toHaveLength(4);
      expect(new Set(goods.map(g => g.id)).size).toBe(4);
      expect(goods[0]).toEqual({ kind: 'hero', id: pool[5] });
      expect(goods.some(g => g.id === pool[0])).toBe(false);
      const full = duelOffer(seed, 0, 0, pool, {}, duelRelicIds.slice(0, duelData.relicMax));
      expect(full.every(g => g.kind === 'hero')).toBe(true);
    }
  });
});

describe('đội bot và luật di vật', () => {
  const pool = duelPool(WEEKS[0]!);
  it('đội bot đủ năm người trong bể, ô không trùng, tất định, mạnh dần theo số trận thắng', () => {
    const total = (t: DuelTeam) => t.slots.reduce((a, s) => a + t.up[s.h]! + ['R', 'SR', 'SSR', 'UR'].indexOf(hero(s.h).rarity), 0) + t.relics.length;
    let early = 0, late = 0;
    for (let seed = 1; seed < 80; seed++) {
      const t = duelBotTeam(seed, pool, 0, 0);
      expect(t.slots.length).toBeGreaterThanOrEqual(3);
      expect(new Set(t.slots.map(s => s.c)).size).toBe(t.slots.length);
      expect(t.slots.every(s => pool.includes(s.h))).toBe(true);
      expect(duelBotTeam(seed, pool, 0, 0)).toEqual(t);
      const l = duelBotTeam(seed, pool, 8, 1);
      expect(l.slots).toHaveLength(5);
      early += total(t); late += total(l);
    }
    expect(late).toBeGreaterThan(early * 1.8);
  });
  it('di vật của đối thủ đổi bên', () => {
    const ids = pool.slice(0, 3);
    const team = (relics: string[]): DuelTeam => ({ slots: duelPlace(ids), up: {}, relics });
    const mine = duelModifiers(team(['dieu_hoa_hong', 'loa_keo', 'hop_khong_loi_ra']), team([])).slice(duelData.modifiers.length);
    const foe = duelModifiers(team([]), team(['dieu_hoa_hong', 'loa_keo', 'hop_khong_loi_ra'])).slice(duelData.modifiers.length);
    expect(mine.map(m => ('side' in m ? m.side : null))).toEqual([1, 0, 1]);
    expect(foe.map(m => ('side' in m ? m.side : null))).toEqual([0, 1, 0]);
    expect(duelRelics.relics.some(r => duelData.relicOff.includes(r.id))).toBe(false);
  });
  it('điểm bảng: nhiều lượt trọn đứng trên, bằng nhau thì ít trận thua đứng trên', () => {
    expect(duelBoardScore(2, 5)).toBeGreaterThan(duelBoardScore(1, 0));
    expect(duelBoardScore(2, 1)).toBeGreaterThan(duelBoardScore(2, 2));
    expect(duelBoardParts(duelBoardScore(3, 4))).toEqual({ perfect: 3, losses: 4 });
    expect(duelBoardScore(0, 0)).toBe(0);
  });
});
