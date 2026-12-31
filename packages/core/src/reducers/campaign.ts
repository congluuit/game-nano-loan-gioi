// Chiến dịch: win_stage, claim_chapter_chest, dev_set_cleared và chapterStatus cho màn bản đồ chương.
// Số liệu ở @nxt/data chapters.json (qua ctx.content.campaign, stageGold, stageIsBoss, stageFirstClear) và economy.stage.
import { mergeReward, stageNumber, worldNodeStages, WORLD_NODES } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { chapterReleaseLock, stageReleaseError } from '../release';
import type { PlayerState } from '../state';
import { GOLD_ITEM } from './idle';
import { grant } from './items';
import { fail, isInt, ok } from './util';

/**
 * Thắng ải. Lần đầu qua ải (stage > cleared) nhận đủ vàng kèm stageFirstClear và nâng cleared;
 * đánh lại chỉ nhận phần vàng theo economy.stage.replayGoldRate. Không cho nhảy quá cleared + 1.
 */
export function winStage(state: PlayerState, cmd: Extract<Command, { kind: 'win_stage' }>, ctx: Ctx) {
  const { stage } = cmd;
  const { maxStage, economy } = ctx.content;
  if (!isInt(stage) || stage < 1 || stage > maxStage) return fail(`Ải ${stage} không hợp lệ (1 đến ${maxStage})`);
  const cleared = state.campaign.cleared;
  if (stage > cleared + 1) return fail(`Chưa mở ải ${stage}, mới qua ải ${cleared}`);
  const firstClear = stage > cleared;
  // Chương chưa mở thì không qua được ải mới của chương đó (đánh lại ải đã qua vẫn được).
  const released = firstClear ? stageReleaseError(ctx.content, stage, ctx.now) : '';
  if (released) return fail(released);
  const baseGold = ctx.content.stageGold(stage);
  const reward: Reward = [];
  if (firstClear) {
    reward.push({ item: GOLD_ITEM, qty: baseGold });
    reward.push(...ctx.content.stageFirstClear(stage));
  } else {
    const gold = Math.round(baseGold * economy.stage.replayGoldRate);
    if (gold > 0) reward.push({ item: GOLD_ITEM, qty: gold });
  }
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next: PlayerState = firstClear
    ? { ...granted.state, campaign: { ...granted.state.campaign, cleared: stage } }
    : granted.state;
  return ok(next, { reward, cost: [], meta: { firstClear, stage } });
}

/**
 * Nhận rương chương mốc at (chapters.json chests). Từ chối chương không có, mốc không có rương, chưa qua ải mốc, đã nhận.
 * Nhận thì cấp thưởng qua grant và ghi số thứ tự toàn chiến dịch của ải mốc vào campaign.chestsClaimed.
 */
export function claimChapterChest(state: PlayerState, cmd: Extract<Command, { kind: 'claim_chapter_chest' }>, ctx: Ctx) {
  const { chapter, at } = cmd;
  const def = isInt(chapter) ? ctx.content.campaign.chapters.find(c => c.id === chapter) : undefined;
  if (!def) return fail(`Không có chương ${chapter}`);
  const chest = isInt(at) ? def.chests.find(c => c.at === at) : undefined;
  if (!chest) return fail(`Chương ${chapter} không có rương ở ải ${at}`);
  const stage = stageNumber(chapter, at);
  if (state.campaign.cleared < stage) return fail(`Chưa qua ải ${chapter}-${at}`);
  if (state.campaign.chestsClaimed.includes(stage)) return fail(`Đã nhận rương ải ${chapter}-${at}`);
  const granted = grant(state, chest.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next: PlayerState = {
    ...granted.state,
    campaign: { ...granted.state.campaign, chestsClaimed: [...granted.state.campaign.chestsClaimed, stage] }
  };
  return ok(next, { reward: chest.reward, cost: [], meta: { chapter, at, stage } });
}

export function devSetCleared(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_cleared' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_cleared chỉ chạy ở bản dev');
  const { maxStage } = ctx.content;
  if (!isInt(cmd.stage) || cmd.stage < 0 || cmd.stage > maxStage) return fail(`Ải ${cmd.stage} không hợp lệ (0 đến ${maxStage})`);
  return ok({ ...state, campaign: { ...state.campaign, cleared: cmd.stage } }, { reward: [], cost: [], meta: { cleared: cmd.stage } });
}

/** Một rương mốc của chương: ready là đã qua ải mốc và chưa nhận. */
export interface ChapterChestStatus { at: number; stage: number; reward: Reward; claimed: boolean; ready: boolean }

/** Trạng thái một chương cho màn bản đồ chương (UI không tự tính). */
export interface ChapterStatus {
  chapter: number;
  /** Số thứ tự toàn chiến dịch của ải đầu và ải cuối chương. */
  first: number;
  last: number;
  /** Số ải đã qua trong chương (0 đến stagesPerChapter). */
  clearedInChapter: number;
  /** Đã mở (qua hết chương trước). Chương chưa tới ngày mở thì false dù đã qua hết chương trước. */
  unlocked: boolean;
  /** Chương có hẹn giờ chưa tới ngày mở lúc now (bản đồ hiện khóa kèm ngày releaseAt). Không truyền now thì false. */
  releaseLocked: boolean;
  /** Mốc mở (ms) khi releaseLocked, null khi không khóa theo ngày. */
  releaseAt: number | null;
  /** Đã qua ải boss chương. */
  done: boolean;
  /** Ải đang đánh (cleared + 1) nếu nằm trong chương này, không thì null. */
  current: number | null;
  chests: ChapterChestStatus[];
}

/** Trạng thái chương chapter (1 đến số chương). Chương ngoài khoảng thì null. now để xét ngày mở chương hẹn giờ. */
export function chapterStatus(state: PlayerState, chapter: number, content: GameContent, now?: number): ChapterStatus | null {
  const def = content.campaign.chapters.find(c => c.id === chapter);
  if (!def) return null;
  const per = content.campaign.stagesPerChapter;
  const first = stageNumber(chapter, 1);
  const last = stageNumber(chapter, per);
  const cleared = state.campaign.cleared;
  const claimed = new Set(state.campaign.chestsClaimed);
  const releaseAt = now === undefined ? null : chapterReleaseLock(content, chapter, now);
  const releaseLocked = releaseAt !== null;
  const current = !releaseLocked && cleared + 1 >= first && cleared + 1 <= last ? cleared + 1 : null;
  return {
    chapter,
    first,
    last,
    clearedInChapter: Math.max(0, Math.min(per, cleared - first + 1)),
    unlocked: cleared >= first - 1 && !releaseLocked,
    releaseLocked,
    releaseAt,
    done: cleared >= last,
    current,
    chests: def.chests.map(ch => {
      const stage = stageNumber(chapter, ch.at);
      const got = claimed.has(stage);
      return { at: ch.at, stage, reward: ch.reward, claimed: got, ready: !got && cleared >= stage };
    })
  };
}

/** Một ải trong mốc tiểu thế giới. */
export interface NodeStageStatus { n: number; idx: number; label: string; cleared: boolean; current: boolean; boss: boolean; chapterBoss: boolean }

/**
 * Trạng thái một mốc tiểu thế giới để màn Chiến dịch xem trước thưởng, kể cả mốc chưa tới.
 * pendingFirstClear gộp vàng và thưởng lần đầu của các ải chưa qua trong mốc; chest là rương chương có ải mốc nằm trong mốc;
 * nextChest là rương chưa nhận gần nhất của chương tính từ ải đang đánh (stagesLeft là số ải còn phải qua, 0 là chờ nhận).
 */
export interface NodeStatus {
  chapter: number;
  node: number;
  kind: 'camp' | 'mini' | 'boss';
  stages: NodeStageStatus[];
  pendingFirstClear: Reward;
  chest: ChapterChestStatus | null;
  nextChest: { at: number; stagesLeft: number } | null;
  /** Đã tới: ải đầu mốc không quá ải đang đánh và chương đã mở. */
  reached: boolean;
  /** Đã qua cả ba ải. */
  done: boolean;
}

/** Trạng thái mốc node (1 đến 10) của chương chapter; ngoài khoảng thì null. now để xét chương khóa ngày như chapterStatus. */
export function nodeStatus(state: PlayerState, chapter: number, node: number, content: GameContent, now?: number): NodeStatus | null {
  const ch = chapterStatus(state, chapter, content, now);
  if (!ch || !isInt(node) || node < 1 || node > WORLD_NODES) return null;
  const cleared = state.campaign.cleared;
  const stages = worldNodeStages(node).map(idx => {
    const n = stageNumber(chapter, idx);
    const boss = content.stageIsBoss(n);
    return { n, idx, label: `${chapter}-${idx}`, cleared: n <= cleared, current: n === ch.current, boss, chapterBoss: idx === content.campaign.stagesPerChapter };
  });
  const pending: Reward = [];
  for (const s of stages) {
    if (s.cleared) continue;
    pending.push({ item: GOLD_ITEM, qty: content.stageGold(s.n) }, ...content.stageFirstClear(s.n));
  }
  const first = stages[0]!.n;
  const last = stages[stages.length - 1]!.n;
  const chest = ch.chests.find(c => c.stage >= first && c.stage <= last) ?? null;
  const open = ch.chests.find(c => !c.claimed);
  return {
    chapter,
    node,
    kind: node === WORLD_NODES ? 'boss' : stages.some(s => s.boss) ? 'mini' : 'camp',
    stages,
    pendingFirstClear: mergeReward(pending),
    chest,
    nextChest: open ? { at: open.at, stagesLeft: Math.max(0, open.stage - cleared) } : null,
    reached: ch.unlocked && first <= cleared + 1,
    done: last <= cleared
  };
}
