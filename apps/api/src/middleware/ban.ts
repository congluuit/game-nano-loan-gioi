// Chặn tài khoản bị khóa (giữ file này). Chạy sau requireSession: đọc cờ
// khóa (D1 player_bans qua admin/bans.ts, cache ngắn trong isolate) và trả 403 BannedError { error, code: 'banned', reason }.
// Khóa ở hai mức (cùng bảng player_bans, khóa chính là id):
//   - id tài khoản (c.var.userId): chặn mọi nhân vật của tài khoản ở mọi máy chủ, kể cả /v1/roles (tạo nhân vật mới để lách);
//   - id nhân vật (c.var.playerId = roleId): chỉ chặn nhân vật đó, nhân vật khác của tài khoản vẫn chơi.
//   Nhân vật cũ có roleId = userId nên khóa cũ trước đây thành khóa tài khoản. Admin muốn khóa người gian lận thì khóa tài khoản
//   sở hữu (roles.user_id).
// D1 lỗi (bảng chưa có, mạng) thì cho qua kèm log: khóa là biện pháp hành chính, không để lỗi D1 làm sập cả game.
import type { MiddlewareHandler } from 'hono';
import type { BannedError } from '@nxt/core';
import type { AppEnv } from '../env';
import { getBan } from '../admin/bans';

export const banCheck: MiddlewareHandler<AppEnv> = async (c, next) => {
  const ids = [...new Set([c.var.userId, c.var.playerId].filter((x): x is string => typeof x === 'string' && x.length > 0))];
  let reason: string | null = null;
  for (const id of ids) {
    try {
      reason = (await getBan(c.env.DB, id))?.reason ?? null;
    } catch (e) {
      console.error('banCheck: không đọc được player_bans', e);
    }
    if (reason !== null) break;
  }
  if (reason !== null) return c.json({ error: 'Tài khoản đã bị khóa', code: 'banned', reason } satisfies BannedError, 403);
  await next();
};
