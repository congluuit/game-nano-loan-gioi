// Hook Chợ Phiên.
//   prepare: giao và nhận kiện chỉ cần biết đang ở server; mở trận giành lấy sạp từ D1; nộp trận thắng thì xét lại bằng verifyBattle rồi
//            hỏi PlayerActor của chủ sạp (market_robbed), chủ là bên quyết ai lấy được kiện; trông hộ thì báo cho sạp của bạn bè.
//   publish: sạp đổi thì chép lại sang D1.
import { battleInputFor, defaultContent, marketGuardError, marketKeyOf, marketRaidError, marketRun, marketStall, verifyBattle } from '@nxt/core';
import type { Command, MarketExt, PlayerState } from '@nxt/core';
import { economy, marketSession } from '@nxt/data';
import { FriendsDb } from '../../friends/store';
import { MarketDb } from '../../market/store';
import type { CmdHook, HookEnv } from './types';

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;
const actorOf = (h: HookEnv, id: string) => h.env.PLAYER.get(h.env.PLAYER.idFromName(id));

/** Trận giành vừa nộp có thắng thật không, cùng phép kiểm với core. */
function reallyWon(cmd: Extract<Command, { kind: 'submit_battle' }>, state: PlayerState, now: number): boolean {
  const session = state.battle?.session;
  if (!session || session.spec.mode !== 'market' || cmd.battleId !== session.id || now > session.expiresAt || cmd.inputs?.length) return false;
  try {
    const content = defaultContent();
    const v = verifyBattle(battleInputFor(state, session, content), cmd.inputs, cmd.summary, content);
    return v.ok && v.log.winner === 0;
  } catch {
    return false;
  }
}

async function askOwner(state: PlayerState, h: HookEnv): Promise<MarketExt['result']> {
  const session = state.battle.session!;
  const run = marketRun(session);
  const cmd: Command = {
    kind: 'market_robbed', raid: `${h.playerId}:${session.id}`, by: h.playerId, name: state.profile.name, session: run.s, slot: run.i,
    ...(state.profile.avatar ? { avatar: state.profile.avatar } : {}), ...(run.debt ? { revenge: true } : {})
  };
  const ask = async () => {
    const r = await actorOf(h, run.target).system(cmd);
    return { taken: r.ok && r.result.meta?.['taken'] === true };
  };
  // Hỏi lại được một lần vì chủ sạp nhớ id lượt giành và trả đúng kết quả cũ.
  return ask().catch(ask);
}

async function askGuard(friend: unknown, state: PlayerState, h: HookEnv): Promise<MarketExt['guard']> {
  const err = marketGuardError(state, { now: h.now, content: defaultContent() });
  if (err) return { error: err };
  if (typeof friend !== 'string' || !friend || friend === h.playerId) return { error: 'Chọn một sạp bạn bè' };
  const db = new FriendsDb(h.env.DB, h.now);
  if (!(await db.isFriend(h.playerId, friend))) return { error: 'Chỉ trông hộ được sạp bạn bè' };
  if (await new MarketDb(h.env, h.now).sameSource(h.playerId, friend)) return { error: 'Sạp này cùng máy hoặc cùng mạng với bạn, không trông hộ được' };
  const r = await actorOf(h, friend).system({ kind: 'market_watched', by: h.playerId, name: state.profile.name });
  return r.ok ? { name: (await db.card(friend))?.name ?? '' } : { error: r.error };
}

export const marketHook: CmdHook = {
  name: 'market',

  async prepare(cmd, state, h) {
    if (!hasDb(h)) return undefined;
    switch (cmd.kind) {
      case 'market_assign': case 'market_collect': return { market: {} };
      case 'market_guard': return { market: { guard: await askGuard(cmd.friend, state, h) } };
      case 'start_battle': {
        const spec = cmd.spec;
        if (spec?.mode !== 'market' || typeof spec.key !== 'string') return undefined;
        const error = marketRaidError(state, spec, { now: h.now, content: defaultContent() });
        if (error) return { market: { raid: { error } } };
        return { market: { raid: await new MarketDb(h.env, h.now).target(h.playerId, h.worldId, marketKeyOf(spec.key)!) } };
      }
      case 'submit_battle': return reallyWon(cmd, state, h.now) ? { market: { result: await askOwner(state, h) } } : undefined;
      default: return undefined;
    }
  },

  async publish(cmd, _before, after, result, h) {
    const changed = cmd.kind === 'market_assign' || cmd.kind === 'market_set_defense' || cmd.kind === 'dev_market'
      || (cmd.kind === 'market_robbed' && result.meta?.['taken'] === true && !result.meta['dup']) || (cmd.kind === 'market_watched' && !result.meta?.['dup']);
    if (!changed || !hasDb(h)) return;
    const stall = marketStall(after, { now: h.now, content: defaultContent() });
    const db = new MarketDb(h.env, h.now);
    if (cmd.kind !== 'market_assign') { await db.update(h.playerId, stall); return; }
    await db.save({
      playerId: h.playerId, serverId: h.serverId || 'alpha', worldId: h.worldId, session: marketSession(h.now, economy.daily).id, name: after.profile.name
    }, stall);
  }
};
