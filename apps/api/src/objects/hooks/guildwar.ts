// Hook Bang chiến. Ô, lượt, sao nằm ở GuildWarActor của cặp (spec.war của phiên).
//   prepare: start_battle { mode: 'guild_war', war, cell }: GuildWarActor.reserve trừ một lượt và trả ext (ô, đội phòng thủ đã chụp,
//            lượt còn trước lượt này, sao cũ); không đánh được thì ext null (core từ chối). Token giữ lượt nhớ theo đối tượng lệnh.
//            submit_battle của phiên guild_war: submitExt của lượt đang mở (để core dựng lại đúng trận và xác thực).
//   publish: start_battle thành công thì bind token với battleId; submit_battle thì ghi sao và thời gian vào GuildWarActor.record
//            (sao lấy meta.stars của core; thiếu thì guildWarStars(win, số tướng còn sống); thời gian lấy meta.time, thiếu thì
//            summary.duration đã được server chạy lại sim xác thực). Trận bị hủy vì lệch ghi 0 sao (lượt vẫn mất).
//   Lượt ba đội giữ một lượt cho cả ba trận, chỉ ghi khi ngã ngũ; bỏ dở (result.forfeit) thì ghi 0 sao.
//   reject:  core từ chối start_battle thì release trả lượt.
// Ghi kết quả đi qua bảng gw_pending trong SQLite của PlayerActor: ghi trước, gửi, xong mới xóa; lỗi mạng thì gửi lại ở lệnh thành
// công kế tiếp. record chống lặp theo battleId nên gửi lại an toàn.
// Cặp là của cụm nhân vật (warOf(h.env, war, h.worldId)).
import { lineupOf } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import { guildWarStars } from '@nxt/data';
import { warOf } from '../../guildwar/ops';
import { isWarId } from '../../guildwar/schedule';
import type { CmdHook, HookEnv } from './types';

const pending = new WeakMap<Command, { war: string; token: string }>();

const SCHEMA = `CREATE TABLE IF NOT EXISTS gw_pending (battle_id TEXT PRIMARY KEY, war TEXT NOT NULL, stars INTEGER NOT NULL, time REAL NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0)`;
const MAX_TRIES = 20;
const FLUSH = 5;

const hasWar = (h: HookEnv): boolean => !!(h.env as { GUILD_WAR?: unknown }).GUILD_WAR;
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Phiên guild_war đang mở mà lệnh submit_battle nhắm tới. */
function warSession(cmd: Command, state: PlayerState): { war: string; cell: string; battleId: string } | null {
  if (cmd.kind !== 'submit_battle') return null;
  const s = state.battle?.session;
  if (!s || s.spec.mode !== 'guild_war' || s.id !== cmd.battleId) return null;
  // Ba trận của một lượt chung một lượt giữ ở GuildWarActor, gắn theo id trận đầu.
  const run = s.spec.multi ? state.battle.multi : undefined;
  return { war: s.spec.war, cell: s.spec.cell, battleId: run?.id ?? s.id };
}

/** Sao và thời gian của lượt vừa nộp (xem đầu file). */
export function warOutcome(cmd: Command, before: PlayerState, result: CmdResult): { stars: number; time: number } {
  const meta = (result.meta ?? {}) as Record<string, unknown>;
  if (meta['rejected'] === true) return { stars: 0, time: 0 };
  const summary = cmd.kind === 'submit_battle' ? cmd.summary : undefined;
  let stars = num(meta['stars']);
  if (stars === null) {
    const team = lineupOf(before, 'campaign').length;
    const lost = num(meta['lost']) ?? num(summary?.lost) ?? team;
    stars = guildWarStars(meta['win'] === true, Math.max(0, team - lost));
  }
  const time = num(meta['time']) ?? num(meta['duration']) ?? num(summary?.duration) ?? 0;
  return { stars: Math.max(0, Math.min(3, Math.floor(stars))), time: Math.max(0, time) };
}

export async function flushWarPending(h: HookEnv): Promise<number> {
  h.sql.exec(SCHEMA);
  const rows = h.sql.exec<{ battle_id: string; war: string; stars: number; time: number; tries: number }>(
    'SELECT battle_id, war, stars, time, tries FROM gw_pending LIMIT ?', FLUSH
  ).toArray();
  let sent = 0;
  for (const r of rows) {
    try {
      const res = await warOf(h.env, r.war, h.worldId).record(r.battle_id, h.playerId, r.stars, r.time);
      if (!res.ok && res.skipped) console.log(`guildwar hook: ${r.battle_id} ${res.skipped}`);
      h.sql.exec('DELETE FROM gw_pending WHERE battle_id = ?', r.battle_id);
      sent++;
    } catch (e) {
      console.error(`guildwar hook: ghi ${r.battle_id} lỗi`, e);
      if (r.tries + 1 >= MAX_TRIES) h.sql.exec('DELETE FROM gw_pending WHERE battle_id = ?', r.battle_id);
      else h.sql.exec('UPDATE gw_pending SET tries = tries + 1 WHERE battle_id = ?', r.battle_id);
      break;
    }
  }
  return sent;
}

export const guildWarHook: CmdHook = {
  name: 'guildwar',

  async prepare(cmd, state, h) {
    if (!hasWar(h)) return undefined;
    if (cmd.kind === 'start_battle' && cmd.spec?.mode === 'guild_war') {
      const { war, cell } = cmd.spec;
      if (cmd.spec.multi && Number(cmd.spec.round) > 0) return undefined;
      if (!isWarId(war) || typeof cell !== 'string') return { guildWar: null };
      const res = await warOf(h.env, war, h.worldId).reserve(h.playerId, state.guild?.id ?? '', cell);
      if (!res.ext) return { guildWar: null };
      pending.set(cmd, { war, token: res.token });
      return { guildWar: res.ext };
    }
    const ses = warSession(cmd, state);
    if (ses && isWarId(ses.war)) return { guildWar: await warOf(h.env, ses.war, h.worldId).submitExt(h.playerId, ses.battleId) };
    return undefined;
  },

  async publish(cmd, before, _after, result, h) {
    if (!hasWar(h)) return;
    const p = pending.get(cmd);
    const f = result.forfeit?.mode === 'guild_war' ? result.forfeit : undefined;
    if (f?.war && isWarId(f.war)) {
      h.sql.exec(SCHEMA);
      h.sql.exec('INSERT OR IGNORE INTO gw_pending (battle_id, war, stars, time) VALUES (?, ?, 0, 0)', f.id, f.war);
    }
    if (p) {
      pending.delete(cmd);
      const battleId = String(result.meta?.['battleId'] ?? '');
      if (!(await warOf(h.env, p.war, h.worldId).bind(p.token, battleId))) console.warn(`guildwar hook: không gắn được ${battleId}`);
      if (f) await flushWarPending(h);
      return;
    }
    const ses = warSession(cmd, before);
    h.sql.exec(SCHEMA);
    if (ses && isWarId(ses.war) && result.meta?.['decided'] !== false) {
      const o = warOutcome(cmd, before, result);
      h.sql.exec('INSERT OR IGNORE INTO gw_pending (battle_id, war, stars, time) VALUES (?, ?, ?, ?)', ses.battleId, ses.war, o.stars, o.time);
    } else if (!h.sql.exec('SELECT 1 AS x FROM gw_pending LIMIT 1').toArray().length) return;
    await flushWarPending(h);
  },

  async reject(cmd, _state, _error, h) {
    const p = pending.get(cmd);
    if (!p) return;
    pending.delete(cmd);
    await warOf(h.env, p.war, h.worldId).release(p.token);
  }
};
