// Hook Ghép Tranh: xin, tặng, nhận mảnh qua D1 (pieces/store.ts).
//   prepare: piece_ask báo có server; piece_give giữ chỗ lời xin; piece_take đọc mảnh đã được tặng.
//   publish: ghi lời xin, đánh dấu đã tặng, đã nhận. reject: nhả chỗ vừa giữ.
import { activeEventsFor, defaultContent, pieceAskId } from '@nxt/core';
import type { GameContent, PlayerState } from '@nxt/core';
import { claimAsk, markGiven, markTaken, putAsk, readyPieces, releaseAsk } from '../../pieces/store';
import type { Peek } from '../../pieces/store';
import type { Env } from '../../env';
import type { CmdHook, HookEnv } from './types';

export const peekOf = (env: Env): Peek => async id => {
  try { return (await env.PLAYER.get(env.PLAYER.idFromName(id)).peekState()) as PlayerState; } catch { return null; }
};

const runOf = (state: PlayerState, event: string, h: HookEnv, content: GameContent): string | null =>
  activeEventsFor(state, h.now, content).find(r => r.def.id === event && r.def.kind === 'ghep_tranh')?.run ?? null;

export const piecesHook: CmdHook = {
  name: 'pieces',

  async prepare(cmd, state, h) {
    if ((cmd.kind !== 'piece_ask' && cmd.kind !== 'piece_give' && cmd.kind !== 'piece_take') || !h.env.DB) return undefined;
    const run = runOf(state, cmd.event, h, defaultContent());
    if (!run) return undefined;
    if (cmd.kind === 'piece_ask') return { pieces: { ask: true } };
    if (cmd.kind === 'piece_take') return { pieces: { take: await readyPieces(h.env.DB, h.playerId, cmd.event, run, h.now, peekOf(h.env)) } };
    const to = String(cmd.to), day = String(cmd.day);
    const got = await claimAsk(h.env.DB, h.playerId, to, cmd.event, run, day, h.now, peekOf(h.env));
    return { pieces: { give: 'error' in got ? got : { id: pieceAskId(to, day), run, piece: got.piece } } };
  },

  async publish(cmd, _before, _after, result, h) {
    const m = result.meta ?? {};
    const run = m['run'];
    if (!h.env.DB || typeof run !== 'string') return;
    if (cmd.kind === 'piece_ask') await putAsk(h.env.DB, h.playerId, run, String(m['day']), Number(m['piece']), h.now);
    if (cmd.kind === 'piece_give') await markGiven(h.env.DB, h.playerId, cmd.to, run, cmd.day, h.now);
    if (cmd.kind === 'piece_take') await markTaken(h.env.DB, h.playerId, run, String(m['ids']).split(',').map(id => id.slice(id.lastIndexOf(':') + 1)), h.now);
  },

  async reject(cmd, _state, _error, h) {
    if (cmd.kind === 'piece_give' && h.env.DB) await releaseAsk(h.env.DB, h.playerId, String(cmd.to), String(cmd.day), h.now);
  }
};
