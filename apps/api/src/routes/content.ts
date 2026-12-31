// GET /v1/content?have=<version>: version hiện hành trong KV, kèm bundle khi client chưa có version đó.
// KV chưa có nội dung thì version rỗng, changed false.
// GET /v1/content?version=<version>: bundle của đúng version đó (client gặp content_stale thì nạp đúng bản PlayerActor đang dùng,
// 5). Không có thì 404.
// Trả nguyên chữ bundle trong KV (không parse rồi stringify lại). ?version= là bản cố định nên cache một năm
// (immutable); ?have= hỏi bản hiện hành nên cache ngắn SHORT_CACHE.
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { KV_CONTENT_VERSION, kvContentKey } from '../content-keys';
import { ApiError } from './errors';

export const contentRoutes = new Hono<AppEnv>();

const VERSION_RE = /^[0-9a-f]{1,32}$/;
const LONG_CACHE = 'public, max-age=31536000, immutable';
const SHORT_CACHE = 'public, max-age=30';

/** Thân { version, changed: true, bundle } ghép từ chữ JSON đã lưu. */
const bundleBody = (version: string, text: string): string => `{"version":${JSON.stringify(version)},"changed":true,"bundle":${text}}`;
const headers = (cache: string) => ({ 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': cache });

contentRoutes.get('/content', async c => {
  const want = c.req.query('version');
  if (want !== undefined) {
    if (!VERSION_RE.test(want)) throw new ApiError(400, 'version sai');
    const text = await c.env.CONTENT.get(kvContentKey(want), { type: 'text', cacheTtl: 300 });
    if (!text) throw new ApiError(404, 'Không có nội dung version này');
    return c.body(bundleBody(want, text), 200, headers(LONG_CACHE));
  }
  const have = c.req.query('have') ?? '';
  const version = (await c.env.CONTENT.get(KV_CONTENT_VERSION)) ?? '';
  if (!version || version === have) {
    c.header('Cache-Control', SHORT_CACHE);
    return c.json({ version, changed: false });
  }
  const text = await c.env.CONTENT.get(kvContentKey(version), { type: 'text', cacheTtl: 300 });
  if (!text) throw new ApiError(503, 'Nội dung version hiện hành chưa có trong KV');
  return c.body(bundleBody(version, text), 200, headers(SHORT_CACHE));
});
