// Hook của: publish điểm Tháp và Giữ Cổng tuần lên SeasonLeaderboard sau lệnh thành công.
//   tower: tower.floor tăng (tower_win, submit_battle chế độ tháp, dev_set_tower) thì gửi tầng mới lên `tower:forever`.
//   campaign: bảng Vượt Ải (17.9, chỉ vinh danh, không thưởng). Điểm là campaignBoardScore(ải xa nhất, thời
//          gian thắng ải đó) của @nxt/data: ải xa hơn đứng trên, bằng ải thì thắng nhanh hơn đứng trên. Gửi khi campaign.cleared
//          tăng, hoặc khi đánh lại đúng ải xa nhất qua trận xác thực (meta.time) để phá kỷ lục thời gian. Người đã có tiến độ mà
//          chưa từng gửi (chưa có dòng lb_sent của campaign) thì gửi một lần ở lệnh thành công đầu tiên (thời gian không rõ).
//   power, lực chiến đội chiến dịch (trọn đời, giữ cao nhất), gửi khi nhánh tướng, đồ, đội, Linh Thú, kỹ năng bang đổi.
//   endless: bảng mùa Ải Vô Tận, state.endless lên tầng (submit_battle, endless_sweep) thì gửi campaignBoardScore(tầng, thời gian thắng
//          tầng đó; đi nhanh thì không rõ) lên mùa ghi trong state.
//   duel, số lượt thắng trọn của tuần tăng thì gửi duelBoardScore, đội là đội vừa thắng trọn ở mức chuẩn.
//   gate:  gate.runs tăng (gate_submit, submit_battle chế độ cổng) thì gửi điểm lượt (result.meta.score) lên tuần của lượt đó
//          (gate.run.week lúc mở lượt); bảng giữ điểm tốt nhất tuần.
// Chỉ gửi khi điểm cao hơn lần gửi thành công trước của cùng bảng và kỳ (bảng lb_sent trong SQLite của PlayerActor), nên mỗi
// lần đánh không phá kỷ lục không tốn một lần gọi DO. Kèm tên, avatar, khung từ profile, đội của chế độ và lực chiến đội đó.
// Bảng arena do hooks/arena.ts (api-arena-real) gửi, bảng boss do hooks/worldboss.ts (api-world-boss) gửi.
// Bảng là của cụm nhân vật (worldName(h.worldId..)). lb_sent nhớ theo tên bảng gồm cụm, nên gộp máy chủ (đổi cụm) thì
// lần phá kỷ lục kế tiếp gửi lại lên bảng cụm mới.
import { defaultContent, duelBattleInput, lineupOf, petInputOf, petInputPower, teamInputOf } from '@nxt/core';
import type { CmdResult, Command, LineupKey, PlayerState } from '@nxt/core';
import { teamPower } from '@nxt/sim';
import { campaignBoardScore, duelBoardScore } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import { boardName, boardPeriod, worldName } from '../../names';
import type { BoardSubmit } from '../board-core';
import type { CmdHook } from './types';

export interface BoardPublish {
  board: BoardId;
  period: string;
  entry: BoardSubmit;
}

/** Dòng gửi bảng của người chơi với đội key (đội rỗng thì đội fallback), bỏ tướng chưa sở hữu. */
export function boardEntryOf(state: PlayerState, playerId: string, score: number, key: LineupKey, now: number, fallback?: LineupKey): BoardSubmit {
  const content = defaultContent();
  let slots = lineupOf(state, key);
  if (!slots.length && fallback) slots = lineupOf(state, fallback);
  const team = teamInputOf(state, slots.filter(s => state.heroes[s.heroId] && content.sim.heroes[s.heroId]), content);
  // Linh Thú đang mang đi kèm đội (người khác xem đội thấy), lực chiến cộng như arenaPower.
  const pet = team.length ? petInputOf(state, content) : undefined;
  const entry: BoardSubmit = {
    playerId, name: state.profile.name, score, at: now, power: team.length ? Math.round(teamPower(team, content.sim)) + petInputPower(pet) : 0
  };
  if (state.profile.avatar) entry.avatar = state.profile.avatar;
  if (state.profile.frame) entry.frame = state.profile.frame;
  if (team.length) entry.team = team;
  if (pet) entry.pet = pet;
  return entry;
}

/** Những dòng cần gửi sau lệnh (chưa lọc theo lần gửi trước). */
export function leaderboardPublishes(before: PlayerState, after: PlayerState, result: CmdResult, playerId: string, now: number): BoardPublish[] {
  const out: BoardPublish[] = [];
  if (after.tower.floor > before.tower.floor) {
    out.push({ board: 'tower', period: boardPeriod('tower', now), entry: boardEntryOf(after, playerId, after.tower.floor, 'tower', now) });
  }
  const time = result.meta?.['time'];
  const stage = result.meta?.['stage'];
  const timed = typeof time === 'number' && Number.isFinite(time) && result.meta?.['win'] === true && stage === after.campaign.cleared;
  if (after.campaign.cleared > before.campaign.cleared || timed) {
    out.push(campaignPublish(after, playerId, now, timed ? time : undefined));
  }
  // Bảng Lực chiến (trọn đời): đội chiến dịch, gửi khi tướng, đồ, đội, Linh Thú hay kỹ năng bang đổi (lb_sent chỉ gửi khi cao hơn).
  if (after.heroes !== before.heroes || after.equipment !== before.equipment || after.lineups !== before.lineups || after.pets !== before.pets
    || after.guildSkills !== before.guildSkills || after.resonance !== before.resonance) {
    const entry = boardEntryOf(after, playerId, 0, 'campaign', now);
    if (entry.power && entry.power > 0) out.push({ board: 'power', period: boardPeriod('power', now), entry: { ...entry, score: entry.power } });
  }
  const climbed = after.endless;
  if (climbed && climbed.floor > 0 && (climbed.season !== before.endless?.season || climbed.floor > before.endless.floor)) {
    const won = typeof time === 'number' && Number.isFinite(time) && result.meta?.['win'] === true && result.meta['floor'] === climbed.floor;
    out.push({ board: 'endless', period: String(climbed.season), entry: boardEntryOf(after, playerId, campaignBoardScore(climbed.floor, won ? time : undefined), 'campaign', now) });
  }
  const duel = after.duel;
  if (duel?.last && duel.perfect > (before.duel?.week === duel.week ? before.duel.perfect : 0)) {
    const { pet: _pet, ...base } = boardEntryOf(after, playerId, duelBoardScore(duel.perfect, duel.lost), 'campaign', now);
    const content = defaultContent();
    const team = duelBattleInput(duel.last.team, duel.last.team, 0, content).left.units.map(u => ({ heroId: u.heroId, cell: u.cell, level: u.level, star: u.star }));
    out.push({ board: 'duel', period: boardPeriod('duel', now), entry: { ...base, team, power: Math.round(teamPower(team, content.sim)) } });
  }
  const score = result.meta?.['score'];
  if (after.gate.runs > before.gate.runs && typeof score === 'number' && Number.isFinite(score) && score > 0) {
    const week = before.gate.run?.week;
    const period = typeof week === 'number' ? String(week) : boardPeriod('gate', now);
    out.push({ board: 'gate', period, entry: boardEntryOf(after, playerId, score, 'gate', now, 'campaign') });
  }
  return out;
}

/** Dòng bảng Vượt Ải: điểm gộp ải xa nhất và thời gian thắng ải đó (campaignBoardScore), time thiếu là chậm nhất. */
export function campaignPublish(state: PlayerState, playerId: string, now: number, time?: number): BoardPublish {
  const score = campaignBoardScore(state.campaign.cleared, time);
  return { board: 'campaign', period: boardPeriod('campaign', now), entry: boardEntryOf(state, playerId, score, 'campaign', now) };
}

function ensureTable(sql: SqlStorage): void {
  sql.exec('CREATE TABLE IF NOT EXISTS lb_sent (board TEXT NOT NULL, period TEXT NOT NULL, score REAL NOT NULL, PRIMARY KEY (board, period))');
}

export const leaderboardHook: CmdHook = {
  name: 'leaderboard',
  async publish(_cmd: Command, before, after, result, h) {
    const list = leaderboardPublishes(before, after, result, h.playerId, h.now);
    ensureTable(h.sql);
    // Người chơi cũ (có tiến độ trước khi có bảng Vượt Ải): chưa gửi lần nào thì gửi một lần.
    if (!list.some(p => p.board === 'campaign') && after.campaign.cleared > 0) {
      const sent = h.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM lb_sent WHERE board = 'campaign'").toArray()[0];
      if (!sent || sent.n === 0) list.push(campaignPublish(after, h.playerId, h.now));
    }
    for (const p of list) {
      // Cột period giữ kỳ kèm cụm (`<cụm>/<kỳ>`, Alpha giữ kỳ trần như cũ) để đổi cụm thì gửi lại.
      const period = worldName(h.worldId, p.period);
      const prev = h.sql.exec<{ score: number }>('SELECT score FROM lb_sent WHERE board = ? AND period = ?', p.board, period).toArray()[0];
      if (prev && p.entry.score <= prev.score) continue;
      const stub = h.env.BOARD.get(h.env.BOARD.idFromName(worldName(h.worldId, boardName(p.board, p.period))));
      await stub.submit(p.entry);
      // Mỗi bảng chỉ nhớ kỳ đang gửi.
      h.sql.exec('DELETE FROM lb_sent WHERE board = ? AND period != ?', p.board, period);
      h.sql.exec(
        'INSERT INTO lb_sent (board, period, score) VALUES (?, ?, ?) ON CONFLICT(board, period) DO UPDATE SET score = excluded.score',
        p.board, period, p.entry.score
      );
    }
  }
};
