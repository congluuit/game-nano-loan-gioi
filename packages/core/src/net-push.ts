// Kiểu dây của thông báo đẩy. Game gọi qua apps/game/src/net/push.ts.
// Route (Bearer):
//   POST   /v1/push/token  PushTokenBody      -> PushPrefsResponse   đăng ký hoặc làm mới token của thiết bị này
//   DELETE /v1/push/token  { token }          -> { ok: true }        gỡ token (đăng xuất, tắt thông báo)
//   GET    /v1/push/prefs                     -> PushPrefsResponse
//   POST   /v1/push/prefs  Partial<PushPrefs> -> PushPrefsResponse   bật tắt từng loại (khóa thiếu giữ nguyên)
//   POST   /v1/push/test   { kind? }          -> PushTestResponse    gửi ngay một tin thử tới máy của mình (dev, staging; production 404)
// Lịch gửi: PlayerActor tính sau mỗi lệnh (objects/player-push.ts), cron gửi loại toàn server (boss mới, sự kiện).
// Giờ yên lặng, tối đa mỗi ngày ở @nxt/data online/push.json. Bấm thông báo mở màn theo screen (data của FCM, payload web push).

// Thêm guildwar_open, arena_drop, ticket_full, guild_boss (lịch riêng của PlayerActor, apps/api/src/push/plan.ts).
export type PushKind = 'idle_full' | 'expedition_back' | 'boss_new' | 'event_start' | 'guildwar_open' | 'arena_drop' | 'ticket_full' | 'guild_boss' | 'market_open' | 'market_raid';

/** fcm: token FCM (Android, iOS qua FCM). webpush: PushSubscription JSON của trình duyệt (PWA). */
export type PushTransport = 'fcm' | 'webpush';

export interface PushTokenBody {
  transport: PushTransport;
  /** Token FCM, hoặc JSON.stringify(PushSubscription) với webpush. */
  token: string;
  platform: 'android' | 'ios' | 'web';
}

export type PushPrefs = Record<PushKind, boolean>;

export interface PushPrefsResponse {
  prefs: PushPrefs;
  /** Số thiết bị đang nhận. */
  devices: number;
  /** Khóa công khai VAPID cho web push (rỗng là server chưa bật web push). */
  vapidPublicKey: string;
}

export interface PushTestResponse {
  devices: number;
  sent: number;
  /** Token chết đã gỡ. */
  dead: number;
  failed: number;
  /** Kênh chưa cấu hình (thiếu FCM hoặc VAPID). */
  skipped: number;
}

/** Dữ liệu kèm khi bấm thông báo: FCM data, payload web push (push-sw.js chuyển cho trang). */
export interface PushOpenData {
  kind: PushKind;
  /** Screen của game (online/push.json screens). */
  screen: string;
}
