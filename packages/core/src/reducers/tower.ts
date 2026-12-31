// Tháp Thiên Thư và Tháp Phe; quy ước sinh tầng, luật, thưởng ở tower.ts của @nxt/data.
//   - towerView: trạng thái cho màn Tháp, màn Xếp trận và màn trận (tầng đã qua, tầng kế, luật, đội vi phạm gì, đánh được không).
//   - tower_win: thắng tầng kế của một tháp (kiểm mở khóa, ngày mở của Tháp Phe, đúng tầng, đội qua luật), nhận thưởng đã gộp mốc.
//   - dev_set_tower: đặt tầng đã qua.
// Tháp chính dùng đội lineups.tower (khóa 'tower'), Tháp Phe phe X dùng tower.factionLineups[X] (khóa 'faction:X').
import { checkLineup } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { factionTowerFloor, factionTowerOpen, isoWeekday, MAIN_TOWER, towerFloor } from '@nxt/data';
import type { TowerFloorDef, TowerId } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { factionLineupKey, lineupOf } from '../lineups';
import type { LineupKey } from '../lineups';
import type { PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { boostReward, eventDropMult } from './events';
import { grant } from './items';
import { fail, isInt, ok } from './util';

/** Một tháp (chính hoặc một Tháp Phe) nhìn từ màn hình. */
export interface TowerTrackView {
  /** MAIN_TOWER hoặc id phe. */
  id: TowerId;
  /** Id phe của Tháp Phe, tháp chính là null. */
  faction: string | null;
  /** Tính năng đã mở (tower hoặc tower_faction). */
  unlocked: boolean;
  /** Hôm nay mở (tháp chính luôn mở). */
  open: boolean;
  /** Thứ trong tuần mở (ISO 1 đến 7); tháp chính rỗng. */
  days: number[];
  /** Tầng cao nhất đã qua. */
  floor: number;
  /** Số tầng tối đa; null là vô tận (tháp chính). */
  maxFloor: number | null;
  /** Tầng kế (floor + 1); null khi đã leo hết. */
  next: TowerFloorDef | null;
  /** Khóa đội của tháp (lineups.ts). */
  lineup: LineupKey;
  /** Câu báo vi phạm luật của tầng kế với đội hiện tại (checkLineup); thêm câu khi đội rỗng. */
  violations: string[];
  /** Mở khóa, mở hôm nay, còn tầng, đội có người và không vi phạm. */
  canFight: boolean;
  /** Lý do không đánh được để UI hiện ("Mở ở ải 2-10", "Mở thứ Hai, thứ Bảy, Chủ Nhật", "Đã leo hết"); rỗng khi đánh được hoặc chỉ vướng đội. */
  lock: string;
}

export interface TowerView {
  main: TowerTrackView;
  factions: TowerTrackView[];
  /** Thứ trong tuần ISO của ngày game hiện tại. */
  weekday: number;
  /** Ngày game hiện tại (YYYY-MM-DD). */
  day: string;
}

const DAY_NAMES = ['', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ Nhật'];

/** Đội của khóa key dạng đầu vào cho checkLineup (chỉ cần tướng, ô, cấp). */
export function lineupUnits(state: PlayerState, key: LineupKey): UnitInput[] {
  return lineupOf(state, key).map(s => ({ heroId: s.heroId, cell: s.cell, level: state.heroes[s.heroId]?.level ?? 1 }));
}

function track(
  state: PlayerState, content: GameContent, id: TowerId, faction: string | null, unlocked: boolean, unlockText: string,
  open: boolean, days: number[], floor: number, maxFloor: number | null, next: TowerFloorDef | null
): TowerTrackView {
  const lineup: LineupKey = faction ? factionLineupKey(faction) : 'tower';
  const units = lineupUnits(state, lineup);
  const violations = next ? checkLineup(units, next.rules, content.sim) : [];
  if (units.length === 0) violations.unshift('Chưa xếp tướng nào cho tháp này.');
  const lock = !unlocked ? unlockText : !open ? `Mở ${days.map(d => DAY_NAMES[d]).join(', ')}` : !next ? 'Đã leo hết' : '';
  return { id, faction, unlocked, open, days, floor, maxFloor, next, lineup, violations, canFight: lock === '' && violations.length === 0, lock };
}

/** Trạng thái tháp lúc now. Hàm thuần. */
export function towerView(state: PlayerState, opts: { now: number; content: GameContent }): TowerView {
  const { content } = opts;
  const day = dayKey(opts.now, content.economy.daily);
  const weekday = isoWeekday(day);
  const mainFloor = state.tower.floor;
  const main = track(
    state, content, MAIN_TOWER, null, isUnlocked(content.tower.feature, state, content), unlockLabel(content.tower.feature, content),
    true, [], mainFloor, null, towerFloor(mainFloor + 1, content.tower)
  );
  const ft = content.factionTowers;
  const fUnlocked = isUnlocked(ft.feature, state, content);
  const fLabel = unlockLabel(ft.feature, content);
  const factions = ft.towers.map(t => {
    const floor = state.tower.factionFloors[t.faction] ?? 0;
    return track(
      state, content, t.faction, t.faction, fUnlocked, fLabel, t.days.includes(weekday), t.days, floor, ft.floors,
      factionTowerFloor(t.faction, floor + 1, ft)
    );
  });
  return { main, factions, weekday, day };
}

/** Tháp tower có tồn tại không: MAIN_TOWER hay id phe có trong faction_towers.json. */
export const towerExists = (tower: unknown, content: GameContent): tower is TowerId =>
  tower === MAIN_TOWER || content.factionTowers.towers.some(t => t.faction === tower);

/** Tầng đã qua của tháp tower. */
export const floorOf = (state: PlayerState, tower: TowerId) => (tower === MAIN_TOWER ? state.tower.floor : state.tower.factionFloors[tower] ?? 0);

/** State với tầng đã qua của tháp tower là floor. */
function withFloor(state: PlayerState, tower: TowerId, floor: number): PlayerState {
  const tw = state.tower;
  return { ...state, tower: tower === MAIN_TOWER ? { ...tw, floor } : { ...tw, factionFloors: { ...tw.factionFloors, [tower]: floor } } };
}

export function towerWin(state: PlayerState, cmd: Extract<Command, { kind: 'tower_win' }>, ctx: Ctx) {
  const content = ctx.content;
  if (!towerExists(cmd.tower, content)) return fail(`Không có tháp ${String(cmd.tower)}`);
  const main = cmd.tower === MAIN_TOWER;
  const feature = main ? content.tower.feature : content.factionTowers.feature;
  if (!isUnlocked(feature, state, content)) return fail(`Tháp ${unlockLabel(feature, content).toLowerCase()}`);
  if (!main) {
    const weekday = isoWeekday(dayKey(ctx.now, content.economy.daily));
    if (!factionTowerOpen(cmd.tower, weekday, content.factionTowers)) {
      const days = content.factionTowers.towers.find(t => t.faction === cmd.tower)!.days;
      return fail(`Tháp này hôm nay đóng, mở ${days.map(d => DAY_NAMES[d]).join(', ')}`);
    }
  }
  const done = floorOf(state, cmd.tower);
  if (!isInt(cmd.floor) || cmd.floor !== done + 1) return fail(`Phải đánh tầng ${done + 1}, nhận ${String(cmd.floor)}`);
  const def = main ? towerFloor(cmd.floor, content.tower) : factionTowerFloor(cmd.tower, cmd.floor, content.factionTowers);
  if (!def) return fail('Tháp này đã leo hết');
  const units = lineupUnits(state, main ? 'tower' : factionLineupKey(cmd.tower));
  if (units.length === 0) return fail('Chưa xếp tướng nào cho tháp này');
  const violations = checkLineup(units, def.rules, content.sim);
  if (violations.length > 0) return fail(violations.join(' '));
  // Sự kiện có boost drop đích tower (Tuần Leo Tháp) nhân thưởng tầng (tháp chính và Tháp Phe), làm tròn xuống.
  const reward = boostReward(def.reward, eventDropMult(ctx.now, 'tower', content)).filter(r => r.qty > 0);
  const granted = grant(withFloor(state, cmd.tower, cmd.floor), reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { floor: cmd.floor, milestone: def.milestone } });
}

export function devSetTower(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_tower' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_tower chỉ chạy ở bản dev');
  if (!towerExists(cmd.tower, ctx.content)) return fail(`Không có tháp ${String(cmd.tower)}`);
  const max = cmd.tower === MAIN_TOWER ? Infinity : ctx.content.factionTowers.floors;
  if (!isInt(cmd.floor) || cmd.floor < 0 || cmd.floor > max) {
    return fail(`Tầng phải là số nguyên từ 0${max === Infinity ? ' trở lên' : ` đến ${max}`}, nhận ${String(cmd.floor)}`);
  }
  return ok(withFloor(state, cmd.tower, cmd.floor), { reward: [], cost: [], meta: { floor: cmd.floor } });
}
