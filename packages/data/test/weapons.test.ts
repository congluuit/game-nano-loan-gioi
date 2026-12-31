// Binh Khí Bản Mệnh: dữ liệu hợp lệ, khuôn theo vai cho mọi SSR, UR, mốc đúng cấp, giá tăng dần,
// loại vũ khí, chữ khớp số, nguồn vật liệu ở Tiệm Mê Cung và Tiệm Bang Chiến đủ mở món đầu khoảng tuần 4. Cân bằng bằng sim ở
// weapons-balance.test.ts.
import { describe, expect, it } from 'vitest';
import { validatePassive } from '@nxt/sim';
import type { PassiveEffect } from '@nxt/sim';
import {
  artifactData, artifactName, content, heroes, itemOrder, shopById, validateWeapons, WEAPON_TYPES, weaponCostRange, weaponData, weaponEffect, weaponEligible,
  weaponFlavor, weaponLevelCost, weaponMilestoneDesc, weaponName, weaponTemplateOf, weaponTextOf, weaponTypeName, weaponTypeOf
} from '../src';
import type { WeaponData } from '../src';

const ROLES = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];
const heroRefs = Object.values(heroes).map(h => ({ id: h.id, rarity: h.rarity, role: h.role, monster: h.monster }));
const owners = Object.values(heroes).filter(h => !h.monster && weaponEligible(h.rarity));
const d = weaponData;
const [M10, M20, M30] = d.milestones as [number, number, number];
const matOf = (r: { item: string; qty: number }[]) => r.filter(x => x.item === d.material).reduce((a, x) => a + x.qty, 0);
const goldOf = (r: { item: string; qty: number }[]) => r.filter(x => x.item === 'vang').reduce((a, x) => a + x.qty, 0);

describe('weapons.json', () => {
  it('validateWeapons sạch', () => {
    expect(validateWeapons(d, itemOrder, heroRefs, ROLES)).toEqual([]);
  });

  it('validateWeapons bắt lỗi: vật liệu lạ, mốc ngược, thiếu khuôn vai, đè tướng không có Binh Khí, loại lạ, thiếu loại', () => {
    const bad = (patch: Partial<WeaponData>) => validateWeapons({ ...d, ...patch }, itemOrder, heroRefs, ROLES);
    expect(bad({ material: 'khong_co' }).some(e => e.includes('khong_co'))).toBe(true);
    expect(bad({ milestones: [20, 10, 30] }).some(e => e.includes('mốc'))).toBe(true);
    const { tank: _t, ...noTank } = d.roles;
    expect(bad({ roles: noTank as WeaponData['roles'] }).some(e => e.includes('vai tank'))).toBe(true);
    expect(bad({ overrides: { ...d.overrides, truong_phi: { passives30: [] } } }).some(e => e.includes('truong_phi'))).toBe(true);
    expect(bad({ types: { ...d.types, lu_bo: 'tau_ngam' } }).some(e => e.includes('tau_ngam'))).toBe(true);
    const { lu_bo: _l, ...noLuBo } = d.types;
    expect(bad({ types: noLuBo }).some(e => e.includes('lu_bo'))).toBe(true);
    expect(bad({ roles: { ...d.roles, mage: { ...d.roles.mage, perLevel: [{ stat: 'atk', value: -0.01 }] } } }).some(e => e.includes('dương'))).toBe(true);
  });

  it('mở ở 5 sao cho SSR và UR, R và SR không có', () => {
    expect(d.unlockStar).toBe(5);
    expect(weaponEligible('SSR')).toBe(true);
    expect(weaponEligible('UR')).toBe(true);
    expect(weaponEligible('SR')).toBe(false);
    expect(weaponEligible('R')).toBe(false);
    expect(owners.length).toBeGreaterThanOrEqual(36);
  });

  it('nội tại mọi khuôn và mọi phần đè qua được validatePassive của sim, chỉ loại áp được từ UnitInput', () => {
    // Nội tại chỉ số tĩnh: sim đọc cả trong UnitInput.passives (formation.passiveBonuses), Binh Khí vẫn để chỉ số ở bonus.
    const STATIC = new Set(['selfStat', 'allyStat', 'statPerOtherFaction', 'rowBonus', 'withAlly', 'factionAllyStat']);
    const all: [string, PassiveEffect][] = [
      ...ROLES.flatMap(r => [...d.roles[r as 'tank'].passives20, ...d.roles[r as 'tank'].passives30].map(p => [`vai ${r}`, p] as [string, PassiveEffect])),
      ...Object.entries(d.overrides).flatMap(([id, o]) => [...(o.passives20 ?? []), ...(o.passives30 ?? [])].map(p => [`đè ${id}`, p] as [string, PassiveEffect]))
    ];
    for (const [where, p] of all) {
      expect(validatePassive(where, p, content), where).toEqual([]);
      expect(STATIC.has(p.kind), `${where}: ${p.kind}`).toBe(false);
    }
    // skillMod chỉ sửa chiêu tướng mang có thật.
    for (const h of owners) {
      const t = weaponTemplateOf(h.id, h.role);
      for (const p of [...t.passives20, ...t.passives30]) if (p.kind === 'skillMod') expect(p.skill === 'basic' || !!h[p.skill], `${h.id}: ${p.skill}`).toBe(true);
    }
  });

  it('mỗi phe có tướng được đè khuôn cho có chất riêng', () => {
    const factions = new Set(Object.keys(d.overrides).map(id => heroes[id]!.faction));
    for (const f of Object.keys(content.factions)) expect(factions.has(f), f).toBe(true);
  });
});

describe('khuôn hiệu ứng theo cấp', () => {
  it('mọi SSR, UR có hiệu ứng: cấp 0 rỗng, +1 có chỉ số, +30 có nội tại', () => {
    for (const h of owners) {
      expect(weaponEffect(h.id, h.role, 0), h.id).toEqual({ bonus: [], passives: [] });
      expect(weaponEffect(h.id, h.role, 1).bonus.length, h.id).toBeGreaterThan(0);
      expect(weaponEffect(h.id, h.role, 1).passives, h.id).toEqual([]);
      expect(weaponEffect(h.id, h.role, d.maxLevel).passives.length, h.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('mốc đúng cấp: chỉ số mốc từ +10, nội tại +20 từ +20, nội tại +30 cộng dồn từ +30', () => {
    for (const h of owners) {
      const t = weaponTemplateOf(h.id, h.role);
      const statOf = (lv: number, s: string) => weaponEffect(h.id, h.role, lv).bonus.find(b => b.stat === s)?.value ?? 0;
      for (const m of t.milestone) {
        const per = t.perLevel.find(b => b.stat === m.stat)?.value ?? 0;
        // Từ 9 lên 10 nhảy thêm đúng phần mốc; từ 10 lên 11 chỉ thêm một cấp.
        expect(statOf(M10, m.stat) - statOf(M10 - 1, m.stat), `${h.id} ${m.stat}`).toBeCloseTo(per + m.value, 6);
        expect(statOf(M10 + 1, m.stat) - statOf(M10, m.stat), `${h.id} ${m.stat}`).toBeCloseTo(per, 6);
      }
      expect(weaponEffect(h.id, h.role, M20 - 1).passives, h.id).toEqual([]);
      expect(weaponEffect(h.id, h.role, M20).passives, h.id).toEqual(t.passives20);
      expect(weaponEffect(h.id, h.role, M30 - 1).passives, h.id).toEqual(t.passives20);
      expect(weaponEffect(h.id, h.role, M30).passives, h.id).toEqual([...t.passives20, ...t.passives30]);
    }
  });

  it('chỉ số tăng đều theo cấp, cấp vượt trần tính như trần', () => {
    for (const r of ROLES) {
      const sum = (lv: number) => weaponEffect('', r, lv).bonus.reduce((a, b) => a + b.value, 0);
      for (let lv = 1; lv <= d.maxLevel; lv++) expect(sum(lv), `${r} +${lv}`).toBeGreaterThan(sum(lv - 1));
      expect(weaponEffect('', r, d.maxLevel + 5)).toEqual(weaponEffect('', r, d.maxLevel));
    }
  });

  it('khuôn theo vai đúng chỉ số chính của vai', () => {
    const stats = (r: string) => d.roles[r as 'tank'].perLevel.map(b => b.stat).sort();
    expect(stats('tank')).toEqual(['def', 'hp']);
    expect(stats('warrior')).toEqual(['atk', 'hp']);
    expect(stats('assassin')).toEqual(['atk', 'crit']);
    expect(stats('mage')).toEqual(['atk']);
    expect(stats('support')).toEqual(['hp', 'rageGain']);
    expect(stats('healer')).toEqual(['hp', 'rageGain']);
    expect(stats('control')).toEqual(['rageGain', 'spd']);
  });

  it('+30 không quá 25% một chỉ số phần trăm, 8% chí mạng, 0,2 hồi nộ', () => {
    for (const r of ROLES) {
      for (const b of weaponEffect('', r, d.maxLevel).bonus) {
        const cap = b.stat === 'crit' || b.stat === 'dodge' ? 0.08 : b.stat === 'rageGain' ? 0.2 : 0.25;
        expect(b.value, `${r} ${b.stat}`).toBeLessThanOrEqual(cap);
      }
    }
  });
});

describe('giá', () => {
  it('giá mỗi cấp tăng dần, đủ tới +30, cộng dồn khớp weaponCostRange', () => {
    let lastMat = 0, lastGold = 0, mat = 0, gold = 0;
    for (let lv = 1; lv <= d.maxLevel; lv++) {
      const c = weaponLevelCost(lv);
      expect(matOf(c), `+${lv}`).toBeGreaterThan(lastMat);
      expect(goldOf(c), `+${lv}`).toBeGreaterThan(lastGold);
      lastMat = matOf(c); lastGold = goldOf(c);
      mat += lastMat; gold += lastGold;
    }
    const all = weaponCostRange(0, d.maxLevel);
    expect(matOf(all)).toBe(mat);
    expect(goldOf(all)).toBe(gold);
    expect(matOf(weaponCostRange(10, 20)) + matOf(weaponCostRange(0, 10)) + matOf(weaponCostRange(20, 30))).toBe(mat);
    expect(weaponCostRange(5, 5)).toEqual([]);
  });

  // Nguồn: Tiệm Mê Cung và Tiệm Bang Chiến, giới hạn tuần ($comment của weapons.json). Người không nạp mua hết phần Tinh Hồn mỗi
  // tuần từ tuần đầu mở Mê Cung; Bang chiến (ải 80, cần vào bang) chậm hơn một tuần.
  const weekly = (shop: string) => shopById[shop]!.pool.filter(g => g.item === d.material).reduce((a, g) => a + g.qty * g.limit, 0);
  const maze = weekly('me_cung'), war = weekly('bang_chien');
  const have = (w: number) => maze * w + war * Math.max(0, w - 1);
  const weekOf = (need: number) => { let w = 1; while (have(w) < need) w++; return w; };
  const unlock = matOf(d.unlockCost);

  it('Tinh Hồn Binh Khí bán ở Tiệm Mê Cung và Tiệm Bang Chiến, có giới hạn tuần, Mê Cung là nguồn chính', () => {
    expect(maze).toBeGreaterThan(0);
    expect(war).toBeGreaterThan(0);
    expect(maze).toBeGreaterThan(war);
    for (const s of ['me_cung', 'bang_chien']) expect(shopById[s]!.refresh.kind).toBe('weekly');
  });

  it('người không nạp chơi đều Mê Cung và Bang chiến mở món đầu ở tuần 4', () => {
    expect(weekOf(unlock)).toBe(4);
  });

  it('một món lên +30 mất vài tháng (13 tới 26 tuần sau khi mở), mốc +10 trong khoảng một tháng sau khi mở', () => {
    const to = (lv: number) => weekOf(unlock + matOf(weaponCostRange(0, lv))) - weekOf(unlock);
    expect(to(M10)).toBeGreaterThanOrEqual(2);
    expect(to(M10)).toBeLessThanOrEqual(5);
    expect(to(d.maxLevel)).toBeGreaterThanOrEqual(13);
    expect(to(d.maxLevel)).toBeLessThanOrEqual(26);
  });
});

describe('loại vũ khí và chữ', () => {
  const NO_STYLE = /[–—]|--|\.\.\.|…/;

  it('mọi tướng gacha có loại vũ khí trong WEAPON_TYPES, SSR và UR chỉ dùng loại core, loại core nào cũng có tướng dùng', () => {
    const ids = new Set(WEAPON_TYPES.map(t => t.id));
    const core = new Set(WEAPON_TYPES.filter(t => t.core).map(t => t.id));
    for (const h of Object.values(heroes)) {
      if (h.monster) continue;
      expect(ids.has(weaponTypeOf(h.id)), h.id).toBe(true);
      if (weaponEligible(h.rarity)) expect(core.has(weaponTypeOf(h.id)), h.id).toBe(true);
    }
    const used = new Set(owners.map(h => weaponTypeOf(h.id)));
    for (const t of core) expect(used.has(t), t).toBe(true);
    expect(weaponTypeOf('lu_bo')).toBe('kich');
    expect(weaponTypeOf('gia_cat_luong')).toBe('quat');
    expect(weaponTypeOf('khong_co')).toBe('kiem');
  });

  it('mỗi SSR, UR có tên món riêng (không trùng nhau, không trùng tên Bảo Vật), câu hài, đúng giọng chữ', () => {
    const names = new Set<string>();
    const artifactNames = new Set(artifactData.artifacts.map(a => artifactName(a.id)));
    for (const h of owners) {
      const n = weaponName(h.id);
      expect(n, h.id).not.toBe(weaponTextOf().ui.title);
      expect(names.has(n), `${h.id}: trùng tên ${n}`).toBe(false);
      expect(artifactNames.has(n), h.id).toBe(false);
      names.add(n);
      const f = weaponFlavor(h.id);
      expect(f.length, h.id).toBeGreaterThan(20);
      expect(NO_STYLE.test(n + f), h.id).toBe(false);
      expect(f.endsWith('.'), h.id).toBe(true);
    }
    for (const t of WEAPON_TYPES) expect(weaponTypeName(t.id), t.id).not.toBe(t.id);
    for (const s of Object.values(weaponTextOf().ui)) expect(NO_STYLE.test(s), s).toBe(false);
  });

  /** Mọi số trong dữ liệu (kể cả đuôi số của luật mục tiêu như random2), cùng các dạng chữ hay viết: phần trăm, phần tăng của hệ số. */
  function numbersOf(x: unknown, out: Set<number> = new Set()): Set<number> {
    const add = (n: number) => out.add(Math.round(n * 10) / 10);
    if (typeof x === 'number') { add(x); add(x * 100); add((x - 1) * 100); }
    else if (typeof x === 'string') { const m = /(\d+)$/.exec(x); if (m) add(Number(m[1])); }
    else if (Array.isArray(x)) for (const v of x) numbersOf(v, out);
    else if (x && typeof x === 'object') for (const v of Object.values(x)) numbersOf(v, out);
    return out;
  }
  const numbersInDesc = (desc: string) => [...desc.matchAll(/\d+(?:,\d+)?/g)].map(m => Number(m[0].replace(',', '.')));

  it('mô tả mốc khớp số với khuôn của tướng (chữ đè khi có đè), có dấu chấm cuối, đúng giọng chữ', () => {
    for (const h of owners) {
      const t = weaponTemplateOf(h.id, h.role);
      const parts: Record<number, unknown> = { [M10]: t.milestone, [M20]: t.passives20, [M30]: t.passives30 };
      for (const at of d.milestones) {
        const desc = weaponMilestoneDesc(h.id, h.role, at);
        expect(desc, `${h.id} +${at}`).not.toBe('');
        expect(desc.endsWith('.'), `${h.id} +${at}`).toBe(true);
        expect(NO_STYLE.test(desc), `${h.id} +${at}`).toBe(false);
        const nums = numbersOf(parts[at]);
        for (const n of numbersInDesc(desc)) expect(nums.has(n), `${h.id} +${at}: số ${n} trong "${desc}"`).toBe(true);
      }
    }
    expect(weaponMilestoneDesc('lu_bo', 'warrior', 15)).toBe('');
  });
});
