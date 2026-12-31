// /v1/push/*. Hợp đồng route ở @nxt/core net-push.ts. Mọi route có phiên.
//   POST   /v1/push/token  PushTokenBody   -> PushPrefsResponse   đăng ký hoặc làm mới thiết bị
//   DELETE /v1/push/token  { token }       -> { ok: true }
//   GET    /v1/push/prefs                  -> PushPrefsResponse   kèm khóa công khai VAPID cho web push
//   POST   /v1/push/prefs  Partial<PushPrefs> -> PushPrefsResponse
//   POST   /v1/push/test   { kind? }       -> PushTestResponse    gửi ngay một tin thử tới máy của mình (chỉ dev, staging)
// Thiết bị ghi theo tài khoản (c.var.userId), lựa chọn bật tắt theo nhân vật đang chơi (c.var.playerId).
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { PushKind, PushPrefsResponse, PushTestResponse, PushTokenBody } from '@nxt/core';
import { pushLine, pushText } from '@nxt/data';
import type { AppEnv } from '../env';
import { errorJson } from './errors';
import { sendToDevices } from '../push/send';
import { getPrefs, KINDS, listDevices, normalizeToken, removeToken, setPrefs, upsertToken } from '../push/store';
import { getVapid } from '../push/vapid';

export const pushRoutes = new Hono<AppEnv>();

/** Tài khoản chủ thiết bị (worker test cũ chỉ đặt playerId thì dùng playerId). */
const ownerOf = (c: Context<AppEnv>) => c.var.userId || c.var.playerId;

async function body<T>(c: Context<AppEnv>): Promise<T | null> {
  try { return await c.req.json<T>(); } catch { return null; }
}

async function prefsResponse(c: Context<AppEnv>): Promise<PushPrefsResponse> {
  const [info, vapid] = await Promise.all([getPrefs(c.env.DB, c.get('playerId')), getVapid(c.env)]);
  return { prefs: info.prefs, devices: info.devices, vapidPublicKey: vapid?.publicKey ?? '' };
}

pushRoutes.post('/push/token', async c => {
  const t = normalizeToken(await body<Partial<PushTokenBody>>(c));
  if ('error' in t) return errorJson(c, 400, t.error);
  await upsertToken(c.env.DB, ownerOf(c), t, Date.now(), c.get('playerId'));
  return c.json(await prefsResponse(c));
});

pushRoutes.delete('/push/token', async c => {
  const b = await body<{ token?: unknown }>(c);
  if (typeof b?.token !== 'string' || !b.token) return errorJson(c, 400, 'Thiếu token');
  await removeToken(c.env.DB, ownerOf(c), b.token);
  return c.json({ ok: true as const });
});

pushRoutes.get('/push/prefs', async c => c.json(await prefsResponse(c)));

pushRoutes.post('/push/prefs', async c => {
  const b = await body<Record<string, unknown>>(c);
  if (!b || typeof b !== 'object') return errorJson(c, 400, 'Thiếu thân');
  await setPrefs(c.env.DB, c.get('playerId'), b, Date.now());
  return c.json(await prefsResponse(c));
});

pushRoutes.post('/push/test', async c => {
  if (c.env.ENV_NAME === 'production') return errorJson(c, 404, 'Không có route này');
  const b = await body<{ kind?: unknown }>(c);
  const kind = (KINDS as readonly unknown[]).includes(b?.kind) ? (b!.kind as PushKind) : null;
  const text = kind ? pushLine(kind, Math.floor(Math.random() * 100), {}) : pushText.test;
  const devices = await listDevices(c.env.DB, c.get('playerId'));
  const r = await sendToDevices(c.env, devices, { kind: kind ?? 'idle_full', title: text!.title, body: text!.body, tag: 'nxt-test' });
  return c.json({ devices: devices.length, ...r } satisfies PushTestResponse);
});

pushRoutes.all('/push/*', c => errorJson(c, 404, 'Không có route này'));
