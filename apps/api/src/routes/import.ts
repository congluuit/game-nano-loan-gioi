// POST /v1/account/import. Thân tối đa
// online/account.json import.maxBytes (index.ts bỏ giới hạn 64 KB chung cho riêng route này, route tự kiểm). Gọi
// PlayerActor.importLocal. Hợp đồng ImportBody, ImportResponse ở @nxt/core net-account.ts.
// Mã HTTP: 200 ok; 409 already_imported, server_has_progress; 400 invalid (thân sai, save hỏng); 413 too_large. Thân lỗi luôn là
// ImportResponse ({ ok: false, error, code }), cùng có trường error như mọi lỗi khác của API.
// Save máy chỉ chuyển vào nhân vật cũ roleId = userId hoặc nhân vật tạo đầu tiên của tài khoản
// (account/roles.ts importAllowed). Nhân vật khác trả 409 already_imported kèm lời giải thích, không đụng DO.
// Công tắc IMPORT_LOCAL (wrangler.toml): "0" là đóng hẳn, mọi lượt trả 409 already_imported trước khi đọc thân. Giới hạn tần suất
// riêng (rateLimitImport) gắn ở index.ts sau requireSession.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ImportResponse } from '@nxt/core';
import { onlineAccount } from '@nxt/data';
import type { AppEnv } from '../env';
import { importAllowed } from '../account/roles';

export const importRoutes = new Hono<AppEnv>();

type ImportFail = Extract<ImportResponse, { ok: false }>;

const STATUS: Record<ImportFail['code'], ContentfulStatusCode> = {
  already_imported: 409, server_has_progress: 409, invalid: 400, too_large: 413
};

const fail = (code: ImportFail['code'], error: string): ImportFail => ({ ok: false, error, code });

/** Kiểm thân ImportBody tối thiểu (save sâu do checkImport kiểm). */
export function parseImportBody(body: unknown): { save: unknown; savedAt: number } | ImportFail {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('invalid', 'Thân phải là object JSON');
  const { save, savedAt } = body as Record<string, unknown>;
  if (typeof save !== 'object' || save === null) return fail('invalid', 'Thiếu save');
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return fail('invalid', 'savedAt phải là số');
  return { save, savedAt };
}

importRoutes.post(
  '/account/import',
  async (c, next) => {
    if (c.env.IMPORT_LOCAL === '0') return c.json(fail('already_imported', 'Chuyển save trên máy lên server đã đóng'), 409);
    await next();
  },
  bodyLimit({
    maxSize: onlineAccount.import.maxBytes,
    onError: c => c.json(fail('too_large', `Save quá lớn (tối đa ${Math.round(onlineAccount.import.maxBytes / 1024)} KB)`), 413)
  }),
  async c => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(fail('invalid', 'Thân không phải JSON'), 400);
    }
    const parsed = parseImportBody(body);
    if ('ok' in parsed) return c.json(parsed, STATUS[parsed.code]);
    const userId = c.var.userId || c.var.playerId;
    if (!(await importAllowed(c.env.DB, userId, c.var.playerId))) {
      return c.json(fail('already_imported', 'Save trên máy chỉ chuyển được vào nhân vật đầu tiên của tài khoản'), 409);
    }
    const actor = c.env.PLAYER.get(c.env.PLAYER.idFromName(c.var.playerId));
    const res = await actor.importLocal(parsed.save, parsed.savedAt);
    return c.json(res, res.ok ? 200 : STATUS[res.code]);
  }
);
