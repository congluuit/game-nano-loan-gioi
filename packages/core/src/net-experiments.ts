// Thử nghiệm A/B: 2 biến thể tutorial và giá nạp đầu. Cấu hình mặc định ở @nxt/data
// online/experiments.json, admin tab Thử nghiệm sửa phần bật tắt, ngày, round, trọng số (KV `live:experiments`, không cần deploy).
// Route:
//   GET /v1/experiments                  (Bearer)  -> ExperimentsResponse   nhóm của người chơi hiện tại (chia nếu chưa chia)
//   GET /v1/admin/experiments            (Access)  -> AdminExperimentsView
//   PUT /v1/admin/experiments            (Access)  ExperimentsOverride -> AdminExperimentsView  (thân {} là bỏ bản KV)
// Chia nhóm cố định:
//   - Bucket = băm FNV-1a 32 bit (thêm bước trộn) của `<playerId>:<id>:<round>` mod buckets. Cùng người, cùng round thì
//     luôn cùng bucket, độc lập giữa các thử nghiệm.
//   - Biến thể theo trọng số cộng dồn trên bucket (pickVariant).
//   - Lần đầu chia thì server ghi D1 experiment_assignments (player_id, exp, variant, round). Lần sau đọc lại bản đã ghi, không
//     băm lại: đổi trọng số chỉ ảnh hưởng người chưa chia, người đã chia giữ nhóm (kể cả khi biến thể của họ về trọng số 0).
//     Tăng round là chia lại tất cả (bản ghi round cũ bị thay ở lần đọc kế tiếp). Biến thể không còn trong data cũng chia lại.
//   - Thử nghiệm tắt, chưa tới startAt hay quá endAt: mọi người là control, không ghi gì, không có trong variants.
// Giá nạp đầu do server quyết: PlayerActor lấy nhóm của người chơi rồi đưa vào ctx.ext.experiments khi chạy grant_product;
// reducer đọc firstTopupMinPrice. Client chỉ dùng nhóm để hiện chữ. Offline hay lỗi thì control.
// Số liệu: tag `exp:<id>=<biến thể>` (experimentTag) gắn sau các tag của EVENT_SCHEMA trong apps/api/src/analytics.ts.
import { onlineExperiments } from '@nxt/data';
import type { OnlineExperiment, OnlineExperimentVariant } from '@nxt/data';
import type { GameContent } from './ctx';

export type ExperimentId = 'tutorial' | 'first_topup_price';

export const EXPERIMENT_IDS: readonly ExperimentId[] = ['tutorial', 'first_topup_price'];
export const CONTROL_VARIANT = 'control';
/** Khóa KV admin ghi (namespace CONTENT, cạnh live:flags). */
export const EXPERIMENTS_KV_KEY = 'live:experiments';

export type ExperimentVariantDef = OnlineExperimentVariant;
export type ExperimentDef = OnlineExperiment;
export type ExperimentsConfig = Record<ExperimentId, ExperimentDef>;
export type ExperimentVariants = Partial<Record<ExperimentId, string>>;

export interface ExperimentsResponse {
  /** experiment id -> tên biến thể. Chỉ có thử nghiệm đang chạy mà người chơi đã được chia; thiếu là 'control'. */
  variants: ExperimentVariants;
}

/** Phần admin sửa được của một thử nghiệm (KV). Danh sách biến thể và tham số chỉ ở data. */
export interface ExperimentOverride {
  enabled: boolean;
  startAt: number | null;
  endAt: number | null;
  round: number;
  /** variant id -> trọng số. Biến thể không ghi giữ trọng số của data. */
  weights: Record<string, number>;
}
export type ExperimentsOverride = Partial<Record<ExperimentId, ExperimentOverride>>;

export interface AdminExperimentRow {
  id: ExperimentId;
  /** Bản đang dùng (data đè KV). */
  def: ExperimentDef;
  /** Bản mặc định trong data. */
  base: ExperimentDef;
  /** Có bản KV cho thử nghiệm này. */
  overridden: boolean;
  /** Đang chia nhóm lúc đọc (bật và trong khoảng ngày). */
  active: boolean;
  /** Số người đã chia theo biến thể ở round hiện tại. */
  counts: Record<string, number>;
}

export interface AdminExperimentsView {
  experiments: AdminExperimentRow[];
  at: number;
}

const BUCKETS = Math.max(1, Math.floor(onlineExperiments.buckets || 10_000));
const MAX_WEIGHT = 1_000_000;
const MAX_ROUND = 1_000_000;

export const isExperimentId = (id: unknown): id is ExperimentId => typeof id === 'string' && (EXPERIMENT_IDS as readonly string[]).includes(id);

/** Bản mặc định trong data (bản sao, sửa thoải mái). */
export function experimentDefaults(): ExperimentsConfig {
  return JSON.parse(JSON.stringify(onlineExperiments.experiments)) as ExperimentsConfig;
}

/** Băm ổn định 32 bit: FNV-1a theo mã UTF-16 rồi trộn kiểu murmur3 fmix để bit thấp đều. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Bucket 0..buckets-1 của người chơi trong một thử nghiệm ở một round. */
export function experimentBucket(playerId: string, id: ExperimentId, round: number): number {
  return hash32(`${playerId}:${id}:${round}`) % BUCKETS;
}

/** Biến thể của bucket theo trọng số cộng dồn (thứ tự trong data). Tổng trọng số 0 thì control. */
export function pickVariant(def: Pick<ExperimentDef, 'variants'>, bucket: number): string {
  const vs = def.variants.filter(v => Number.isFinite(v.weight) && v.weight > 0);
  const total = vs.reduce((s, v) => s + v.weight, 0);
  if (total <= 0) return CONTROL_VARIANT;
  const target = ((bucket % BUCKETS) + 0.5) / BUCKETS * total;
  let acc = 0;
  for (const v of vs) {
    acc += v.weight;
    if (target < acc) return v.id;
  }
  return vs[vs.length - 1]!.id;
}

/** Đang chia nhóm: bật và now trong [startAt, endAt). */
export function experimentActive(def: Pick<ExperimentDef, 'enabled' | 'startAt' | 'endAt'>, now: number): boolean {
  if (!def.enabled) return false;
  if (def.startAt !== null && now < def.startAt) return false;
  if (def.endAt !== null && now >= def.endAt) return false;
  return true;
}

export interface StoredAssignment {
  variant: string;
  round: number;
}

/**
 * Nhóm của một người trong một thử nghiệm. write: phải ghi bản chia mới (chưa chia, khác round, biến thể không còn).
 * Thử nghiệm không chạy thì variant null (là control, không ghi).
 */
export function resolveVariant(
  id: ExperimentId,
  def: ExperimentDef,
  playerId: string,
  stored: StoredAssignment | undefined,
  now: number
): { variant: string | null; write: boolean } {
  if (!experimentActive(def, now)) return { variant: null, write: false };
  if (stored && stored.round === def.round && def.variants.some(v => v.id === stored.variant)) return { variant: stored.variant, write: false };
  return { variant: pickVariant(def, experimentBucket(playerId, id, def.round)), write: true };
}

/** Áp bản KV lên data. Biến thể giữ nguyên danh sách của data, chỉ thay trọng số. */
export function mergeExperiments(base: ExperimentsConfig, over: ExperimentsOverride | null | undefined): ExperimentsConfig {
  const out = {} as ExperimentsConfig;
  for (const id of EXPERIMENT_IDS) {
    const b = base[id];
    const o = over?.[id];
    out[id] = o
      ? {
        ...b,
        enabled: o.enabled,
        startAt: o.startAt,
        endAt: o.endAt,
        round: o.round,
        variants: b.variants.map(v => ({ ...v, weight: o.weights[v.id] ?? v.weight }))
      }
      : { ...b, variants: b.variants.map(v => ({ ...v })) };
  }
  return out;
}

type Check<T> = { ok: true; value: T } | { ok: false; error: string };

const timeOk = (t: unknown): t is number | null => t === null || (typeof t === 'number' && Number.isFinite(t) && t >= 0);

/** Kiểm thân PUT (hoặc bản đọc từ KV). Thử nghiệm và biến thể phải có trong data. */
export function checkExperimentsOverride(raw: unknown, base: ExperimentsConfig = experimentDefaults()): Check<ExperimentsOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Thân phải là đối tượng id thử nghiệm -> cấu hình' };
  const out: ExperimentsOverride = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isExperimentId(id)) return { ok: false, error: `Không có thử nghiệm ${id}` };
    if (!v || typeof v !== 'object') return { ok: false, error: `${id}: phải là đối tượng` };
    const o = v as Record<string, unknown>;
    if (typeof o['enabled'] !== 'boolean') return { ok: false, error: `${id}: enabled phải là true hoặc false` };
    const startAt = o['startAt'] ?? null;
    const endAt = o['endAt'] ?? null;
    if (!timeOk(startAt) || !timeOk(endAt)) return { ok: false, error: `${id}: startAt, endAt là mili giây hoặc null` };
    if (startAt !== null && endAt !== null && endAt <= startAt) return { ok: false, error: `${id}: ngày kết thúc phải sau ngày bắt đầu` };
    const round = o['round'];
    if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > MAX_ROUND) return { ok: false, error: `${id}: round là số nguyên từ 1` };
    const w = o['weights'] ?? {};
    if (!w || typeof w !== 'object' || Array.isArray(w)) return { ok: false, error: `${id}: weights phải là đối tượng` };
    const known = new Set(base[id].variants.map(x => x.id));
    const weights: Record<string, number> = {};
    for (const [vid, n] of Object.entries(w as Record<string, unknown>)) {
      if (!known.has(vid)) return { ok: false, error: `${id}: không có biến thể ${vid}` };
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MAX_WEIGHT) return { ok: false, error: `${id}.${vid}: trọng số từ 0 tới ${MAX_WEIGHT}` };
      weights[vid] = n;
    }
    const total = base[id].variants.reduce((s, x) => s + (weights[x.id] ?? x.weight), 0);
    if (o['enabled'] && total <= 0) return { ok: false, error: `${id}: đang bật thì tổng trọng số phải lớn hơn 0` };
    out[id] = { enabled: o['enabled'], startAt, endAt, round, weights };
  }
  return { ok: true, value: out };
}

/** Kiểm thân ExperimentsResponse (client đọc từ server hoặc bản lưu). Biến thể lạ bỏ đi. */
export function checkExperimentVariants(raw: unknown): ExperimentVariants {
  const out: ExperimentVariants = {};
  if (!raw || typeof raw !== 'object') return out;
  const base = onlineExperiments.experiments;
  for (const id of EXPERIMENT_IDS) {
    const v = (raw as Record<string, unknown>)[id];
    if (typeof v === 'string' && base[id].variants.some(x => x.id === v)) out[id] = v;
  }
  return out;
}

/** Tham số của một biến thể (luôn lấy từ data). Không có thì null. */
export function variantDef(id: ExperimentId, variant: string | undefined): ExperimentVariantDef | null {
  if (!variant) return null;
  return onlineExperiments.experiments[id].variants.find(v => v.id === variant) ?? null;
}

/** Tổng nạp để mở Nạp Đầu theo nhóm first_topup_price. Không có nhóm hay biến thể không ghi minPrice thì theo products.json. */
export function firstTopupMinPrice(c: Pick<GameContent, 'products'>, variants: ExperimentVariants | undefined): number {
  const p = variantDef('first_topup_price', variants?.first_topup_price)?.minPrice;
  return typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : c.products.firstTopup.minPrice;
}

/**
 * Ba bước quảng cáo giả bị bỏ cố định cho mọi người, tutorial bắt đầu ở bước reveal. Mini game rút chốt
 * vẫn mở ở màn Nhà. Id bước giữ trong apps/game/src/story/tutorial.ts và phễu FTUE (net-funnels.ts) để save, số liệu cũ đọc được.
 */
export const TUTORIAL_REMOVED_STEPS: readonly string[] = ['ad_open', 'pin_demo', 'pin_play'];

/** Id bước tutorial bị bỏ qua: luôn có TUTORIAL_REMOVED_STEPS, cộng các bước skip của nhóm tutorial (không lặp). */
export function tutorialSkip(variant: string | undefined): readonly string[] {
  const extra = (variantDef('tutorial', variant)?.skip ?? []).filter(id => !TUTORIAL_REMOVED_STEPS.includes(id));
  return [...TUTORIAL_REMOVED_STEPS, ...extra];
}

/** Tag số liệu của một nhóm, ví dụ `exp:tutorial=ngan`. Phễu (net-funnels.ts) lọc theo đúng khuôn này. */
export function experimentTag(id: ExperimentId, variant: string): string {
  return `exp:${id}=${variant}`;
}

/** Tag của mọi thử nghiệm người chơi đang tham gia, theo thứ tự EXPERIMENT_IDS. */
export function experimentTags(variants: ExperimentVariants | undefined): string[] {
  if (!variants) return [];
  return EXPERIMENT_IDS.filter(id => typeof variants[id] === 'string').map(id => experimentTag(id, variants[id]!));
}
