// GET /v1/state, POST /v1/cmd: chuyển vào PlayerActor theo c.var.playerId (idFromName, gọi RPC).
// requireSession (auth/**) đặt playerId trước khi tới đây. Thân /cmd chỉ kiểm hình dạng tối thiểu, PlayerActor kiểm sâu.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { CmdRequest } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { ApiError, errorJson } from './errors';

/** Trần thân POST /v1/cmd. Lệnh lớn nhất (xếp đội, submit trận sau này) vẫn dưới mức này nhiều. */
export const CMD_BODY_MAX = 32 * 1024;

export const playerRoutes = new Hono<AppEnv>();

function actor(env: Env, playerId: string) {
  return env.PLAYER.get(env.PLAYER.idFromName(playerId));
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Kiểm thân CmdRequest tối thiểu, sai thì ném 400. */
export function parseCmdRequest(body: unknown): CmdRequest {
  if (!isObj(body)) throw new ApiError(400, 'Thân lệnh phải là object JSON');
  const { cmdId, cmd, baseHash, opts } = body;
  if (typeof cmdId !== 'string' || cmdId.length < 1 || cmdId.length > 64) throw new ApiError(400, 'cmdId sai');
  if (!isObj(cmd) || typeof cmd.kind !== 'string' || !cmd.kind) throw new ApiError(400, 'cmd sai');
  if (typeof baseHash !== 'string' || baseHash.length > 64) throw new ApiError(400, 'baseHash sai');
  if (opts !== undefined) {
    if (!isObj(opts)) throw new ApiError(400, 'opts sai');
    for (const k of ['adWatched', 'purchased'] as const) {
      if (opts[k] !== undefined && typeof opts[k] !== 'boolean') throw new ApiError(400, `opts.${k} sai`);
    }
    if (opts.adToken !== undefined && (typeof opts.adToken !== 'string' || opts.adToken.length > 256)) throw new ApiError(400, 'opts.adToken sai');
  }
  // Version nội dung client; PlayerActor so với bản đang dùng.
  if (body['content'] !== undefined && (typeof body['content'] !== 'string' || body['content'].length > 64)) throw new ApiError(400, 'content sai');
  return body as unknown as CmdRequest;
}

playerRoutes.get('/state', async c => c.json(await actor(c.env, c.var.playerId).getState()));

playerRoutes.post(
  '/cmd',
  bodyLimit({ maxSize: CMD_BODY_MAX, onError: c => errorJson(c, 413, 'Thân lệnh quá lớn') }),
  async c => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw new ApiError(400, 'Thân lệnh không phải JSON');
    }
    const req = parseCmdRequest(body);
    const res = await actor(c.env, c.var.playerId).command(req, {
      trustClient: c.env.TRUST_CLIENT_FLAGS === '1', strictBattle: c.env.STRICT_BATTLE === '1'
    });
    return c.json(res);
  }
);
