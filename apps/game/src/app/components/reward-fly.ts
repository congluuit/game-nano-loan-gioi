// Vật phẩm bay về chỗ của nó khi nhận thưởng. Có đích đang thấy thì gọi
// flyTo của motion-kit (components/motion, đường cong, đích nảy is-fly-hit, ghi recentFly để CurrencyBar không bay lặp): tiền tệ
// về viên tiền ([data-fly-target="<id>"] của CurrencyBar, dự phòng [data-testid="currency-<id>"]), món khác về nút Tướng ở thanh
// đáy (to-heroes). Không thấy đích thì hạt rơi xuống mép dưới giữa màn rồi mờ (vẽ ở đây, Web Animations chỉ transform, opacity).
import { flyTo, motionOff } from './motion';

export interface FlySource {
  /** Mã vật phẩm (vang, kimcuong, manh_ssr...), 'equip' cho trang bị. */
  item: string;
  /** Khung chỗ xuất phát (icon trong ô thưởng, miệng rương). */
  rect: { left: number; top: number; width: number; height: number };
  /** Ảnh icon cho hạt rơi khi không có đích; có đích thì flyTo tự lấy icon theo item. */
  img?: string;
  /** Số hạt, mặc định 1 (ô thưởng); rương vàng dùng nhiều hạt. */
  count?: number;
}

export interface FlyOpts {
  /** Trễ giữa hai nguồn (ms). */
  stagger?: number;
  /** Thời gian bay hạt đầu (ms). */
  ms?: number;
  /** Cỡ hạt (px), mặc định theo ô. */
  size?: number;
}

/** Tiền tệ có viên ở đỉnh màn. */
export const CURRENCY_ITEMS = new Set(['vang', 'kimcuong', 'kinhnghiem', 'the_chieumo', 'phu_chieumo', 'da_dotpha']);

const visible = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
};

/** Chuỗi bộ chọn đích theo thứ tự ưu tiên; tách riêng để test. */
export function targetSelectors(item: string): string[] {
  const list = [`[data-fly-target="${item}"]`, `[data-testid="currency-${item}"]`];
  if (!CURRENCY_ITEMS.has(item)) list.push('[data-fly-target="heroes"]', '[data-testid="to-heroes"]');
  return list;
}

/** Phần tử đích đang thấy trên màn, không có thì null (rơi xuống mép dưới). */
export function findTarget(item: string): HTMLElement | null {
  for (const sel of targetSelectors(item)) {
    for (const el of document.querySelectorAll(sel)) if (visible(el)) return el;
  }
  return null;
}

/** Điểm trên đường cong bậc hai từ a qua c tới b ở t. */
export function quad(a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, t: number) {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

let layer: HTMLDivElement | null = null;
function getLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'rw-fly-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}

/** Không có đích: nhấc lên một chút rồi rơi cong xuống mép dưới giữa màn, mờ dần. */
function dropToEdge(src: FlySource, delay: number, size: number): Promise<void> {
  const root = getLayer();
  const el = document.createElement(src.img ? 'img' : 'span');
  el.className = 'rw-fly-mote';
  if (src.img) { (el as HTMLImageElement).src = src.img; (el as HTMLImageElement).alt = ''; }
  el.style.width = el.style.height = `${size}px`;
  root.appendChild(el);
  const a = { x: src.rect.left + src.rect.width / 2, y: src.rect.top + src.rect.height / 2 };
  const b = { x: window.innerWidth / 2 + (a.x - window.innerWidth / 2) * 0.3, y: window.innerHeight + size };
  const c = { x: (a.x + b.x) / 2, y: a.y - 60 };
  const half = size / 2;
  const frames: Keyframe[] = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    const p = quad(a, c, b, t);
    frames.push({ transform: `translate(${p.x - half}px, ${p.y - half}px) scale(${1 - t * 0.4})`, opacity: k === 0 ? 0.4 : 1 - t * 0.9 });
  }
  const anim = el.animate(frames, { duration: 620, delay, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'both' });
  return new Promise(ok => {
    const done = () => { el.remove(); ok(); };
    anim.onfinish = done;
    anim.oncancel = done;
  });
}

/** Bay các nguồn về đích; trả Promise xong khi hạt cuối tới (hoặc ngay nếu tắt chuyển động). */
export function flyRewards(sources: FlySource[], opts: FlyOpts = {}): Promise<void> {
  if (typeof document === 'undefined' || motionOff() || sources.length === 0) return Promise.resolve();
  const stagger = opts.stagger ?? 45;
  const jobs = sources.slice(0, 16).map((src, si) => new Promise<void>(ok => {
    const size = opts.size ?? Math.min(40, Math.max(24, src.rect.width * 0.6));
    window.setTimeout(() => {
      const target = findTarget(src.item);
      const rect = new DOMRect(src.rect.left, src.rect.top, src.rect.width, src.rect.height);
      const run = target
        ? flyTo(rect, target, src.item === 'equip' ? 'shard' : src.item, { count: src.count ?? 1, size, ms: opts.ms ?? 480 })
        : dropToEdge(src, 0, size);
      void run.then(ok, ok);
    }, si * stagger);
  }));
  return Promise.all(jobs).then(() => undefined);
}

/** Gom nguồn bay từ các ô thưởng đang hiện trong một khung (RewardPopup): mỗi ô một hạt, xuất phát từ icon của ô. */
export function sourcesFromCells(host: HTMLElement | null): FlySource[] {
  if (!host) return [];
  return Array.from(host.querySelectorAll<HTMLElement>('[data-fly-item]')).flatMap(cell => {
    const r = cell.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return [];
    const icon = cell.querySelector<HTMLElement>('.item-icon, .equip-card') ?? cell;
    const ir = icon.getBoundingClientRect();
    const img = cell.querySelector<HTMLImageElement>('img')?.src;
    return [{ item: cell.dataset.flyItem ?? '', rect: { left: ir.left, top: ir.top, width: ir.width, height: ir.height }, img }];
  });
}
