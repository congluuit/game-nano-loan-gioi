// Hạt mực vàng bay từ chỗ bấm tới con số lực chiến (d, 17.5): lực chiến tăng mà biết chỗ bấm
// (PowerChange.sourceRect) thì 6 tới 10 hạt bay theo đường cong tới [data-power-target] gần nhất đang thấy trên màn, không có
// thì tới chỗ dải lực chiến hiện. Hạt đầu chạm số lúc FLIGHT_HIT_MS, số và dải đợi tới lúc đó (flightWait). Mặc tất cả
// (equip_best) thì hạt bay lần lượt từ từng ô trang bị. Giảm thì không có hạt. Tắt chuyển động thì không vẽ gì.
// Vẽ bằng DOM trên một lớp phủ không nhận chạm, hoạt ảnh bằng Web Animations (chỉ transform và opacity).
import { useEffect, useRef } from 'react';
import { onPowerChange } from '../store';
import type { PowerChange, PowerRect } from '../store';
import { FLIGHT_HIT_MS, noteFlight, powerSfx, usePowerStill } from './PowerNumber';
import { powerMuted } from './PowerToast';

/** Chỗ dải lực chiến hiện (giữa màn, cao 40%) khi màn không có số lực chiến nào. */
export function toastAnchor(): { x: number; y: number } {
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
}

const center = (r: PowerRect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Số lực chiến gần chỗ bấm nhất mà đang nằm trong màn (bỏ số trong dải lực chiến, dải tự hiện sau). */
function nearestTarget(from: { x: number; y: number }): { x: number; y: number } {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const el of document.querySelectorAll<HTMLElement>('[data-power-target]')) {
    if (el.closest('.pw-toast')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) continue;
    const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const d = Math.hypot(c.x - from.x, c.y - from.y);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best ?? toastAnchor();
}

/** Ô trang bị của màn Tướng (EquipSlotRow, testid hd-equip-<ô>) để Mặc tất cả bay lần lượt từ từng ô. */
function equipSources(): PowerRect[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="hd-equip-"]'))
    .filter(el => !/^hd-equip-(best|clear|row|sets)$/.test(el.dataset.testid ?? ''))
    .map(el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })
    .filter(r => r.w > 0);
}

export function PowerFlight() {
  const still = usePowerStill();
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (still) return;
    const live = new Set<Animation>();
    let lastLaunch = -1e9;
    const off = onPowerChange((e: PowerChange) => {
      const root = layer.current;
      if (!root || e.to <= e.from || !e.sourceRect || powerMuted()) return;
      const sources = e.cause === 'equip_best' ? equipSources() : [];
      const list = sources.length ? sources : [e.sourceRect];
      const to = nearestTarget(center(e.sourceRect));
      // Lệnh nối nhau (giữ lên cấp, bấm liên tiếp): số đang chạy sẵn, không bắt đợi hạt chạm nữa và bớt hạt.
      const now = performance.now();
      const streak = now - lastLaunch < 600;
      lastLaunch = now;
      if (!streak) noteFlight();
      let first = !streak;
      list.forEach((src, si) => {
        const from = center(src);
        const count = list.length > 1 ? 4 : streak ? 3 : 6 + Math.floor(Math.random() * 5);
        for (let i = 0; i < count; i++) {
          const dot = document.createElement('span');
          dot.className = 'pw-mote';
          const s = 5 + Math.random() * 5;
          dot.style.width = dot.style.height = `${s}px`;
          root.appendChild(dot);
          // Đường cong bậc hai: điểm điều khiển lệch sang một bên của đoạn nối, mỗi hạt một chút khác.
          const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
          const dx = to.x - from.x, dy = to.y - from.y;
          const len = Math.hypot(dx, dy) || 1;
          const bend = (0.25 + Math.random() * 0.35) * len * (i % 2 ? 1 : -1);
          const cx = mx - (dy / len) * bend, cy = my + (dx / len) * bend - len * 0.15;
          const sx = from.x + (Math.random() - 0.5) * src.w * 0.5, sy = from.y + (Math.random() - 0.5) * src.h * 0.5;
          const frames: Keyframe[] = [];
          for (let k = 0; k <= 8; k++) {
            const t = k / 8, u = 1 - t;
            const x = u * u * sx + 2 * u * t * cx + t * t * to.x;
            const y = u * u * sy + 2 * u * t * cy + t * t * to.y;
            frames.push({ transform: `translate(${x - s / 2}px, ${y - s / 2}px) scale(${1 - t * 0.45})`, opacity: k === 0 ? 0 : k === 8 ? 0.2 : 1 });
          }
          const delay = si * 90 + i * 22;
          const a = dot.animate(frames, { duration: FLIGHT_HIT_MS + Math.random() * 160, delay, easing: 'cubic-bezier(.45,0,.75,.6)', fill: 'both' });
          live.add(a);
          const hit = first;
          first = false;
          a.onfinish = () => { live.delete(a); dot.remove(); if (hit) powerSfx.hit(); };
        }
      });
    });
    return () => { off(); for (const a of live) a.cancel(); live.clear(); layer.current?.replaceChildren(); };
  }, [still]);

  return <div ref={layer} className="pw-flight" aria-hidden="true" />;
}
