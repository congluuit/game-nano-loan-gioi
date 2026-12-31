// Dữ liệu: rút chốt hằng ngày (kho màn, lịch), kỹ năng bang (chỉ số nhỏ), độ thân mật (bậc, chữ), banner tân thủ.
import { describe, expect, it } from 'vitest';
import {
  gacha as gachaData, guildRoleBonus, guildSkillDefs, guildSkillsData, heroOrder, intimacyData, intimacyLevel, intimacyText, itemOrder, pinpullData,
  pinpullOfDay, pinpullPool, ROLE_NAMES, validateGuildSkills, validateIntimacy, validatePinpull
} from '../src';

const items = new Set(itemOrder);
const BAD = /\.\.\.|…|—|–|--/;

describe('rút chốt hằng ngày', () => {
  it('dữ liệu hợp lệ, đủ 90 màn ba bậc', () => {
    expect(validatePinpull(items)).toEqual([]);
    expect(pinpullPool.length).toBe(90);
    expect(pinpullPool.filter(l => l.tier === 1).length).toBe(30);
    expect(pinpullPool.filter(l => l.tier === 2).length).toBe(36);
    expect(pinpullPool.filter(l => l.tier === 3).length).toBe(24);
  });

  it('màn không quá dễ: thứ tự thắng không quá nửa số thứ tự rút', () => {
    const orders = (n: number) => { let t = 0, f = 1; for (let k = 1; k <= n; k++) { f *= n - k + 1; t += f; } return t; };
    for (const l of pinpullPool) expect(l.wins.length / orders(l.pins.length), l.id).toBeLessThanOrEqual(0.5);
  });

  it('lịch ngày: mỗi ngày đủ ba bậc, 24 ngày liền không lặp màn nào', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 24; d++) {
      const day = new Date(Date.UTC(2026, 10, 2 + d)).toISOString().slice(0, 10);
      const lv = pinpullOfDay(day);
      expect(lv.map(l => l.tier)).toEqual([1, 2, 3]);
      for (const l of lv) { expect(seen.has(l.id)).toBe(false); seen.add(l.id); }
    }
  });

  it('chữ màn sạch', () => {
    for (const l of pinpullPool) expect(BAD.test(l.title), l.id).toBe(false);
    expect(pinpullData.streakDays).toBeGreaterThan(1);
  });
});

describe('kỹ năng bang', () => {
  it('hợp lệ và chỉ số nhỏ', () => {
    expect(validateGuildSkills(items, new Set(Object.keys(ROLE_NAMES)))).toEqual([]);
    for (const role of Object.keys(ROLE_NAMES)) {
      const all = Object.fromEntries(guildSkillDefs().map(d => [d.id, d.max]));
      for (const b of guildRoleBonus(all, role)) expect(b.value).toBeLessThanOrEqual(0.03);
    }
  });

  it('học hết tốn nhiều tuần Công Đức (mục tiêu dài)', () => {
    const total = guildSkillDefs().reduce((s, d) => s + guildSkillsData.costs[d.kind].slice(0, d.max).reduce((a, b) => a + b, 0), 0);
    // Thu nhập Công Đức thành viên chăm khoảng 1.050 đến 1.100 mỗi tuần (guild.json): học hết phải trên 15 tuần.
    expect(total / 1100).toBeGreaterThan(15);
    for (const t of Object.values(guildSkillsData.text)) expect(BAD.test(t.name + t.desc)).toBe(false);
  });
});

describe('độ thân mật', () => {
  it('hợp lệ, đủ chữ cho mọi tướng', () => {
    expect(validateIntimacy(items, heroOrder)).toEqual([]);
  });

  it('bậc theo điểm', () => {
    expect(intimacyLevel(0)).toBe(0);
    expect(intimacyLevel(intimacyData.levels[0]!.points)).toBe(1);
    expect(intimacyLevel(1e9)).toBe(intimacyData.levels.length);
  });

  it('chữ không dấu ba chấm, không gạch dài', () => {
    for (const id of heroOrder) {
      const t = intimacyText(id);
      for (const s of [...t.lines, ...t.bios]) expect(BAD.test(s), `${id}: ${s}`).toBe(false);
    }
  });

  it('thưởng bậc nhỏ: tổng kim cương mỗi tướng không quá 200', () => {
    const kc = intimacyData.levels.flatMap(l => l.reward ?? []).filter(r => r.item === 'kimcuong').reduce((s, r) => s + r.qty, 0);
    expect(kc).toBeLessThanOrEqual(200);
  });
});

describe('banner tân thủ', () => {
  it('có và rẻ hơn quay thường', () => {
    const r = gachaData.rookie!;
    expect(r).toBeTruthy();
    expect(r.cost[0]!.qty).toBeLessThan(r.count);
    expect(r.rolls).toBeGreaterThan(1);
  });
});
