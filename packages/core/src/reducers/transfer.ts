// Truyền Công: đổi chéo cấp lưu và 4 ô trang bị giữa hai tướng đã sở hữu.
//   - transferPreview: xem trước cho TransferSheet (cấp mới, đồ hai bên, phần hoàn, lý do chặn, lực chiến trước và sau, đội sẽ thay).
//   - hero_transfer (heroTransfer): chạy đúng kế hoạch của transferPreview rồi cộng phần hoàn vào kho.
// Luật:
//   - Hai tướng đã sở hữu, khác nhau, không tướng nào ở ô Cộng Hưởng đang mở (tướng trong ô dùng cấp Năm Trụ, đổi cấp lưu thành cấp ảo).
//   - Đổi: cấp lưu (đột phá suy ra từ cấp), món ở ô 0 đến 3 (món mang theo cường hóa, owner đổi theo). Không đổi: sao, thức tỉnh,
//     Siêu Việt, ascended, artifactLv, ô 4.
//   - Bên nhận có trần sao (levelCap) thấp hơn cấp nhận thì về trần; phần vàng, kinh nghiệm, Đá Đột Phá từ trần tới cấp nhận hoàn vào
//     kho, bằng resetRefund(cấp nhận) trừ resetRefund(trần) (cùng công thức Đặt Lại). Tổng resetRefund hai tướng cộng phần hoàn
//     không đổi, nên lệnh không làm mất hay sinh thêm tài nguyên.
//   - Đi Công Tác không chặn: thưởng chốt lúc gửi và yêu cầu chỉ xét phe, vai (expeditionMet), không xét cấp. Tướng nhận đang đi
//     công tác thì không thay vào đội nào (place cũng từ chối tướng đang đi), lệnh vẫn chạy.
//   - lineups: thay from bằng to cùng ô ở mọi đội có from mà chưa có to (LINEUP_KEYS và tower.factionLineups). Đội Tháp Phe chỉ thay khi
//     to cùng phe với tháp, tránh tạo đội phạm luật phe.
//   - Miễn phí, không giới hạn lượt. Hai bên cùng cấp và đều không mặc đồ thì từ chối (không có gì để truyền).
//   -: Binh Khí Bản Mệnh là của riêng tướng như Bảo Vật, không đổi chéo; sao không đổi nên điều kiện mở vẫn giữ, không hoàn
//     gì. Thiên Phú ở lại tướng; cấp mới không đủ cấp mở hay điểm có ít hơn điểm đã dùng thì xóa nút của tướng đó (talentFitLevel,
//     như đặt lại miễn phí; Thiên Phú không tiêu vật phẩm nên không mất tài nguyên).
import { EQUIP_SLOTS, mergeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { heroInput } from '../heroInput';
import { factionLineupKey, LINEUP_KEYS, lineupFaction, lineupOf, withLineup } from '../lineups';
import type { LineupKey } from '../lineups';
import type { EquipId, HeroId, PlayerState } from '../state';
import { heroAway } from './expedition';
import { grant } from './items';
import { levelCap, resetRefund } from './progression';
import { inResonance } from './resonance';
import { talentFitLevel } from './talent';
import { fail, ok } from './util';

/** Số ô trang bị được đổi (Vũ Khí, Giáp, Mũ, Giày). */
const SLOTS = EQUIP_SLOTS.length;

/** Một bên của Truyền Công trong bản xem trước. */
export interface TransferSide {
  heroId: HeroId;
  /** Cấp lưu trước và sau. */
  level: number;
  newLevel: number;
  /** Trần cấp theo sao của tướng này. */
  cap: number;
  /** Cấp nhận được vượt trần (newLevel đã về trần, phần dư nằm trong refund của bản xem trước). */
  capped: boolean;
  /** 4 ô trang bị trước và sau (id món hoặc null), theo thứ tự EQUIP_SLOTS. */
  equip: (EquipId | null)[];
  newEquip: (EquipId | null)[];
  /** Lực chiến một mình (teamPower của đội chỉ có tướng này, không tính trận pháp, duyên với đồng đội) trước và sau. */
  powerBefore: number;
  powerAfter: number;
  /** Thiên Phú của tướng này bị xóa vì cấp mới không đủ (UI nhắc trước khi truyền). */
  talentsCleared: boolean;
}

/** Một đội sẽ được thay from bằng to (lineups: true). */
export interface TransferLineupChange {
  key: LineupKey;
  cell: number;
}

export interface TransferPreview {
  /** Lệnh chạy được không; false thì reason là lý do (tiếng Việt, hiện thẳng ở UI). */
  ok: boolean;
  reason: string | null;
  /** Null khi chưa dựng được hai bên (tướng không có, chưa sở hữu, trùng nhau). */
  from: TransferSide | null;
  to: TransferSide | null;
  /** Phần hoàn vào kho khi vượt trần (gộp hai bên), rỗng khi không vượt. */
  refund: Reward;
  /** Các đội sẽ thay from bằng to nếu chọn "Thay vào đội". */
  lineups: TransferLineupChange[];
  /** Ghi chú về đội không thay được (tướng nhận đang đi công tác, đội Tháp Phe khác phe), null khi không có. */
  lineupNote: string | null;
}

const heroName = (content: GameContent, id: HeroId) => content.sim.heroes[id]?.name ?? id;

/** a trừ b theo từng vật phẩm, bỏ dòng không dương. */
function subtractReward(a: Reward, b: Reward): Reward {
  const left = new Map(mergeReward(a).map(r => [r.item, r.qty]));
  for (const r of mergeReward(b)) left.set(r.item, (left.get(r.item) ?? 0) - r.qty);
  return [...left].filter(([, qty]) => qty > 0).map(([item, qty]) => ({ item, qty }));
}

/** Lý do chặn, null khi hợp lệ. */
function transferBlock(state: PlayerState, from: unknown, to: unknown, content: GameContent): string | null {
  if (typeof from !== 'string' || typeof to !== 'string') return 'Cần chọn hai tướng';
  for (const id of [from, to]) {
    if (!content.sim.heroes[id]) return `Không có tướng ${id} trong game`;
    if (!state.heroes[id]) return `Chưa sở hữu tướng ${heroName(content, id)}`;
  }
  if (from === to) return 'Chọn tướng nhận khác tướng truyền';
  for (const id of [from, to]) {
    if (inResonance(state, id, content)) return `${heroName(content, id)} đang Cộng Hưởng, cấp theo Năm Trụ. Gỡ khỏi ô Cộng Hưởng trước.`;
  }
  return null;
}

/** 4 ô trang bị của tướng (thiếu thì null). */
const slotsOf = (state: PlayerState, id: HeroId): (EquipId | null)[] =>
  Array.from({ length: SLOTS }, (_, i) => state.heroes[id]!.equip[i] ?? null);

interface Plan {
  /** State sau khi đổi cấp, đồ (và đội nếu chọn), chưa cộng phần hoàn. */
  state: PlayerState;
  refund: Reward;
  fromLevel: number;
  toLevel: number;
  fromCap: number;
  toCap: number;
  lineups: TransferLineupChange[];
  lineupNote: string | null;
}

/** Cấp nhận về trần: [cấp mới, phần hoàn]. */
function capLevel(level: number, cap: number, content: GameContent): [number, Reward] {
  if (level <= cap) return [level, []];
  const p = content.progression;
  return [cap, subtractReward(resetRefund(level, p), resetRefund(cap, p))];
}

/** Các đội sẽ thay from bằng to, và ghi chú đội bỏ qua. */
function lineupChanges(state: PlayerState, from: HeroId, to: HeroId, content: GameContent): { changes: TransferLineupChange[]; note: string | null } {
  const keys: LineupKey[] = [...LINEUP_KEYS, ...Object.keys(state.tower.factionLineups).map(factionLineupKey)];
  const changes: TransferLineupChange[] = [];
  let skippedFaction = 0;
  for (const key of keys) {
    const slots = lineupOf(state, key);
    const slot = slots.find(s => s.heroId === from);
    if (!slot || slots.some(s => s.heroId === to)) continue;
    const f = lineupFaction(key);
    if (f !== null && content.sim.heroes[to]?.faction !== f) {
      skippedFaction++;
      continue;
    }
    changes.push({ key, cell: slot.cell });
  }
  if (changes.length > 0 && heroAway(state, to)) {
    return { changes: [], note: `${heroName(content, to)} đang đi công tác, không thay vào đội được` };
  }
  const note = skippedFaction > 0 ? `${skippedFaction} đội Tháp Phe giữ nguyên vì ${heroName(content, to)} khác phe` : null;
  return { changes, note };
}

function plan(state: PlayerState, from: HeroId, to: HeroId, lineups: boolean, content: GameContent): Plan | string {
  const block = transferBlock(state, from, to, content);
  if (block) return block;
  const p = content.progression;
  const a = state.heroes[from]!;
  const b = state.heroes[to]!;
  const ea = slotsOf(state, from);
  const eb = slotsOf(state, to);
  if (a.level === b.level && ea.every(x => x === null) && eb.every(x => x === null)) {
    return 'Hai tướng cùng cấp và đều không mặc đồ, không có gì để truyền';
  }
  const fromCap = levelCap(a.star, p);
  const toCap = levelCap(b.star, p);
  const [fromLevel, refundFrom] = capLevel(b.level, fromCap, content);
  const [toLevel, refundTo] = capLevel(a.level, toCap, content);
  const refund = mergeReward([...refundFrom, ...refundTo]);

  // Ô 0 đến 3 đổi chéo, ô 4 trở đi giữ. Owner đổi theo mọi món đang ghi owner là một trong hai tướng (hai phía luôn khớp).
  // Cắt đuôi null để mảng gọn như lúc mặc từng món (đổi đi đổi lại ra đúng mảng cũ).
  const swapEquip = (own: (EquipId | null)[], other: (EquipId | null)[]) => {
    const out = own.map((x, i) => (i < SLOTS ? other[i] ?? null : x));
    while (out.length > 0 && out[out.length - 1] === null) out.pop();
    return out;
  };
  const equipment = { ...state.equipment };
  for (const [id, eq] of Object.entries(state.equipment)) {
    if (eq.owner === from) equipment[id] = { ...eq, owner: to };
    else if (eq.owner === to) equipment[id] = { ...eq, owner: from };
  }
  const padded = (equip: (EquipId | null)[]) => (equip.length >= SLOTS ? equip : [...equip, ...Array<null>(SLOTS - equip.length).fill(null)]);
  let next: PlayerState = {
    ...state,
    equipment,
    heroes: {
      ...state.heroes,
      [from]: talentFitLevel({ ...a, level: fromLevel, equip: swapEquip(padded(a.equip), eb) }, content.sim.heroes[from]!.role, p),
      [to]: talentFitLevel({ ...b, level: toLevel, equip: swapEquip(padded(b.equip), ea) }, content.sim.heroes[to]!.role, p)
    }
  };
  const { changes, note } = lineupChanges(state, from, to, content);
  if (lineups) {
    for (const c of changes) next = withLineup(next, c.key, lineupOf(next, c.key).map(s => (s.heroId === from ? { heroId: to, cell: s.cell } : s)));
  }
  return { state: next, refund, fromLevel, toLevel, fromCap, toCap, lineups: changes, lineupNote: note };
}

/** Lực chiến một mình của tướng trong state. */
const soloPower = (state: PlayerState, id: HeroId, content: GameContent) => Math.round(teamPower([heroInput(state, id, 0, content)], content.sim));

/**
 * Xem trước Truyền Công từ from sang to. lineups ở bản xem trước luôn liệt kê đội sẽ thay (dùng cho ô "Thay vào đội"), lực chiến
 * sau tính trên state đã đổi. Chặn thì ok false, reason là lý do; from, to vẫn có khi hai tướng hợp lệ để UI hiện.
 */
export function transferPreview(state: PlayerState, from: HeroId, to: HeroId, content: GameContent): TransferPreview {
  const pl = plan(state, from, to, false, content);
  const side = (id: HeroId, after: PlayerState | null, newLevel: number, cap: number, recvLevel: number): TransferSide => ({
    heroId: id, level: state.heroes[id]!.level, newLevel, cap, capped: recvLevel > cap,
    equip: slotsOf(state, id), newEquip: after ? slotsOf(after, id) : slotsOf(state, id),
    powerBefore: soloPower(state, id, content), powerAfter: soloPower(after ?? state, id, content),
    talentsCleared: !!after && !!state.heroes[id]!.talents?.length && !after.heroes[id]!.talents
  });
  if (typeof pl === 'string') {
    const valid = typeof from === 'string' && typeof to === 'string' && from !== to
      && !!state.heroes[from] && !!state.heroes[to] && !!content.sim.heroes[from] && !!content.sim.heroes[to];
    const p = content.progression;
    const mk = (id: HeroId) => { const h = state.heroes[id]!; const cap = levelCap(h.star, p); return side(id, null, h.level, cap, h.level); };
    return { ok: false, reason: pl, from: valid ? mk(from) : null, to: valid ? mk(to) : null, refund: [], lineups: [], lineupNote: null };
  }
  const a = state.heroes[from]!, b = state.heroes[to]!;
  return {
    ok: true, reason: null,
    from: side(from, pl.state, pl.fromLevel, pl.fromCap, b.level),
    to: side(to, pl.state, pl.toLevel, pl.toCap, a.level),
    refund: pl.refund, lineups: pl.lineups, lineupNote: pl.lineupNote
  };
}

/** Lệnh hero_transfer (mô tả ở commands.ts, luật ở đầu file). meta: fromLevel, toLevel, lineups (số đội đã thay). */
export function heroTransfer(state: PlayerState, cmd: Extract<Command, { kind: 'hero_transfer' }>, ctx: Ctx) {
  const pl = plan(state, cmd.from, cmd.to, cmd.lineups === true, ctx.content);
  if (typeof pl === 'string') return fail(pl);
  const granted = grant(pl.state, pl.refund, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, {
    reward: pl.refund, cost: [],
    meta: { fromLevel: pl.fromLevel, toLevel: pl.toLevel, lineups: cmd.lineups === true ? pl.lineups.length : 0 }
  });
}
