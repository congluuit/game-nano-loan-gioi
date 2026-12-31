// Truyện: claim_chapter_end cấp meme ticket khi đọc hết thoại kết chương, tutorial_idle_gift tặng sẵn giờ treo máy.
// Cả hai chỉ chạy một lần mỗi save; dấu đã nhận lưu trong story.seen (khóa có tiền tố, không trùng id cảnh).
import { STAGES_PER_CHAPTER } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { grant } from './items';
import { fail, isInt, ok } from './util';

export const MEME_TICKET = 'meme_ticket';
/** Số meme ticket mỗi chương, economy.json story.chapterEndTickets. */
export const chapterEndTickets = (content: GameContent) => content.economy.story.chapterEndTickets;
/** Mili giây treo máy tặng sẵn ở bước idle_claim của tutorial, economy.json story.tutorialIdleGiftHours. */
export const tutorialIdleGiftMs = (content: GameContent) => content.economy.story.tutorialIdleGiftHours * 60 * 60 * 1000;

export const chapterEndKey = (chapter: number) => `chapter_end:${chapter}`;
export const TUTORIAL_IDLE_GIFT_KEY = 'tutorial:idle_gift';

const withSeen = (state: PlayerState, key: string): PlayerState =>
  ({ ...state, story: { ...state.story, seen: [...state.story.seen, key] } });

export function claimChapterEnd(state: PlayerState, cmd: Extract<Command, { kind: 'claim_chapter_end' }>, ctx: Ctx) {
  const n = cmd.chapter;
  const chapters = Math.floor(ctx.content.maxStage / STAGES_PER_CHAPTER);
  if (!isInt(n) || n < 1 || n > chapters) return fail(`Chương phải từ 1 tới ${chapters}, nhận ${n}`);
  const bossStage = n * STAGES_PER_CHAPTER;
  if (state.campaign.cleared < bossStage) return fail(`Chưa qua ải boss chương ${n}`);
  const key = chapterEndKey(n);
  if (state.story.seen.includes(key)) return fail(`Đã nhận thưởng kết chương ${n}`);
  const reward: Reward = [{ item: MEME_TICKET, qty: chapterEndTickets(ctx.content) }];
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(withSeen(granted.state, key), { reward, cost: [] });
}

export function tutorialIdleGift(state: PlayerState, _cmd: Extract<Command, { kind: 'tutorial_idle_gift' }>, ctx: Ctx) {
  if (state.story.tutorialDone) return fail('Tutorial đã xong');
  if (state.story.seen.includes(TUTORIAL_IDLE_GIFT_KEY)) return fail('Đã tặng giờ treo máy của tutorial');
  // Lùi mốc tới ít nhất số giờ tặng trước ctx.now; đã treo lâu hơn thì giữ nguyên, không lấy bớt của người chơi.
  const lastClaimAt = Math.min(state.idle.lastClaimAt, ctx.now - tutorialIdleGiftMs(ctx.content));
  const next: PlayerState = { ...withSeen(state, TUTORIAL_IDLE_GIFT_KEY), idle: { ...state.idle, lastClaimAt } };
  return ok(next, { reward: [], cost: [], meta: { giftedMs: state.idle.lastClaimAt - lastClaimAt } });
}
