// Bộ chuyển động dùng chung.
// cùng thư mục. Mọi thứ ở đây chạy bằng DOM và CSS (motion.css), không re-render React; tắt cả bộ bằng lớp .motion-off
// trên html khi Giảm chuyển động, chất lượng Thấp hoặc hệ điều hành xin giảm chuyển động.
//   installRipple()                     gọi một lần ở main.tsx: vệt mực loang khi chạm, lớp .motion-off, thử ảnh sương
//   spawnParticles(host, kind, n)       2 đến 4 hạt smoke | ember | firefly phủ host, trả hàm gỡ
//   watchInView(el, cb)                 một IntersectionObserver dùng chung, cb(true|false), trả hàm thôi theo dõi
//   pauseOffscreen(el)                  dừng mọi fx-* trong el khi el khuất khung nhìn, trả hàm gỡ
//   useMotionOff()                      hook: true khi phải đứng yên
//   motionOff()                         đọc ngay (ngoài React)
//   flyTo(fromEl, target, kind, opts)   đồ bay theo đường cong về [data-fly-target="<itemId>"], trả Promise khi hạt cuối tới
//   markFlySource(el, items?)           báo CurrencyBar: lần tăng kế tiếp của các ô này (1,5 giây) thì bay từ el
import { useEffect } from 'react';
import { itemIcon } from '@nxt/data';
import type { ItemId } from '@nxt/data';
import { useAttnMotionOff } from '../../attn';
import { motionOff as ambientMotionOff, watchMotion } from '../../../ambient/motion';
import { assetUrl } from '../../../assets/url';
// motion.css nhập từ styles.css (@import), không nhập lại ở đây để khỏi trùng.

export { ScreenTransition, TAB_ORDER } from './ScreenTransition';

// Tắt chuyển động

const OFF_CLASS = 'motion-off';

/** true khi phải đứng yên (Giảm chuyển động, chất lượng Thấp, prefers-reduced-motion). Đọc ngay, cho code ngoài React. */
export function motionOff(): boolean {
  return ambientMotionOff() || document.documentElement.classList.contains(OFF_CLASS);
}

function syncOffClass(off = ambientMotionOff()) {
  document.documentElement.classList.toggle(OFF_CLASS, off);
}

/** Hook: true khi phải đứng yên; đồng thời giữ lớp .motion-off trên html khớp với cài đặt (phòng khi installRipple chưa chạy). */
export function useMotionOff(): boolean {
  const off = useAttnMotionOff();
  useEffect(() => { syncOffClass(off); }, [off]);
  return off;
}

// Vệt mực loang

/** Phần tử nhận vệt loang: lớp chung fx-ripple và các lớp nút có sẵn (để màn cũ có ngay mà không sửa). */
export const RIPPLE_SEL = '.fx-ripple, .gb, .icon-btn, .shell-tab, .nav-tab';
const RIPPLE_MS = 400;
let installed = false;

function onRipple(e: PointerEvent) {
  if (e.button > 0) return;
  const root = document.documentElement;
  if (root.classList.contains(OFF_CLASS)) return;
  const t = e.target as Element | null;
  const btn = t && typeof t.closest === 'function' ? (t.closest(RIPPLE_SEL) as HTMLElement | null) : null;
  if (!btn || btn.matches(':disabled, [aria-disabled="true"], .fx-no-ripple')) return;
  // Nút icon tròn: vệt nằm trong đĩa chứ không cả cột (đĩa + nhãn).
  const host = (btn.classList.contains('icon-btn') && btn.querySelector<HTMLElement>(':scope > .icon-btn-disc')) || btn;
  const r = host.getBoundingClientRect();
  if (r.width === 0) return;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const size = Math.min(Math.max(r.width, r.height) * 1.4, 170);
  const dot = document.createElement('span');
  dot.className = 'fx-ripple-dot';
  dot.setAttribute('aria-hidden', 'true');
  // Tọa độ trong hộp chưa biến đổi: chia theo tỉ lệ khi nút đang phóng (tab chọn 1,06).
  const sx = host.offsetWidth ? r.width / host.offsetWidth : 1;
  const sy = host.offsetHeight ? r.height / host.offsetHeight : 1;
  dot.style.setProperty('--rx', `${(e.clientX - r.left) / sx}px`);
  dot.style.setProperty('--ry', `${(e.clientY - r.top) / sy}px`);
  dot.style.setProperty('--rs', `${size / Math.max(sx, 0.01)}px`);
  host.appendChild(dot);
  window.setTimeout(() => dot.remove(), RIPPLE_MS);
}

/** Thử ảnh sương: chưa có thì tắt lớp ảnh để gradient dự phòng hiện; có thì tắt gradient. */
function probeMist() {
  const img = new Image();
  const root = document.documentElement.style;
  img.onload = () => root.setProperty('--fx-mist-fallback', 'none');
  img.onerror = () => root.setProperty('--fx-mist-img', 'none');
  img.src = assetUrl('/ui/frames/fx_mist.webp');
  root.setProperty('--fx-mist-img', `url("${img.src}")`);
}

/**
 * Cài một lần ở main.tsx: pointerdown chung (bắt ở pha capture, passive) gắn span.fx-ripple-dot vào nút bị chạm, tự gỡ sau
 * 0,35 giây; giữ lớp .motion-off trên html theo cài đặt; thử ảnh sương. Gọi lại không cài trùng.
 */
export function installRipple(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', onRipple, { capture: true, passive: true });
  syncOffClass();
  watchMotion(off => syncOffClass(off));
  probeMist();
  if (typeof window !== 'undefined') {
    // Script chụp ảnh và test: __motion.skip() bật .motion-off ngay (không chờ cài đặt), __motion.resume() trả lại theo cài đặt.
    (window as unknown as { __motion: unknown }).__motion = {
      skip: () => document.documentElement.classList.add(OFF_CLASS),
      resume: () => syncOffClass(),
      off: () => motionOff()
    };
  }
}

// Hạt DOM

export type ParticleKind = 'smoke' | 'ember' | 'firefly';

const PT: Record<ParticleKind, { d: [number, number]; s: [number, number]; rise: [number, number]; w: number; y: [number, number] }> = {
  smoke: { d: [2.6, 3.4], s: [14, 21], rise: [26, 38], w: 10, y: [96, 100] },
  ember: { d: [2.2, 3.2], s: [5, 8], rise: [30, 48], w: 12, y: [80, 100] },
  firefly: { d: [3.5, 5.5], s: [6, 9], rise: [8, 16], w: 14, y: [20, 80] }
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Gắn n hạt (kẹp 1 đến 4) loại kind phủ host (host cần position). Hạt khói và than bốc từ đáy host, đom đóm lượn trong host;
 * host là một điểm (rộng 0) thì mọi hạt bốc từ điểm đó. Trả hàm gỡ. Đứng yên khi .motion-off (CSS ẩn lớp).
 */
export function spawnParticles(host: HTMLElement, kind: ParticleKind, n = 3, opts: { spread?: number; zIndex?: number } = {}): () => void {
  const layer = document.createElement('span');
  layer.className = 'fx-pt-layer';
  layer.setAttribute('aria-hidden', 'true');
  if (opts.zIndex !== undefined) layer.style.setProperty('--pt-z', String(opts.zIndex));
  const p = PT[kind];
  const count = Math.max(1, Math.min(4, Math.round(n)));
  const spread = opts.spread ?? (kind === 'firefly' ? 80 : 30);
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i');
    el.className = `fx-${kind}`;
    const d = rnd(p.d[0], p.d[1]);
    el.style.cssText =
      `--px:${50 + (Math.random() - 0.5) * spread}%;--py:${rnd(p.y[0], p.y[1])}%;--pd:${d.toFixed(2)}s;` +
      // Trễ âm chia đều chu kỳ: các hạt lệch pha ngay từ đầu, không bốc cùng lúc.
      `--pl:${(-(d * i) / count - Math.random() * 0.3).toFixed(2)}s;--ps:${rnd(p.s[0], p.s[1]).toFixed(1)}px;` +
      `--pw:${((Math.random() - 0.3) * p.w * 2).toFixed(1)}px;--prise:${rnd(p.rise[0], p.rise[1]).toFixed(0)}px`;
    layer.appendChild(el);
  }
  host.appendChild(layer);
  return () => layer.remove();
}

// Trong khung nhìn

const viewCbs = new Map<Element, Set<(inView: boolean) => void>>();
let io: IntersectionObserver | null = null;

/** Theo dõi el vào, ra khung nhìn bằng một IntersectionObserver dùng chung (lề 80px). Trả hàm thôi theo dõi. */
export function watchInView(el: Element, cb: (inView: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') { cb(true); return () => undefined; }
  io ??= new IntersectionObserver(entries => {
    for (const en of entries) viewCbs.get(en.target)?.forEach(f => f(en.isIntersecting));
  }, { rootMargin: '80px' });
  let set = viewCbs.get(el);
  if (!set) { set = new Set(); viewCbs.set(el, set); io.observe(el); }
  set.add(cb);
  return () => {
    const s = viewCbs.get(el);
    if (!s) return;
    s.delete(cb);
    if (s.size === 0) { viewCbs.delete(el); io?.unobserve(el); }
  };
}

/** Dừng mọi chuyển động fx-* trong el khi el khuất (lớp .fx-paused). Dùng cho thẻ, ô trong danh sách dài. Trả hàm gỡ. */
export function pauseOffscreen(el: HTMLElement): () => void {
  const off = watchInView(el, v => el.classList.toggle('fx-paused', !v));
  return () => { off(); el.classList.remove('fx-paused'); };
}

// Đồ bay về viên tiền

/** coin: Đồng Xu Vàng (đích vang); gem: kim cương (đích kimcuong); shard: mảnh (đích túi hoặc ô do bên gọi chỉ); hoặc id vật phẩm. */
export type FlyKind = 'coin' | 'gem' | 'shard' | ItemId;

const KIND_ITEM: Record<'coin' | 'gem' | 'shard', ItemId> = { coin: 'vang', gem: 'kimcuong', shard: 'manh_ssr' };
const itemOfKind = (k: FlyKind): ItemId => (k === 'coin' || k === 'gem' || k === 'shard' ? KIND_ITEM[k] : k);

export interface FlyOpts {
  /** Số hạt (mặc định 6, kẹp 1 đến 12). */
  count?: number;
  /** Cỡ icon hạt, px (mặc định 26). */
  size?: number;
  /** Thời gian bay của hạt đầu, ms (mặc định 420). */
  ms?: number;
}

type Pt = { x: number; y: number };
/** Nguồn bay: phần tử, DOMRect, hay hình chữ nhật thường theo tọa độ khung nhìn (miệng rương tự tính). */
export type FlyFrom = Element | { left: number; top: number; width: number; height: number } | null;

/** Đường cong bậc hai từ a tới b, điểm điều khiển lệch sang bên (bend phần chiều dài, dấu theo i) và nhấc lên 15%. */
export function curveFrames(a: Pt, b: Pt, bend: number, steps = 8): Pt[] {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * bend * len, cy = my + (dx / len) * bend * len - len * 0.15;
  const out: Pt[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y });
  }
  return out;
}

let flyLayer: HTMLDivElement | null = null;
function layer(): HTMLDivElement {
  if (flyLayer && flyLayer.isConnected) return flyLayer;
  flyLayer = document.createElement('div');
  flyLayer.className = 'fx-fly-layer';
  flyLayer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(flyLayer);
  return flyLayer;
}

/** Đích đang thấy trên màn: phần tử, bộ chọn CSS, hoặc id vật phẩm ([data-fly-target="<id>"]). */
function resolveTarget(target: Element | string): HTMLElement | null {
  if (typeof target !== 'string') return target as HTMLElement;
  const sel = /^[a-z0-9_]+$/.test(target) ? `[data-fly-target="${target}"]` : target;
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.bottom > 0 && r.top < window.innerHeight) return el;
  }
  return null;
}

/** Vừa có đồ bay tới ô nào (để CurrencyBar không bay thêm lần nữa). */
const recentFly = new Map<string, number>();

/**
 * Đồ bay từ fromEl (phần tử, DOMRect hay { left, top, width, height }) theo đường cong tới đích: id vật phẩm (tìm [data-fly-target="<id>"] đang thấy, CurrencyBar
 * gắn cho từng ô tiền), bộ chọn CSS hoặc phần tử. Không truyền target thì theo kind (coin về vang, gem về kimcuong). Hạt đầu
 * chạm thì đích nhận lớp is-fly-hit 0,3 giây (icon nảy). Không thấy đích hoặc đang tắt chuyển động thì không vẽ gì.
 * Trả Promise xong khi hạt cuối tới (hoặc ngay).
 */
export function flyTo(fromEl: FlyFrom, target: Element | string | null, kind: FlyKind = 'coin', opts: FlyOpts = {}): Promise<void> {
  if (!fromEl || typeof document === 'undefined' || motionOff()) return Promise.resolve();
  const item = itemOfKind(kind);
  const to = resolveTarget(target ?? item);
  if (!to) return Promise.resolve();
  const fr = fromEl instanceof Element ? fromEl.getBoundingClientRect() : fromEl;
  const tr = to.getBoundingClientRect();
  if (fr.width === 0 && fr.height === 0) return Promise.resolve();
  const key = to.dataset.flyTarget ?? item;
  recentFly.set(key, performance.now());
  const raw = itemIcon(item);
  const src = raw ? assetUrl(raw) : '';
  const count = Math.max(1, Math.min(12, opts.count ?? 6));
  const size = opts.size ?? 26;
  const ms = opts.ms ?? 420;
  const root = layer();
  // Đích: icon trong ô tiền (mép trái) nếu có, không thì tâm ô.
  const icon = to.querySelector('.cur-icon')?.getBoundingClientRect();
  const end = icon && icon.width ? { x: icon.left + icon.width / 2, y: icon.top + icon.height / 2 } : { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
  let first = true;
  const done: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement(src ? 'img' : 'span') as HTMLImageElement;
    el.className = 'fx-fly-mote';
    if (src) { el.src = src; el.alt = ''; el.draggable = false; }
    el.style.setProperty('--fs', `${size}px`);
    root.appendChild(el);
    const start = { x: fr.left + fr.width / 2 + (Math.random() - 0.5) * fr.width * 0.5, y: fr.top + fr.height / 2 + (Math.random() - 0.5) * fr.height * 0.5 };
    const pts = curveFrames(start, end, (0.2 + Math.random() * 0.3) * (i % 2 ? 1 : -1));
    const frames: Keyframe[] = pts.map((p, k) => {
      const t = k / (pts.length - 1);
      // Bật ra rồi bay: phóng 1,15 ở 15% đường, thu 0,6 khi tới.
      const sc = t < 0.15 ? 0.6 + t * 3.6 : 1.15 - (t - 0.15) * 0.65;
      return { transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(${sc.toFixed(3)})`, opacity: k === 0 ? 0 : k === pts.length - 1 ? 0.3 : 1 };
    });
    const a = el.animate(frames, { duration: ms + Math.random() * 140, delay: i * 45, easing: 'cubic-bezier(.45,0,.75,.6)', fill: 'both' });
    const hit = first;
    first = false;
    done.push(new Promise(res => {
      const end = () => {
        el.remove();
        if (hit) { to.classList.add('is-fly-hit'); window.setTimeout(() => to.classList.remove('is-fly-hit'), 300); }
        res();
      };
      a.onfinish = end;
      a.oncancel = end;
    }));
  }
  return Promise.all(done).then(() => undefined);
}

let pending: { el: Element; items: readonly string[] | null; at: number } | null = null;
const SOURCE_MS = 1500;

/**
 * Báo trước chỗ đồ bay ra: lần tăng kế tiếp (trong 1,5 giây) của các ô tiền items (bỏ trống là ô nào cũng được) trên
 * CurrencyBar sẽ bay từ el. Dùng khi màn biết nút Nhận, Mua mà không muốn tự gọi flyTo.
 */
export function markFlySource(el: Element | null, items?: readonly ItemId[]): void {
  pending = el ? { el, items: items ?? null, at: performance.now() } : null;
}

/** CurrencyBar gọi khi ô id tăng: còn nguồn báo trước hợp lệ và chưa có ai vừa bay tới ô này thì bay. */
export function flyOnGain(id: ItemId, target: Element): void {
  const now = performance.now();
  const last = recentFly.get(id);
  if (last !== undefined && now - last < SOURCE_MS) return;
  if (!pending || now - pending.at > SOURCE_MS || !pending.el.isConnected) return;
  if (pending.items && !pending.items.includes(id)) return;
  void flyTo(pending.el, target, id, { count: id === 'vang' || id === 'kimcuong' ? 6 : 4 });
}
