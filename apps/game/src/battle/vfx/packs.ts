// Sổ gói ảnh VFX (atlas, sheet, ảnh lẻ trong public/vfx) của hiệu ứng riêng các phe, quái, Linh Thú, skin. Trước đây mỗi module
// nạp hết ảnh của mình lúc trận đầu (kể cả phe không có mặt) và không trả bao giờ; giờ module chỉ đăng ký gói ở đây (cách nạp,
// chỗ ghi kết quả), bảng packOwners.ts nói đơn vị nào cần gói nào, preloadHeroes gọi useBattlePacks với đơn vị của trận sắp
// đánh. Gói không thuộc KEEP_BATTLES trận gần nhất thì trả (Assets.unload), như nền trận KEEP_BGS ở battle/host.ts.
// Pixi không đếm tham chiếu (Assets.unload hủy texture ngay), nên chỉ trả gói của trận đã qua: FxStage sống theo BattleView,
// trận cũ đã hủy thì không còn sprite nào giữ texture của gói. Hiệu ứng gặp gói chưa có (null) thì bỏ phần ảnh như trước.
// Trang thử (không phải trang game) nạp hết và không trả, như trước đây.
import { Assets } from 'pixi.js';
import type { Spritesheet, Texture, TextureSource } from 'pixi.js';
import { assetUrl } from '../../assets/url';
import { isGamePage, onBattleArt } from '../../assets/battleArt';
import { RecentSets } from '../../assets/refLru';
import { ALWAYS_PACKS, PACK_OWNERS, packsFor } from './packOwners';
import { vfxTextures } from './library';
import type { V2Rect } from './material/tex';

/** Atlas cùng mã hóa atlas v2 (R cường độ, G hình): texture chính và khung theo tên. */
export interface V2Atlas { main: Texture; frames: Record<string, V2Rect> }

/** Tay cầm của một gói cho module đăng ký. */
export interface PackHandle {
  /** Nạp nếu chưa (gọi lúc vẽ cũng được: gói vào tập của trận đang chạy). Lời hứa xong khi nạp xong hay lỗi. */
  ensure(): Promise<void>;
  readonly ready: boolean;
}

type State = 'idle' | 'loading' | 'ready' | 'failed';
interface Pack {
  id: string;
  /** Đường dẫn trả lúc unload (đường dẫn gốc, chưa qua assetUrl). */
  unloadPaths: string[];
  load(): Promise<unknown>;
  apply(v: unknown): void;
  state: State;
  promise: Promise<void> | null;
  /** Mã tự tạo gói lúc chạy (ảnh không có trong bảng): chỉ nạp khi gọi, không nạp sẵn. */
  lazy: boolean;
  /** Texture đã nạp (để đẩy lên GPU trước trận). */
  sources: TextureSource[];
  /** Lần nạp hiện tại, để lần nạp bị trả giữa chừng không ghi đè. */
  gen: number;
}

/** Số trận gần nhất còn giữ gói. */
export const KEEP_BATTLES = 3;

const packs = new Map<string, Pack>();
const recent = new RecentSets(KEEP_BATTLES);
/** Ảnh đạn tex của dữ liệu chiêu: host.ts nạp riêng và Projectiles giữ texture, nên không bao giờ unload dù gói trùng ảnh. */
let shared: Set<string> | null = null;
const sharedPaths = () => (shared ??= new Set(vfxTextures()));

function define(id: string, unloadPaths: string[], load: () => Promise<unknown>, apply: (v: unknown) => void, lazy = false): PackHandle {
  const old = packs.get(id);
  if (old) return handle(old);
  const p: Pack = { id, unloadPaths, load, apply, state: 'idle', promise: null, lazy, sources: [], gen: 0 };
  packs.set(id, p);
  return handle(p);
}

function handle(p: Pack): PackHandle {
  return {
    ensure: () => { recent.add(p.id); return start(p); },
    get ready() { return p.state === 'ready'; }
  };
}

function start(p: Pack): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (p.state === 'ready' || p.state === 'failed') return Promise.resolve();
  if (p.state === 'loading' && p.promise) return p.promise;
  p.state = 'loading';
  const gen = ++p.gen;
  p.promise = p.load().then(v => {
    if (gen !== p.gen) return;
    p.sources = sourcesOf(v);
    p.apply(v);
    p.state = 'ready';
  }, () => {
    // Thiếu ảnh hay lỗi mạng: hiệu ứng giữ hình thay. Trận sau (useBattlePacks) thử lại.
    if (gen === p.gen) p.state = 'failed';
  }).finally(() => { if (gen === p.gen) p.promise = null; });
  return p.promise;
}

function sourcesOf(v: unknown): TextureSource[] {
  const o = v as { source?: TextureSource; main?: { source?: TextureSource }; textureSource?: TextureSource } | null;
  const s = o?.textureSource ?? o?.main?.source ?? o?.source;
  return s ? [s] : [];
}

function unload(p: Pack) {
  if (p.state !== 'ready') return;
  p.gen++;
  p.state = 'idle';
  p.sources = [];
  p.apply(null);
  for (const path of p.unloadPaths) if (!sharedPaths().has(path)) void Assets.unload(assetUrl(path)).catch(() => undefined);
}

/** Gói luôn nạp: dòng 'always' của bảng, và gói đăng ký mà bảng chưa có (an toàn hơn là thiếu ảnh giữa trận). */
function alwaysIds(): string[] {
  const out = new Set(ALWAYS_PACKS);
  for (const p of packs.values()) if (!p.lazy && !(p.id in PACK_OWNERS)) out.add(p.id);
  return [...out];
}

// Đăng ký (module VFX gọi lúc import)

/** Một ảnh lẻ: id là đường dẫn bỏ đuôi (/vfx/son_tinh_mountain), nạp <id>.webp. lazy: gói tạo lúc chạy, chỉ nạp khi gọi. */
export function texPack(id: string, apply: (t: Texture | null) => void, lazy = false): PackHandle {
  const path = `${id}.webp`;
  return define(id, [path], () => Assets.load<Texture>(assetUrl(path)), v => apply(v as Texture | null), lazy);
}

/** Spritesheet Pixi (<id>.json kèm ảnh nó trỏ tới). Trả bằng json: Pixi trả cả ảnh của sheet. */
export function sheetPack(id: string, apply: (s: Spritesheet | null) => void): PackHandle {
  const path = `${id}.json`;
  return define(id, [path], () => Assets.load<Spritesheet>(assetUrl(path)), v => apply(v as Spritesheet | null));
}

/**
 * Atlas cùng mã hóa atlas v2: <id>.json (size, frames theo điểm ảnh) và <id>.webp. Khung lùi nửa điểm ảnh ở mép để lọc tuyến
 * tính không ăn sang mảnh bên cạnh, texture lọc tuyến tính, kẹp mép (như mọi bản chép cũ ở các file phe).
 */
export function atlasPack(id: string, apply: (a: V2Atlas | null) => void): PackHandle {
  return define(id, [`${id}.webp`], () => loadV2Atlas(id), v => apply(v as V2Atlas | null));
}

export async function loadV2Atlas(id: string): Promise<V2Atlas> {
  const [json, main] = await Promise.all([
    fetch(assetUrl(`${id}.json`)).then(r => {
      if (!r.ok) throw new Error(`${r.status} ${id}.json`);
      return r.json() as Promise<{ size: [number, number]; frames: Record<string, { x: number; y: number; w: number; h: number }> }>;
    }),
    Assets.load<Texture>(assetUrl(`${id}.webp`))
  ]);
  main.source.scaleMode = 'linear';
  main.source.addressMode = 'clamp-to-edge';
  const [W, H] = json.size;
  const frames: Record<string, V2Rect> = {};
  for (const [k, r] of Object.entries(json.frames)) frames[k] = { u0: (r.x + 0.5) / W, v0: (r.y + 0.5) / H, u1: (r.x + r.w - 0.5) / W, v1: (r.y + r.h - 0.5) / H, w: r.w, h: r.h };
  return { main, frames };
}

// Trận

/**
 * Trước trận (preloadHeroes): ids là tướng, quái, skin của trận (battleHeroIds) và Linh Thú nếu biết. Mở một trận mới trong sổ,
 * trả gói không thuộc KEEP_BATTLES trận gần nhất, nạp gói trận này cần. Trang thử: nạp hết, không trả.
 */
export function useBattlePacks(ids: Iterable<string>): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (!isGamePage()) return loadAllPacks();
  const need = new Set([...packsFor(ids), ...alwaysIds()]);
  recent.begin(need);
  for (const p of packs.values()) {
    if (p.state === 'failed') p.state = 'idle';
    if (!recent.has(p.id)) unload(p);
  }
  return Promise.allSettled([...need].map(id => { const p = packs.get(id); return p ? start(p) : undefined; })).then(() => undefined);
}

/** Lưới an toàn lúc dựng trận (BattleView): nạp gói còn thiếu của các đơn vị này vào trận đang chạy, không trả gói nào. */
export function requestPacks(ids: Iterable<string>): void {
  for (const id of [...packsFor(ids), ...alwaysIds()]) {
    const p = packs.get(id);
    if (p) { recent.add(id); void start(p); }
  }
}

/** Texture đã nạp của các gói mà các đơn vị này cần (BattleView đẩy lên GPU trước trận). */
export function packSources(ids: Iterable<string>): TextureSource[] {
  const out: TextureSource[] = [];
  for (const id of [...packsFor(ids), ...alwaysIds()]) {
    const p = packs.get(id);
    if (p?.state === 'ready') for (const s of p.sources) if (!s.destroyed) out.push(s);
  }
  return out;
}

/** Nạp mọi gói đã đăng ký (trang thử). */
export function loadAllPacks(): Promise<void> {
  return Promise.allSettled([...packs.values()].filter(p => !p.lazy).map(p => { recent.add(p.id); return start(p); })).then(() => undefined);
}

/** Trạng thái các gói (trang thử, đo bộ nhớ). */
export function packStates(): Array<{ id: string; state: State }> {
  return [...packs.values()].map(p => ({ id: p.id, state: p.state }));
}

// Trang thử bật ảnh trận qua startBattleArt (host.ts): nạp hết như trước. Trang game nạp theo trận (useBattlePacks).
onBattleArt(() => (isGamePage() ? undefined : loadAllPacks()));
