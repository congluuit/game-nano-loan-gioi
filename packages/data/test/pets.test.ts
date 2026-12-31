// Linh Thú: dữ liệu hợp lệ, hợp đồng id và phe, chiêu dùng hiệu ứng sim có sẵn, giá tăng dần, mảnh đủ
// maxStar - 1 bậc, chữ khớp số và đúng quy tắc viết, nguồn đề xuất cho người không nạp đủ 5 sao khoảng tuần 6, Ổ đủ Linh Thực
// cho cấp theo tướng. Cân bằng trong trận ở pets-balance.test.ts.
import { describe, expect, it } from 'vitest';
import { petAura, petSkillAt, validateEffects } from '@nxt/sim';
import {
  content, factions, itemOrder, petData, petDefs, petHatchTable, petLevelCap, petLevelCost, petLevelCostRange, petNestFood, petPower,
  petShardItem, petShardsToStar, petStarCost, validatePetData
} from '../src';
import type { PetData } from '../src';
import { f2pDayMaxStar, f2pPetStar, foodToLevel, nestFoodByDay, PET_SAMPLES, PET_TEAMS, PET_UNLOCK_DAY, powerShare } from '../scripts/pet-lib';

const d = petData;
const factionIds = Object.keys(factions);
const CONTRACT: Record<string, string> = { ho_bao: 'tamquoc', than_dieu: 'giangho', coc_vang: 'luongson', hao_thien_khuyen: 'thanma', kim_quy: 'datviet' };

describe('pets.json', () => {
  it('validatePetData sạch', () => {
    expect(validatePetData(d, itemOrder, factionIds)).toEqual([]);
  });

  it('validatePetData bắt lỗi: mảnh thiếu bậc, giá cấp âm, phe lạ, trùng phe, first lớn hơn cooldown, vật phẩm lạ', () => {
    const bad = (patch: Partial<PetData>) => validatePetData({ ...d, ...patch }, itemOrder, factionIds);
    expect(bad({ starShards: [10, 20, 30] }).some(e => e.includes('starShards'))).toBe(true);
    expect(bad({ starShards: [10, 30, 20, 50] }).some(e => e.includes('starShards'))).toBe(true);
    expect(bad({ levelCost: { ...d.levelCost, base: -1 } }).some(e => e.includes('levelCost'))).toBe(true);
    expect(bad({ hatch: { ...d.hatch, egg: 'khong_co' } }).some(e => e.includes('khong_co'))).toBe(true);
    const hb = d.pets.ho_bao!;
    expect(bad({ pets: { ...d.pets, ho_bao: { ...hb, faction: 'sao_hoa' } } }).some(e => e.includes('sao_hoa'))).toBe(true);
    expect(bad({ pets: { ...d.pets, ho_bao: { ...hb, faction: 'giangho' } } }).some(e => e.includes('giangho'))).toBe(true);
    expect(bad({ pets: { ...d.pets, ho_bao: { ...hb, skill: { ...hb.skill, first: 99 } } } }).some(e => e.includes('first'))).toBe(true);
    expect(bad({ order: ['ho_bao'] }).some(e => e.includes('order'))).toBe(true);
  });

  it('hợp đồng: 5 id cố định, mỗi phe một con, có mảnh riêng, Trứng và Linh Thực là vật phẩm', () => {
    expect([...d.order].sort()).toEqual(Object.keys(CONTRACT).sort());
    for (const [id, f] of Object.entries(CONTRACT)) {
      expect(d.pets[id]!.faction).toBe(f);
      expect(itemOrder).toContain(petShardItem(id));
    }
    expect(new Set(Object.values(CONTRACT)).size).toBe(factionIds.length);
    expect(itemOrder).toContain('linh_thuc');
    expect(itemOrder).toContain('trung_linhthu');
    expect(d.feature).toBe('pet');
    expect(content.pets).toBe(petDefs);
  });

  it('chiêu ở mọi sao qua được validateEffects của sim, chỉ dùng hiệu ứng sim có sẵn', () => {
    for (const id of d.order) {
      for (let star = 1; star <= d.maxStar; star++) {
        const sk = petSkillAt(d.pets[id]!, star);
        expect(validateEffects(`${id} sao ${star}`, sk.effects, content), `${id} sao ${star}`).toEqual([]);
      }
    }
  });

  it('mỗi con một vai rõ: mục tiêu hiệu ứng đầu khác nhau, chỉ Kim Quy không gây sát thương', () => {
    const first = d.order.map(id => d.pets[id]!.skill.effects[0]!);
    expect(new Set(first.map(e => ('target' in e ? e.target : ''))).size).toBe(d.order.length);
    for (const id of d.order) {
      const dmg = d.pets[id]!.skill.effects.some(e => e.kind === 'damage');
      expect(dmg, id).toBe(id !== 'kim_quy');
    }
  });

  it('sao 3 và 5 nâng chiêu, sao 2 và 4 có hào quang; nâng cấp làm chiêu mạnh lên', () => {
    for (const id of d.order) {
      const p = d.pets[id]!;
      expect(p.upgrades!.map(u => u.star), id).toEqual([3, 5]);
      expect(p.aura!.map(a => a.star), id).toEqual([2, 4]);
      expect(petAura(p, 1), id).toEqual([]);
      expect(petAura(p, 5).length, id).toBe(2);
      // Hệ số chính (damage, heal, shield) không giảm theo sao, số hiệu ứng không giảm.
      const main = (star: number) => petSkillAt(p, star).effects.reduce((a, e) => a + ('mult' in e && typeof e.mult === 'number' ? e.mult : 0), 0);
      expect(main(3), id).toBeGreaterThan(main(2));
      expect(main(5), id).toBeGreaterThanOrEqual(main(3));
      expect(JSON.stringify(petSkillAt(p, 5).effects), id).not.toBe(JSON.stringify(petSkillAt(p, 4).effects));
    }
  });

  it('giá cấp tăng dần, trần cấp theo sao, mảnh lên sao đủ maxStar - 1 bậc', () => {
    let lastFood = 0, lastGold = 0;
    for (let lv = 2; lv <= d.levelCapByStar[d.maxStar - 1]!; lv++) {
      const c = petLevelCost(lv);
      const food = c.find(r => r.item === 'linh_thuc')!.qty, gold = c.find(r => r.item === 'vang')!.qty;
      expect(food).toBeGreaterThan(lastFood);
      expect(gold).toBeGreaterThan(lastGold);
      lastFood = food; lastGold = gold;
    }
    expect(petLevelCostRange(1, 40)[0]!.qty).toBe(foodToLevel(40));
    expect(petLevelCap(1)).toBe(d.levelCapByStar[0]);
    expect(petLevelCap(d.maxStar)).toBe(d.levelCapByStar[d.maxStar - 1]);
    expect(d.starShards.length).toBe(d.maxStar - 1);
    expect(petStarCost(d.maxStar)).toBe(0);
    expect(petShardsToStar(d.maxStar)).toBe(d.starShards.reduce((a, b) => a + b, 0));
    expect(petHatchTable().map(r => r.petId)).toEqual(d.order);
    expect(petNestFood(60 * 24)).toBe(d.nest.perHour * d.nest.capHours);
  });

  it('lực chiến tăng theo cấp và sao', () => {
    for (const id of d.order) {
      expect(petPower(id, 2, 1)).toBeGreaterThan(petPower(id, 1, 1));
      expect(petPower(id, 40, 2)).toBeGreaterThan(petPower(id, 40, 1));
    }
    expect(petPower('khong_co', 10, 1)).toBe(0);
  });
});

describe('chữ Linh Thú', () => {
  const texts = (id: string): string[] => {
    const p = d.pets[id]!;
    return [p.name, p.title, p.quote, p.skill.name, p.skill.sub ?? '', ...(p.upgrades ?? []).map(u => u.desc), ...(p.aura ?? []).map(a => a.desc)];
  };

  it('không gạch dài, không ba chấm, không emoji hay ký hiệu trang trí, câu ngắn', () => {
    for (const id of d.order) {
      for (const t of texts(id)) {
        expect(t, id).not.toMatch(/--|—|–|\.\.\.|…/);
        expect(t, id).not.toMatch(/[←-⇿☀-➿⬀-⯿]|\p{Extended_Pictographic}/u);
        expect(t.length, `${id}: ${t}`).toBeLessThanOrEqual(80);
      }
    }
  });

  it('mô tả hào quang khớp số: +N% bằng tổng bonus', () => {
    for (const id of d.order) {
      for (const a of d.pets[id]!.aura ?? []) {
        const nums = [...a.desc.matchAll(/\+(\d+)%/g)].map(m => Number(m[1]));
        expect(nums, `${id} sao ${a.star}`).toEqual(a.bonus.map(b => Math.round(b.value * 100)));
      }
    }
  });

  it('mô tả nâng cấp khớp số: +N% bằng mult, nộ, số hiệu ứng xóa, phần trăm và giây có trong hiệu ứng', () => {
    for (const id of d.order) {
      for (const u of d.pets[id]!.upgrades ?? []) {
        if (u.mult) expect(u.desc, `${id} sao ${u.star}`).toContain(`+${Math.round((u.mult - 1) * 100)}%`);
        if (!u.effects) continue;
        const json = JSON.stringify(u.effects);
        for (const m of u.desc.matchAll(/(\d+)%/g)) expect(json, `${id} sao ${u.star}: ${m[0]}`).toContain(String(Number(m[1]) / 100));
        for (const m of u.desc.matchAll(/(\d+) giây/g)) expect(json, `${id} sao ${u.star}: ${m[0]}`).toMatch(new RegExp(`"(seconds|turns)":${m[1]}\\b`));
        for (const m of u.desc.matchAll(/(\d+) nộ/g)) expect(json, `${id} sao ${u.star}: ${m[0]}`).toContain(`"value":${m[1]}`);
      }
    }
  });
});

describe('nguồn và tiến trình (người không nạp, nguồn đề xuất ở scripts/pet-lib PET_F2P_SOURCES)', () => {
  it('đủ 5 sao khoảng tuần 6 (ngày 36 tới 46)', () => {
    const day = f2pDayMaxStar();
    expect(day).toBeGreaterThanOrEqual(36);
    expect(day).toBeLessThanOrEqual(46);
    expect(f2pPetStar(PET_UNLOCK_DAY)).toBe(d.starter.star);
    expect(f2pPetStar(day)).toBe(d.maxStar);
    expect(f2pPetStar(day - 3)).toBeLessThan(d.maxStar);
  });

  it('Ổ Linh Thú đủ Linh Thực cho cấp Linh Thú theo cấp tướng ở mọi mẫu, nhưng không dư quá gấp đôi', () => {
    for (const s of PET_SAMPLES) {
      expect(nestFoodByDay(s.day), `ngày ${s.day}`).toBeGreaterThanOrEqual(foodToLevel(s.petLevel));
      expect(nestFoodByDay(s.day), `ngày ${s.day}`).toBeLessThanOrEqual(2 * foodToLevel(s.petLevel));
    }
  });
});

describe('lực chiến Linh Thú theo đường cong', () => {
  it('petPower khoảng 8 đến 12% lực chiến đội cùng mức ở ngày 14, 30, 42 (trung bình các đội đo), mọi con', () => {
    for (const id of d.order) {
      for (const s of PET_SAMPLES) {
        const avg = PET_TEAMS.reduce((a, t) => a + powerShare(id, s, t), 0) / PET_TEAMS.length;
        expect(avg, `${id} ngày ${s.day}`).toBeGreaterThanOrEqual(0.08);
        expect(avg, `${id} ngày ${s.day}`).toBeLessThanOrEqual(0.12);
      }
    }
  });
});
