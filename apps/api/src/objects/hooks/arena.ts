// Hook Đấu trường bậc thang. Logic ở apps/api/src/arena/** (seats, publish), ghế ở ArenaLadder.
//   prepare: lệnh cần ladder (arena/seats.ts seatsKind) của người đã mở Đấu trường: một lần ArenaLadder.prep (join nếu chưa chắc
//            đã vào, resolve lượt vừa nộp, lock ghế khiêu chiến, foes, daily, seasonEnd) rồi điền ctx.ext.arena.seats.
//            submit_battle chạy verifyBattle trước để ladder xét đúng thắng thua thật. candidates luôn rỗng (bảng điểm cũ đã thôi).
//            Lỗi thì không có ext: core từ chối lệnh cần ext (arena_fight) hoặc chạy phần không cần.
//   publish: sau mọi lệnh thành công (cả lệnh hệ thống), hồ sơ hay đội phòng thủ đổi thì ArenaLadder.join (thay vai bảng arena cũ);
//            lượt vừa xét có bên phòng thủ là người thật thì gọi PlayerActor.system(arena_defended) của họ với rank mới (thua
//            cũng báo, rank giữ nguyên). Bot thì bỏ qua.
//            dev_set_arena { rank } (core chỉ nhận ở bản dev, ctx.dev) thì ArenaLadder.place dời ghế thật về hạng đó (đổi chỗ với chủ ghế);
//            rank quá người cuối thì ghế đứng cuối, hạng trong state khớp lại ở lệnh arena kế tiếp (ext.seats.rank).
//   reject:  core từ chối lệnh nộp sau khi ladder đã đổi chỗ (hiếm: cmdId hỏng, lỗi reducer...) thì ArenaLadder.unswap hoàn ghế,
//            kỷ lục và khóa cặp (nộp lại vẫn xét được), không báo bên phòng thủ. Không hoàn được (ghế đã bị dời tiếp) thì báo như cũ.
// Bậc thang của cụm nhân vật (ladderOf(h.env, h.worldId)). Vân tay ladder_pub nhớ kèm cụm nên đổi cụm (gộp máy chủ) thì
// lần kế tiếp gửi lại hồ sơ lên bậc thang cụm mới.
import { arenaPower, defaultContent, isUnlocked } from '@nxt/core';
import type { Command, MultiForfeit, PlayerState } from '@nxt/core';
import { ladderOf } from '../../arena/ladder';
import { defendedCmd, entryHash, ladderEntry, LadderSentStore } from '../../arena/publish';
import { quickResolveReq, seatsExtOf, seatsKind, seatsRequest } from '../../arena/seats';
import type { LadderResolve } from '../ladder-core';
import type { CmdHook, HookEnv } from './types';

/** Lượt đã xét ở prepare, chờ publish (hay reject) của cùng lệnh báo bên phòng thủ. Khóa là chính đối tượng lệnh. */
const pending = new WeakMap<Command, { res: LadderResolve; win: boolean; at: number }>();

/** Vân tay lần gửi: Alpha giữ vân tay cũ (không gửi lại khi lên bản này), cụm khác kèm tên cụm. */
const sentHash = (entry: Parameters<typeof entryHash>[0], worldId: string): string => (worldId ? `${worldId}/${entryHash(entry)}` : entryHash(entry));

/** Worker không gắn LADDER (test cũ dựng PlayerActor riêng) thì bỏ qua hook. */
const hasLadder = (h: HookEnv): boolean => !!(h.env as { LADDER?: unknown }).LADDER;

async function notifyDefender(cmd: Command, after: PlayerState, h: HookEnv): Promise<void> {
  const p = pending.get(cmd);
  if (!p) return;
  pending.delete(cmd);
  const hit = defendedCmd(after, h.playerId, p.res, p.win, p.at);
  if (!hit) return;
  const res = await h.env.PLAYER.get(h.env.PLAYER.idFromName(hit.defenderId)).system(hit.cmd);
  if (!res.ok) console.warn(`arena_defended ${hit.defenderId}: ${res.error}`);
}

/** Lượt ba đội bỏ dở tính thua, bên phòng thủ là người thật thì được báo giữ thành công (hạng không đổi). */
async function notifyForfeit(f: MultiForfeit | undefined, after: PlayerState, h: HookEnv): Promise<void> {
  if (f?.mode !== 'arena' || !f.opponentId || f.opponentId === h.playerId) return;
  let power = 0;
  try { power = arenaPower(after, defaultContent()); } catch { power = 0; }
  const res = await h.env.PLAYER.get(h.env.PLAYER.idFromName(f.opponentId)).system({
    kind: 'arena_defended', attackerId: h.playerId, attackerName: after.profile.name, attackerPower: power, win: false, delta: 0, at: f.at
  });
  if (!res.ok) console.warn(`arena_defended ${f.opponentId}: ${res.error}`);
}

export const arenaHook: CmdHook = {
  name: 'arena',

  async prepare(cmd, state, h) {
    if (!hasLadder(h)) return undefined;
    const kind = seatsKind(cmd, state, h.now);
    if (!kind) return undefined;
    const content = defaultContent();
    if (!isUnlocked(content.arena.feature, state, content)) return undefined;
    const store = new LadderSentStore(h.sql);
    const { req, win } = seatsRequest(kind, cmd, state, h.playerId, h.now, h.env.STRICT_BATTLE === '1');
    const ladder = ladderOf(h.env, h.worldId);
    let entry = store.get() ? null : ladderEntry(state, h.playerId);
    let res = await ladder.prep(entry ? { ...req, entry } : req);
    if (res.unknown && !entry) {
      entry = ladderEntry(state, h.playerId);
      if (entry) res = await ladder.prep({ ...req, entry });
    }
    if (entry && !res.unknown) store.put(sentHash(entry, h.worldId));
    if (res.unknown) return undefined;
    if (res.result && req.resolve && win !== null) pending.set(cmd, { res: res.result, win, at: req.resolve.at });
    if (kind === 'quick') {
      // Nhịp hai của đánh nhanh, chạy đúng trận core sẽ chạy rồi xin xét chỗ (arena/seats.ts quickResolveReq).
      const first = seatsExtOf(kind, res);
      const q = quickResolveReq(cmd, state, h.playerId, h.now, first.lock);
      if (!q) return { arena: { candidates: [], seats: first } };
      const res2 = await ladder.prep(q.req);
      if (res2.result) pending.set(cmd, { res: res2.result, win: q.win, at: h.now });
      const seats = { ...first, rank: res2.rank, ...(res2.foes ? { foes: res2.foes } : {}), ...(res2.result ? { result: { rank: res2.result.rank, swapped: res2.result.swapped } } : {}) };
      return { arena: { candidates: [], seats } };
    }
    return { arena: { candidates: [], seats: seatsExtOf(kind, res) } };
  },

  async publish(cmd, _before, after, result, h) {
    if (!hasLadder(h)) return;
    const entry = ladderEntry(after, h.playerId);
    if (entry) {
      const store = new LadderSentStore(h.sql);
      const hash = sentHash(entry, h.worldId);
      if (store.get() !== hash) {
        await ladderOf(h.env, h.worldId).join(entry);
        store.put(hash);
      }
      if (cmd.kind === 'dev_set_arena' && cmd.rank !== undefined && after.arena.rank) {
        await ladderOf(h.env, h.worldId).place(h.playerId, after.arena.rank);
      }
    }
    await notifyDefender(cmd, after, h);
    await notifyForfeit(result.forfeit, after, h);
  },

  async reject(cmd, state, _error, h) {
    const p = pending.get(cmd);
    if (!p?.res.swapped) {
      pending.delete(cmd);
      return;
    }
    if (await ladderOf(h.env, h.worldId).unswap(h.playerId, p.res)) {
      pending.delete(cmd);
      return;
    }
    await notifyDefender(cmd, state, h);
  }
};
