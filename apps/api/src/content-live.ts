// Server dùng nội dung theo KV. refreshContent đọc `content:version` (giữ KEEP_MS trong isolate, không đọc KV mỗi
// lệnh), version đổi thì tải bundle `content:<version>` và gọi applyContentBundle của @nxt/core: mọi defaultContent(), makeCtx trong
// isolate (PlayerActor, route, cron, hàng đợi) dùng bản đó. Bundle đã nhận nhớ theo version trong isolate. KV lỗi hay thiếu binding
// thì giữ bản đang dùng (lần đầu là bản đóng gói). want là version client đang dùng (CmdRequest.content): khác bản đang dùng thì
// đọc lại KV ngay (client có thể đã thấy bản mới trước isolate này), mỗi version lạ chỉ đọc lại một lần trong FORCE_GAP_MS.
// Gọi qua refreshLive (objects/live-cache.ts) ở PlayerActor và route sự kiện, middleware của index.ts, scheduled (cron.ts), queue.ts.
import { activeContentVersion, applyContentBundle } from '@nxt/core';
import type { ContentBundle } from '@nxt/core';
import { KV_CONTENT_VERSION, kvContentKey } from './content-keys';

export const CONTENT_KEEP_MS = 60_000;
const FORCE_GAP_MS = 5_000;

let checkedAt = 0;
/** version KV lần đọc gần nhất ('' là KV chưa có nội dung). */
let kvVersion: string | null = null;
let forcedWant = '';
let forcedAt = 0;
let inflight: Promise<void> | null = null;
/** Bundle đã tải theo version (giữ một bản gần nhất, đủ để quay lại không tải lại khi KV đọc lệch giữa các vùng). */
let lastBundle: ContentBundle | null = null;

export async function refreshContent(env: { CONTENT?: KVNamespace }, now = Date.now(), want?: string): Promise<string> {
  const stale = now - checkedAt >= CONTENT_KEEP_MS;
  const force = !!want && want !== activeContentVersion() && (want !== forcedWant || now - forcedAt >= FORCE_GAP_MS);
  if (!stale && !force) return activeContentVersion();
  if (force) { forcedWant = want!; forcedAt = now; }
  inflight ??= load(env, now).finally(() => { inflight = null; });
  await inflight;
  return activeContentVersion();
}

async function load(env: { CONTENT?: KVNamespace }, now: number): Promise<void> {
  checkedAt = now;
  const kv = env.CONTENT;
  if (!kv) return;
  try {
    const v = (await kv.get(KV_CONTENT_VERSION)) ?? '';
    if (v === kvVersion) return;
    if (!v) {
      kvVersion = v;
      applyContentBundle(null);
      return;
    }
    let bundle = lastBundle?.version === v ? lastBundle : null;
    if (!bundle) {
      const text = await kv.get(kvContentKey(v));
      if (!text) { console.error(`content: thiếu bundle ${v} trong KV, giữ bản đang dùng`); return; }
      bundle = JSON.parse(text) as ContentBundle;
    }
    const r = applyContentBundle(bundle);
    if (!r.adopted) console.warn(`content: bỏ bundle ${v} (${r.reason ?? 'không rõ'}), dùng bản đóng gói ${r.version}`);
    lastBundle = bundle;
    kvVersion = v;
  } catch (e) {
    console.error('content: đọc KV lỗi, giữ bản đang dùng', e);
  }
}

/** Cho test: quên nhịp đọc để lần gọi sau đọc KV ngay. */
export function resetContentCache(): void {
  checkedAt = 0;
  kvVersion = null;
  forcedWant = '';
  forcedAt = 0;
  lastBundle = null;
  applyContentBundle(null);
}
