// Worker API. Route nằm ở routes/**, phiên ở auth/**, state người chơi ở objects/PlayerActor.ts.
// Hợp đồng route (mọi thân và kết quả là JSON):
//   GET  /v1/health                      -> { ok: true, env, sha, time }
//   GET  /v1/content?have=<version>      -> { version, changed, bundle? }        (KV, xem content-keys.ts)
//   POST /v1/auth/guest { deviceId, ts, sig } -> { token, expiresAt, playerId }  (auth/**)
//   POST /v1/auth/refresh (Bearer)       -> { token, expiresAt, playerId }
//   GET  /v1/state (Bearer)              -> StateResponse (@nxt/core net.ts)
//   POST /v1/cmd (Bearer) CmdRequest     -> CmdResponse
//   GET /v1/board/:board (Bearer) -> BoardResponse (routes/leaderboard.ts)
//   GET  /v1/board/:board/team/:id       -> BoardTeamResponse
//   GET /v1/worldboss (Bearer) -> WorldBossResponse (routes/worldboss.ts)
//   GET /v1/arena/seats (Bearer) -> ArenaSeatsBoard (routes/arena.ts; @nxt/data arena_bots.ts)
//   /v1/guild/* (Bearer), WS /v1/guildchat?ticket= (routes/guild.ts, routes/guild-chat.ts; @nxt/core net-guild.ts)
//   /v1/friends, /v1/friends/* (Bearer) (routes/friends.ts; @nxt/data friends.ts)
//   /v1/chat/*, /v1/dm, /v1/dm/* (Bearer), WS /v1/chat/ws, /v1/dm/ws?ticket= (routes/chat.ts, admin-chat.ts; net-chat.ts)
//   /v1/guildwar, /v1/guildwar/* (Bearer) (routes/guildwar.ts; @nxt/core net-guildwar.ts)
//   /v1/admin/* (Access), GET /v1/live, POST /v1/track (routes/admin*.ts, live.ts, track.ts; net-admin.ts)
//   /v1/account/* (Bearer), /v1/auth/oauth/*, /v1/auth/native/* (routes/account.ts, import.ts, auth/**; net-account.ts)
//   /v1/push/* (Bearer), /v1/ads/* (Bearer trừ /ads/ssv), /v1/iap/* (Bearer trừ /iap/revenuecat)
//   /v1/pay/* (Bearer trừ /pay/webhook/*, /pay/fake/*)
//   GET /v1/servers (công khai), /v1/roles, /v1/roles/* (Bearer), header X-Role chọn nhân vật (servers/**)
//   Hàng đợi PURCHASES: queue.ts cấp gói qua purchases/grant.ts (iap).
// Mọi route có phiên đi qua requireSession rồi banCheck (tài khoản bị khóa trả 403).
// Giới hạn tần suất ở middleware/ratelimit.ts, việc định kỳ ở cron.ts (export scheduled).
// Lỗi luôn là JSON { error } (routes/errors.ts). Thân yêu cầu tối đa 64 KB ở mọi route, /cmd chặt hơn (routes/player.ts).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env } from './env';
import { errorJson, onError, onNotFound } from './routes/errors';
import { healthRoutes } from './routes/health';
import { contentRoutes } from './routes/content';
import { playerRoutes } from './routes/player';
import { authRoutes, requireSession } from './auth';
import { corsMiddleware } from './routes/cors';
import { leaderboardRoutes } from './routes/leaderboard';
import { worldBossRoutes } from './routes/worldboss';
import { arenaRoutes } from './routes/arena';
import { rateLimitAuth, rateLimitCmd, rateLimitImport, rateLimitRead } from './middleware/ratelimit';
import { scheduled } from './cron';
import { banCheck } from './middleware/ban';
import { adminCors, requireAdmin, requireSuper } from './middleware/admin';
import { guildRoutes } from './routes/guild';
import { guildChatTicketRoutes, guildChatWsRoutes } from './routes/guild-chat';
import { adminRoutes } from './routes/admin';
import { adminMetricsRoutes } from './routes/admin-metrics';
import { liveRoutes } from './routes/live';
import { trackRoutes } from './routes/track';
import { accountRoutes } from './routes/account';
import { importRoutes } from './routes/import';
import { pushRoutes } from './routes/push';
import { adsRoutes } from './routes/ads';
import { iapRoutes } from './routes/iap';
import { paymentRoutes } from './routes/payment';
import { queue } from './queue';
import { refreshContent } from './content-live';
import { clientErrorRoutes } from './routes/client-errors';
import { adminErrorRoutes } from './routes/admin-errors';
import { adminFunnelRoutes } from './routes/admin-funnels';
import { adminExperimentRoutes, experimentRoutes } from './routes/experiments';
import { adminPurchaseRoutes } from './routes/admin-purchases';
import { adminBetaRoutes } from './routes/admin-beta';
import { adminVirtualRoutes } from './routes/admin-virtual';
import { betaRoutes } from './routes/beta';
import { friendsRoutes } from './routes/friends';
import { referralRoutes } from './routes/referral';
import { ugcRoutes } from './routes/ugc';
import { marketRoutes } from './routes/market';
import { dormRoutes } from './routes/dorm';
import { adminUgcRoutes } from './routes/admin-ugc';
import { chatRoutes, chatWsRoutes } from './routes/chat';
import { adminChatRoutes } from './routes/admin-chat';
import { guildWarRoutes } from './routes/guildwar';
import { guildPartyRoutes, guildPartyWsRoutes } from './routes/guild-party';
import { summitRoutes } from './routes/summit';
import { eventsRoutes } from './routes/events';
import { stageTeamRoutes } from './routes/stage-teams';
import { serversRoutes } from './servers/routes';
import { adminServersRoutes } from './routes/admin-servers';
// Vận hành máy chủ (gộp, đóng, xóa sạch, Dò rác).
import { adminServerOpsRoutes } from './routes/admin-server-ops';
import { adminServerWipeRoutes } from './routes/admin-server-wipe';
import { adminServerMergeRoutes } from './routes/admin-server-merge';

export { PlayerActor } from './objects/PlayerActor';
export { SeasonLeaderboard } from './objects/SeasonLeaderboard';
export { WorldBoss } from './objects/WorldBoss';
export { GuildActor } from './objects/GuildActor';
export { ArenaLadder } from './objects/ArenaLadder';
export { WorldChat } from './objects/WorldChat';
export { DirectChat } from './objects/DirectChat';
export { GuildWarHub } from './objects/GuildWarHub';
export { GuildWarActor } from './objects/GuildWarActor';
export { SummitActor } from './objects/SummitActor';
export { ServerOpsActor } from './objects/ServerOpsActor';
export { GuildPartyActor } from './objects/GuildPartyActor';

const app = new Hono<AppEnv>();

app.onError(onError);
app.notFound(onNotFound);
// Trang admin có CORS riêng (ADMIN_ORIGINS) nên /v1/admin/* không qua corsMiddleware của game.
const gameCors: MiddlewareHandler<AppEnv> = (c, next) => (c.req.path.startsWith('/v1/admin/') ? next() : corsMiddleware(c, next));
app.use('*', gameCors);
// /v1/account/import nhận save local lớn hơn (routes/import.ts tự kiểm trần online/account.json).
const limit64 = bodyLimit({ maxSize: 64 * 1024, onError: c => errorJson(c, 413, 'Thân yêu cầu quá lớn') });
app.use('*', (c, next) => (c.req.path === '/v1/account/import' ? next() : limit64(c, next)));
// Nội dung theo KV: route trong isolate này dùng bản KV hiện hành (đọc lại tối đa mỗi phút, content-live.ts).
app.use('/v1/*', async (c, next) => { await refreshContent(c.env); await next(); });
app.route('/v1', healthRoutes);
app.route('/v1', contentRoutes);
app.use('/v1/auth/*', rateLimitAuth);
app.route('/v1/auth', authRoutes);
app.use('/v1/state', requireSession, banCheck);
app.use('/v1/state', rateLimitRead);
app.use('/v1/cmd', requireSession, banCheck);
app.use('/v1/cmd', rateLimitCmd);
app.use('/v1/board/*', requireSession, banCheck);
app.use('/v1/board/*', rateLimitRead);
app.use('/v1/worldboss', requireSession, banCheck);
app.use('/v1/worldboss', rateLimitRead);
app.use('/v1/arena/*', requireSession, banCheck);
app.use('/v1/arena/*', rateLimitRead);
// GET /v1/events/board/:event, /v1/events/boss/:event đọc playerId, worldId của phiên. Thiếu hai dòng này (từ
// ) Thì route chạy không phiên, worldId undefined, D1 báo lỗi 500 mỗi khi có lượt Boss Sự Kiện hay Đua Top đang chạy.
app.use('/v1/events/*', requireSession, banCheck);
app.use('/v1/events/*', rateLimitRead);
app.route('/v1', playerRoutes);
app.route('/v1', leaderboardRoutes);
app.route('/v1', worldBossRoutes);
app.route('/v1', eventsRoutes);
app.route('/v1', arenaRoutes);
// Đội qua ải nhiều nhất.
app.use('/v1/stages/*', requireSession, banCheck);
app.use('/v1/stages/*', rateLimitRead);
app.route('/v1', stageTeamRoutes);
// bang. Vé chat gắn trước guildRoutes (guildRoutes có route bắt mọi /guild/*); WebSocket kiểm vé, không qua phiên.
app.use('/v1/guild', requireSession, banCheck);
app.use('/v1/guild/*', requireSession, banCheck);
app.use('/v1/guild/*', rateLimitRead);
app.route('/v1', guildChatTicketRoutes);
app.route('/v1', guildPartyRoutes);
app.route('/v1', guildRoutes);
app.route('/v1', guildChatWsRoutes);
app.route('/v1', guildPartyWsRoutes);
// Bạn bè và mượn tướng.
app.use('/v1/friends', requireSession, banCheck);
app.use('/v1/friends/*', requireSession, banCheck);
app.use('/v1/friends/*', rateLimitRead);
app.route('/v1', friendsRoutes);
// Tuyển Dụng Nội Bộ.
app.use('/v1/referral/*', requireSession, banCheck);
app.use('/v1/referral/*', rateLimitRead);
app.route('/v1', referralRoutes);
// Ra Đề.
app.use('/v1/ugc/*', requireSession, banCheck);
app.use('/v1/ugc/*', rateLimitRead);
app.route('/v1', ugcRoutes);
// Chợ Phiên.
app.use('/v1/market/*', requireSession, banCheck);
app.use('/v1/market/*', rateLimitRead);
app.route('/v1', marketRoutes);
app.use('/v1/dorm/*', requireSession, banCheck);
app.use('/v1/dorm/*', rateLimitRead);
app.route('/v1', dormRoutes);
// Bang chiến.
app.use('/v1/guildwar', requireSession, banCheck);
app.use('/v1/guildwar/*', requireSession, banCheck);
app.use('/v1/guildwar/*', rateLimitRead);
app.route('/v1', guildWarRoutes);
// Giải Đỉnh Cao.
app.use('/v1/summit', requireSession, banCheck);
app.use('/v1/summit/*', requireSession, banCheck);
app.use('/v1/summit/*', rateLimitRead);
app.route('/v1', summitRoutes);
// Nhiều máy chủ. /v1/servers công khai; /v1/roles theo tài khoản (không cần X-Role), servers/routes.ts.
app.use('/v1/servers', rateLimitRead);
app.use('/v1/roles', requireSession, banCheck);
app.use('/v1/roles/*', requireSession, banCheck);
app.use('/v1/roles/*', rateLimitRead);
app.route('/v1', serversRoutes);
// Admin (Access), cờ và lịch sự kiện công khai, sự kiện số liệu từ game.
app.use('/v1/admin/*', adminCors, requireAdmin, requireSuper);
app.route('/v1', adminMetricsRoutes);
// Trang admin phễu, lỗi, thử nghiệm, biên lai gắn trước adminRoutes (adminRoutes có all('/admin/*') bắt mọi đường).
app.route('/v1', adminFunnelRoutes);
app.route('/v1', adminErrorRoutes);
app.route('/v1', adminExperimentRoutes);
app.route('/v1', adminPurchaseRoutes);
// Trang admin Beta (gắn trước adminRoutes).
app.route('/v1', adminBetaRoutes);
// Người chơi ảo (gắn trước adminRoutes; chỉ dev, staging với VIRTUAL_PLAYERS=1).
app.route('/v1', adminVirtualRoutes);
// Trang admin Chat (gắn trước adminRoutes).
app.route('/v1', adminChatRoutes);
// Duyệt Đề Tuyển, đề bị ẩn (gắn trước adminRoutes).
app.route('/v1', adminUgcRoutes);
// Gộp, xóa sạch, Dò rác, Đóng máy chủ (gắn trước adminServersRoutes vì POST /admin/servers/:id bắt /admin/servers/merge).
app.route('/v1', adminServerOpsRoutes);
app.route('/v1', adminServerMergeRoutes);
app.route('/v1', adminServerWipeRoutes);
// Trang admin Máy chủ (gắn trước adminRoutes).
app.route('/v1', adminServersRoutes);
app.route('/v1', adminRoutes);
app.route('/v1', liveRoutes);
app.route('/v1', trackRoutes);
// Tài khoản, xóa tài khoản, chuyển save.
app.use('/v1/account', requireSession, banCheck);
app.use('/v1/account/*', requireSession, banCheck);
// '/v1/account/*' của Hono khớp cả '/v1/account' nên chỉ gắn một dòng (gắn hai dòng là đếm hai lần mỗi yêu cầu).
app.use('/v1/account/*', rateLimitRead);
// Chuyển save: giới hạn riêng chặt hơn (middleware/ratelimit.ts rateLimitImport), sau phiên để có playerId.
app.use('/v1/account/import', rateLimitImport);
app.route('/v1', importRoutes);
app.route('/v1', accountRoutes);
// Push, quảng cáo, IAP, thanh toán web. Callback của bên thứ ba (SSV, webhook, trang giả) không qua phiên.
const sessionUnless = (open: (path: string) => boolean): MiddlewareHandler<AppEnv> => (c, next) =>
  open(c.req.path) ? next() : requireSession(c, async () => { await banCheck(c, next); });
// Giới hạn tần suất cũng bỏ qua các đường callback này (nhà cung cấp gọi, không được chặn).
const readUnless = (open: (path: string) => boolean): MiddlewareHandler<AppEnv> => (c, next) =>
  open(c.req.path) ? next() : rateLimitRead(c, next);
const adsOpen = (p: string) => p === '/v1/ads/ssv';
const iapOpen = (p: string) => p === '/v1/iap/revenuecat';
const payOpen = (p: string) => p.startsWith('/v1/pay/webhook/') || p.startsWith('/v1/pay/fake/');
app.use('/v1/push/*', requireSession, banCheck);
app.use('/v1/push/*', rateLimitRead);
app.use('/v1/ads/*', sessionUnless(adsOpen));
app.use('/v1/ads/*', readUnless(adsOpen));
app.use('/v1/iap/*', sessionUnless(iapOpen));
app.use('/v1/iap/*', readUnless(iapOpen));
app.use('/v1/pay/*', sessionUnless(payOpen));
app.use('/v1/pay/*', readUnless(payOpen));
app.route('/v1', pushRoutes);
app.route('/v1', adsRoutes);
app.route('/v1', iapRoutes);
app.route('/v1', paymentRoutes);
// Chat Thế Giới và chat riêng. Hai đường WebSocket kiểm vé, không qua phiên và giới hạn tần suất.
const chatWs = (p: string) => p === '/v1/chat/ws' || p === '/v1/dm/ws';
app.use('/v1/chat/*', sessionUnless(chatWs));
app.use('/v1/dm', requireSession, banCheck);
app.use('/v1/dm/*', sessionUnless(chatWs));
app.use('/v1/chat/*', (c, next) => (chatWs(c.req.path) ? next() : rateLimitRead(c, next)));
app.use('/v1/dm/*', (c, next) => (chatWs(c.req.path) ? next() : rateLimitRead(c, next)));
app.route('/v1', chatWsRoutes);
app.route('/v1', chatRoutes);
// Universal Links iOS: file không đuôi nên Static Assets không gắn Content-Type (_headers không áp được); Worker chạy trước
// (run_worker_first trong env.production) đọc file từ STATIC rồi trả application/json.
app.get('/.well-known/apple-app-site-association', async c => {
  if (!c.env.STATIC) return c.notFound();
  const r = await c.env.STATIC.fetch(new Request(new URL('/.well-known/apple-app-site-association', c.req.url)));
  if (!r.ok) return c.notFound();
  return new Response(r.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
});
// Báo lỗi client (công khai như /track), thử nghiệm A/B (phiên). Trang admin gắn cạnh adminMetricsRoutes.
app.route('/v1', clientErrorRoutes);
app.use('/v1/experiments', requireSession, banCheck);
app.use('/v1/experiments', rateLimitRead);
app.route('/v1', experimentRoutes);
// Chế độ Beta test (nạp và quảng cáo một bấm khi admin bật).
app.use('/v1/beta/*', requireSession, banCheck);
app.use('/v1/beta/*', rateLimitRead);
app.route('/v1', betaRoutes);

export { app };

export default { fetch: app.fetch, scheduled, queue } satisfies ExportedHandler<Env, import('./env').PurchaseMessage>;
