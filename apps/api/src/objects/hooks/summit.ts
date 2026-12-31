// Hook Giải Đỉnh Cao. Dự đoán nằm ở SummitActor của tuần hiện tại (id trận của data chỉ duy nhất trong
// tuần; tuần cũ không còn trận nhận dự đoán). Tuần lúc kiểm được nhớ cùng dự đoán chờ ghi.
//   prepare: summit_predict { matchId }: SummitActor.checkPredict trả trận khớp, còn nhận dự đoán (chưa đánh, trước predictUntil),
//            người này đã đặt trận đó chưa, đặt vào ctx.ext.summit.match (null là không có trận; core từ chối). Giờ kiểm nhớ theo
//            đối tượng lệnh.
//   publish: lệnh thành công (core đã trừ xu) thì ghi dự đoán vào SummitActor.predict với giờ lúc kiểm (trận đã đánh trong lúc chờ
//            thì actor chốt ngay theo kết quả). Ghi đi qua bảng summit_pending trong SQLite của PlayerActor: ghi trước, gửi, xong
//            mới xóa; lỗi mạng thì gửi lại ở lệnh thành công kế tiếp. predict giữ bản cũ khi đặt trùng nên gửi lại an toàn.
// Giải của cụm nhân vật (summitOf(h.env, tuần, h.worldId)).
import type { Command } from '@nxt/core';
import { isMatchId, isWeek, weekAt } from '../../summit/schedule';
import { hasSummit, summitOf } from '../../summit/ops';
import type { CmdHook, HookEnv } from './types';

const checked = new WeakMap<Command, { week: string; at: number }>();

const SCHEMA = `CREATE TABLE IF NOT EXISTS summit_pending (week TEXT NOT NULL, match_id TEXT NOT NULL, pick INTEGER NOT NULL, amount INTEGER NOT NULL,
  at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (week, match_id))`;
const MAX_TRIES = 20;
const FLUSH = 5;

export async function flushSummitPending(h: HookEnv): Promise<number> {
  h.sql.exec(SCHEMA);
  const rows = h.sql.exec<{ week: string; match_id: string; pick: number; amount: number; at: number; tries: number }>(
    'SELECT week, match_id, pick, amount, at, tries FROM summit_pending LIMIT ?', FLUSH
  ).toArray();
  let sent = 0;
  const drop = (week: string, id: string) => h.sql.exec('DELETE FROM summit_pending WHERE week = ? AND match_id = ?', week, id);
  for (const r of rows) {
    if (!isWeek(r.week)) {
      drop(r.week, r.match_id);
      continue;
    }
    try {
      const res = await summitOf(h.env, r.week, h.worldId).predict(r.week, { playerId: h.playerId, matchId: r.match_id, pick: r.pick, amount: r.amount, at: r.at });
      if (!res.ok) console.warn(`summit hook: dự đoán ${r.week} ${r.match_id} của ${h.playerId} không ghi được: ${res.error}`);
      drop(r.week, r.match_id);
      sent++;
    } catch (e) {
      console.error(`summit hook: ghi dự đoán ${r.week} ${r.match_id} lỗi`, e);
      if (r.tries + 1 >= MAX_TRIES) drop(r.week, r.match_id);
      else h.sql.exec('UPDATE summit_pending SET tries = tries + 1 WHERE week = ? AND match_id = ?', r.week, r.match_id);
      break;
    }
  }
  return sent;
}

export const summitHook: CmdHook = {
  name: 'summit',

  async prepare(cmd, _state, h) {
    if (cmd.kind !== 'summit_predict' || !hasSummit(h.env)) return undefined;
    if (!isMatchId(cmd.matchId)) return { summit: { match: null } };
    const week = weekAt(h.now);
    const match = await summitOf(h.env, week, h.worldId).checkPredict(week, h.playerId, cmd.matchId);
    if (match) checked.set(cmd, { week, at: h.now });
    return { summit: { match } };
  },

  async publish(cmd, _before, _after, _result, h) {
    if (!hasSummit(h.env)) return;
    const c = checked.get(cmd);
    h.sql.exec(SCHEMA);
    if (c && cmd.kind === 'summit_predict') {
      checked.delete(cmd);
      h.sql.exec('INSERT OR IGNORE INTO summit_pending (week, match_id, pick, amount, at) VALUES (?, ?, ?, ?, ?)', c.week, cmd.matchId, cmd.pick, cmd.amount, c.at);
    } else if (!h.sql.exec('SELECT 1 AS x FROM summit_pending LIMIT 1').toArray().length) return;
    await flushSummitPending(h);
  },

  async reject(cmd) {
    checked.delete(cmd);
  }
};
