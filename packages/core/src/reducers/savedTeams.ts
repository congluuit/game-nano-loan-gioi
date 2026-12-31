// Lưu nhiều đội: mỗi khóa đội (LineupKey) có SAVED_TEAMS ô đội có tên. Lưu chép đội đang xếp của khóa
// đó vào một ô; Dùng chép ô đó ngược lại thành đội đang xếp (qua cùng luật với set_lineup: tướng phải sở hữu, không đi công tác).
// Tướng trong ô đã bị phân rã hay đang đi công tác thì bị bỏ khi dùng, báo số người bị bỏ trong meta.dropped.
// Nhánh savedTeams tùy chọn nên không tăng STATE_VERSION (save cũ không có nhánh là chưa lưu đội nào).
import { GRID_CELLS, MAX_ON_FIELD } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx } from '../ctx';
import { isLineupKey, lineupOf, withLineup } from '../lineups';
import type { LineupKey } from '../lineups';
import type { PlayerState, SavedTeam, Slot } from '../state';
import { multiClash } from '../multiTeams';
import { heroAway } from './expedition';
import { fail, isInt, ok } from './util';

/** Số ô đội lưu được cho mỗi chế độ. */
export const SAVED_TEAMS = 3;
/** Tên đội dài nhất (ký tự). */
export const TEAM_NAME_MAX = 16;

/** Tên mặc định của ô i (đếm từ 0). */
export const defaultTeamName = (i: number) => `Đội ${i + 1}`;

/** Các ô đội đã lưu của khóa key, đủ SAVED_TEAMS phần tử (ô chưa lưu là null). */
export function savedTeamsOf(state: PlayerState, key: LineupKey): Array<SavedTeam | null> {
  const raw = state.savedTeams?.[key];
  const list = Array.isArray(raw) ? raw : [];
  // Save nhập từ máy chỉ qua migrate kiểu chung nên đọc phòng thủ: ô sai hình coi như chưa lưu.
  const okTeam = (t: unknown): t is SavedTeam => !!t && typeof (t as SavedTeam).name === 'string' && Array.isArray((t as SavedTeam).slots);
  return Array.from({ length: SAVED_TEAMS }, (_, i) => (okTeam(list[i]) ? list[i]! : null));
}

const keyOk = (k: unknown, ctx: Ctx): k is LineupKey => isLineupKey(k, ctx.content);
const indexOk = (i: unknown): i is number => isInt(i) && (i as number) >= 0 && (i as number) < SAVED_TEAMS;

function cleanName(name: unknown, i: number): string | null {
  if (name === undefined) return defaultTeamName(i);
  if (typeof name !== 'string') return null;
  const t = name.replace(/\s+/g, ' ').trim();
  if (!t) return defaultTeamName(i);
  return [...t].length > TEAM_NAME_MAX ? null : t;
}

function withSaved(state: PlayerState, key: LineupKey, i: number, team: SavedTeam | null): PlayerState {
  const list = savedTeamsOf(state, key);
  list[i] = team;
  // Bỏ ô rỗng cuối để save gọn; giữa có thể null.
  while (list.length && list[list.length - 1] === null) list.pop();
  const saved = { ...(state.savedTeams ?? {}) };
  if (list.length) saved[key] = list;
  else delete saved[key];
  return { ...state, savedTeams: saved };
}

/** Lưu đội đang xếp của khóa lineup vào ô index (đè ô cũ), name không ghi thì giữ tên cũ hoặc tên mặc định. */
export function saveTeam(state: PlayerState, cmd: Extract<Command, { kind: 'save_team' }>, ctx: Ctx) {
  if (!keyOk(cmd.lineup, ctx)) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!indexOk(cmd.index)) return fail(`Ô đội ${String(cmd.index)} không hợp lệ`);
  const slots = lineupOf(state, cmd.lineup);
  if (!slots.length) return fail('Đội đang trống, xếp tướng rồi mới lưu được');
  const old = savedTeamsOf(state, cmd.lineup)[cmd.index];
  const name = cmd.name === undefined && old ? old.name : cleanName(cmd.name, cmd.index);
  if (name === null) return fail(`Tên đội tối đa ${TEAM_NAME_MAX} ký tự`);
  const team: SavedTeam = { name, slots: slots.map(s => ({ heroId: s.heroId, cell: s.cell })) };
  return ok(withSaved(state, cmd.lineup, cmd.index, team), { reward: [], cost: [] });
}

/** Dùng ô index làm đội đang xếp của khóa lineup. Tướng không còn dùng được thì bỏ (meta.dropped). */
export function loadTeam(state: PlayerState, cmd: Extract<Command, { kind: 'load_team' }>, ctx: Ctx) {
  if (!keyOk(cmd.lineup, ctx)) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!indexOk(cmd.index)) return fail(`Ô đội ${String(cmd.index)} không hợp lệ`);
  const team = savedTeamsOf(state, cmd.lineup)[cmd.index];
  if (!team) return fail('Ô đội này chưa lưu');
  const seenH = new Set<string>(), seenC = new Set<number>();
  const next: Slot[] = [];
  for (const s of team.slots) {
    if (next.length >= MAX_ON_FIELD) break;
    if (!s || typeof s.heroId !== 'string' || !state.heroes[s.heroId] || heroAway(state, s.heroId) || multiClash(state, cmd.lineup, s.heroId, ctx.content)) continue;
    if (!isInt(s.cell) || s.cell < 0 || s.cell >= GRID_CELLS || seenH.has(s.heroId) || seenC.has(s.cell)) continue;
    seenH.add(s.heroId);
    seenC.add(s.cell);
    next.push({ heroId: s.heroId, cell: s.cell });
  }
  if (!next.length) return fail('Mọi tướng của đội này đang bận hoặc không còn');
  return ok(withLineup(state, cmd.lineup, next), { reward: [], cost: [], meta: { dropped: team.slots.length - next.length } });
}

/** Đổi tên ô đội đã lưu. */
export function renameTeam(state: PlayerState, cmd: Extract<Command, { kind: 'rename_team' }>, ctx: Ctx) {
  if (!keyOk(cmd.lineup, ctx)) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!indexOk(cmd.index)) return fail(`Ô đội ${String(cmd.index)} không hợp lệ`);
  const team = savedTeamsOf(state, cmd.lineup)[cmd.index];
  if (!team) return fail('Ô đội này chưa lưu');
  const name = cleanName(cmd.name, cmd.index);
  if (name === null) return fail(`Tên đội tối đa ${TEAM_NAME_MAX} ký tự`);
  return ok(withSaved(state, cmd.lineup, cmd.index, { ...team, name }), { reward: [], cost: [] });
}

/** Xóa ô đội đã lưu (đội đang xếp không đổi). */
export function clearTeam(state: PlayerState, cmd: Extract<Command, { kind: 'clear_team' }>, ctx: Ctx) {
  if (!keyOk(cmd.lineup, ctx)) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!indexOk(cmd.index)) return fail(`Ô đội ${String(cmd.index)} không hợp lệ`);
  if (!savedTeamsOf(state, cmd.lineup)[cmd.index]) return ok(state, { reward: [], cost: [] });
  return ok(withSaved(state, cmd.lineup, cmd.index, null), { reward: [], cost: [] });
}
