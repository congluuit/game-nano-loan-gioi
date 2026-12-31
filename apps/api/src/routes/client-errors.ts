// POST /v1/errors. Hợp đồng ở @nxt/core net-errors.ts. Công khai như /v1/track:
// có phiên Bearer thì gắn playerId, không có (màn chào, sendBeacon lúc đóng trang) thì `anon:<anon>` client gửi kèm.
// Thân JSON ClientErrorBatch (text/plain cũng nhận vì sendBeacon gửi vậy để khỏi preflight CORS). Giới hạn tần suất theo IP qua
// client_error_players, client_error_samples ghi server_id của nhân vật (migration 0022).
// RL_READ (khóa errors:<ip>), cỡ theo @nxt/data online/errors.json. Trả { ok, accepted, dropped }; lỗi hỏng bị bỏ, không lỗi cả lô.
// Lỗi 400 khi thân không đọc được hoặc quá maxBatch, 413 khi quá maxBody byte, 429 khi gửi quá nhanh.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { onlineErrors } from '@nxt/data';
import type { ClientErrorResponse } from '@nxt/core';
import type { AppEnv } from '../env';
import { requireSession } from '../auth';
import { parseErrorBody } from '../errors/report';
import { recordErrors } from '../errors/store';
import { errorJson } from './errors';

/** Nhân vật đã xác thực nếu có phiên hợp lệ; không có hoặc sai thì null (không trả 401). Giống track.ts. */
async function optionalPlayer(c: Context<AppEnv>): Promise<{ playerId: string; serverId: string } | null> {
  if (!c.req.header('Authorization') && !c.req.header('X-Dev-Player')) return null;
  let ok = false;
  try {
    await requireSession(c, async () => {
      ok = true;
    });
  } catch {
    return null;
  }
  return ok ? { playerId: c.var.playerId, serverId: c.var.serverId ?? '' } : null;
}

export const clientErrorRoutes = new Hono<AppEnv>();

clientErrorRoutes.post('/errors', async c => {
  const rl = c.env.RL_READ as RateLimit | undefined;
  if (rl && typeof rl.limit === 'function') {
    const { success } = await rl.limit({ key: `errors:${c.req.header('CF-Connecting-IP') ?? 'unknown'}` });
    if (!success) return errorJson(c, 429, 'Gửi báo lỗi quá nhanh');
  }
  const text = await c.req.text();
  if (text.length > onlineErrors.maxBody) return errorJson(c, 413, 'Lô lỗi quá lớn');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return errorJson(c, 400, 'Thân yêu cầu không phải JSON');
  }
  const now = Date.now();
  const parsed = parseErrorBody(body, now);
  if (typeof parsed === 'string') return errorJson(c, 400, parsed);
  if (parsed.errors.length > 0) {
    const real = await optionalPlayer(c);
    const player = real?.playerId ?? (parsed.anon ? `anon:${parsed.anon}` : 'anon');
    // Dòng người gặp và mẫu lỗi kèm máy chủ của nhân vật (anon thì rỗng) để lọc và xóa theo máy chủ.
    const work = recordErrors(c.env.DB, player, parsed.errors, now, real?.serverId ?? '').catch(e => console.error('ghi lỗi client hỏng', e));
    // Ghi D1 sau khi trả lời để client (sendBeacon, trang đang đóng) không phải chờ.
    try {
      c.executionCtx.waitUntil(work);
    } catch {
      await work;
    }
  }
  const res: ClientErrorResponse = { ok: true, accepted: parsed.errors.length, dropped: parsed.dropped };
  return c.json(res);
});
