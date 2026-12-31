// Thưởng phe, khắc hệ, lời khuyên khi thua, luật ngày.
import { describe, expect, it } from 'vitest';
import { activeSynergies, counterReport, defeatAdvice, simulateBattle, synergyBonuses, synergyRows, unitStats } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { applyDayRule, content, dayRuleOf, dayRulesData, factions, validateDayRules, weekdayOf } from '../src';
import { monoVsMixed } from '../scripts/synergy-lib';

const u = (heroId: string, cell: number, level = 40): UnitInput => ({ heroId, cell, level, star: 4 });
const TQ = ['lu_bo', 'chu_du', 'gia_cat_luong', 'truong_lieu', 'luc_ton'];

describe('Thưởng phe', () => {
  it('3, 4, 5 tướng cùng phe bật đúng mốc, chỉ cộng cho tướng phe đó', () => {
    const three = [u(TQ[0]!, 1), u(TQ[1]!, 7), u(TQ[2]!, 6), u('vo_tong', 0), u('na_tra', 2)];
    const s3 = activeSynergies(three, content);
    expect(s3.map(s => `${s.faction}:${s.n}`)).toEqual(['tamquoc:3']);
    expect(synergyBonuses(three[3]!, three, content)).toEqual([]);
    expect(synergyBonuses(three[0]!, three, content).length).toBeGreaterThan(0);
    const five = TQ.map((id, i) => u(id, [1, 0, 7, 6, 8][i]!));
    expect(activeSynergies(five, content).map(s => `${s.faction}:${s.n}`)).toEqual(['tamquoc:5']);
    // Công tăng so với khi không có thưởng phe.
    expect(unitStats(five[0]!, five, content, true).atk).toBeGreaterThan(unitStats(five[0]!, five, content).atk);
  });

  it('không phe nào đủ 3 thì cả đội nhận Liên Quân theo số phe; quái không tính', () => {
    const mixed = [u('lu_bo', 1), u('chu_du', 7), u('vo_tong', 0), u('ly_quy', 2), u('na_tra', 6)];
    expect(activeSynergies(mixed, content).map(s => `${s.faction}:${s.n}`)).toEqual(['mixed:3']);
    const five = [u('lu_bo', 1), u('vo_tong', 0), u('na_tra', 2), u('thanh_giong', 6), u('kiem_khach_huong_noi', 7)];
    expect(activeSynergies(five, content).map(s => `${s.faction}:${s.n}`)).toEqual(['mixed:5']);
    const monsters = [u('linh_quang_cao_bien', 0), u('linh_quang_cao_bien', 1), u('linh_quang_cao_chot', 2)];
    expect(activeSynergies(monsters, content)).toEqual([]);
  });

  it('chỉ đội có TeamInput.synergy được thưởng; BattleLog.sides ghi thưởng đang bật', () => {
    const five = TQ.map((id, i) => u(id, [1, 0, 7, 6, 8][i]!));
    const log = simulateBattle({ seed: 1, left: { units: five, synergy: true }, right: { units: five } }, content);
    expect(log.sides[0].synergies).toEqual(['tamquoc:5']);
    expect(log.sides[1].synergies).toBeUndefined();
    const l = log.units.find(x => x.uid === 'L1')!, r = log.units.find(x => x.uid === 'R1')!;
    expect(l.stats.atk).toBeGreaterThan(r.stats.atk);
  });

  it('bảng popup: phe có người lên đầu, Liên Quân cuối, mốc kế tiếp đúng', () => {
    const rows = synergyRows([u('lu_bo', 1), u('chu_du', 7), u('vo_tong', 0)], content);
    expect(rows[0]!.faction).toBe('tamquoc');
    expect(rows[0]!.count).toBe(2);
    expect(rows[0]!.next).toBe(3);
    expect(rows[rows.length - 1]!.faction).toBe('mixed');
  });

  // Đo cân bằng: đội đơn phe SSR, SR gặp đội trộn cùng cấp, sao. Thưởng phe không làm phe nào thắng áp đảo; mức tăng do thưởng phe
  // (có so với không) nằm trong 0 đến 15 điểm phần trăm. Số đầy đủ (scripts/synergy.ts, 120 mẫu).
  it('thưởng phe đẩy đội đơn phe lên vừa phải, không phe nào vượt 80% trước đội trộn', () => {
    for (const r of monoVsMixed(16, { level: 80, star: 5 })) {
      expect(r.on, r.faction).toBeLessThan(0.8);
      expect(r.on - r.off, r.faction).toBeGreaterThan(-0.08);
      expect(r.on - r.off, r.faction).toBeLessThan(0.18);
    }
  }, 60_000);
});

describe('Khắc hệ', () => {
  it('nhãn khắc và bị khắc theo vòng phe, câu tóm tắt có mức phần trăm', () => {
    // Tam Quốc khắc Giang Hồ; Đất Việt khắc Tam Quốc.
    const team = [u('lu_bo', 1), u('vo_tong', 0)];
    const enemy = [u('kiem_khach_huong_noi', 1), u('thanh_giong', 0)];
    const r = counterReport(team, enemy, content);
    const lb = r.marks.find(m => m.heroId === 'lu_bo')!;
    expect(lb.beats).toEqual(['kiem_khach_huong_noi']);
    expect(lb.beatenBy).toEqual(['thanh_giong']);
    expect(r.marks.find(m => m.heroId === 'vo_tong')!.beatenBy).toEqual(['kiem_khach_huong_noi']);
    expect(r.summary).toContain('15%');
    expect(counterReport(team, [], content).summary).toBe('');
  });
});

describe('Lời khuyên khi thua', () => {
  it('nêu người ngã đầu tiên và địch gây sát thương nhiều nhất, tối đa 3 câu; trận thắng thì rỗng', () => {
    const weak = [u('luu_bi', 7, 5), u('chu_du', 6, 5)];
    const strong = [u('lu_bo', 1, 60), u('truong_lieu', 0, 60), u('na_tra', 2, 60)];
    const log = simulateBattle({ seed: 3, left: { units: weak }, right: { units: strong } }, content);
    expect(log.winner).toBe(1);
    const tips = defeatAdvice(log, content);
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.length).toBeLessThanOrEqual(3);
    expect(tips[0]!.id).toBe('firstFall');
    expect(tips.some(t => t.id === 'topThreat')).toBe(true);
    for (const t of tips) expect(/--|–|—|\.\.\.|…/.test(t.text), t.text).toBe(false);
    const win = simulateBattle({ seed: 3, left: { units: strong }, right: { units: weak } }, content);
    expect(defeatAdvice(win, content)).toEqual([]);
  });
});

describe('Luật ngày', () => {
  it('dữ liệu hợp lệ, thứ Hai là phần tử 0', () => {
    expect(validateDayRules(dayRulesData, Object.keys(factions))).toEqual([]);
    expect(weekdayOf('2026-11-09')).toBe(0); // thứ Hai
    expect(weekdayOf('2026-11-15')).toBe(6); // Chủ Nhật
    expect(dayRuleOf('boss', '2026-11-09')!.id).toBe(dayRulesData.boss[0]!.id);
    expect(dayRuleOf('dungeon', '2026-11-11')!.id).toBe(dayRulesData.dungeon[2]!.id);
  });

  it('boost chỉ cộng cho tướng đúng vai hay phe', () => {
    const rule = dayRulesData.dungeon.find(r => r.boost?.some(b => b.faction === 'tamquoc'))!;
    const out = applyDayRule([u('lu_bo', 1), u('vo_tong', 0)], rule, content.heroes);
    expect(out[0]!.bonus?.length).toBeGreaterThan(0);
    expect(out[1]!.bonus).toBeUndefined();
  });
});
