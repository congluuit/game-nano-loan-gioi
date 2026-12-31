// Tranh động cho lưới thẻ tướng: mọi thẻ trong danh sách phải "sống", nhưng LivingArt
// tốn một ngữ cảnh WebGL mỗi khung và trình duyệt giới hạn số ngữ cảnh (LIVING_ART_MAX_LIVE). Nên chia hai tầng:
//   - Tầng GL: tối đa GL_SLOTS thẻ đang hiện rõ nhất (phần hiện trong khung nhìn lớn nhất, rồi từ trên xuống, trái sang
//     phải) dùng LivingArt: thở và gió lay tóc áo thật.
//   - Tầng CSS: các thẻ khác đang trong khung nhìn có lớp is-vis, tranh thở nhẹ bằng transform (hero-card.css,
//     hcard-breathe), lệch pha theo id tướng. Thẻ ngoài khung nhìn dừng hoạt cảnh.
// Chọn lại thẻ GL sau khi cuộn đứng yên SETTLE_MS (đang cuộn không tạo, hủy ngữ cảnh). Giảm chuyển động thì không thẻ nào GL,
// lớp is-vis vẫn gắn nhưng CSS tắt hoạt cảnh (prefers-reduced-motion, lớp gốc của cài đặt).
import { useEffect, useRef, useState } from 'react';
import { LIVING_ART_MAX_LIVE } from './LivingArt';
import { attnMotionOff } from '../attn';

/** Chừa một ngữ cảnh cho tranh lớn khác trên cùng màn (popup, lộ tướng). */
export const GL_SLOTS = Math.max(1, LIVING_ART_MAX_LIVE - 1);
const SETTLE_MS = 260;

interface Entry { el: HTMLElement; ratio: number; setGl: (on: boolean) => void; gl: boolean }

const entries = new Map<HTMLElement, Entry>();
let io: IntersectionObserver | null = null;
let timer = 0;

/** Số đo cho bản dev: số thẻ đang GL, số thẻ đang thở CSS. */
export const heroCardLiveStats = { gl: 0, css: 0 };
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __nxtCardLive: typeof heroCardLiveStats }).__nxtCardLive = heroCardLiveStats;

function pick() {
  timer = 0;
  const off = attnMotionOff();
  const vis = [...entries.values()].filter(e => e.ratio > 0);
  heroCardLiveStats.css = vis.length;
  const ranked = off ? [] : vis
    .filter(e => e.ratio >= 0.6)
    .map(e => ({ e, r: e.el.getBoundingClientRect() }))
    .sort((a, b) => b.e.ratio - a.e.ratio || a.r.top - b.r.top || a.r.left - b.r.left)
    .slice(0, GL_SLOTS)
    .map(x => x.e);
  const want = new Set(ranked);
  // Tắt trước rồi mới bật để số ngữ cảnh sống không vượt trần lúc đổi.
  for (const e of entries.values()) if (e.gl && !want.has(e)) { e.gl = false; e.setGl(false); }
  for (const e of want) if (!e.gl) { e.gl = true; e.setGl(true); }
  heroCardLiveStats.gl = want.size;
}

function schedule() {
  if (timer) window.clearTimeout(timer);
  timer = window.setTimeout(pick, SETTLE_MS);
}

function observer() {
  io ??= new IntersectionObserver(es => {
    for (const x of es) {
      const e = entries.get(x.target as HTMLElement);
      if (!e) continue;
      e.ratio = x.isIntersecting ? x.intersectionRatio : 0;
      x.target.classList.toggle('is-vis', x.isIntersecting);
    }
    schedule();
  }, { threshold: [0, 0.3, 0.6, 0.9, 1] });
  return io;
}

/**
 * Gắn mặt thẻ vào bộ điều phối khi on. Trả ref cho phần tử mặt thẻ và cờ gl: true thì thẻ vẽ LivingArt thay ảnh tĩnh.
 * Không có IntersectionObserver (môi trường thử) thì không làm gì.
 */
export function useCardLive(on: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const [gl, setGl] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || typeof IntersectionObserver !== 'function') return;
    const e: Entry = { el, ratio: 0, setGl, gl: false };
    entries.set(el, e);
    observer().observe(el);
    return () => {
      entries.delete(el);
      io?.unobserve(el);
      el.classList.remove('is-vis');
      if (e.gl) { e.gl = false; setGl(false); schedule(); }
    };
  }, [on]);
  return [ref, gl] as const;
}

/** Lệch pha thở theo id (ổn định qua lần vẽ lại): giây âm cho animation-delay. */
export function breathDelay(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `${-((h % 3200) / 1000).toFixed(2)}s`;
}
