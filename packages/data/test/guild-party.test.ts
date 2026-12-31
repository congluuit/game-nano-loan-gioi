import { describe, expect, it } from 'vitest';
import { guildData, guildPartyData, guildPartyText, itemOrder, partyFund, partyTier, partyTimes, splitFund, validateGuildParty } from '../src';
import { partyQuiz, pickQuiz, quizQuestion, validatePartyQuiz } from '@nxt/data/party-quiz';
import type { QuizDef } from '@nxt/data/party-quiz';

const items = new Set(itemOrder);
const rngOf = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const CLEAN = /[–—]|--|…|\.\.\.|\p{Extended_Pictographic}|\bbot\b|server|reset|pity/u;

describe('guild_party.json', () => {
  it('hợp lệ, bắt được dữ liệu sai', () => {
    expect(validateGuildParty(items)).toEqual([]);
    expect(validateGuildParty(items, { ...guildPartyData, questions: 9 })).toContain('mix: tổng khác số câu');
    expect(validateGuildParty(items, { ...guildPartyData, absent: [{ item: 'khong_co', qty: 1 }] })).toHaveLength(1);
    expect(validateGuildParty(items, { ...guildPartyData, tiers: [...guildPartyData.tiers].reverse() }).length).toBeGreaterThan(0);
    expect(validateGuildParty(items, { ...guildPartyData, schedule: { ...guildPartyData.schedule, lastStartMinutes: 14 } })).toHaveLength(1);
  });
  it('lịch: 20:30 Chủ Nhật giờ Việt Nam, 15 phút, qua giờ thì sang tuần sau', () => {
    const start = Date.parse('2026-12-27T20:30:00+07:00');
    for (const now of ['2026-12-21T05:00:00+07:00', '2026-12-25T12:00:00+07:00', '2026-12-27T20:44:59+07:00']) {
      expect(partyTimes(Date.parse(now))).toMatchObject({ week: '2026-12-21', startAt: start, endAt: start + 15 * 60_000, openAt: start - 15 * 60_000 });
    }
    for (const now of ['2026-12-27T20:45:00+07:00', '2026-12-28T04:59:00+07:00', '2026-12-28T05:00:00+07:00']) {
      expect(partyTimes(Date.parse(now)).startAt).toBe(start + 7 * 86_400_000);
    }
  });
  it('mức mâm và chia quỹ: tổng đúng, ai cũng có phần, không ai ôm gần hết', () => {
    expect([0, 119, 120, 250, 399, 400, 9999].map(n => partyTier(n))).toEqual([0, 0, 1, 2, 2, 3, 3]);
    for (let seed = 1; seed <= 400; seed++) {
      const n = 1 + (seed % 30);
      const xs = splitFund(partyFund(n), n, guildPartyData.fund.min, rngOf(seed));
      expect(xs).toHaveLength(n);
      expect(xs.reduce((a, b) => a + b, 0)).toBe(partyFund(n));
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(guildPartyData.fund.min);
      expect(xs.every(Number.isInteger)).toBe(true);
    }
    expect(splitFund(100, 0, 5, Math.random)).toEqual([]);
  });
  it('Kim Cương mỗi tuần nhỏ hơn hai ngày Boss Bang', () => {
    const kc = (r: { item: string; qty: number }[]) => r.filter(x => x.item === 'kimcuong').reduce((n, x) => n + x.qty, 0);
    const full = guildPartyData.tiers.reduce((n, t) => n + kc(t.reward), 0) + guildPartyData.fund.perHead;
    expect(full).toBe(70);
    expect(full + kc(guildPartyData.fast[0]!)).toBeLessThan(2 * kc(guildData.boss.killReward));
    expect(kc(guildPartyData.absent)).toBeLessThan(full / 4);
  });
  it('chữ sạch', () => {
    const walk = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => (k === '$comment' ? [] : walk(v))) : []);
    for (const s of walk(guildPartyText)) expect(s, s).not.toMatch(CLEAN);
  });
});

describe('ngân hàng câu đố', () => {
  it('200 câu, 50 câu mỗi loại, đáp án khớp dữ liệu tướng', () => {
    expect(validatePartyQuiz()).toEqual([]);
    expect(partyQuiz).toHaveLength(200);
    for (const k of ['hero', 'shadow', 'skill', 'idiom']) expect(partyQuiz.filter(q => q.kind === k), k).toHaveLength(50);
    expect(new Set(partyQuiz.map(q => quizQuestion(q)).filter(q => !q.art).map(q => q.text)).size).toBe(100);
    for (const q of partyQuiz) {
      const r = quizQuestion(q);
      for (const s of [r.text, r.answer, ...r.wrong]) expect(s.replaceAll('____', ''), q.id).not.toMatch(CLEAN);
    }
  });
  it('bắt câu sai: hai đáp án cùng đúng, tướng chưa ra mắt, lộ đáp án', () => {
    const base = partyQuiz.find(q => q.kind === 'hero' && q.ask === 'who')! as Extract<QuizDef, { kind: 'hero' }>;
    expect(validatePartyQuiz([{ ...base, f: 'basic', hero: 'thoi_thien', w: ['tieu_luu_manh', 'lu_bo', 'tam'] }])).toEqual([`${base.id}: đáp án sai cũng đúng`]);
    expect(validatePartyQuiz([{ ...base, w: ['ong_tao', 'lu_bo', 'tam'] }]).join()).toContain('chưa ra mắt');
    expect(validatePartyQuiz([{ ...base, f: 'title', hero: 'chu_cuoi', w: ['lu_bo', 'tam', 'ly_quy'] }]).join()).toBe('');
    expect(validatePartyQuiz([{ ...base, w: [base.hero, 'lu_bo', 'tam'] }]).length).toBeGreaterThan(0);
  });
  it('mỗi buổi đủ số câu từng loại, không lặp câu gần đây', () => {
    const rng = rngOf(7);
    const seen = new Set<string>();
    for (let week = 0; week < 16; week++) {
      const qs = pickQuiz(guildPartyData, seen, rng);
      expect(qs).toHaveLength(guildPartyData.questions);
      for (const q of qs) { expect(seen.has(q.id), q.id).toBe(false); seen.add(q.id); }
      for (const [k, n] of Object.entries(guildPartyData.mix)) expect(qs.filter(q => q.kind === k)).toHaveLength(n);
    }
  });
});
