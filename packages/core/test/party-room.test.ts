import { describe, expect, it } from 'vitest';
import { guildPartyData as D, partyTimes } from '@nxt/data';
import { advanceParty, answerParty, openParty, partyGift, partyNextAt, partyView, removeGuest, seatGuest } from '../src';
import type { PartyRun } from '../src';

const T = partyTimes(Date.parse('2026-12-27T20:20:00+07:00'));
const rngOf = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const questions = Array.from({ length: D.questions }, (_, i) => ({ kind: 'idiom' as const, text: `câu ${i}`, answer: `đúng ${i}`, wrong: ['a', 'b', 'c'] }));
const open = (rng = rngOf(3), ids = ['a', 'b', 'c', 'd', 'e']) => {
  const r = openParty({ id: T.week, times: T, questions, now: T.openAt }, rng);
  for (const id of ids) seatGuest(r, id, `Tên ${id}`, '');
  return { r, rng, online: new Set(ids) };
};
const S = 1000;
const copy = (r: PartyRun) => JSON.parse(JSON.stringify(r)) as PartyRun;

/** Chạy hết buổi; pick trả lựa chọn của từng người mỗi câu (null là bỏ). */
function play(o: ReturnType<typeof open>, pick: (id: string, r: PartyRun) => number | null) {
  let now = T.startAt;
  advanceParty(o.r, now, o.online, o.rng);
  while (o.r.phase !== 'done') {
    if (o.r.phase === 'question') {
      let i = 0;
      for (const id of o.online) { const p = pick(id, o.r); if (p !== null) expect(answerParty(o.r, id, o.r.idx, p, o.r.phaseAt + ++i * S)).toBe('ok'); }
    }
    now = partyNextAt(o.r, now)!;
    advanceParty(o.r, now, o.online, o.rng);
  }
  return now;
}

describe('phòng Liên Hoan Bang', () => {
  it('thiếu người thì chờ, đủ người thì khai tiệc, quá giờ chờ thì hoãn', () => {
    const { r, rng, online } = open(rngOf(1), ['a', 'b', 'c', 'd']);
    expect(advanceParty(r, T.startAt - 1, online, rng)).toEqual([]);
    expect(advanceParty(r, T.startAt + 60 * S, online, rng)).toEqual([]);
    const late = copy(r);
    seatGuest(r, 'e', 'E', '');
    expect(advanceParty(r, T.startAt + 90 * S, online, rng)).toEqual([]);
    online.add('e');
    expect(advanceParty(r, T.startAt + 90 * S, online, rng)).toEqual(['gather']);
    expect(advanceParty(late, T.lastStart, online, rng)).toEqual(['short']);
    expect(partyNextAt(late, T.lastStart)).toBeNull();
  });

  it('một người một câu trả lời, trễ giờ server hay sai câu thì không nhận', () => {
    const { r, rng, online } = open();
    advanceParty(r, T.startAt, online, rng);
    expect(answerParty(r, 'a', 0, 1, T.startAt + S)).toBe('closed');
    advanceParty(r, r.endsAt, online, rng);
    expect(r.phase).toBe('question');
    expect(r.endsAt - r.phaseAt).toBe(20 * S);
    expect(answerParty(r, 'a', 1, 1, r.phaseAt + S)).toBe('closed');
    expect(answerParty(r, 'a', 0, 9, r.phaseAt + S)).toBe('closed');
    expect(answerParty(r, 'la', 0, 1, r.phaseAt + S)).toBe('out');
    expect(answerParty(r, 'a', 0, 1, r.phaseAt + S)).toBe('ok');
    expect(answerParty(r, 'a', 0, 2, r.phaseAt + 2 * S)).toBe('done');
    expect(answerParty(r, 'b', 0, 1, r.endsAt)).toBe('closed');
    expect(r.guests['a']!.answered).toBe(1);
  });

  it('trước giờ chốt không lộ đáp án: hai buổi chỉ khác đáp án thì khung nhìn giống hệt', () => {
    const { r, rng, online } = open();
    advanceParty(r, T.startAt, online, rng);
    advanceParty(r, r.endsAt, online, rng);
    answerParty(r, 'a', 0, 1, r.phaseAt + S);
    const other = copy(r);
    other.questions[0]!.right = (r.questions[0]!.right + 1) % 4;
    for (const id of ['a', 'b']) expect(partyView(r, id, r.phaseAt + 2 * S, online)).toEqual(partyView(other, id, r.phaseAt + 2 * S, online));
    const v = partyView(r, 'a', r.phaseAt + 2 * S, online);
    expect(v).toMatchObject({ phase: 'question', pick: 1, answered: 1, score: 0 });
    expect(v.reveal).toBeUndefined();
    expect(partyView(r, 'b', r.phaseAt + 2 * S, online).pick).toBeNull();
    advanceParty(r, r.endsAt, online, rng);
    expect(partyView(r, 'a', r.phaseAt, online).reveal!.right).toBe(r.questions[0]!.right);
  });

  it('cả bàn đúng hết: đủ ba mâm, ba người nhanh nhất theo giờ, quỹ chia khớp', () => {
    const o = open();
    play(o, (_, r) => r.questions[r.idx]!.right);
    const res = o.r.result!;
    expect(res).toMatchObject({ score: 500, tier: 3, fund: 5 * D.fund.perHead });
    expect(res.fast.map(x => x.id)).toEqual(['a', 'b', 'c']);
    expect(Object.values(res.lixi).reduce((a, b) => a + b, 0)).toBe(res.fund);
    expect(res.top!.qty).toBe(Math.max(...Object.values(res.lixi)));
    const kc = (id: string) => partyGift(o.r, id)!.find(x => x.item === 'kimcuong')!.qty;
    expect(kc('a')).toBe(50 + 20 + res.lixi['a']!);
    expect(kc('e')).toBe(50 + res.lixi['e']!);
    expect(partyView(o.r, 'a', T.startAt, o.online).gift).toEqual(partyGift(o.r, 'a'));
  });

  it('không trả lời câu nào thì không tính là có mặt; trả lời sai vẫn có phần', () => {
    const o = open();
    play(o, (id, r) => (id === 'e' ? null : id === 'd' ? (r.idx === 0 ? (r.questions[0]!.right + 1) % 4 : null) : r.questions[r.idx]!.right));
    expect(partyGift(o.r, 'e')).toBeNull();
    expect(o.r.result!.fund).toBe(4 * D.fund.perHead);
    expect(partyGift(o.r, 'd')!.length).toBeGreaterThan(0);
    expect(o.r.result!.fast.some(x => x.id === 'd')).toBe(false);
  });

  it('lì xì chưa hiện ở lúc dọn mâm', () => {
    const o = open();
    let now = T.startAt;
    advanceParty(o.r, now, o.online, o.rng);
    while (o.r.phase !== 'feast') { now = partyNextAt(o.r, now)!; advanceParty(o.r, now, o.online, o.rng); }
    const v = partyView(o.r, 'a', now, o.online);
    expect(v.fast).toEqual([]);
    expect(v.lixi).toBeUndefined();
    expect(v.gift).toBeUndefined();
  });

  it('phòng khởi động lại giữa câu: đọc lại từ JSON, thức trễ thì câu sau vẫn đủ giờ', () => {
    const { r, rng, online } = open();
    advanceParty(r, T.startAt, online, rng);
    advanceParty(r, r.endsAt, online, rng);
    answerParty(r, 'a', 0, r.questions[0]!.right, r.phaseAt + S);
    const back = copy(r);
    const late = r.endsAt + 40 * S;
    expect(advanceParty(back, late, online, rng)).toEqual(['reveal']);
    expect(back.score).toBe(D.point);
    expect(back.endsAt).toBe(late + D.seconds.reveal * S);
    expect(partyView(back, 'a', late, online).me).toEqual({ answered: 1, right: 1 });
  });

  it('người ảo tự ngồi vào và trả lời; bỏ khách thì hết tên trong kết quả', () => {
    const rng = rngOf(9);
    const r = openParty({ id: 'dev:1', dev: true, times: T, questions, now: T.openAt, speed: 10 }, rng);
    const online = new Set(['me']);
    seatGuest(r, 'me', 'Tôi', '');
    for (let i = 0; i < 5; i++) seatGuest(r, `v${i}`, `Ảo ${i}`, '', T.openAt + i * S);
    expect(partyView(r, 'me', T.openAt, online).here).toBe(2);
    let now = T.startAt;
    advanceParty(r, now, online, rng);
    while (r.phase !== 'done') { now = partyNextAt(r, now)!; advanceParty(r, now, online, rng); }
    expect(r.guests['v0']!.answered).toBe(D.questions);
    expect(r.score).toBeGreaterThan(0);
    expect(partyGift(r, 'me')).toBeNull();
    const top = r.result!.top!;
    expect(removeGuest(r, top.id)).toBe(true);
    expect(JSON.stringify(r)).not.toContain(top.name);
    expect(removeGuest(r, top.id)).toBe(false);
  });
});
