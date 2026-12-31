// Khung tướng động. Khung chân dung vuông theo bậc (R, SR, SSR, UR, ảnh
// public/ui/frames/hero_<bậc>.webp 256x256, lỗ 200 bo 16 ở tâm, bệ sao ở đáy) và lớp VFX theo frameTier (app/rarity.ts):
//   1 sương ngọc trôi (fx_mist), 2 khí mực cuộn (fx_flame) nhấp nháy, 3 lửa kim nhũ cộng 6 hạt (fx_spark) và vệt sáng lướt
//   quanh khung, 4 lửa bảy sắc (conic xoay trong mặt nạ fx_flame) cộng quầng tia thở (fx_corona) và hạt.
// VFX là texture trắng nền đen tô màu bậc (memory VFX trắng tô dải màu). Tô một lần bằng canvas ở frameFxTex.ts thành ảnh
// --hf-i-<kiểu> (mặt nạ luminance trên phần tử đang chạy quá đắt, xem đầu file đó); texture chưa có thì vẽ texture tạm bằng mã.
// Chỗ đổi khi giao file: FX_TEXTURES trong frameFxTex.ts.
// Hiệu năng: chuyển động chỉ đổi transform và opacity. Mỗi khung tối đa 3 lớp VFX và 6 hạt. Một IntersectionObserver dùng
// chung bật lớp is-fx (cho keyframes chạy) cho tối đa FX_MAX khung đang trong khung nhìn, ưu tiên bậc cao; khung khác giữ
// dáng tĩnh (quầng mờ, không keyframes). Giảm chuyển động, chất lượng Thấp, prefers-reduced-motion: không khung nào chạy.
// Số đo ở window.__nxtHeroFrame (registered, visible, live).
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { assetUrl } from '../../assets/url';
import { motionOff, watchMotion } from '../../ambient/motion';
import { content, progression } from '@nxt/data';
import { frameTierFrom, heroTier, rarityVar } from '../rarity';
import type { FrameTier, RarityTier } from '../rarity';
import { useGame } from '../store';
import { Portrait } from './Portrait';
import { StarRow } from './StarRow';
import { ensureFxImages, fxImageKey } from './frameFxTex';
import './hero-card.css';
import './hero-frame.css';

/** Số khung chạy VFX cùng lúc tối đa (khoảng 24 lớp). */
export const FX_MAX = 24;

// Bộ lập lịch chung

interface Slot { tier: number; vis: boolean; seq: number }
const slots = new Map<Element, Slot>();
let io: IntersectionObserver | null = null;
let seq = 0;
let raf = 0;
let live = 0;
let unwatch: (() => void) | null = null;
let off = false;

function stats() {
  let visible = 0;
  for (const s of slots.values()) if (s.vis) visible++;
  return { registered: slots.size, visible, live, max: FX_MAX, motionOff: off };
}

function pick() {
  raf = 0;
  const on = new Set<Element>();
  if (!off && !(typeof document !== 'undefined' && document.hidden)) {
    const vis = [...slots].filter(([, s]) => s.vis).sort((a, b) => b[1].tier - a[1].tier || a[1].seq - b[1].seq);
    for (const [el] of vis.slice(0, FX_MAX)) on.add(el);
  }
  live = on.size;
  for (const el of slots.keys()) el.classList.toggle('is-fx', on.has(el));
}

function schedule() {
  if (raf) return;
  raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(pick) : (setTimeout(pick, 16) as unknown as number);
}

function onVisibility() { schedule(); }

function ensure() {
  if (!io && typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver(es => {
      for (const e of es) { const s = slots.get(e.target); if (s) s.vis = e.isIntersecting; }
      schedule();
    }, { rootMargin: '40px' });
  }
  if (!unwatch) {
    off = motionOff();
    const stop = watchMotion(v => { off = v; schedule(); });
    document.addEventListener('visibilitychange', onVisibility);
    unwatch = () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }
  if (typeof window !== 'undefined') (window as unknown as { __nxtHeroFrame: unknown }).__nxtHeroFrame = { get stats() { return stats(); } };
}

function add(el: Element, tier: number) {
  ensure();
  slots.set(el, { tier, vis: !io, seq: seq++ });
  io?.observe(el);
  schedule();
}

function remove(el: Element) {
  slots.delete(el);
  io?.unobserve(el);
  el.classList.remove('is-fx');
  if (slots.size === 0 && unwatch) { unwatch(); unwatch = null; }
  schedule();
}

/**
 * Gắn phần tử chủ của khung vào bộ lập lịch khi khung có VFX động (tier từ 1, không still). Bộ lập lịch gắn hoặc gỡ lớp
 * is-fx trên chính phần tử đó, không render lại React.
 */
export function useFrameFx(ref: RefObject<Element | null>, tier: FrameTier | null | undefined, motion: boolean) {
  useEffect(() => { ensureFxImages(); }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || !motion || !tier) return;
    add(el, tier);
    return () => remove(el);
  }, [ref, tier, motion]);
}

/**
 * Khi bậc VFX hay số sao tăng tại chỗ (lên sao, đột phá, Siêu Việt, thức tỉnh), phần tử chủ
 * nhận lớp is-tier-up 0,6 giây: lớp hf-flash lóe một nhịp, vòng VFX mới nở ra từ 0,9. Lần đầu gắn không lóe. Giảm chuyển động:
 * bỏ qua.
 */
export function useTierUp(ref: RefObject<Element | null>, tier: number | null | undefined, star: number | null | undefined) {
  const prev = useRef<{ t: number; s: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    const p = prev.current;
    const cur = { t: tier ?? -1, s: star ?? -1 };
    prev.current = cur;
    if (!el || !p || (cur.t <= p.t && cur.s <= p.s) || motionOff()) return;
    el.classList.remove('is-tier-up');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('is-tier-up');
    const id = window.setTimeout(() => el.classList.remove('is-tier-up'), 650);
    return () => window.clearTimeout(id);
  }, [ref, tier, star]);
}

/** Lớp lóe của is-tier-up (đặt sau khung). */
export function FrameFlash() {
  return <span className="hf-flash" aria-hidden />;
}

// Lớp VFX

const SPARKS = [0, 1, 2, 3, 4, 5];

/**
 * Lớp VFX nằm sau khung (đặt làm con đầu tiên của phần tử chủ). edges 3: bỏ cạnh đáy (thẻ, để không đè lực chiến).
 * rarity chọn màu sương (bậc 1) và khí mực (bậc 2); bậc 3 kim nhũ, bậc 4 bảy sắc không theo bậc tướng.
 */
export function FrameFxBack({ tier, rarity, edges = 4 }: { tier: FrameTier | null | undefined; rarity: RarityTier; edges?: 3 | 4 }) {
  if (!tier) return null;
  const key = fxImageKey(tier, rarity);
  const st = { '--hf-img': `var(--hf-i-${key})`, '--hf-img-b': `var(--hf-i-${key}-b)` } as CSSProperties;
  return (
    <span className={`hf-back hf-t${tier}`} style={st} aria-hidden>
      {tier === 4 && <span className="hf-corona" />}
      <span className="hf-ring">
        <span className="hf-edge e-t"><i /><i /></span>
        <span className="hf-edge e-r"><i /><i /></span>
        {edges === 4 && <span className="hf-edge e-b"><i /><i /></span>}
        <span className="hf-edge e-l"><i /><i /></span>
      </span>
    </span>
  );
}

/**
 * Lớp VFX trước khung (con cuối của phần tử chủ): vệt sáng lướt quanh thân khung (mặt nạ là chính ảnh khung, hoặc vòng mép
 * khi không có ảnh) và hạt bay lên. Chỉ bậc 3, 4.
 */
export function FrameFxFront({ tier, frameUrl }: { tier: FrameTier | null | undefined; frameUrl?: string }) {
  if (!tier || tier < 3) return null;
  return (
    <span className={`hf-front hf-t${tier}`} aria-hidden>
      <span className={`hf-glint${frameUrl ? '' : ' is-edge'}`} style={frameUrl ? { '--hf-frame': `url("${frameUrl}")` } as CSSProperties : undefined}>
        <span />
      </span>
      <span className="hf-sparks">{SPARKS.map(i => <i key={i} />)}</span>
    </span>
  );
}

// Khung vuông

export interface HeroFrameProps {
  rarity: RarityTier;
  /** Bậc VFX (frameTierOf); null là tướng chưa sở hữu: khung xám, không VFX. */
  tier: FrameTier | null;
  /** square: chân dung vuông (ảnh frames/hero_<bậc>.webp); card: thẻ đứng 360:520 (ảnh cards/frame_<bậc>.webp). */
  shape?: 'square' | 'card';
  /** Cạnh ngoài của khung (px). Không truyền thì cỡ theo className. */
  size?: number;
  /** false: chỉ khung, không lớp VFX. Mặc định true. */
  fx?: boolean;
  /** true: lớp VFX đứng yên (quầng tĩnh), không vào bộ lập lịch. */
  still?: boolean;
  /** Sao trên bệ ở đáy khung vuông (cần cạnh từ 44 px; nhỏ hơn hoặc nhiều hơn 7 sao thì hiện một sao kèm số). */
  star?: number;
  starMax?: number;
  awakened?: boolean;
  /** Phần đè lên trên khung (nhãn cấp, chấm trạng thái), không bị cắt theo lỗ. */
  overlay?: ReactNode;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

/**
 * Khung chân dung hoặc khung thẻ có VFX theo bậc. Con (Portrait hay ảnh thẻ) phủ kín lỗ, khung đè lên, VFX sau và trước khung.
 * Hộp của HeroFrame là cạnh ngoài của khung; con nằm ở ô 204/256 (10,2% mỗi bên).
 */
export function HeroFrame({ rarity, tier, shape = 'square', size, fx = true, still = false, star, starMax, awakened, overlay, className = '', style, testId, children }: HeroFrameProps) {
  const ref = useRef<HTMLDivElement>(null);
  const vfx = fx && tier != null && tier > 0 ? tier : null;
  useFrameFx(ref, vfx, !still);
  useTierUp(ref, tier, star);
  const r = rarity.toLowerCase();
  const frameUrl = assetUrl(shape === 'square' ? `/ui/frames/hero_${r}.webp` : `/ui/cards/frame_${r}.webp`);
  const showStars = shape === 'square' && star != null && starMax != null && starMax > 0 && (size ?? 48) >= 44;
  const compact = showStars && (starMax! > 7 || (size ?? 48) < 64);
  const starPx = size ? Math.max(6, Math.min(12, Math.floor((size * 0.5) / (compact ? 1 : starMax!)) - 1)) : 8;
  const cls = `hf hf-${shape} hf-${r}${shape === 'card' ? ` hcard-${r}` : ''}${tier == null ? ' is-locked' : ''}${vfx ? ` hf-on hf-t${vfx}` : ''}${still ? ' is-still' : ''} ${className}`;
  const st = { '--rc': rarityVar(rarity), ...(size ? { width: size, height: shape === 'square' ? size : undefined } : null), ...style } as CSSProperties;
  return (
    <div ref={ref} className={cls} style={st} data-testid={testId} data-frame-tier={tier ?? 'none'}>
      <FrameFxBack tier={vfx} rarity={rarity} />
      <span className="hf-pic">{children}</span>
      <img className="hf-img" src={frameUrl} alt="" draggable={false} decoding="async" />
      <FrameFxFront tier={vfx} frameUrl={frameUrl} />
      <FrameFlash />
      {showStars && (
        <span className={`hf-stars${compact ? ' is-compact' : ''}`}>
          {compact
            ? <><StarRow star={1} max={1} size={starPx} awakened={awakened} fx="sched" /><b className="num">{star}</b></>
            : <StarRow star={star!} max={starMax!} size={starPx} awakened={awakened} fx="sched" />}
        </span>
      )}
      {overlay != null && <span className="hf-over">{overlay}</span>}
    </div>
  );
}

// Chân dung tướng trong khung

export interface HeroPortraitFrameProps {
  heroId: string;
  skin?: string;
  flip?: boolean;
  /** Bậc VFX đặt thẳng (tướng phe địch, đội đối thủ, bot). Không truyền: đọc từ save; tướng không có trong save là khung xám. */
  frame?: FrameTier | null;
  /** Bậc khung (R, SR, SSR, UR) đặt thẳng; không truyền thì bậc dữ liệu (SSR đã Thăng UR trong save là UR). */
  rarity?: RarityTier;
  /** Hiện sao trên bệ: true lấy sao trong save, số là sao đặt thẳng. */
  stars?: boolean | number;
  size?: number;
  fx?: boolean;
  still?: boolean;
  overlay?: ReactNode;
  className?: string;
  /** className của Portrait bên trong (ví dụ lớp cũ để giữ CSS nơi gọi). */
  portraitClass?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

/** Portrait trong HeroFrame vuông, bậc khung và bậc VFX lấy từ save (hàng cộng hưởng, sa bàn, HUD trận, bảng xếp hạng). */
export function HeroPortraitFrame(p: HeroPortraitFrameProps) {
  const def = content.heroes[p.heroId];
  const own = useGame(s => s.state.heroes[p.heroId]);
  const mine = p.frame === undefined ? own : undefined;
  const rarity = p.rarity ?? (def ? heroTier(def, mine) : 'R');
  const tier = p.frame !== undefined ? p.frame : mine && def ? frameTierFrom(def.rarity, mine) : null;
  const star = typeof p.stars === 'number' ? p.stars : p.stars ? mine?.star : undefined;
  const max = def ? progression.starMax[def.rarity] : undefined;
  return (
    <HeroFrame rarity={rarity} tier={tier} size={p.size} fx={p.fx} still={p.still} star={star} starMax={star != null ? max : undefined}
      awakened={mine?.awakened} overlay={p.overlay} className={p.className} style={p.style} testId={p.testId}>
      <Portrait heroId={p.heroId} skin={p.skin} flip={p.flip} className={p.portraitClass ?? ''}>{p.children}</Portrait>
    </HeroFrame>
  );
}
