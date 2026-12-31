// POST /v1/track: game gửi lô sự kiện chỉ client biết (bỏ qua trận, xem hết trận,
// xuất clip, độ dài phiên). Công khai: có phiên Bearer hợp lệ thì gắn playerId, không có (màn chào, sendBeacon lúc đóng
// trang không gắn được header) thì dùng `anon:<anon>` client gửi kèm, không bao giờ tin playerId client tự khai.
// Thân (JSON; Content-Type text/plain cũng nhận vì sendBeacon gửi vậy để khỏi preflight CORS):
//   { anon?: string, events: Array<{ name, tags?: string[], values?: number[] }> }
// Trả { ok: true, accepted, dropped }. Sự kiện tên lạ hoặc không phải của client bị bỏ (đếm vào dropped), không lỗi cả lô.
// Lỗi 400 khi thân không đọc được hoặc quá MAX_BATCH sự kiện, 413 khi quá MAX_BODY byte.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../env';
import { requireSession } from '../auth';
import { playerExperimentsReadOnly } from '../experiments/assign';
import { EVENT_SCHEMA, MAX_TAG_LEN, MAX_TAGS, MAX_VALUES, isEventName, track } from '../analytics';
import type { TrackEvent } from '../analytics';
import { errorJson } from './errors';

export const MAX_BATCH = 50;
export const MAX_BODY = 16 * 1024;
const ANON_RE = /^[A-Za-z0-9_-]{8,64}$/;

export interface TrackParse {
  events: TrackEvent[];
  dropped: number;
  anon: string | null;
}

/** Kiểm một lô (đã JSON.parse). Trả null khi sai khuôn cả lô. Hàm thuần, xuất để test. */
export function parseTrackBody(body: unknown): TrackParse | string {
  if (!body || typeof body !== 'object') return 'Thân phải là đối tượng';
  const b = body as { events?: unknown; anon?: unknown };
  if (!Array.isArray(b.events)) return 'Thiếu events';
  if (b.events.length > MAX_BATCH) return `Tối đa ${MAX_BATCH} sự kiện mỗi lô`;
  const anon = typeof b.anon === 'string' && ANON_RE.test(b.anon) ? b.anon : null;
  const events: TrackEvent[] = [];
  let dropped = 0;
  for (const raw of b.events) {
    const e = raw as { name?: unknown; tags?: unknown; values?: unknown } | null;
    if (!e || typeof e !== 'object' || !isEventName(e.name) || EVENT_SCHEMA[e.name].source !== 'client') {
      dropped++;
      continue;
    }
    const tags = e.tags === undefined ? [] : e.tags;
    const values = e.values === undefined ? [] : e.values;
    if (
      !Array.isArray(tags) || tags.length > MAX_TAGS || !tags.every(t => typeof t === 'string' && t.length <= MAX_TAG_LEN) ||
      !Array.isArray(values) || values.length > MAX_VALUES || !values.every(v => typeof v === 'number' && Number.isFinite(v))
    ) {
      dropped++;
      continue;
    }
    events.push({ name: e.name, tags: tags as string[], values: values as number[] });
  }
  return { events, dropped, anon };
}

/**
 * Nhân vật đã xác thực nếu request có phiên hợp lệ (playerId, máy chủ theo X-Role); không có hoặc sai thì null (không trả 401).
 */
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

export const trackRoutes = new Hono<AppEnv>();

trackRoutes.post('/track', async c => {
  const rl = c.env.RL_READ as RateLimit | undefined;
  if (rl && typeof rl.limit === 'function') {
    const { success } = await rl.limit({ key: `track:${c.req.header('CF-Connecting-IP') ?? 'unknown'}` });
    if (!success) return errorJson(c, 429, 'Gửi số liệu quá nhanh');
  }
  const text = await c.req.text();
  if (text.length > MAX_BODY) return errorJson(c, 413, 'Lô sự kiện quá lớn');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return errorJson(c, 400, 'Thân yêu cầu không phải JSON');
  }
  const parsed = parseTrackBody(body);
  if (typeof parsed === 'string') return errorJson(c, 400, parsed);
  const real = await optionalPlayer(c);
  const playerId = real?.playerId ?? (parsed.anon ? `anon:${parsed.anon}` : 'anon');
  // Gắn nhóm thử nghiệm (chỉ đọc, không chia mới) để phễu phiên và xem hết trận lọc được theo biến thể.
  const exp = real ? await playerExperimentsReadOnly(c.env, real.playerId).catch(() => undefined) : undefined;
  // Điểm đo kèm máy chủ của nhân vật (blob9), anon thì rỗng.
  const serverId = real?.serverId ?? '';
  for (const e of parsed.events) track(c.env, { ...e, playerId, exp, serverId }, 'client');
  return c.json({ ok: true, accepted: parsed.events.length, dropped: parsed.dropped });
});
