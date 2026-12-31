// Dữ liệu nhiệm vụ ngày, mốc Hoạt Động, thành tựu, Việc Công Ty.
import { describe, expect, it } from 'vitest';
import { CHAPTERS, COMPANY_PER_CHAPTER, questData, validateQuests } from '../src';
import type { QuestData } from '../src';

const gems = (r: { item: string; qty: number }[]) => r.reduce((s, e) => s + (e.item === 'kimcuong' ? e.qty : 0), 0);

describe('quests data', () => {
  it('hợp lệ', () => {
    expect(validateQuests(questData)).toEqual([]);
  });

  it('8 nhiệm vụ ngày, mỗi việc 10 đến 20 điểm, tổng đúng trần Hoạt Động', () => {
    expect(questData.daily).toHaveLength(8);
    for (const q of questData.daily) {
      expect(q.points).toBeGreaterThanOrEqual(10);
      expect(q.points).toBeLessThanOrEqual(20);
    }
    expect(questData.daily.reduce((s, q) => s + q.points, 0)).toBe(questData.activity.max);
    expect(questData.activity.milestones.map(m => m.at)).toEqual([20, 40, 60, 80, 100]);
  });

  it('mốc ngày tổng 100 kim cương, mốc tuần 100 đến 500 tổng 300 kim cương (6.3)', () => {
    expect(questData.activity.milestones.reduce((s, m) => s + gems(m.reward), 0)).toBe(100);
    expect(questData.weekly.milestones.map(m => m.at)).toEqual([100, 200, 300, 400, 500]);
    expect(questData.weekly.milestones.reduce((s, m) => s + gems(m.reward), 0)).toBe(300);
  });

  it('15 chuỗi thành tựu, 49 bậc, bậc cuối mỗi chuỗi có danh hiệu', () => {
    expect(questData.achievements).toHaveLength(15);
    expect(questData.achievements.reduce((s, a) => s + a.tiers.length, 0)).toBe(49);
    for (const a of questData.achievements) expect(a.tiers[a.tiers.length - 1]!.title).toBe(true);
  });

  it('Việc Công Ty: 10 mỗi chương, việc cuối là qua ải cuối chương, kim cương việc cuối tăng theo chương', () => {
    expect(questData.company).toHaveLength(CHAPTERS.length * COMPANY_PER_CHAPTER);
    let prevGems = 0;
    for (let c = 1; c <= CHAPTERS.length; c++) {
      const list = questData.company.filter(t => t.chapter === c);
      expect(list).toHaveLength(COMPANY_PER_CHAPTER);
      const last = list[list.length - 1]!;
      expect(last.metric).toBe('campaign_cleared');
      expect(last.target).toBe(c * 30);
      expect(gems(last.reward)).toBeGreaterThan(prevGems);
      prevGems = gems(last.reward);
      // Mỗi chương trộn ít nhất 5 loại điều kiện khác nhau.
      expect(new Set(list.map(t => t.metric ?? `${t.event}:${JSON.stringify(t.filter ?? {})}:${t.mode ?? 'sum'}`)).size).toBeGreaterThanOrEqual(5);
    }
  });

  it('validateQuests bắt lỗi dữ liệu hỏng', () => {
    const bad: QuestData = JSON.parse(JSON.stringify(questData));
    bad.daily[0]!.target = 0;
    bad.daily[1]!.goto = 'khong_co' as never;
    bad.daily[2]!.feature = 'khong_co' as never;
    bad.achievements[0]!.tiers[1]!.target = 1;
    bad.achievements[1]!.tiers[0]!.reward = [{ item: 'khong_co', qty: 1 }];
    bad.achievements[2]!.metric = 'khong_co' as never;
    bad.company[3]!.id = 'cty_01_99';
    bad.company.splice(15, 1);
    bad.activity.milestones[4]!.at = 150;
    const errors = validateQuests(bad);
    const has = (s: string) => expect(errors.some(e => e.includes(s)), `thiếu lỗi "${s}" trong ${errors.join(' | ')}`).toBe(true);
    has('d_idle: target');
    has('goto khong_co');
    has('feature khong_co');
    has('a_stage bậc 1');
    has('không có vật phẩm khong_co');
    has('metric khong_co');
    has('id phải là cty_01_04');
    has('chương 2 có 9 Việc Công Ty');
    has('vượt trần 100');
  });
});
