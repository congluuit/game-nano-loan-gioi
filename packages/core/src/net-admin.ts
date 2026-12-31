// Kiểu dây của trang admin và live-ops.
// apps/admin gọi, apps/api trả. Mọi route /v1/admin/* qua requireAdmin (middleware/admin.ts): Cloudflare Access gửi
// header Cf-Access-Jwt-Assertion (kiểm chữ ký với ACCESS_TEAM_DOMAIN, ACCESS_AUD); bản dev và staging thêm header X-Admin-Token bằng
// secret ADMIN_DEV_TOKEN. Mỗi thao tác ghi bảng admin_audit (D1).
//   GET  /v1/admin/me                          -> { email }
//   GET /v1/admin/players?q=<id|tên>&server= -> { players: AdminPlayerRow[] } (server: chỉ nhân vật của máy chủ đó)
//   GET  /v1/admin/players/:id                 -> AdminPlayerDetail
//   POST /v1/admin/players/:id/grant  AdminGrantBody -> { ok: true }     (gửi thư hệ thống kèm thưởng)
//   POST /v1/admin/players/:id/ban    { banned, reason } -> AdminPlayerDetail
//   POST /v1/admin/players/:id/delete AdminDeleteBody -> AdminDeleteResponse (xóa ngay tài khoản, dọn tài khoản test; mọi môi trường)
//   POST /v1/admin/players/:id/dev    AdminDevBody   -> AdminPlayerDetail (cheat thử: lệnh dev_* với ctx.dev; chỉ dev, staging,
//                                                     production 403; kind không phải dev_ hay core từ chối thì 400 { error })
//   POST /v1/admin/mail               AdminMailBody  -> { jobId, count } (gửi hàng loạt theo lô)
//   GET  /v1/admin/mail/:jobId                   -> AdminMailJob
//   GET  /v1/admin/giftcodes?server=             -> { codes: AdminGiftcode[] }  (server: mã của máy chủ đó cộng mã mọi máy chủ)
//   POST /v1/admin/giftcodes          AdminGiftcodeBody -> { codes: AdminGiftcode[] }
//   POST /v1/admin/giftcodes/:code/disable       -> AdminGiftcode
//   GET  /v1/admin/live                          -> LiveConfig
//   PUT  /v1/admin/live/events        LiveEvents  -> LiveConfig      (đặt manual: true)
//   POST /v1/admin/live/events/reset             -> LiveConfig      (bỏ bản đặt tay, ghi lại lịch theo data như cron)
//   PUT /v1/admin/live/weekly LiveWeeklyBody -> LiveConfig (đè lịch Banner Tuần, tắt sự kiện tuần theo tuần)
//   PUT /v1/admin/live/seasons LiveSeasonsBody -> LiveConfig (đè chủ đề mùa nội dung, tắt bản lễ)
//   PUT  /v1/admin/live/flags         Record<string, LiveFlag> -> LiveConfig
//   GET  /v1/admin/content                       -> { active: string; versions: Array<{ version, at, size }> }
//   POST /v1/admin/content/activate   { version } -> { active }
//   GET  /v1/admin/audit?limit=&action=&server=  -> { rows: AdminAuditRow[] }
//   GET /v1/admin/live/defs -> { defs: EventDef[] } (sự kiện admin tạo)
//   PUT  /v1/admin/live/defs          LiveDefsBody -> { defs } hay 400 { error, errors[] } (validateLiveDefs)
//   DELETE /v1/admin/audit                       -> { deleted } (xóa toàn bộ nhật ký, rồi ghi một dòng audit_clear)
//   GET  /v1/admin/metrics/:query?days=          -> MetricsResponse   (analytics, routes/admin-metrics.ts)
// Công khai (không cần phiên): GET /v1/live -> LiveConfig (game đọc cờ tính năng và lịch sự kiện).
// Lỗi: JSON { error } (400 thân sai, 401 chưa đăng nhập admin, 404 không thấy, 409 mã trùng). Tài khoản bị khóa: mọi route có
// phiên của game trả 403 BannedError.
import type { EventDef, Reward } from '@nxt/data';
import type { PlayerState } from './state';
import type { Command } from './commands';

export interface AdminPlayerRow {
  playerId: string;
  name: string;
  isGuest: boolean;
  createdAt: number;
  lastSeen: number;
  stage: number;
  banned: boolean;
  /** Người chơi ảo (net-virtual.ts), không có là người thật. */
  virtual?: boolean;
  /** Máy chủ của nhân vật (playerId là roleId) và tài khoản sở hữu khi khác playerId. */
  serverId?: string;
  userId?: string;
}

export interface AdminPlayerDetail {
  row: AdminPlayerRow;
  state: PlayerState;
  ban: { reason: string; at: number; by: string } | null;
  providers: string[];
}

export interface AdminGrantBody {
  reward: Reward;
  title: string;
  body: string;
  expireDays?: number;
}

/** Thân xóa tài khoản: confirm phải đúng id người chơi (chống bấm nhầm), reason ghi nhật ký. */
export interface AdminDeleteBody {
  confirm: string;
  reason?: string;
}

export interface AdminDeleteResponse {
  ok: true;
  /** Có dòng user trong D1 (người chơi dev_<x> của bản dev thì false). */
  hadUser: boolean;
  wasGuest: boolean;
  providers: string[];
  /** Bang lúc xóa, '' là không ở bang; guildError khác rỗng là rời bang lỗi (đã bỏ qua). */
  guild: string;
  guildError: string;
}

/** Thân cheat thử: một lệnh dev_* của commands.ts (kind phải bắt đầu bằng dev_). */
export interface AdminDevBody {
  cmd: Extract<Command, { kind: `dev_${string}` }>;
}

export interface AdminMailBody extends AdminGrantBody {
  /** all là mọi tài khoản trong D1; danh sách là id người chơi. */
  target: 'all' | { playerIds: string[] };
  /** Target all chỉ gửi nhân vật của máy chủ này (admin/mail-jobs.ts); rỗng hay thiếu là mọi máy chủ. */
  serverId?: string;
}

export interface AdminMailJob {
  jobId: string;
  total: number;
  sent: number;
  failed: number;
  done: boolean;
  at: number;
  /** Người đã có thư này từ trước (gửi lại sau lỗi). */
  dup?: number;
  /** Vài lỗi đầu tiên để soát. */
  errors?: Array<{ playerId: string; error: string }>;
}

export interface AdminGiftcode {
  code: string;
  reward: Reward;
  /** Tổng lượt dùng tối đa toàn server; 0 là không giới hạn. Mỗi tài khoản dùng một lần. */
  maxUses: number;
  used: number;
  startsAt: number;
  expiresAt: number;
  disabled: boolean;
  note: string;
  createdBy: string;
  createdAt: number;
  /** Tiêu đề thư quà (rỗng thì "Quà mã <mã>"). */
  title?: string;
  /** Chỉ nhân vật của máy chủ này dùng được (giftcodes.server_id); không có là mọi máy chủ. */
  serverId?: string;
}

export interface AdminGiftcodeBody {
  /** Mã cố định; bỏ trống thì sinh count mã ngẫu nhiên có tiền tố prefix. */
  code?: string;
  prefix?: string;
  count?: number;
  reward: Reward;
  maxUses: number;
  startsAt?: number;
  expiresAt: number;
  note?: string;
  title?: string;
  /** Máy chủ dùng được mã; rỗng hay thiếu là mọi máy chủ. */
  serverId?: string;
}

export interface AdminAuditRow {
  id: number;
  at: number;
  actor: string;
  action: string;
  target: string;
  detail: string;
  /** Máy chủ của thao tác (admin_audit.server_id); không có là việc chung. */
  serverId?: string;
}

/** Cờ tính năng: bật tắt hoặc giá trị số, chuỗi. */
export type LiveFlag = boolean | number | string;

/** Giá trị khóa KV `live:events` (cron ghi theo lịch mỗi tuần, admin sửa tay thì manual). Khớp apps/api cron/run.ts. */
export interface LiveEvents {
  week: string;
  events: { id: string; run: string; startAt: number; endAt: number }[];
  at: number;
  manual?: boolean;
  /**
   * Đè lịch Banner Tuần theo tuần (khóa thứ Hai YYYY-MM-DD), áp cả khi manual không bật. Cron ghi lại live:events thì giữ
   * nguyên trường này (bỏ các tuần đã qua). applyLiveEvents chép vào content.gacha.weekly.overrides.
   */
  banners?: Record<string, { ur: string; ssr: string }>;
  /** Sự kiện tuần (lớp cố định và ô vòng xoay) bị tắt theo tuần, giữ như banners. applyLiveEvents chép vào content.events.off. */
  off?: Record<string, string[]>;
  /** Đè chủ đề mùa theo số mùa nội dung (khóa chuỗi số), applyLiveEvents chép vào content.season.overrides. */
  seasons?: Record<string, string>;
  /** Id bản lễ bị tắt (ví dụ "halloween_2027"), applyLiveEvents bỏ khỏi content.events.events. */
  holidaysOff?: string[];
  /**
   * Sự kiện admin tạo (EventDef đủ, id chưa có trong dữ liệu, phải có start, end), áp cả khi manual không
   * bật; applyLiveEvents thêm vào content.events.events sau khi qua validateLiveDefs (bỏ bản hỏng). Cron giữ nguyên trường này.
   */
  defs?: EventDef[];
  /** Bản manual giữ tới hết tuần có thứ Hai này (YYYY-MM-DD) thay vì chỉ tuần week; cron bỏ manual khi qua tuần until. */
  until?: string;
  /**
   * Đè ngày ra mắt nội dung hẹn giờ. Khóa `<loại>:<id>` theo ReleaseKind của @nxt/data (ví dụ
   * `hero:ong_tao`, `chapter:15`, `skin:chu_du_phao_hoa`, `product:skin_chu_du_phao_hoa`), giá trị ISO có múi giờ. applyLiveEvents
   * chép vào content.release.overrides. Cron giữ nguyên trường này.
   */
  release?: Record<string, string>;
  /**
   * Admin sửa thưởng của một lượt sự kiện sắp chạy. Khóa là id lượt như trong content.events.events
   * (bản lễ `tet_2027`, sự kiện cố định theo id; sự kiện tuần `<id>@<thứ Hai>`). Chỉ áp khi lượt chưa bắt đầu lúc admin lưu (server
   * kiểm), áp cả khi manual không bật. applyLiveEvents thay các phần thưởng tương ứng sau validateLivePatches. Cron giữ nguyên.
   */
  patches?: Record<string, EventPatch>;
  /** Lượt sự kiện, nội dung mùa đã được admin soát (khóa như patches hoặc `<loại>:<id>` của release). Chỉ để hiện trạng thái. */
  reviews?: Record<string, { by: string; at: number }>;
}

/**
 * Phần thưởng sửa được của một lượt. Mảng thay nguyên mảng gốc theo chỉ số (độ dài phải bằng gốc: không
 * thêm bớt mốc, ô); không đổi luật điểm, ngày, boss, kind. Phần không ghi giữ nguyên.
 */
export interface EventPatch {
  /** Quà đăng nhập từng ô (cùng số ô). */
  login?: Reward[];
  /** Thưởng của từng mốc points.milestones (cùng số mốc, giữ need). */
  milestones?: Reward[];
  /** Món cửa hàng xu theo id món: thưởng, giá, giới hạn. */
  shop?: Record<string, { reward?: Reward; cost?: Reward; limit?: number }>;
  /** Thưởng mốc máu Boss Sự Kiện (cùng số mốc, giữ pct). */
  bossMilestones?: Reward[];
  /** Thưởng hạng Đua Top (cùng số hạng, giữ upTo). */
  boardRewards?: Reward[];
}

/** Thân PUT /v1/admin/live/patches: run là id lượt, patch null là bỏ sửa. Lượt đã bắt đầu thì 400. Audit live_patch. */
export interface LivePatchBody {
  run: string;
  patch: EventPatch | null;
}

/** Thân PUT /v1/admin/live/release: khóa `<loại>:<id>`, giá trị ISO hoặc null là bỏ đè. Audit live_release. */
export interface LiveReleaseBody {
  release: Record<string, string | null>;
}

/** Thân POST /v1/admin/live/review: đánh dấu đã soát (ghi reviews[key] = { by, at }). Audit live_review. */
export interface LiveReviewBody {
  key: string;
}

/**
 * Một mục sắp tự chạy trong N ngày tới cho trang đầu admin (GET /v1/admin/live/upcoming?days=7), do
 * hàm thuần upcomingLive của core tính từ content và live:events.
 */
export interface UpcomingLiveItem {
  /** Khóa soát: id lượt sự kiện (như patches) hoặc `<loại>:<id>` của nội dung hẹn giờ, hoặc `banner:<thứ Hai>`. */
  key: string;
  kind: 'holiday' | 'event' | 'weekly' | 'banner' | 'release';
  /** Id sự kiện, lễ, tướng, chương... để admin mở trang sửa. */
  id: string;
  startAt: number;
  endAt?: number;
  /** Tóm tắt thưởng chính, chữ tiếng Việt ngắn (ví dụ "7 ô đăng nhập, 6 mốc, Boss Sự Kiện"). */
  summary: string;
  /** Có patch sửa thưởng chưa. */
  patched: boolean;
  reviewed?: { by: string; at: number };
}

/**
 * Thân PUT /v1/admin/live/defs. defs là toàn bộ danh sách sự kiện admin tạo (ghi đè). Server chạy validateLiveDefs của
 * core trên content đang chạy, lỗi thì 400 kèm danh sách lỗi; hợp lệ thì ghi live:events.defs, audit live_defs.
 */
export interface LiveDefsBody {
  defs: EventDef[];
}
/** GET /v1/events/boss/:event trả máu chung của lượt đang chạy (server cộng dồn từ event_boss_fight). */
export interface EventBossState {
  event: string;
  run: string;
  hpMax: number;
  hpLost: number;
  /** Phần trăm máu chung đã mất, nguyên 0 tới 100 (mốc milestones so với số này). */
  pct: number;
  fighters: number;
  /**
   * Đơn vị máu chung theo EventDef.boss.shared: 'damage' là sát thương lượt đánh, 'points' là tổng
   * điểm sự kiện cả cụm (Gỡ Quảng Cáo: hpMax là số biển, hpLost số biển đã gỡ, fighters số người đã góp).
   */
  shared?: 'damage' | 'points';
  /** Máu chung đã hết (hpLost bằng hpMax). Stunt Gỡ Quảng Cáo: client tắt giao diện Hội chiếm app sớm khi true. */
  cleared?: boolean;
}

/**
 * Thân PUT /v1/admin/live/weekly. Mỗi khóa là thứ Hai YYYY-MM-DD. banners: ô mới của tuần đó, null là bỏ đè (về lịch data).
 * off: danh sách id sự kiện tắt của tuần đó (mảng rỗng là bật lại hết). Tuần không ghi giữ nguyên. Server kiểm tướng UR, SSR có thật
 * và đúng bậc, sự kiện có thật, rồi ghi vào live:events (manual giữ nguyên giá trị cũ).
 */
export interface LiveWeeklyBody {
  banners?: Record<string, { ur: string; ssr: string } | null>;
  off?: Record<string, string[]>;
}

/**
 * Thân PUT /v1/admin/live/seasons. seasons: khóa là số mùa nội dung (chuỗi số nguyên, từ mùa hiện tại tới
 * LIVE_SEASONS_AHEAD mùa sau), giá trị là id chủ đề trong season.json themes, null là bỏ đè (về vòng cycle). holidaysOff: add tắt,
 * remove bật lại các bản lễ (id `<lễ>_<năm>` có holiday trong eventsData, add thì bản đó chưa kết thúc). Mùa, bản không ghi giữ
 * nguyên. Server ghi vào live:events (giữ week, events, manual, banners, off), lỗi 400 câu tiếng Việt.
 */
export interface LiveSeasonsBody {
  seasons?: Record<string, string | null>;
  holidaysOff?: { add?: string[]; remove?: string[] };
}

/** Số mùa nội dung admin được đè trước, không tính mùa hiện tại (khoảng hai năm). */
export const LIVE_SEASONS_AHEAD = 12;

export interface LiveConfig {
  flags: Record<string, LiveFlag>;
  events: LiveEvents | null;
  /** Version nội dung đang chạy (KV content:version). */
  content: string;
  at: number;
}

/** Một version nội dung trong KV (GET /v1/admin/content). at là publishedAt của bundle, size là số byte JSON. */
export interface AdminContentVersion {
  version: string;
  at: number;
  size: number;
}

export interface AdminContentList {
  active: string;
  versions: AdminContentVersion[];
}

/** Thân lỗi 403 của tài khoản bị khóa (middleware/ban.ts) trên mọi route có phiên. */
export interface BannedError {
  error: string;
  code: 'banned';
  reason: string;
}

// Kiểm thân live (API dùng khi admin ghi, game dùng khi đọc /v1/live)

export type LiveCheck<T> = { ok: true; value: T } | { ok: false; error: string };

const LIVE_WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
export const LIVE_MAX_EVENTS = 50;
export const LIVE_MAX_FLAGS = 100;
const FLAG_KEY_RE = /^[A-Za-z0-9_.-]{1,40}$/;

/** Kiểm thân PUT /v1/admin/live/events (và giá trị KV đọc về). Trả bản sạch (run tự điền nếu thiếu; at, manual giữ nguyên). */
export function checkLiveEvents(raw: unknown): LiveCheck<LiveEvents> {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Lịch sự kiện phải là object' };
  const r = raw as Record<string, unknown>;
  const week = r['week'];
  if (typeof week !== 'string' || !LIVE_WEEK_RE.test(week)) return { ok: false, error: 'week phải là ngày YYYY-MM-DD' };
  const list = r['events'];
  if (!Array.isArray(list)) return { ok: false, error: 'events phải là mảng' };
  if (list.length > LIVE_MAX_EVENTS) return { ok: false, error: `Tối đa ${LIVE_MAX_EVENTS} sự kiện` };
  const events: LiveEvents['events'] = [];
  for (const e of list as unknown[]) {
    if (!e || typeof e !== 'object') return { ok: false, error: 'Mỗi sự kiện phải là object' };
    const x = e as Record<string, unknown>;
    const id = x['id'];
    const startAt = x['startAt'];
    const endAt = x['endAt'];
    if (typeof id !== 'string' || !id || id.length > 64) return { ok: false, error: 'id sự kiện sai' };
    if (typeof startAt !== 'number' || typeof endAt !== 'number' || !Number.isFinite(startAt) || !Number.isFinite(endAt)) {
      return { ok: false, error: `${id}: startAt, endAt phải là số ms` };
    }
    if (!(startAt < endAt)) return { ok: false, error: `${id}: startAt phải trước endAt` };
    const run = typeof x['run'] === 'string' && x['run'] ? x['run'].slice(0, 100) : `${id}@${new Date(startAt).toISOString().slice(0, 10)}`;
    events.push({ id, run, startAt, endAt });
  }
  const at = r['at'];
  const value: LiveEvents = { week, events, at: typeof at === 'number' && Number.isFinite(at) ? at : 0 };
  if (r['manual'] === true) value.manual = true;
  const banners = checkWeekMap(r['banners'], x => {
    if (!x || typeof x !== 'object') return null;
    const o = x as Record<string, unknown>;
    return typeof o['ur'] === 'string' && typeof o['ssr'] === 'string' && o['ur'] && o['ssr'] ? { ur: o['ur'], ssr: o['ssr'] } : null;
  });
  if (banners === false) return { ok: false, error: 'banners phải là object tuần -> { ur, ssr }' };
  if (banners) value.banners = banners;
  const off = checkWeekMap(r['off'], x => Array.isArray(x) && x.every(id => typeof id === 'string' && id.length > 0 && id.length <= 64) ? (x as string[]).slice(0, LIVE_MAX_EVENTS) : null);
  if (off === false) return { ok: false, error: 'off phải là object tuần -> danh sách id' };
  if (off) value.off = off;
  // Đè chủ đề mùa, bản lễ tắt. Mục hỏng bỏ riêng mục đó (không làm hỏng cả lịch), chủ đề, id lễ có thật do API kiểm khi ghi.
  const seasons = r['seasons'];
  if (seasons && typeof seasons === 'object' && !Array.isArray(seasons)) {
    const kept = Object.entries(seasons as Record<string, unknown>)
      .filter((e): e is [string, string] => /^\d{1,4}$/.test(e[0]) && typeof e[1] === 'string' && e[1].length > 0 && e[1].length <= 40)
      .slice(0, LIVE_SEASONS_AHEAD + 1);
    if (kept.length > 0) value.seasons = Object.fromEntries(kept);
  }
  const hOff = r['holidaysOff'];
  if (Array.isArray(hOff)) {
    const ids = [...new Set(hOff.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64))].slice(0, LIVE_MAX_EVENTS);
    if (ids.length > 0) value.holidaysOff = ids;
  }
  // Sự kiện admin tạo và hạn giữ bản đặt tay. Kiểm nội dung def (luật, vật phẩm, art) do validateLiveDefs của live.ts làm
  // lúc API ghi và lúc applyLiveEvents áp; ở đây chỉ giữ object có id chuỗi để client đọc /v1/live không làm rơi defs.
  const defs = r['defs'];
  if (Array.isArray(defs)) {
    const kept = defs.filter((d): d is EventDef => !!d && typeof d === 'object' && typeof (d as { id?: unknown }).id === 'string');
    if (kept.length > 0) value.defs = kept.slice(0, LIVE_MAX_EVENTS);
  }
  const until = r['until'];
  if (typeof until === 'string' && LIVE_WEEK_RE.test(until)) value.until = until;
  // Đè ngày ra mắt và bản sửa thưởng (kiểm nội dung do API lúc ghi và applyLiveEvents lúc áp); ở đây chỉ giữ đúng dạng để
  // client đọc /v1/live không làm rơi. reviews không gửi xuống client nên không giữ ở đây.
  const release = r['release'];
  if (release && typeof release === 'object' && !Array.isArray(release)) {
    const kept = Object.entries(release as Record<string, unknown>)
      .filter((e): e is [string, string] => /^[a-z]+:[A-Za-z0-9_]{1,64}$/.test(e[0]) && typeof e[1] === 'string' && e[1].length <= 40)
      .slice(0, 200);
    if (kept.length > 0) value.release = Object.fromEntries(kept);
  }
  const patches = r['patches'];
  if (patches && typeof patches === 'object' && !Array.isArray(patches)) {
    const kept = Object.entries(patches as Record<string, unknown>)
      .filter((e): e is [string, EventPatch] => e[0].length > 0 && e[0].length <= 100 && !!e[1] && typeof e[1] === 'object' && !Array.isArray(e[1]))
      .slice(0, 200);
    if (kept.length > 0) value.patches = Object.fromEntries(kept);
  }
  return { ok: true, value };
}

/** Tối đa số tuần giữ trong banners, off của live:events. */
const LIVE_MAX_WEEKS = 26;

/** Kiểm object khóa tuần (YYYY-MM-DD) -> giá trị; undefined là không có, false là hỏng. */
function checkWeekMap<T>(raw: unknown, check: (x: unknown) => T | null): Record<string, T> | undefined | false {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) return false;
  const out: Record<string, T> = {};
  const keys = Object.keys(raw as object);
  if (keys.length > LIVE_MAX_WEEKS) return false;
  for (const k of keys) {
    if (!LIVE_WEEK_RE.test(k)) return false;
    const v = check((raw as Record<string, unknown>)[k]);
    if (v === null) return false;
    out[k] = v;
  }
  return out;
}

/** Kiểm thân PUT /v1/admin/live/flags: khóa chữ, số, gạch, chấm; giá trị bool, số hữu hạn hoặc chuỗi tối đa 200 ký tự. */
export function checkLiveFlags(raw: unknown): LiveCheck<Record<string, LiveFlag>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Cờ phải là object' };
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > LIVE_MAX_FLAGS) return { ok: false, error: `Tối đa ${LIVE_MAX_FLAGS} cờ` };
  const out: Record<string, LiveFlag> = {};
  for (const [k, v] of entries) {
    if (!FLAG_KEY_RE.test(k)) return { ok: false, error: `Tên cờ sai: ${k}` };
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 200)) out[k] = v;
    else return { ok: false, error: `Giá trị cờ ${k} phải là bool, số hoặc chuỗi ngắn` };
  }
  return { ok: true, value: out };
}

// Số liệu (analytics giữ phần dưới)

/** Một chuỗi số theo ngày cho biểu đồ admin. */
export interface MetricsSeries {
  name: string;
  points: Array<{ day: string; value: number }>;
}

export interface MetricsResponse {
  query: string;
  days: number;
  series: MetricsSeries[];
  /** Bảng phụ (ví dụ phễu ải), hàng là chuỗi hoặc số. */
  table?: { columns: string[]; rows: Array<Array<string | number>> };
}
