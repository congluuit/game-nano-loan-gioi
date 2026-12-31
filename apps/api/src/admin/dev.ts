// Cheat thử của admin: chạy một lệnh dev_* (packages/core commands.ts) trên PlayerActor của một người chơi.
// Dùng RPC command sẵn có với trustClient (makeCtx bật ctx.dev), baseHash lấy từ getState ngay trước nên không kéo state đầy đủ.
// Chỉ dev và staging; production route trả 403 trước khi tới đây.
import type { CmdResponse, Command } from '@nxt/core';
import type { Env } from '../env';
import { bad } from './validate';

/** Kiểm thân AdminDevBody: cmd là object có kind bắt đầu bằng dev_. Kiểm sâu tham số để core làm. */
export function checkDevCmd(raw: unknown): Command {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('cmd phải là object lệnh');
  const kind = (raw as { kind?: unknown }).kind;
  if (typeof kind !== 'string' || !/^dev_[a-z0-9_]{1,40}$/.test(kind)) bad('Chỉ chạy được lệnh dev_*');
  return raw as Command;
}

export async function runDevCmd(env: Env, playerId: string, cmd: Command): Promise<CmdResponse> {
  const stub = env.PLAYER.get(env.PLAYER.idFromName(playerId));
  const { hash } = await stub.getState();
  const cmdId = `admin-dev-${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  return stub.command({ cmdId, cmd, baseHash: hash }, { trustClient: true, strictBattle: env.STRICT_BATTLE === '1' });
}
