// Hook Khu Tập Thể.
//   prepare: tưới cây hộ, dán sticker thì xét phía khách trước (bạn bè, cùng nguồn), rồi hỏi PlayerActor của chủ khu; chủ là bên quyết.
//   publish: điểm Tiện Nghi đổi thì chép sang D1 cho xếp hạng bang.
import { defaultContent, dormPoints, dormStickError, dormWaterError } from '@nxt/core';
import type { Command, DormExt, PlayerState } from '@nxt/core';
import type { DormStationId } from '@nxt/data';
import { DORM_TOUCH_MS, DormDb } from '../../dorm/store';
import { MarketDb } from '../../market/store';
import type { CmdHook, HookEnv } from './types';

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;

type VisitCmd = Extract<Command, { kind: 'dorm_water' | 'dorm_stick' }>;

async function askOwner(cmd: VisitCmd, state: PlayerState, h: HookEnv) {
  const o = { now: h.now, content: defaultContent() };
  const err = cmd.kind === 'dorm_water' ? dormWaterError(state, cmd.friend, o) : dormStickError(state, cmd.friend, cmd.sticker, o);
  if (err) return { error: err };
  if (cmd.friend === h.playerId) return { error: 'Đây là khu của bạn mà' };
  if ((await new DormDb(h.env.DB, h.now).relation(h.playerId, cmd.friend)) !== 'friend') {
    return { error: cmd.kind === 'dorm_water' ? 'Chỉ tưới giúp được nhà bạn bè' : 'Chỉ dán sticker được ở nhà bạn bè' };
  }
  if (cmd.kind === 'dorm_water' && await new MarketDb(h.env, h.now).sameSource(h.playerId, cmd.friend)) {
    return { error: 'Nhà này cùng máy hoặc cùng mạng với bạn, không tưới giúp được' };
  }
  const ask = async () => h.env.PLAYER.get(h.env.PLAYER.idFromName(cmd.friend))
    .system(cmd.kind === 'dorm_water' ? { kind: 'dorm_watered', by: h.playerId } : { kind: 'dorm_stuck', by: h.playerId, sticker: cmd.sticker });
  // Hỏi lại được một lần vì chủ khu nhớ ai đã tưới, đã dán trong ngày.
  const r = await ask().catch(() => ask());
  return r.ok ? { station: (r.result.meta?.['station'] ?? 'vuon') as DormStationId } : { error: r.error };
}

/** Điểm đã chép sang D1 và lúc chép. */
function pubOf(sql: SqlStorage): { points: number; at: number } | undefined {
  sql.exec('CREATE TABLE IF NOT EXISTS dorm_pub (id INTEGER PRIMARY KEY, points INTEGER NOT NULL, at INTEGER NOT NULL)');
  return sql.exec<{ points: number; at: number }>('SELECT points, at FROM dorm_pub WHERE id = 1').toArray()[0];
}

export const dormHook: CmdHook = {
  name: 'dorm',

  async prepare(cmd, state, h) {
    if ((cmd.kind !== 'dorm_water' && cmd.kind !== 'dorm_stick') || !hasDb(h)) return undefined;
    const r = await askOwner(cmd, state, h);
    const dorm: DormExt = cmd.kind === 'dorm_water' ? { water: r } : { stick: 'error' in r ? { error: r.error! } : { ok: true } };
    return { dorm };
  },

  async publish(_cmd, _before, after, _result, h) {
    if (!after.dorm || !hasDb(h)) return;
    const points = dormPoints(after), old = pubOf(h.sql);
    if (old ? old.points === points && h.now - old.at < DORM_TOUCH_MS : points === 0) return;
    await new DormDb(h.env.DB, h.now).save(h.playerId, h.serverId || 'alpha', points);
    h.sql.exec('INSERT OR REPLACE INTO dorm_pub (id, points, at) VALUES (1, ?, ?)', points, h.now);
  }
};
