// Hook của: lệnh bang của người chơi chạm GuildActor.
//   prepare: guild_contribute, guild_request, guild_skill_up, guild_donate, start_battle chế độ guild_boss, guild_boss_sweep: đọc state.guild.id, lấy ctx.ext.guild
//            (cấp bang, máu Boss Bang hôm nay, yêu cầu xin mảnh mà guild_donate nhắm tới) từ GuildActor.ext. Không phải thành
//            viên thì không có ext, core từ chối. Lượt nộp Boss Bang không cần ext (phiên trận giữ đủ số).
//   publish: cộng điểm bang (meta.exp), đăng yêu cầu (meta.requestId), ghi mảnh đã cho (GuildActor gửi mảnh tới người xin bằng
//            thư hệ thống, phần thừa trả lại người cho), trừ máu Boss Bang (meta.damage của submit_battle guild_boss, bỏ khi stale).
// Việc gửi GuildActor đi qua bảng guild_pending trong SQLite của PlayerActor: ghi trước rồi gửi, xong mới xóa, nên lỗi mạng không
// làm mất điểm hay mảnh đã trừ; dòng còn lại gửi lại ở lệnh thành công kế tiếp. opId `<playerId>:<seq>` để GuildActor bỏ việc
// đã làm (gửi lại sau khi DO đã ghi mà phản hồi bị mất).
import type { Command, PlayerState } from '@nxt/core';
import { guildName } from '../../names';
import { guildDay, profileOf } from '../guild-util';
import type { GuildProfile } from '../guild-util';
import type { CmdHook, HookEnv } from './types';

type PendingOp =
  | { kind: 'contribute'; guildId: string; points: number; profile: GuildProfile }
  | { kind: 'request'; guildId: string; heroId: string; need: number; requestId?: string; profile: GuildProfile }
  | { kind: 'donate'; guildId: string; requestId: string; heroId: string; qty: number; name: string }
  | { kind: 'boss'; guildId: string; day: string; damage: number; name: string };

const SCHEMA = `CREATE TABLE IF NOT EXISTS guild_pending (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)`;
/** Việc quá cũ (gửi mãi không được, bang đã mất) thì bỏ. */
const PENDING_MAX_TRIES = 20;
const PENDING_FLUSH = 10;

const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const int = (x: unknown): number => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : 0);

const guildStub = (h: HookEnv, guildId: string) => h.env.GUILD.get(h.env.GUILD.idFromName(guildName(guildId)));

/** Việc cần gửi GuildActor sau lệnh vừa thành công; null là không có. */
export function guildOpOf(cmd: Command, before: PlayerState, after: PlayerState, meta: Record<string, unknown>): PendingOp | null {
  const guildId = str(meta['guildId']) || after.guild?.id || before.guild?.id || '';
  if (!guildId) return null;
  switch (cmd.kind) {
    case 'guild_contribute': {
      const points = int(meta['exp']);
      return points > 0 ? { kind: 'contribute', guildId, points, profile: profileOf(after) } : null;
    }
    case 'guild_request': {
      const need = int(meta['need']);
      const heroId = str(meta['heroId']) || cmd.heroId;
      const requestId = str(meta['requestId']);
      return need > 0 ? { kind: 'request', guildId, heroId, need, ...(requestId ? { requestId } : {}), profile: profileOf(after) } : null;
    }
    case 'guild_donate': {
      const qty = int(meta['qty']) || int(cmd.qty);
      const heroId = str(meta['heroId']);
      return qty > 0 && heroId ? { kind: 'donate', guildId, requestId: str(meta['requestId']) || cmd.requestId, heroId, qty, name: after.profile.name } : null;
    }
    case 'guild_boss_sweep': {
      // Càn quét Boss Bang trừ tổng sát thương các lượt vào máu chung như lượt thật.
      const damage = int(meta['damage']);
      const day = str(meta['day']);
      return damage > 0 && day ? { kind: 'boss', guildId, day, damage, name: after.profile.name } : null;
    }
    case 'submit_battle': {
      if (before.battle?.session?.spec.mode !== 'guild_boss' || meta['stale'] === true) return null;
      const damage = int(meta['damage']);
      const day = str(meta['day']);
      return damage > 0 && day ? { kind: 'boss', guildId, day, damage, name: after.profile.name } : null;
    }
    default:
      return null;
  }
}

async function send(op: PendingOp, opId: string, at: number, h: HookEnv): Promise<void> {
  const g = guildStub(h, op.guildId);
  switch (op.kind) {
    case 'contribute':
      await g.contribute(opId, h.playerId, op.points, at, op.profile);
      return;
    case 'request':
      await g.request(opId, h.playerId, op.heroId, op.need, at, op.profile, op.requestId);
      return;
    case 'donate':
      await g.donate(opId, h.playerId, op.name, op.requestId, op.heroId, op.qty, at);
      return;
    case 'boss': {
      const res = await g.bossHit(opId, h.playerId, op.name, op.day, op.damage, at);
      if (res.justKilled) console.log(`guild ${op.guildId} ${op.day}: ${h.playerId} hạ Boss Bang`);
      return;
    }
  }
}

/** Gửi các việc còn chờ theo thứ tự; lỗi thì dừng, để lần sau. */
export async function flushGuildPending(h: HookEnv): Promise<number> {
  h.sql.exec(SCHEMA);
  const rows = h.sql.exec<{ seq: number; op: string; at: number; tries: number }>('SELECT seq, op, at, tries FROM guild_pending ORDER BY seq LIMIT ?', PENDING_FLUSH).toArray();
  let sent = 0;
  for (const r of rows) {
    try {
      await send(JSON.parse(r.op) as PendingOp, `${h.playerId}:${r.seq}`, r.at, h);
      h.sql.exec('DELETE FROM guild_pending WHERE seq = ?', r.seq);
      sent++;
    } catch (e) {
      console.error(`guild hook: gửi việc ${r.seq} lỗi`, e);
      if (r.tries + 1 >= PENDING_MAX_TRIES) h.sql.exec('DELETE FROM guild_pending WHERE seq = ?', r.seq);
      else h.sql.exec('UPDATE guild_pending SET tries = tries + 1 WHERE seq = ?', r.seq);
      break;
    }
  }
  return sent;
}

export const guildHook: CmdHook = {
  name: 'guild',

  async prepare(cmd, state, h) {
    const gid = state.guild?.id;
    if (!gid) return undefined;
    let opts: { requestId?: string; bossDay?: string } | null = null;
    // guild_skill_up cần cấp bang (ext.guild.level) để chặn cấp kỹ năng.
    if (cmd.kind === 'guild_contribute' || cmd.kind === 'guild_request' || cmd.kind === 'guild_skill_up') opts = {};
    else if (cmd.kind === 'guild_donate') opts = { requestId: str(cmd.requestId) };
    else if (cmd.kind === 'start_battle' && cmd.spec?.mode === 'guild_boss') opts = { bossDay: guildDay(h.now) };
    else if (cmd.kind === 'guild_boss_sweep') opts = { bossDay: guildDay(h.now) };
    if (!opts) return undefined;
    const ext = await guildStub(h, gid).ext(h.playerId, opts);
    return ext ? { guild: ext } : undefined;
  },

  async publish(cmd, before, after, result, h) {
    const op = guildOpOf(cmd, before, after, (result.meta ?? {}) as Record<string, unknown>);
    if (op) {
      h.sql.exec(SCHEMA);
      h.sql.exec('INSERT INTO guild_pending (op, at) VALUES (?, ?)', JSON.stringify(op), h.now);
    } else {
      // Lệnh khác: chỉ gửi bù khi còn việc chờ.
      h.sql.exec(SCHEMA);
      if (!h.sql.exec('SELECT 1 FROM guild_pending LIMIT 1').toArray().length) return;
    }
    await flushGuildPending(h);
  }
};
