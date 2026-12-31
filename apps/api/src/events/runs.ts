// Lượt sự kiện phía server cho Đua Top và Boss Sự Kiện (giữ apps/api/src/events/**).
// Core chỉ trả lượt đang chạy (activeEvents) và lượt trong graceDays theo state; server cần thêm lượt vừa hết của mọi người
// (cron chốt bảng, route xem bảng hay boss của lượt vừa hết) nên dò lại bằng activeEvents tại các mốc lùi về quá khứ.
// Lượt theo nhân vật (schedule account, Tân Thủ) không có ở đây: activeEvents không có state.
import { activeEvents } from '@nxt/core';
import type { ActiveEvent, GameContent } from '@nxt/core';
import type { EventDef } from '@nxt/data';

const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
/** Bước dò lượt đã qua: lượt ngắn hơn bước này có thể bị sót (sự kiện thật chạy ít nhất một ngày). */
const STEP_MS = 3 * HOUR_MS;
/** Run hợp lệ: `<id>@<ngày game>`. */
export const RUN_RE = /^[A-Za-z0-9_-]{1,64}@\d{4}-\d{2}-\d{2}$/;

/** Lượt (đang chạy hay đã hết) có endAt trong (now - backMs, now] hoặc đang chạy tại now, không trùng run, lọc theo keep. */
export function runsSince(content: GameContent, now: number, backMs: number, keep: (d: EventDef) => boolean): ActiveEvent[] {
  const out = new Map<string, ActiveEvent>();
  const add = (r: ActiveEvent) => { if (keep(r.def) && !out.has(r.run)) out.set(r.run, r); };
  for (let t = now; t >= now - backMs; t -= STEP_MS) for (const r of activeEvents(t, content)) add(r);
  // Sự kiện cố định ngắn hơn bước dò: đọc thẳng start, end.
  for (const def of content.events.events) {
    if (!def.start || !def.end || !keep(def)) continue;
    const startAt = Date.parse(def.start);
    const endAt = Date.parse(def.end);
    if (!(startAt < endAt) || startAt > now || endAt <= now - backMs) continue;
    for (const r of activeEvents(startAt, content)) if (r.def.id === def.id) add(r);
  }
  return [...out.values()].filter(r => r.endAt > now - backMs);
}

/** Lượt đang chạy của sự kiện id thỏa keep; null là không có. */
export function liveRunOf(content: GameContent, id: string, now: number, keep: (d: EventDef) => boolean): ActiveEvent | null {
  return activeEvents(now, content).find(r => r.def.id === id && keep(r.def)) ?? null;
}

/**
 * Lượt của sự kiện id cho route: không ghi run là lượt đang chạy; ghi run thì lượt đó nếu đang chạy hay hết trong backMs.
 * null khi không tìm thấy.
 */
export function findRunOf(content: GameContent, id: string, run: string | undefined, now: number, backMs: number, keep: (d: EventDef) => boolean): ActiveEvent | null {
  if (!run) return liveRunOf(content, id, now, keep);
  if (!RUN_RE.test(run) || !run.startsWith(`${id}@`)) return null;
  return runsSince(content, now, backMs, keep).find(r => r.run === run) ?? null;
}
