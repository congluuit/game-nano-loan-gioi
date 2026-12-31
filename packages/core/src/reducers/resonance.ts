// Cộng Hưởng Thiên Thư; quy ước dữ liệu ở resonance.ts của @nxt/data.
//   - resonanceOpen: số ô đang mở theo chương đang đánh (chương của ải campaign.cleared + 1).
//   - resonancePillars: Năm Trụ, các tướng sở hữu cấp lưu cao nhất không nằm trong ô Cộng Hưởng đang mở (cấp bằng nhau thì sao cao
//     hơn, rồi thứ tự heroOrder).
//   - resonanceLevel: cấp hiệu dụng của tướng trong ô đang mở (cấp thấp nhất Năm Trụ khi đủ trụ), không ở ô thì null. heroInput dùng.
//   - inResonance: tướng nằm trong ô đang mở (khóa lên cấp, đột phá, đặt lại ở progression.ts).
//   - resonanceView: trạng thái cho màn Cộng Hưởng.
//   - resonance_set: đặt, dời, thay, gỡ tướng ở một ô (luật ở commands.ts). state.resonance lưu theo chỉ số ô, '' là trống, cắt
//     đuôi rỗng; ô từ resonanceOpen trở đi (chưa mở) giữ nguyên.
import { resonanceMaxSlots, resonanceNextSlots, resonanceSlotCount } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { fail, isInt, ok } from './util';

/** Chương đang đánh (chương của ải kế tiếp). */
function currentChapter(state: PlayerState, content: GameContent): number {
  return content.stageChapter(Math.min(content.maxStage, state.campaign.cleared + 1));
}

/** Số ô Cộng Hưởng đang mở (0 khi tính năng chưa mở). */
export function resonanceOpen(state: PlayerState, content: GameContent): number {
  if (!isUnlocked(content.resonance.feature, state, content)) return 0;
  return resonanceSlotCount(currentChapter(state, content), content.resonance);
}

/** Tướng trong các ô đang mở (bỏ ô trống, bỏ tướng không còn sở hữu). */
function slotted(state: PlayerState, content: GameContent): HeroId[] {
  const open = resonanceOpen(state, content);
  return (state.resonance ?? []).slice(0, open).filter(id => !!id && !!state.heroes[id]);
}

export function inResonance(state: PlayerState, heroId: HeroId, content: GameContent): boolean {
  return slotted(state, content).includes(heroId);
}

/** Năm Trụ (có thể ít hơn content.resonance.pillars khi chưa đủ tướng). */
export function resonancePillars(state: PlayerState, content: GameContent): HeroId[] {
  const inSlot = new Set(slotted(state, content));
  const order = new Map(content.heroOrder.map((id, i) => [id, i]));
  return Object.entries(state.heroes)
    .filter(([id]) => !inSlot.has(id) && order.has(id))
    .sort(([a, ha], [b, hb]) => hb.level - ha.level || hb.star - ha.star || order.get(a)! - order.get(b)!)
    .slice(0, content.resonance.pillars)
    .map(([id]) => id);
}

/** Cấp thấp nhất Năm Trụ; chưa đủ trụ thì 0. */
export function resonancePillarLevel(state: PlayerState, content: GameContent): number {
  const pillars = resonancePillars(state, content);
  if (pillars.length < content.resonance.pillars) return 0;
  return Math.min(...pillars.map(id => state.heroes[id]!.level));
}

/** Cấp hiệu dụng của tướng trong ô Cộng Hưởng đang mở; không ở ô (hay chưa đủ trụ) thì null. */
export function resonanceLevel(state: PlayerState, heroId: HeroId, content: GameContent): number | null {
  if (!inResonance(state, heroId, content)) return null;
  const lv = resonancePillarLevel(state, content);
  return lv > 0 ? lv : null;
}

export interface ResonanceView {
  unlocked: boolean;
  /** Chữ khóa khi chưa mở (rỗng khi mở). */
  lock: string;
  pillars: HeroId[];
  /** Cấp thấp nhất Năm Trụ (0 khi chưa đủ trụ). */
  level: number;
  /** Số ô đang mở. */
  open: number;
  /** Tổng số ô khi mở hết. */
  max: number;
  /** Mốc mở ô kế tiếp (null là đã mở hết). */
  next: { chapter: number; count: number } | null;
  /** Tướng theo ô đang mở (null là ô trống), dài open. */
  slots: (HeroId | null)[];
  /** Tướng đặt được vào ô: sở hữu, từ minStar sao, không là trụ, chưa ở ô. */
  candidates: HeroId[];
  minStar: number;
}

export function resonanceView(state: PlayerState, ctx: { now: number; content: GameContent }): ResonanceView {
  const { content } = ctx;
  const d = content.resonance;
  const unlocked = isUnlocked(d.feature, state, content);
  const open = resonanceOpen(state, content);
  const slots: (HeroId | null)[] = [];
  for (let i = 0; i < open; i++) {
    const id = state.resonance?.[i];
    slots.push(id && state.heroes[id] ? id : null);
  }
  const pillars = resonancePillars(state, content);
  const inSlot = new Set(slots.filter((x): x is HeroId => !!x));
  const pillarSet = new Set(pillars);
  const candidates = content.heroOrder.filter(id => {
    const h = state.heroes[id];
    return !!h && h.star >= d.minStar && !pillarSet.has(id) && !inSlot.has(id);
  });
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content),
    pillars, level: resonancePillarLevel(state, content), open, max: resonanceMaxSlots(d),
    next: resonanceNextSlots(currentChapter(state, content), d), slots, candidates, minStar: d.minStar
  };
}

/** state.resonance mới: chép các ô, '' là trống, cắt đuôi rỗng. */
function packSlots(slots: string[]): HeroId[] {
  const out = slots.map(id => id || '');
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

const heroName = (ctx: Ctx, heroId: HeroId) => ctx.content.sim.heroes[heroId]?.name ?? heroId;

export function resonanceSet(state: PlayerState, cmd: Extract<Command, { kind: 'resonance_set' }>, ctx: Ctx) {
  const { content } = ctx;
  const d = content.resonance;
  if (!isUnlocked(d.feature, state, content)) return fail(unlockLabel(d.feature, content));
  const open = resonanceOpen(state, content);
  if (!isInt(cmd.slot) || cmd.slot < 0) return fail('Ô Cộng Hưởng không hợp lệ');
  if (cmd.slot >= open) return fail(`Ô ${cmd.slot + 1} chưa mở (đang mở ${open} ô)`);
  // Ô đang lưu tướng không còn sở hữu coi như trống.
  const slots: string[] = Array.from({ length: Math.max(open, state.resonance?.length ?? 0) }, (_, i) => {
    const id = state.resonance?.[i];
    return id && state.heroes[id] ? id : '';
  });
  const cur = slots[cmd.slot]!;

  if (cmd.heroId === null) {
    if (!cur) return fail('Ô này đang trống');
    slots[cmd.slot] = '';
    const next = { ...state, resonance: packSlots(slots) };
    return ok(next, { reward: [], cost: [], meta: { level: state.heroes[cur]!.level } });
  }

  const heroId = cmd.heroId;
  const h = state.heroes[heroId];
  if (!h) return fail(`Chưa sở hữu tướng ${heroName(ctx, heroId)}`);
  if (cur === heroId) return fail(`${heroName(ctx, heroId)} đã ở ô này`);
  if (h.star < d.minStar) return fail(`Cần ${d.minStar} sao để vào ô Cộng Hưởng`);
  const pillars = resonancePillars(state, content);
  if (pillars.includes(heroId)) return fail(`${heroName(ctx, heroId)} đang là một trong Năm Trụ`);
  if (pillars.length < d.pillars) return fail(`Cần đủ ${d.pillars} tướng làm Năm Trụ`);

  const from = slots.indexOf(heroId);
  if (from >= 0) slots[from] = '';
  slots[cmd.slot] = heroId;
  const next = { ...state, resonance: packSlots(slots) };
  return ok(next, { reward: [], cost: [], meta: { level: resonanceLevel(next, heroId, content) ?? h.level } });
}
