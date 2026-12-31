// Binding và biến của Worker (khớp wrangler.toml). AUTH_SECRET đặt bằng `wrangler secret put AUTH_SECRET` (dev: .dev.vars).
import type { PlayerActor } from './objects/PlayerActor';
import type { SeasonLeaderboard } from './objects/SeasonLeaderboard';
import type { WorldBoss } from './objects/WorldBoss';
import type { GuildActor } from './objects/GuildActor';
import type { ArenaLadder } from './objects/ArenaLadder';
import type { WorldChat } from './objects/WorldChat';
import type { DirectChat } from './objects/DirectChat';
import type { GuildWarHub } from './objects/GuildWarHub';
import type { GuildWarActor } from './objects/GuildWarActor';
import type { GuildPartyActor } from './objects/GuildPartyActor';
import type { SummitActor } from './objects/SummitActor';
import type { ServerOpsActor } from './objects/ServerOpsActor';

export interface Env {
  PLAYER: DurableObjectNamespace<PlayerActor>;
  /** Bảng xếp hạng, một instance mỗi bảng và kỳ (names.ts boardName). */
  BOARD: DurableObjectNamespace<SeasonLeaderboard>;
  /** Boss thế giới, một instance mỗi ngày game (names.ts worldBossName). */
  WORLD_BOSS: DurableObjectNamespace<WorldBoss>;
  /** Bang, một instance mỗi bang (names.ts guildName). */
  GUILD: DurableObjectNamespace<GuildActor>;
  /** Bậc thang Đấu trường, một instance toàn server (objects/ArenaLadder.ts LADDER_NAME). */
  LADDER: DurableObjectNamespace<ArenaLadder>;
  /** Chat Thế Giới, một instance mỗi phòng `room:<n>`, phòng 1 kiêm hub (objects/WorldChat.ts, chat/core.ts roomName). */
  WORLD_CHAT: DurableObjectNamespace<WorldChat>;
  /** Chat riêng, một instance mỗi cặp `dm:<a>~<b>` (objects/DirectChat.ts, chat/core.ts dmName). */
  DIRECT_CHAT: DurableObjectNamespace<DirectChat>;
  /** Bang chiến: điều phối một instance `main` (objects/GuildWarHub.ts) và một instance mỗi cặp `gw:<warId>` (GuildWarActor). */
  GUILD_WAR_HUB: DurableObjectNamespace<GuildWarHub>;
  GUILD_WAR: DurableObjectNamespace<GuildWarActor>;
  /** Phòng Liên Hoan Bang, một instance mỗi bang `gp:<guildId>` (objects/GuildPartyActor.ts). */
  GUILD_PARTY: DurableObjectNamespace<GuildPartyActor>;
  /** Giải Đỉnh Cao, một instance mỗi tuần `summit:<thứ Hai>` (objects/SummitActor.ts, summit/schedule.ts actorName). */
  SUMMIT: DurableObjectNamespace<SummitActor>;
  /** Việc nền gộp, xóa sạch, Dò rác máy chủ, một instance `main` (objects/ServerOpsActor.ts). */
  SERVER_OPS: DurableObjectNamespace<ServerOpsActor>;
  /** Workers Analytics Engine (analytics.ts). Thiếu (test) thì bỏ qua. */
  ANALYTICS?: AnalyticsEngineDataset;
  /** Giới hạn tần suất của Cloudflare (middleware/ratelimit.ts). */
  RL_CMD: RateLimit;
  RL_AUTH: RateLimit;
  RL_READ: RateLimit;
  DB: D1Database;
  CONTENT: KVNamespace;
  ASSETS: R2Bucket;
  ENV_NAME: 'dev' | 'staging' | 'production';
  /** Commit đang chạy, tools/launch/deploy.mjs truyền qua --var lúc deploy; /v1/health trả lại. Chạy cục bộ thì không có. */
  BUILD_SHA?: string;
  /** Danh sách origin cho CORS, ngăn bằng dấu phẩy. */
  ALLOWED_ORIGINS: string;
  /** "1" thì tin opts.adWatched, opts.purchased và cho lệnh dev_* (dev, staging). */
  TRUST_CLIENT_FLAGS: string;
  /**
   * Chỉ ENV_NAME dev: số ms cộng vào giờ của PlayerActor (ctx.now của mọi lệnh) để thử sự kiện tuần chưa tới, ví dụ
   * `wrangler dev --var DEV_NOW_OFFSET_MS:1036800000` (12 ngày). Staging, production bỏ qua.
   */
  DEV_NOW_OFFSET_MS?: string;
  /** "1" thì bật Người chơi ảo (routes/admin-virtual.ts, cron VIRTUAL_CRON). Production luôn từ chối (virtual/gate.ts). */
  VIRTUAL_PLAYERS?: string;
  /** "1" thì server chỉ trao thưởng trận qua submit_battle (ctx.strictBattle). */
  STRICT_BATTLE: string;
  AUTH_SECRET: string;
  // Admin, số liệu
  /** Đội Cloudflare Access (ví dụ ten-team.cloudflareaccess.com) và AUD của ứng dụng admin; rỗng là chưa bật Access. */
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  /** Origin của trang admin cho CORS /v1/admin/*, ngăn bằng dấu phẩy. */
  ADMIN_ORIGINS: string;
  /** Secret: header X-Admin-Token cho dev và staging khi chưa có Access. Rỗng hoặc thiếu là tắt. */
  ADMIN_DEV_TOKEN?: string;
  /**
   * Email admin được làm việc phá hủy (xóa người chơi, xóa sạch hay gộp máy chủ, xóa nhật ký), ngăn bằng dấu phẩy.
   * Rỗng: dev, staging thì ai vào admin cũng được; production thì không ai được (middleware/admin.ts requireSuper).
   */
  SUPER_ADMINS?: string;
  CF_ACCOUNT_ID: string;
  ANALYTICS_DATASET: string;
  /** Secret: token đọc Analytics Engine SQL API. */
  CF_ANALYTICS_TOKEN?: string;
  // OAuth
  PUBLIC_API_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID: string;
  APPLE_TEAM_ID: string;
  APPLE_KEY_ID: string;
  APPLE_PRIVATE_KEY?: string;
  ZALO_APP_ID: string;
  ZALO_APP_SECRET?: string;
  /**
   * Công tắc POST /v1/account/import (routes/import.ts): "0" là đóng chuyển save trên máy lên (trả 409 already_imported), giá trị
   * khác hay thiếu là mở như cũ.
   */
  IMPORT_LOCAL?: string;
  // Push, IAP, quảng cáo, thanh toán web
  /** Hàng đợi biên lai (iap và web-payment đẩy, queue.ts tiêu thụ rồi gọi purchases/grant.ts). Thiếu (test) thì cấp thẳng. */
  PURCHASES?: Queue<PurchaseMessage>;
  /** FCM HTTP v1 (push/**). Rỗng là tắt gửi FCM. */
  FCM_PROJECT_ID: string;
  /** Secret: JSON khóa tài khoản dịch vụ Firebase. */
  FCM_SERVICE_ACCOUNT?: string;
  /** Web push VAPID; khóa riêng là secret. */
  VAPID_PUBLIC_KEY: string;
  VAPID_SUBJECT: string;
  VAPID_PRIVATE_KEY?: string;
  /** RevenueCat (iap/**): tên project cho nhật ký; secret REVENUECAT_WEBHOOK_AUTH là header Authorization của webhook. */
  REVENUECAT_PROJECT: string;
  REVENUECAT_WEBHOOK_AUTH?: string;
  /** Secret: khóa REST v2 của RevenueCat để hỏi lại giao dịch (tùy chọn). */
  REVENUECAT_API_KEY?: string;
  /** "1" thì nhận callback SSV của AdMob (ads/**). */
  ADMOB_SSV: string;
  /** Cổng thanh toán web đang bật (payment/**): "fake" hoặc rỗng là tắt. */
  PAY_GATEWAY: string;
  /** Secret: khóa HMAC ký webhook của cổng giả. */
  PAY_FAKE_SECRET?: string;
  /** Workers Static Assets của game (chỉ production, wrangler.toml env.production assets). */
  STATIC?: Fetcher;
}

/** Thông điệp trong hàng đợi PURCHASES (purchases/grant.ts PurchaseGrant). */
export interface PurchaseMessage {
  playerId: string;
  product: string;
  /** Mã giao dịch duy nhất toàn hệ thống, có tiền tố nguồn (rc:, web:, fake:). Trùng thì bỏ qua. */
  txId: string;
  source: 'revenuecat' | 'web' | 'fake' | 'admin' | 'beta';
  amountVnd: number;
  /** Giờ thanh toán (ms). */
  at: number;
  /** Hoàn tiền thì true: thu hồi quyền lợi theo purchases/refund.ts. */
  refund?: boolean;
}

/** Biến gắn vào context Hono sau middleware phiên. */
export interface Vars {
  /**
   * Id nhân vật đang chơi (roleId, cũng là tên Durable Object PlayerActor). Header X-Role chọn nhân vật; không gửi thì
   * nhân vật cũ roleId = userId. Route game dùng playerId như trước.
   */
  playerId: string;
  /** Id tài khoản (user.id của better-auth). Route tài khoản (/v1/account, xóa, liên kết, /v1/roles) dùng userId. */
  userId: string;
  /** Máy chủ của nhân vật (servers.id) và cụm xã hội hiện tại của máy chủ đó (servers.world_id, Alpha là ''). */
  serverId: string;
  worldId: string;
  /** Email admin sau requireAdmin (middleware/admin.ts); bản dev là 'dev'. */
  adminEmail?: string;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
