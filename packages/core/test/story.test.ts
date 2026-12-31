import { describe, expect, it } from 'vitest';
import { STAGES_PER_CHAPTER } from '@nxt/data';
import { defaultContent, idlePreview, makeCtx } from '../src';
import { chapterEndKey, chapterEndTickets, MEME_TICKET, tutorialIdleGiftMs } from '../src/reducers/story';
import { expectNoNegative, mustFail, mustOk, NOW, setup } from './helpers';

const CHAPTER_END_TICKETS = chapterEndTickets(defaultContent());
const TUTORIAL_IDLE_GIFT_MS = tutorialIdleGiftMs(defaultContent());

describe('claim_chapter_end', () => {
  const cleared = (stage: number) => {
    const { state, ctx } = setup({ dev: true });
    return { state: mustOk(state, { kind: 'dev_set_cleared', stage }, ctx).state, ctx: makeCtx(NOW, 1) };
  };

  const BOSS1 = STAGES_PER_CHAPTER;

  it('qua ải boss chương 1 thì cấp meme ticket và ghi dấu đã nhận', () => {
    const { state, ctx } = cleared(BOSS1);
    const before = state.items[MEME_TICKET] ?? 0;
    const r = mustOk(state, { kind: 'claim_chapter_end', chapter: 1 }, ctx);
    expect(r.state.items[MEME_TICKET]).toBe(before + CHAPTER_END_TICKETS);
    expect(r.result.reward).toEqual([{ item: MEME_TICKET, qty: CHAPTER_END_TICKETS }]);
    expect(r.state.story.seen).toContain(chapterEndKey(1));
    expectNoNegative(r.state);
  });

  it('nhận lần hai bị từ chối, số ticket không đổi', () => {
    const { state, ctx } = cleared(BOSS1);
    const once = mustOk(state, { kind: 'claim_chapter_end', chapter: 1 }, ctx).state;
    mustFail(once, { kind: 'claim_chapter_end', chapter: 1 }, ctx);
  });

  it('chưa qua ải boss chương đó thì từ chối', () => {
    const { state, ctx } = cleared(BOSS1 - 1);
    expect(mustFail(state, { kind: 'claim_chapter_end', chapter: 1 }, ctx)).toMatch(/Chưa qua/);
    mustFail(state, { kind: 'claim_chapter_end', chapter: 2 }, ctx);
  });

  it('mỗi chương nhận riêng', () => {
    const { state, ctx } = cleared(2 * BOSS1);
    const a = mustOk(state, { kind: 'claim_chapter_end', chapter: 1 }, ctx).state;
    const b = mustOk(a, { kind: 'claim_chapter_end', chapter: 2 }, ctx).state;
    expect(b.items[MEME_TICKET]).toBe((state.items[MEME_TICKET] ?? 0) + 2 * CHAPTER_END_TICKETS);
  });

  it('số chương sai thì từ chối', () => {
    const { state, ctx } = cleared(5 * BOSS1);
    for (const chapter of [0, -1, 1.5, 11, Number.NaN]) mustFail(state, { kind: 'claim_chapter_end', chapter }, ctx);
  });
});

describe('tutorial_idle_gift', () => {
  it('lùi mốc treo máy 2 giờ, rương có vàng ngay', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'tutorial_idle_gift' }, ctx);
    expect(r.state.idle.lastClaimAt).toBe(NOW - TUTORIAL_IDLE_GIFT_MS);
    expect(idlePreview(r.state, NOW, defaultContent()).reward.find(x => x.item === 'vang')?.qty ?? 0).toBeGreaterThan(0);
    expect(r.result.meta?.['giftedMs']).toBe(state.idle.lastClaimAt - (NOW - TUTORIAL_IDLE_GIFT_MS));
  });

  it('đã treo lâu hơn 2 giờ thì giữ nguyên mốc', () => {
    const { state } = setup();
    const ctx = makeCtx(NOW + 3 * TUTORIAL_IDLE_GIFT_MS, 1);
    const r = mustOk(state, { kind: 'tutorial_idle_gift' }, ctx);
    expect(r.state.idle.lastClaimAt).toBe(state.idle.lastClaimAt);
  });

  it('chỉ một lần mỗi save', () => {
    const { state, ctx } = setup();
    const once = mustOk(state, { kind: 'tutorial_idle_gift' }, ctx).state;
    mustFail(once, { kind: 'tutorial_idle_gift' }, ctx);
  });

  it('tutorial đã xong thì từ chối', () => {
    const { state, ctx } = setup();
    const done = mustOk(state, { kind: 'set_tutorial_step', step: null, done: true }, ctx).state;
    mustFail(done, { kind: 'tutorial_idle_gift' }, ctx);
  });
});
