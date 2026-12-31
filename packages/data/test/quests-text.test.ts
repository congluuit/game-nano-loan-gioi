// Chữ của nhiệm vụ ngày, thành tựu, Việc Công Ty (text/quests.vi.json) và thư (text/mail.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { achievementTextOf, codesData, mailData, mailText, questData, questTextOf, STAGES_PER_CHAPTER } from '../src';
import questTextJson from '../src/text/quests.vi.json';
import mailTextJson from '../src/text/mail.vi.json';

/** Tối đa số ký tự của danh hiệu (tên bậc có title), hiện cạnh tên người chơi. */
const TITLE_MAX = 18;
const len = (s: string): number => [...s.normalize('NFC')].length;
const BAD = /[–—]|--|\p{Extended_Pictographic}/u;

/** Mọi chuỗi trong một cây JSON. */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) strings(v, out);
  return out;
}

describe('Chữ nhiệm vụ, thành tựu, Việc Công Ty, thư', () => {
  it('mọi nhiệm vụ ngày có tên, mô tả; mục tiêu lớn hơn 1 thì mô tả có {n}', () => {
    for (const q of questData.daily) {
      const t = questTextOf('daily', q.id);
      expect(t.name, q.id).not.toBe(q.id);
      expect(t.name.trim(), q.id).not.toBe('');
      expect(t.desc.trim(), q.id).not.toBe('');
      if (q.target > 1) expect(t.desc, q.id).toContain('{n}');
      expect(len(t.name), q.id).toBeLessThanOrEqual(22);
    }
  });

  it('mọi chuỗi thành tựu có tên, mô tả có {n}, số tên bậc bằng số bậc', () => {
    for (const a of questData.achievements) {
      const t = achievementTextOf(a.id);
      expect(t.name, a.id).not.toBe(a.id);
      expect(t.desc, a.id).toContain('{n}');
      expect(t.tiers, a.id).toHaveLength(a.tiers.length);
      for (const name of t.tiers) expect(name.trim(), a.id).not.toBe('');
    }
  });

  it('danh hiệu không quá 18 ký tự', () => {
    for (const a of questData.achievements) {
      const t = achievementTextOf(a.id);
      a.tiers.forEach((tier, i) => {
        if (tier.title) expect(len(t.tiers[i]!), `${a.id} bậc ${i}: ${t.tiers[i]}`).toBeLessThanOrEqual(TITLE_MAX);
      });
    }
  });

  it('mọi Việc Công Ty có tên tối đa 28 ký tự, mô tả có {n} khi mục tiêu lớn hơn 1', () => {
    for (const c of questData.company) {
      const t = questTextOf('company', c.id);
      expect(t.name, c.id).not.toBe(c.id);
      expect(t.name.trim(), c.id).not.toBe('');
      expect(t.desc.trim(), c.id).not.toBe('');
      expect(len(t.name), c.id).toBeLessThanOrEqual(28);
      if (c.target > 1) expect(t.desc, c.id).toContain('{n}');
    }
  });

  it('Việc Công Ty qua ải ghi đúng nhãn ải theo mục tiêu', () => {
    for (const c of questData.company) {
      if (c.metric !== 'campaign_cleared') continue;
      const ch = Math.ceil(c.target / STAGES_PER_CHAPTER);
      const label = `ải ${ch}-${c.target - (ch - 1) * STAGES_PER_CHAPTER} `;
      expect(questTextOf('company', c.id).desc, c.id).toContain(label);
    }
  });

  it('không thừa khóa chữ cho id không có', () => {
    const file = questTextJson as unknown as Record<'daily' | 'achievements' | 'company', Record<string, unknown>>;
    expect(Object.keys(file.daily).sort()).toEqual(questData.daily.map(q => q.id).sort());
    expect(Object.keys(file.achievements).sort()).toEqual(questData.achievements.map(a => a.id).sort());
    expect(Object.keys(file.company).sort()).toEqual(questData.company.map(c => c.id).sort());
  });

  it('mọi thư hệ thống và giftcode có tiêu đề, nội dung', () => {
    for (const m of [...mailData.system, ...codesData.codes]) {
      const t = mailText[m.id];
      expect(t?.title.trim(), m.id).toBeTruthy();
      expect(t?.body.trim(), m.id).toBeTruthy();
      expect(len(t!.title), m.id).toBeLessThanOrEqual(30);
    }
  });

  it('không có gạch dài, "--", emoji', () => {
    for (const s of [...strings(questTextJson), ...strings(mailTextJson)]) expect(BAD.test(s), s).toBe(false);
  });
});
