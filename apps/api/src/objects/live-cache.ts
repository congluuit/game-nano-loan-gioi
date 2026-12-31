// Lịch sự kiện admin đặt tay (ghép): PlayerActor đọc KV `live:events` (giữ 60 giây trong isolate) rồi setLiveEvents
// của @nxt/core trước khi chạy lệnh, để server và client (net/live.ts) cùng một lịch. Lỗi đọc KV thì giữ bản đang có.
// Nội dung theo KV: mỗi lần gọi cũng làm mới bundle nội dung (content-live.ts refreshContent, cùng nhịp 60 giây);
// want là version nội dung client gửi kèm lệnh, khác bản đang dùng thì đọc lại KV ngay.
import { setLiveEvents } from '@nxt/core';
import type { LiveEvents } from '@nxt/core';
import type { Env } from '../env';
import { LIVE_EVENTS_KEY } from '../cron/run';
import { refreshContent } from '../content-live';

const KEEP_MS = 60_000;
let at = 0;

export async function refreshLive(env: Env, now = Date.now(), want?: string): Promise<void> {
  await refreshContent(env, now, want);
  if (now - at < KEEP_MS) return;
  at = now;
  try {
    const raw = await env.CONTENT.get(LIVE_EVENTS_KEY);
    setLiveEvents(raw ? (JSON.parse(raw) as LiveEvents) : null);
  } catch (e) {
    console.error('live:events đọc lỗi', e);
  }
}
