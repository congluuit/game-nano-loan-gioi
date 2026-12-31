// Phễu soft launch: FTUE theo từng bước tutorial, giữ chân D1, D7, thời gian phiên, tỷ lệ
// xem hết trận. Đọc trong admin tab Phễu.
// Route (Access, đã qua adminCors, requireAdmin):
//   GET /v1/admin/funnels                          -> FunnelIndexResponse   (danh sách phễu, các nhóm thử nghiệm đã thấy)
//   GET /v1/admin/funnels/:id?days=N&variant=      -> FunnelResponse
// days từ 1 đến FUNNEL_MAX_DAYS (mặc định FUNNEL_DEFAULT_DAYS). variant dạng `<thử nghiệm>=<biến thể>` (ví dụ tutorial=b,
// nhận cả tiền tố `exp:`), rỗng là mọi người. Sai khuôn thì 400.
// Nguồn số:
//   ftue, retention: D1 (apps/api/src/funnels/**, migration 0012_funnels). PlayerActor ghi một dòng mỗi người mỗi ngày UTC
//     (funnel_days) và một dòng mỗi bước tutorial lần đầu (funnel_ftue). Nhóm thử nghiệm ở funnel_exps (ab-flags gọi
//     recordVariants khi chia nhóm). Cohort là ngày tạo tài khoản (profile.createdAt, UTC).
//   session, watch_full: Workers Analytics Engine (sự kiện client session_length, battle_skip, battle_watch_full). Lọc nhóm
//     bằng tag `exp:<thử nghiệm>=<biến thể>` ở bất kỳ cột blob3 đến blob8 (ab-flags gắn sau các tag của EVENT_SCHEMA).
//     Chưa cấu hình CF_ACCOUNT_ID, CF_ANALYTICS_TOKEN thì 503 (như /v1/admin/metrics).

export type FunnelId = 'ftue' | 'retention' | 'session' | 'watch_full';

export const FUNNEL_IDS: readonly FunnelId[] = ['ftue', 'retention', 'session', 'watch_full'];
export const FUNNEL_DEFAULT_DAYS = 14;
export const FUNNEL_MAX_DAYS = 90;

/**
 * Thứ tự bước tutorial để vẽ phễu, khớp apps/game/src/story/tutorial.ts (TUTORIAL). Bước lạ (biến thể tutorial mới) vẫn được
 * đếm, xếp sau các bước biết theo thời gian tới bước trung bình. Bước cuối giả FTUE_DONE là lúc set_tutorial_step done true.
 * Người mà sau nó còn bước có người coi là bị bỏ qua (tutorial rút gọn của ab-flags) và không hiện.
 */
export const FTUE_STEPS: readonly string[] = [
  'ad_open', 'pin_demo', 'pin_play', 'reveal', 'first_battle', 'formation_place', 'formation_lit', 'formation_confirm',
  'second_battle', 'idle_claim'
];
export const FTUE_DONE = 'done';
/**
 * Bước đầu của tutorial hiện hành (bỏ cố định ad_open, pin_demo, pin_play, xem TUTORIAL_REMOVED_STEPS ở
 * net-experiments.ts). FTUE_STEPS giữ id cũ để cohort cũ còn đọc được; cohort mới có 0 người ở ba bước đó nên phễu ẩn đi
 * (bước 0 người đứng trước bước có người), tỷ lệ rơi của reveal tính so với số người mới.
 */
export const FTUE_FIRST_STEP = 'reveal';

/** Các mốc giữ chân (ngày sau ngày tạo tài khoản). */
export const RETENTION_OFFSETS: readonly number[] = [1, 3, 7];

/** Khuôn tham số variant (không gồm tiền tố exp:). */
export const FUNNEL_VARIANT_RE = /^[a-z0-9_]{1,32}=[A-Za-z0-9_-]{1,32}$/;

interface FunnelBase {
  days: number;
  /** Nhóm đang lọc (`tutorial=b`), null là mọi người. */
  variant: string | null;
  source: 'd1' | 'analytics';
}

export interface FtueStepRow {
  step: string;
  /** Số người (trong cohort) đã tới bước này. */
  players: number;
  /** So với số người mới của cohort, phần trăm. */
  pctOfStart: number;
  /** Tỷ lệ rơi so với bước trước (bước đầu so với số người mới), phần trăm. */
  dropFromPrev: number;
  /** Phút trung bình từ lúc tạo tài khoản tới bước này; null khi không có ai. */
  avgMinutes: number | null;
}

export interface FtueFunnel extends FunnelBase {
  id: 'ftue';
  /** Số tài khoản tạo trong days ngày gần nhất (đã mở game ít nhất một lần). */
  newPlayers: number;
  steps: FtueStepRow[];
}

export interface RetentionCohort {
  /** Ngày tạo tài khoản (UTC, YYYY-MM-DD). */
  day: string;
  size: number;
  /** Phần trăm quay lại, cùng thứ tự offsets. null khi ngày đó chưa tới. */
  retained: Array<number | null>;
}

export interface RetentionFunnel extends FunnelBase {
  id: 'retention';
  offsets: number[];
  cohorts: RetentionCohort[];
  /** Trung bình có trọng số theo cỡ cohort, chỉ tính cohort đã qua trọn ngày mốc. null khi chưa có cohort nào đủ. */
  average: Array<number | null>;
  /** Số người dùng để tính average, cùng thứ tự offsets. */
  averageBase: number[];
}

export interface SessionDay {
  day: string;
  sessions: number;
  /** Giây. */
  median: number;
  p90: number;
}

export interface SessionFunnel extends FunnelBase {
  id: 'session';
  overall: { sessions: number; median: number; p90: number; mean: number };
  daily: SessionDay[];
  byPlatform: Array<{ platform: string; sessions: number; median: number; p90: number }>;
}

export interface WatchFullMode {
  mode: string;
  full: number;
  skip: number;
  /** Tỷ lệ xem hết, phần trăm. */
  rate: number;
  /** Phần trăm thời lượng trận đã xem (trận bỏ qua tính phần đã xem, trận xem hết tính trọn). */
  watchedPct: number;
}

export interface WatchFullFunnel extends FunnelBase {
  id: 'watch_full';
  modes: WatchFullMode[];
  daily: Array<{ day: string; full: number; skip: number; rate: number }>;
}

export type FunnelResponse = FtueFunnel | RetentionFunnel | SessionFunnel | WatchFullFunnel;

export interface FunnelIndexResponse {
  ids: FunnelId[];
  /** Nhóm thử nghiệm đã ghi (`tutorial=b`), sắp theo tên. */
  variants: string[];
}
