// Ghi sự kiện vào Workers Analytics Engine (task analytics giữ file này và routes/track.ts, hooks/analytics.ts,
// routes/admin-metrics.ts). Binding env.ANALYTICS thiếu (test, môi trường lạ) thì bỏ qua. Không bao giờ ném lỗi.
// Quy ước cột (mọi truy vấn SQL ở routes/admin-metrics.ts dựa vào đây, đổi thứ tự cột là hỏng số cũ):
//   index1   playerId đã xác thực, hoặc `anon:<id cài đặt>` khi client chưa đăng nhập, hoặc `anon` khi không có gì.
//            Analytics Engine lấy mẫu theo index1, nên một người chơi luôn rơi cùng một mẫu.
//   blob1    tên sự kiện (EVENT_NAMES).
//   blob2    nguồn: 'server' (hook sau lệnh) hoặc 'client' (POST /v1/track).
//   blob3..  tags của sự kiện theo thứ tự trong EVENT_SCHEMA (tối đa MAX_TAGS, mỗi cái tối đa MAX_TAG_LEN ký tự).
//   double1.. values của sự kiện theo thứ tự trong EVENT_SCHEMA (tối đa MAX_VALUES, số hữu hạn).
//   Nhóm thử nghiệm A/B là tag `exp:<thử nghiệm>=<biến thể>` gắn sau các tag của EVENT_SCHEMA; phễu
//            (funnels/queries.ts) tìm nó ở bất kỳ cột blob3 đến blob8.
//   blob9: máy chủ của nhân vật (serverId), rỗng khi không biết (anon, điểm cũ trước đây).
//            Tag đệm rỗng cho đủ MAX_TAGS cột để serverId luôn ở blob9. Analytics Engine không xóa từng dòng được, admin lọc bỏ
//            Alpha bằng cột này.
// Mỗi dòng có thể đại diện nhiều dòng gốc khi bị lấy mẫu: mọi phép đếm phải dùng SUM(_sample_interval), không COUNT(*).

import { experimentTags, isVirtualId } from '@nxt/core';
import type { ExperimentVariants } from '@nxt/core';
import type { Env } from './env';

export interface TrackEvent {
  /** Tên sự kiện, một trong EVENT_NAMES. */
  name: string;
  playerId?: string;
  /** Chuỗi phụ theo EVENT_SCHEMA[name].tags. */
  tags?: string[];
  /** Số phụ theo EVENT_SCHEMA[name].values. */
  values?: number[];
  /** Nhóm thử nghiệm của người chơi, thành tag `exp:<id>=<biến thể>` sau các tag của EVENT_SCHEMA. */
  exp?: ExperimentVariants;
  /** Máy chủ của nhân vật (blob9). */
  serverId?: string;
}

export type EventSource = 'server' | 'client';

interface EventDef {
  source: EventSource;
  /** Tên các tag theo thứ tự blob3, blob4, ... (chỉ để đọc, không gửi đi). */
  tags: readonly string[];
  /** Tên các value theo thứ tự double1, double2, ... */
  values: readonly string[];
}

/**
 * Danh sách sự kiện. Server ghi qua hooks/analytics.ts, client gửi qua POST /v1/track (chỉ nhận source 'client').
 * Thêm sự kiện: thêm vào đây (tags, values nối vào cuối), cập nhật QUERIES ở routes/admin-metrics.ts nếu cần biểu đồ.
 */
export const EVENT_SCHEMA = {
  /** Lần đầu trong ngày (UTC) người chơi mở state hoặc chạy lệnh. Một dòng mỗi người mỗi ngày, nên DAU = tổng dòng. */
  session_day: { source: 'server', tags: ['via'], values: ['daysSinceCreate'] },
  /** Qua ải chiến dịch. first là '1' khi qua lần đầu (phễu ải chỉ đếm lần đầu). */
  stage_clear: { source: 'server', tags: ['first', 'chapter'], values: ['stage'] },
  /** Một lần bấm quay gacha. pay là free, ticket, gem. */
  gacha: { source: 'server', tags: ['banner', 'pay'], values: ['pulls', 'ssr', 'sr'] },
  /** Nhận một gói nạp (grant_product). price là giá niêm yết (VND). */
  purchase: { source: 'server', tags: ['product', 'kind', 'first'], values: ['price'] },
  /** Lệnh trận bị core từ chối (submit_battle lệch, ải chưa mở, ...). reason cắt ngắn. */
  battle_reject: { source: 'server', tags: ['cmd', 'reason'], values: [] },
  /** Người chơi bấm bỏ qua trận. watched là số giây đã xem, total là độ dài trận (giây). */
  battle_skip: { source: 'client', tags: ['mode'], values: ['watched', 'total', 'stage'] },
  /** Trận được xem đến hết, không bỏ qua. */
  battle_watch_full: { source: 'client', tags: ['mode'], values: ['total', 'stage'] },
  /** Xuất clip ở Rạp chiếu. format là webm, mp4, gif; target là save hoặc share. */
  clip_export: { source: 'client', tags: ['format', 'target'], values: ['seconds'] },
  /** Độ dài một phiên chơi (giây có trang hiện), gửi lúc ẩn trang hoặc đóng. */
  session_length: { source: 'client', tags: ['platform'], values: ['seconds'] },
  /** Funnels: lần đầu tới một bước tutorial ('done' khi xong). minutes tính từ lúc tạo tài khoản. Phễu đọc D1. */
  tutorial_step: { source: 'server', tags: ['step'], values: ['minutes'] }
} as const satisfies Record<string, EventDef>;

export type EventName = keyof typeof EVENT_SCHEMA;
export const EVENT_NAMES = Object.keys(EVENT_SCHEMA) as EventName[];
export const CLIENT_EVENT_NAMES = EVENT_NAMES.filter(n => EVENT_SCHEMA[n].source === 'client');

export const MAX_TAGS = 6;
export const MAX_VALUES = 6;
export const MAX_TAG_LEN = 64;
/** Analytics Engine giới hạn index 96 byte. */
const MAX_INDEX_LEN = 96;

export function isEventName(name: unknown): name is EventName {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(EVENT_SCHEMA, name);
}

/** Dựng điểm dữ liệu theo quy ước cột. Xuất để test kiểm thứ tự cột. */
export function toDataPoint(e: TrackEvent, source: EventSource): AnalyticsEngineDataPoint {
  const own = (e.tags ?? []).slice(0, MAX_TAGS).map(t => String(t).slice(0, MAX_TAG_LEN));
  // Tag nhóm thử nghiệm đứng sau đủ số tag của EVENT_SCHEMA (thiếu thì đệm rỗng) để không chiếm cột của tag thường.
  const exp = experimentTags(e.exp);
  const width = isEventName(e.name) ? EVENT_SCHEMA[e.name].tags.length : own.length;
  const tags = exp.length > 0 ? [...own, ...Array<string>(Math.max(0, width - own.length)).fill(''), ...exp].slice(0, MAX_TAGS) : own;
  const values = (e.values ?? []).slice(0, MAX_VALUES).map(v => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
  const index = (e.playerId && e.playerId.length > 0 ? e.playerId : 'anon').slice(0, MAX_INDEX_LEN);
  const padded = [...tags, ...Array<string>(Math.max(0, MAX_TAGS - tags.length)).fill('')];
  return { indexes: [index], blobs: [e.name, source, ...padded, (e.serverId ?? '').slice(0, MAX_TAG_LEN)], doubles: values };
}

/** Ghi một sự kiện. Không có binding thì bỏ; lỗi của binding chỉ ghi log. Người chơi ảo (id v_) không bao giờ ghi. */
export function track(env: Pick<Env, 'ANALYTICS'>, e: TrackEvent, source: EventSource = 'server'): void {
  const ds = env.ANALYTICS;
  if (!ds || typeof ds.writeDataPoint !== 'function') return;
  if (e.playerId && isVirtualId(e.playerId)) return;
  try {
    ds.writeDataPoint(toDataPoint(e, source));
  } catch (err) {
    console.error('analytics writeDataPoint', err);
  }
}
