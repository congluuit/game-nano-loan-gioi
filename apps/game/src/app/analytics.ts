// Sự kiện phân tích (phiên, ải, gacha, skip trận, xem hết trận, xuất clip). Chưa có server: giữ 200 sự kiện
// gần nhất trong bộ nhớ (window.__nxtAnalytics khi dev) để kiểm tra; gửi lên Workers Analytics Engine.
export type AnalyticsEvent =
  | 'theater_enter'
  | 'clip_record'
  | 'clip_saved'
  | 'clip_share'
  | 'clip_share_fail'
  | 'clip_share_cancel'
  | 'caption_copy';

import { trackEvent } from '../net/track';

export interface AnalyticsRow { name: AnalyticsEvent; at: number; props: Record<string, string | number | boolean> }

const MAX = 200;
const rows: AnalyticsRow[] = [];

export function track(name: AnalyticsEvent, props: AnalyticsRow['props'] = {}) {
  rows.push({ name, at: Date.now(), props });
  // Ghép: clip xuất xong gửi lên Analytics Engine (net/track.ts, offline thì bỏ).
  if (name === 'clip_saved' || name === 'clip_share') trackEvent('clip_export', [String(props['mode'] ?? ''), name === 'clip_share' ? 'share' : 'save']);
  if (rows.length > MAX) rows.splice(0, rows.length - MAX);
}

export function analyticsRows(): readonly AnalyticsRow[] { return rows; }

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __nxtAnalytics?: () => readonly AnalyticsRow[] }).__nxtAnalytics = analyticsRows;
