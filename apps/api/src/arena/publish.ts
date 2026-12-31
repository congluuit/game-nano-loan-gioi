// Hồ sơ gửi lên ArenaLadder và lệnh báo bên phòng thủ (hooks/arena.ts gọi).
//   - ladderEntry: người đã mở Đấu trường (ải arenaData.feature): tên, avatar, khung, đội phòng thủ đã tính chỉ số (teamInputOf của
//     lineups.defense, rỗng thì đội chiến dịch, bỏ tướng chưa sở hữu) và lực chiến đội đó. Chưa mở thì null (không vào ladder).
//     Linh Thú đang mang (petInputOf) thành pet của entry, power cộng petPower; không mang thì entry y như cũ.
//   - LadderSentStore: vân tay lần gửi thành công gần nhất (bảng ladder_pub trong SQLite của PlayerActor); chỉ gửi lại khi hồ sơ
//     hay đội đổi. Không có dòng là chưa chắc đã join: prepare gửi kèm entry.
//   - defendedCmd: lệnh arena_defended cho bên phòng thủ là người thật sau một lượt đã xét (resolve): win là người tấn công
//     thắng, delta 0 (bậc thang không có điểm), rank là hạng của bên phòng thủ sau lượt (đổi chỗ thì là hạng cũ của người tấn công).
import { activeFlag, arenaPower, defaultContent, hashString, isUnlocked, lineupOf, multiTeamInputs, petInputOf, petInputPower, stableStringify, teamInputOf } from '@nxt/core';
import type { Command, PlayerState } from '@nxt/core';
import { seatMulti } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { LadderEntry, LadderResolve } from '../objects/ladder-core';

export function ladderEntry(state: PlayerState, playerId: string): LadderEntry | null {
  const content = defaultContent();
  if (!isUnlocked(content.arena.feature, state, content)) return null;
  let slots = lineupOf(state, 'defense');
  if (!slots.length) slots = lineupOf(state, 'campaign');
  const team = teamInputOf(state, slots.filter(s => state.heroes[s.heroId] && content.sim.heroes[s.heroId]), content);
  const p = state.profile;
  const flag = activeFlag(state);
  const pet = team.length ? petInputOf(state, content) : undefined;
  // Đội 2, 3 chỉ gửi khi đang đứng trong ngưỡng ba đội, dưới đó không ai đánh tới bằng ba đội.
  const extra = seatMulti(state.arena.rank ?? 0) ? multiTeamInputs(state, 'defense', content)?.slice(1) : undefined;
  return {
    playerId, name: p.name, power: team.length ? Math.round(teamPower(team, content.sim)) + petInputPower(pet) : 0, team,
    ...(p.avatar ? { avatar: p.avatar } : {}), ...(p.frame ? { frame: p.frame } : {}), ...(flag ? { flag } : {}), ...(pet ? { pet } : {}),
    ...(extra ? { extra } : {})
  };
}

export const entryHash = (e: LadderEntry): string => hashString(stableStringify(e));

/** Vân tay lần gửi cuối (một dòng). */
export class LadderSentStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS ladder_pub (id INTEGER PRIMARY KEY, hash TEXT NOT NULL)');
  }

  get(): string | null {
    return this.sql.exec<{ hash: string }>('SELECT hash FROM ladder_pub WHERE id = 1').toArray()[0]?.hash ?? null;
  }

  put(hash: string): void {
    this.sql.exec('INSERT OR REPLACE INTO ladder_pub (id, hash) VALUES (1, ?)', hash);
  }

  clear(): void {
    this.sql.exec('DELETE FROM ladder_pub');
  }
}

/** Lệnh gửi bên phòng thủ sau lượt đã xét; bot, không có khóa hay ghế không còn thì null. */
export function defendedCmd(after: PlayerState, attackerId: string, res: LadderResolve, win: boolean, at: number): { defenderId: string; cmd: Command } | null {
  const d = res.defender;
  if (!d || d.kind !== 'player' || !d.id || d.id === attackerId || !(d.rank > 0)) return null;
  let power = 0;
  try { power = arenaPower(after, defaultContent()); } catch { power = 0; }
  return {
    defenderId: d.id,
    cmd: { kind: 'arena_defended', attackerId, attackerName: after.profile.name, attackerPower: power, win, delta: 0, at, rank: d.rank }
  };
}
