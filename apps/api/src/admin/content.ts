// Version nội dung trong KV. scripts/publish-content.ts ghi `content:<version>` (bundle) rồi `content:version` (đang
// chạy); admin liệt kê các bundle đã có và chọn version đang chạy (quay lui bản cũ không cần đẩy lại). Kích thước, publishedAt của
// mỗi bundle đọc một lần rồi nhớ ở khóa `admin:cmeta:<version>` để lần sau khỏi tải bundle vài trăm KB.
import type { AdminContentList, AdminContentVersion } from '@nxt/core';
import type { Env } from '../env';
import { KV_CONTENT_VERSION, kvContentKey } from '../content-keys';
import type { ContentBundle } from '../content-keys';

const META_PREFIX = 'admin:cmeta:';
const LIST_MAX = 200;

async function versionMeta(env: Env, version: string): Promise<AdminContentVersion | null> {
  const cached = await env.CONTENT.get<{ at: number; size: number }>(META_PREFIX + version, 'json');
  if (cached) return { version, at: cached.at, size: cached.size };
  const text = await env.CONTENT.get(kvContentKey(version));
  if (!text) return null;
  let at = 0;
  try {
    at = Number((JSON.parse(text) as Partial<ContentBundle>).publishedAt) || 0;
  } catch { /* bundle hỏng vẫn liệt kê để admin thấy */ }
  const meta = { at, size: new TextEncoder().encode(text).length };
  await env.CONTENT.put(META_PREFIX + version, JSON.stringify(meta));
  return { version, ...meta };
}

export async function listContent(env: Env): Promise<AdminContentList> {
  const active = (await env.CONTENT.get(KV_CONTENT_VERSION)) ?? '';
  const names: string[] = [];
  let cursor: string | undefined;
  do {
    const page: KVNamespaceListResult<unknown, string> = await env.CONTENT.list({ prefix: 'content:', ...(cursor ? { cursor } : {}) });
    for (const k of page.keys) if (k.name !== KV_CONTENT_VERSION) names.push(k.name.slice('content:'.length));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor && names.length < LIST_MAX);
  const metas = await Promise.all(names.slice(0, LIST_MAX).map(v => versionMeta(env, v)));
  const versions = metas.filter((m): m is AdminContentVersion => !!m).sort((a, b) => b.at - a.at || a.version.localeCompare(b.version));
  return { active, versions };
}

/** Đặt version đang chạy; bundle phải có trong KV và đúng version. Trả version cũ để ghi nhật ký. */
export async function activateContent(env: Env, version: string): Promise<{ active: string; previous: string } | null> {
  const bundle = await env.CONTENT.get<ContentBundle>(kvContentKey(version), 'json');
  if (!bundle || bundle.version !== version) return null;
  const previous = (await env.CONTENT.get(KV_CONTENT_VERSION)) ?? '';
  await env.CONTENT.put(KV_CONTENT_VERSION, version);
  return { active: version, previous };
}
