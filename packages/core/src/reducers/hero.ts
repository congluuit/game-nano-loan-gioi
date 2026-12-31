// Đội hình và cài đặt trận: place, remove, set_lineup, set_speed, set_auto. Chiến dịch (win_stage...) ở campaign.ts, tiến trình tướng ở progression.ts.
// Luật xếp trận giữ nguyên từ store client cũ (apps/game/src/app/store.ts trước đây). Từ mọi lệnh xếp trận nhận khóa
// đội (lineups.ts), không ghi là đội chiến dịch. Từ tướng đang đi công tác không đặt vào đội được (đã đứng sẵn thì dời ô được).
import { GRID_CELLS, MAX_ON_FIELD } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx } from '../ctx';
import { isLineupKey, lineupOf, withLineup } from '../lineups';
import type { LineupKey } from '../lineups';
import type { PlayerState, Slot } from '../state';
import { MULTI_KEYS, MULTI_TEAMS, multiClash } from '../multiTeams';
import { heroAway } from './expedition';
import { fail, isInt, ok } from './util';

export const GEM_ITEM = 'kimcuong';

/** Tướng đang Đi Công Tác không vào đội hình nào cho tới khi nhận về. */
const AWAY = 'Tướng đang đi công tác, nhận về rồi mới xếp trận được';

/** Khóa đội của lệnh (mặc định chiến dịch); khóa sai thì null. */
function keyOf(lineup: unknown, ctx: Ctx): LineupKey | null {
  if (lineup === undefined) return 'campaign';
  return isLineupKey(lineup, ctx.content) ? lineup : null;
}

/**
 * Đặt tướng vào ô: ô trống thì đặt mới hoặc dời; ô có người thì đổi chỗ nếu tướng đang trên sân,
 * không thì thay thế người đang đứng. Tối đa MAX_ON_FIELD tướng. Đặt vào đúng ô đang đứng thì không đổi gì.
 */
export function place(state: PlayerState, cmd: Extract<Command, { kind: 'place' }>, ctx: Ctx) {
  const { heroId, cell } = cmd;
  const key = keyOf(cmd.lineup, ctx);
  if (!key) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!state.heroes[heroId]) return fail(`Không có tướng ${heroId}`);
  if (!isInt(cell) || cell < 0 || cell >= GRID_CELLS) return fail(`Ô ${cell} không hợp lệ`);
  const lineup = lineupOf(state, key);
  if (!lineup.some(s => s.heroId === heroId) && heroAway(state, heroId)) return fail(AWAY);
  const clash = multiClash(state, key, heroId, ctx.content);
  if (clash) return fail(clash);
  const mine = lineup.find(s => s.heroId === heroId);
  const other = lineup.find(s => s.cell === cell);
  if (other && other.heroId === heroId) return ok(state, { reward: [], cost: [], meta: { changed: false } });
  if (!mine && !other && lineup.length >= MAX_ON_FIELD) return fail(`Tối đa ${MAX_ON_FIELD} tướng trên sân`);
  let next: Slot[];
  if (mine && other) {
    next = lineup.map(s => s.heroId === heroId ? { ...s, cell } : s.heroId === other.heroId ? { ...s, cell: mine.cell } : s);
  } else if (mine) {
    next = lineup.map(s => s.heroId === heroId ? { ...s, cell } : s);
  } else if (other) {
    next = lineup.map(s => s.heroId === other.heroId ? { heroId, cell } : s);
  } else {
    next = [...lineup, { heroId, cell }];
  }
  return ok(withLineup(state, key, next), { reward: [], cost: [], meta: { changed: true } });
}

/** Bỏ tướng khỏi sân. Tướng không ở trên sân thì không đổi gì. */
export function remove(state: PlayerState, cmd: Extract<Command, { kind: 'remove' }>, ctx: Ctx) {
  const key = keyOf(cmd.lineup, ctx);
  if (!key) return fail(`Đội ${String(cmd.lineup)} không có`);
  const lineup = lineupOf(state, key);
  if (!lineup.some(s => s.heroId === cmd.heroId)) return ok(state, { reward: [], cost: [], meta: { changed: false } });
  return ok(withLineup(state, key, lineup.filter(s => s.heroId !== cmd.heroId)), { reward: [], cost: [], meta: { changed: true } });
}

/** Thay cả đội (mô tả ở commands.ts). */
export function setLineup(state: PlayerState, cmd: Extract<Command, { kind: 'set_lineup' }>, ctx: Ctx) {
  const key = keyOf(cmd.lineup, ctx);
  if (!key || cmd.lineup === undefined) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!Array.isArray(cmd.slots)) return fail('set_lineup cần danh sách ô');
  if (cmd.slots.length > MAX_ON_FIELD) return fail(`Tối đa ${MAX_ON_FIELD} tướng trên sân`);
  const heroes = new Set<string>();
  const cells = new Set<number>();
  for (const s of cmd.slots) {
    if (!s || typeof s.heroId !== 'string' || !state.heroes[s.heroId]) return fail(`Không có tướng ${String(s?.heroId)}`);
    if (!isInt(s.cell) || s.cell < 0 || s.cell >= GRID_CELLS) return fail(`Ô ${String(s.cell)} không hợp lệ`);
    if (heroAway(state, s.heroId)) return fail(AWAY);
    const clash = multiClash(state, key, s.heroId, ctx.content);
    if (clash) return fail(clash);
    if (heroes.has(s.heroId)) return fail(`Tướng ${s.heroId} bị xếp hai lần`);
    if (cells.has(s.cell)) return fail(`Hai tướng cùng đứng ô ${s.cell}`);
    heroes.add(s.heroId);
    cells.add(s.cell);
  }
  const next = cmd.slots.map(s => ({ heroId: s.heroId, cell: s.cell }));
  return ok(withLineup(state, key, next), { reward: [], cost: [], meta: { changed: true } });
}

/** Xếp cả ba đội của một nhóm (mô tả ở commands.ts). Dời tướng giữa hai đội cũng đi qua đây để không lúc nào trùng. */
export function setMultiTeams(state: PlayerState, cmd: Extract<Command, { kind: 'set_multi_teams' }>, ctx: Ctx) {
  const keys = cmd.side === 'attack' || cmd.side === 'defense' ? MULTI_KEYS[cmd.side] : null;
  if (!keys) return fail(`Nhóm đội ${String(cmd.side)} không có`);
  if (!Array.isArray(cmd.teams) || cmd.teams.length !== MULTI_TEAMS || !cmd.teams.every(t => Array.isArray(t))) return fail('Cần đủ ba đội');
  const all = cmd.teams.flat().map(s => s?.heroId);
  const dup = all.find((id, i) => all.indexOf(id) !== i);
  if (dup !== undefined) return fail(`${ctx.content.sim.heroes[dup]?.name ?? String(dup)} bị xếp vào hai đội`);
  let next: PlayerState = keys.reduce((s, k) => withLineup(s, k, []), state);
  for (const [i, slots] of cmd.teams.entries()) {
    if (!slots.length) continue;
    // Đội 1 trống nghĩa là dùng đội chiến dịch, nên tướng chiến dịch cũng không được nằm ở đội 2, 3.
    const r = setLineup(next, { kind: 'set_lineup', lineup: keys[i]!, slots }, ctx);
    if (!r.ok) return r;
    next = r.state;
  }
  return ok(next, { reward: [], cost: [], meta: { changed: true } });
}

export function setSpeed(state: PlayerState, cmd: Extract<Command, { kind: 'set_speed' }>, _ctx: Ctx) {
  if (cmd.speed !== 1 && cmd.speed !== 2 && cmd.speed !== 3) return fail(`Tốc độ ${cmd.speed} không hợp lệ`);
  if (state.settings.speed === cmd.speed) return ok(state, { reward: [], cost: [] });
  return ok({ ...state, settings: { ...state.settings, speed: cmd.speed } }, { reward: [], cost: [] });
}

export function setAuto(state: PlayerState, cmd: Extract<Command, { kind: 'set_auto' }>, _ctx: Ctx) {
  if (typeof cmd.auto !== 'boolean') return fail('set_auto cần giá trị đúng hoặc sai');
  if (state.settings.auto === cmd.auto) return ok(state, { reward: [], cost: [] });
  return ok({ ...state, settings: { ...state.settings, auto: cmd.auto } }, { reward: [], cost: [] });
}
