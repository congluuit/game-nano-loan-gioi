// Theo dõi hiệu năng trong trận.
//  - Chất lượng (settings.quality, BattleHud đẩy vào battlePrefs):
//    Tự động: p95 thời gian khung vượt 20 ms trong 2 giây liên tiếp thì xuống một bậc: bậc 1 resolution 1.5,
//    bậc 2 tắt filter toàn màn hình (bloom, zoom, shock), bậc 3 resolution 1. Bậc giữ qua các trận trong phiên và lưu vào
//    localStorage cho lần mở sau (máy mới đoán theo CPU, RAM: initialTier). p95 không quá 17,5 ms suốt 12 giây thì nâng lại
//    một bậc, có thời gian chờ sau khi hạ và khóa chống nhảy qua lại (tierStep).
//    Thấp: tắt filter toàn màn hình, resolution tối đa 1.5. Cao: không hạ gì, trả resolution gốc nếu đã hạ.
//  - Bật HUD bằng ?debug=1: FPS, p95, draw call, resolution, chất lượng và bậc, heap.
//  - Khi debug, window.__nxtPerf giữ handle để công cụ đo đọc tổng kết cả đoạn đo.
import type { Application, Ticker } from 'pixi.js';

/** Tổng kết từ lần reset() gần nhất: FPS trung bình, phân vị thời gian khung, draw call mỗi khung (chỉ đếm khi debug). */
export interface PerfSummary {
  frames: number;
  seconds: number;
  fps: number;
  p50: number;
  p95: number;
  p99: number;
  maxMs: number;
  /** Số khung trên 17,5 ms: trên màn 60 Hz là khung bị lỡ nhịp. */
  slow: number;
  /** Số khung trên 33 ms (tụt dưới 30 khung mỗi giây). */
  long: number;
  drawAvg: number;
  drawMax: number;
  resolution: number;
  /** Chất lượng đang chọn và bậc tự hạ (0 là chưa hạ), filter toàn màn hình còn bật không. */
  quality: Quality;
  level: number;
  filters: boolean;
}

export type Quality = 'auto' | 'high' | 'low';

/**
 * Tùy chọn trình diễn trận lấy từ settings. Thư mục battle không đọc store (Lab dùng chung BattleView), nên BattleHud đẩy vào
 * bằng setBattlePrefs mỗi khi settings đổi; BattleView và startPerf đọc mỗi lần dùng, đổi giữa trận có hiệu lực ngay.
 */
export const battlePrefs: { skipCutin: boolean; quality: Quality } = { skipCutin: false, quality: 'auto' };
export function setBattlePrefs(p: Partial<typeof battlePrefs>) { Object.assign(battlePrefs, p); }

/**
 * Công tắc từng bản sửa, để trang đo perf.html so trước và sau trên cùng một bản
 * build (?fixes=0 tắt hết, hoặc từng cờ). Game luôn để mặc định.
 */
export const perfFlags = {
  warmFilters: true, warmTextures: true, renderGroups: true, directBones: true, lazyDepth: true, bakeIcons: true, ultFontBattle: true,
  /**
   * Giới hạn bloom 0,5 giây mỗi tuyệt kỹ, tuyệt kỹ liền nhau gộp một lần (battle/bloomBudget.ts). Đọc thẳng `?bloomcap=0`
   * trên URL (game, VFX Lab, perf.html) để so bằng mắt và bằng số với cách cũ.
   */
  bloomCap: typeof location === 'undefined' || new URLSearchParams(location.search).get('bloomcap') !== '0',
  /** Tắt filter toàn màn hình để đo phần chúng tốn (không phải bản sửa). */
  noFilters: false
};

/**
 * Bậc tự hạ của chất lượng Tự động (giữ suốt phiên, như resolution của app dùng chung). Từ bậc đã ổn định ghi vào
 * localStorage và lần mở sau bắt đầu từ đó (máy chưa có số đo thì đoán theo số nhân CPU, RAM); trận mượt lâu thì nâng lại.
 */
const adapt = { level: 0, baseRes: 0, inited: false };
export const MAX_LEVEL = 3;
const TIER_KEY = 'nxt-perf-tier';

export interface DeviceHint {
  /** navigator.hardwareConcurrency. */
  cores?: number;
  /** navigator.deviceMemory (GB, chỉ Chrome Android và Chromium có; Safari không có). */
  memory?: number;
  /** Bậc đã lưu từ lần trước (null là chưa có). */
  saved?: number | null;
}

/**
 * Bậc bắt đầu của chất lượng Tự động. Có bậc đã lưu thì dùng (đó là số đo thật trên chính máy này). Chưa có thì đoán: RAM từ
 * 2 GB trở xuống vào bậc 2 (tắt filter toàn màn hình), RAM từ 4 GB trở xuống hoặc từ 4 nhân trở xuống vào bậc 1 (resolution
 * 1,5), còn lại bậc 0. Đoán sai thì bộ điều chỉnh trong trận sửa lại.
 */
export function initialTier(h: DeviceHint): number {
  if (typeof h.saved === 'number' && Number.isFinite(h.saved)) return Math.max(0, Math.min(MAX_LEVEL, Math.round(h.saved)));
  const mem = h.memory, cores = h.cores;
  if (typeof mem === 'number' && mem > 0 && mem <= 2) return 2;
  if ((typeof mem === 'number' && mem > 0 && mem <= 4) || (typeof cores === 'number' && cores > 0 && cores <= 4)) return 1;
  return 0;
}

function readSaved(): number | null {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(TIER_KEY);
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function saveTier(level: number) {
  try { localStorage.setItem(TIER_KEY, String(level)); } catch { /* chế độ riêng tư, hết chỗ */ }
}

function ensureTier() {
  if (adapt.inited) return;
  adapt.inited = true;
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as { hardwareConcurrency?: number; deviceMemory?: number };
  adapt.level = initialTier({ cores: nav.hardwareConcurrency, memory: nav.deviceMemory, saved: readSaved() });
}

/** Filter toàn màn hình (bloom, zoom blur, shockwave) còn được bật không. */
export function fullscreenFilters() {
  if (perfFlags.noFilters) return false;
  ensureTier();
  return battlePrefs.quality === 'high' || (battlePrefs.quality === 'auto' && adapt.level < 2);
}

/** p95 trên ngưỡng này trong ADAPT_HOLD_MS thì hạ một bậc. */
export const ADAPT_P95_MS = 20;
export const ADAPT_HOLD_MS = 2000;
/**
 * p95 không quá ngưỡng này (màn 60 Hz là không lỡ khung nào; thời gian khung bị vsync chặn nên không đo được dư sức hơn)
 * suốt UP_HOLD_MS thì nâng một bậc. Ngưỡng nâng thấp hơn ngưỡng hạ, giữ lâu hơn nhiều, và có thời gian chờ sau mỗi lần hạ.
 */
export const UP_P95_MS = 17.5;
export const UP_HOLD_MS = 12000;
/** Sau một lần hạ, chưa được nâng trong chừng này. */
export const UP_COOLDOWN_MS = 20000;
/** Vừa nâng mà chưa tới chừng này đã phải hạ lại: khóa không cho nâng quá bậc đó trong phiên (chống nhảy qua lại). */
export const BOUNCE_MS = 30000;

/** Trạng thái bộ điều chỉnh bậc, tách khỏi Pixi để test được. t là đồng hồ tích lũy (ms) của các lần đánh giá. */
export interface TierState { level: number; slowFor: number; fastFor: number; minLevel: number; t: number; lastDownAt: number; lastUpAt: number }

export function newTierState(level: number): TierState {
  return { level, slowFor: 0, fastFor: 0, minLevel: 0, t: 0, lastDownAt: -Infinity, lastUpAt: -Infinity };
}

/**
 * Một lần đánh giá (mỗi dt ms) với p95 của cửa sổ khung gần nhất. Trả 'down' khi hạ bậc, 'up' khi nâng bậc, null khi giữ.
 * Vùng giữa hai ngưỡng (17,5 đến 20 ms) không tính về phía nào.
 */
export function tierStep(s: TierState, p95: number, dt: number): 'down' | 'up' | null {
  s.t += dt;
  if (p95 > ADAPT_P95_MS) { s.slowFor += dt; s.fastFor = 0; }
  else if (p95 <= UP_P95_MS) { s.fastFor += dt; s.slowFor = 0; }
  else { s.slowFor = 0; s.fastFor = 0; }
  if (s.slowFor >= ADAPT_HOLD_MS && s.level < MAX_LEVEL) {
    s.level++;
    s.slowFor = 0; s.fastFor = 0;
    if (s.t - s.lastUpAt < BOUNCE_MS) s.minLevel = Math.max(s.minLevel, s.level);
    s.lastDownAt = s.t;
    return 'down';
  }
  if (s.fastFor >= UP_HOLD_MS && s.level > s.minLevel && s.t - s.lastDownAt >= UP_COOLDOWN_MS) {
    s.level--;
    s.fastFor = 0;
    s.lastUpAt = s.t;
    return 'up';
  }
  return null;
}

/** Khóa chống nhảy giữ suốt phiên (các trận sau vẫn biết bậc nào từng dội). */
let sessionMin = 0;

export interface PerfHandle {
  stop: () => void;
  summary: () => PerfSummary;
  reset: () => void;
  /** Draw call của khung vừa vẽ (chỉ đếm khi debug), cho trang đo gắn nhãn từng khung (perf-lab). */
  lastDraws: () => number;
}

const ADAPT_TO = 1.5;
const ADAPT_FLOOR = 1;

/** Resolution mục tiêu theo chất lượng và bậc, từ resolution gốc của app. */
function targetRes(base: number): number {
  const q = battlePrefs.quality;
  if (q === 'high') return base;
  if (q === 'low') return Math.min(base, ADAPT_TO);
  return adapt.level >= 3 ? Math.min(base, ADAPT_FLOOR) : adapt.level >= 1 ? Math.min(base, ADAPT_TO) : base;
}

let wrapped = false;
let drawCounter = 0;

function wrapDrawCalls(app: Application) {
  if (wrapped) return;
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (!gl) return;
  wrapped = true;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { drawCounter++; orig(...a); };
  }
}

export interface PerfOpts {
  /** Luôn hiện HUD (VFX Lab), không cần ?debug=1. */
  force?: boolean;
  /** Dòng thêm cuối HUD (số hạt, tween...). */
  extra?: () => string;
}

export function startPerf(app: Application, hudEl: HTMLElement | null, opts: PerfOpts = {}): PerfHandle {
  const debug = opts.force || new URLSearchParams(location.search).get('debug') === '1';
  if (debug) wrapDrawCalls(app);
  const times = new Float32Array(120);
  let idx = 0, filled = 0, hudTimer = 0, frames = 0, fpsAcc = 0, fps = 0, draws = 0;
  ensureTier();
  const gov = newTierState(adapt.level);
  gov.minLevel = Math.min(sessionMin, adapt.level);
  const sorted = new Float32Array(120);
  // Toàn bộ khung từ lần reset, cho tổng kết (một trận 90 giây ở 144 Hz cỡ 13 nghìn số, nhẹ).
  let all: number[] = [], drawSum = 0, drawMax = 0;

  if (!adapt.baseRes) adapt.baseRes = app.renderer.resolution;
  const applyRes = () => {
    const r = targetRes(adapt.baseRes);
    if (Math.abs(app.renderer.resolution - r) > 0.01) app.renderer.resize(app.screen.width, app.screen.height, r);
  };
  applyRes();
  let lastQ = battlePrefs.quality;

  const tick = (t: Ticker) => {
    const ms = t.deltaMS;
    draws = drawCounter; drawCounter = 0;
    all.push(ms); drawSum += draws; if (draws > drawMax) drawMax = draws;
    times[idx] = ms; idx = (idx + 1) % times.length; filled = Math.min(filled + 1, times.length);
    frames++; fpsAcc += ms; hudTimer += ms;
    if (fpsAcc >= 1000) { fps = Math.round((frames * 1000) / fpsAcc); frames = 0; fpsAcc = 0; }
    if (hudTimer < 250) return;
    hudTimer = 0;
    sorted.set(times); const view = sorted.subarray(0, filled); view.sort();
    const p95 = view[Math.floor(filled * 0.95)] ?? 0;
    // Chỉ đánh giá khi trang đang hiển thị (tab ẩn thì rAF bị bóp, số đo vô nghĩa).
    // Đổi chất lượng giữa trận (Cài đặt, console): Cao xóa bậc đã hạ, mọi lựa chọn áp resolution ngay.
    if (battlePrefs.quality !== lastQ) {
      lastQ = battlePrefs.quality;
      if (lastQ === 'high') adapt.level = 0;
      Object.assign(gov, newTierState(adapt.level), { minLevel: Math.min(sessionMin, adapt.level) });
      applyRes();
    }
    // Đủ nửa cửa sổ khung mới đánh giá (vừa đổi bậc thì cửa sổ rỗng, p95 của vài khung đầu không đáng tin).
    if (document.visibilityState === 'visible' && battlePrefs.quality === 'auto' && filled >= times.length / 2) {
      gov.level = adapt.level;
      const step = tierStep(gov, p95, 250);
      sessionMin = gov.minLevel;
      if (step) {
        adapt.level = gov.level;
        saveTier(adapt.level);
        applyRes();
        // Khung đo trước khi đổi bậc không còn đúng: đo lại từ đầu cho bậc mới.
        filled = 0; idx = 0;
      }
    }
    if (debug && hudEl) {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      const q = battlePrefs.quality === 'auto' ? `auto L${adapt.level}` : battlePrefs.quality;
      hudEl.textContent = `FPS ${fps}  p95 ${p95.toFixed(1)} ms  draw ${draws}  res ${app.renderer.resolution}  q ${q}${fullscreenFilters() ? '' : '  filter tắt'}` +
        (mem ? `  heap ${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB` : '') + (opts.extra ? '\n' + opts.extra() : '');
    }
  };
  if (hudEl) hudEl.style.display = debug ? 'block' : 'none';
  app.ticker.add(tick);

  const summary = (): PerfSummary => {
    const v = Float64Array.from(all).sort();
    const n = v.length;
    const at = (q: number) => (n ? v[Math.min(n - 1, Math.floor(n * q))]! : 0);
    const total = all.reduce((a, b) => a + b, 0);
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return {
      frames: n, seconds: r1(total / 1000), fps: r1(total > 0 ? (n * 1000) / total : 0),
      p50: r1(at(0.5)), p95: r1(at(0.95)), p99: r1(at(0.99)), maxMs: r1(n ? v[n - 1]! : 0),
      slow: all.filter(x => x > 17.5).length,
      long: all.filter(x => x > 33.4).length,
      drawAvg: r1(n ? drawSum / n : 0), drawMax, resolution: app.renderer.resolution,
      quality: battlePrefs.quality, level: adapt.level, filters: fullscreenFilters()
    };
  };
  const win = window as unknown as { __nxtPerf?: PerfHandle };
  const handle: PerfHandle = {
    stop: () => { app.ticker.remove(tick); if (win.__nxtPerf === handle) delete win.__nxtPerf; },
    summary,
    reset: () => { all = []; drawSum = 0; drawMax = 0; },
    lastDraws: () => draws
  };
  if (debug) win.__nxtPerf = handle;
  return handle;
}
