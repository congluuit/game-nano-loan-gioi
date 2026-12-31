// Bộ hạt không khí dùng chung: lá vàng đỏ, cánh hoa đào, tuyết, đom đóm, than hoa,
// mưa nghiêng, sương. Hạt vẽ bằng CSS, không ảnh.
// API:
//   const amb = mountAmbient(host, opts)      // host: phần tử bất kỳ, position khác static
//   amb.set(particles)                        // đổi bộ hạt (dựng lại lớp), ví dụ khi đổi mùa hay giờ
//   amb.count()                               // số hạt đang có (để đo)
//   amb.destroy()
//   opts.particles   ParticleSpec[] (seasons.ts của @nxt/data) hoặc tên một loại ('snow'), hoặc [] để chưa có hạt
//   opts.area        'host' (mặc định): lớp phủ đúng host, hạt rải khắp host.
//                    'viewport': host là nội dung dài trong khung cuộn (bản đồ màn Nhà); lớp dính (sticky) vào khung nhìn của
//                    khung cuộn gần nhất nên hạt luôn ở trong màn hình, không phí hạt ở đoạn bản đồ đang khuất.
//   opts.density     nhân số hạt (mặc định 1), sau đó nhân hệ số chất lượng (Cao 1, Tự động 0,75)
//   opts.zIndex      z-index của lớp (mặc định 1)
//   opts.className   thêm lớp CSS cho lớp hạt
// Ví dụ chi tiết tướng: mountAmbient(el, { particles: [{ kind: 'leaves', count: 4, wind: 0.6 }] });
// nhận thưởng: mountAmbient(el, { particles: 'embers' }); nền trận: mountAmbient(el, { particles: ambientScene(gameNow()).particles }).
// Tắt (không dựng hạt) khi chất lượng Thấp, Giảm chuyển động hoặc prefers-reduced-motion, đổi giữa chừng thì tự gỡ, dựng lại;
// tab ẩn thì dừng animation.
// Vì sao DOM chứ không Pixi: mỗi hạt là hai phần tử chạy keyframes CSS chỉ đổi transform và opacity, trình duyệt chạy trên
// luồng compositor, không tốn JS mỗi khung và không cần thêm context WebGL (màn Nhà đã có canvas trận và canvas con rối, máy
// Android yếu giới hạn số context). Đo trên màn 72 Hz (mục "Bộ hạt không khí"): 30 hạt DOM ở màn Nhà giữ
// 71 khung; 100 hạt DOM 63 khung, Pixi 72; 375 hạt DOM tụt 41, Pixi 70. Màn Nhà dùng tối đa khoảng 55 hạt nên DOM là đủ; trên
// 100 hạt hoặc khi cảnh đã là một canvas Pixi thì dùng createAmbientPixi (AmbientPixi.ts) cùng preset.
import type { AmbientKind, ParticleSpec } from '@nxt/data';
import { motionOff, qualityFactor, watchMotion } from './motion';
import './ambient.css';

export type { AmbientKind, ParticleSpec };

export interface AmbientOpts {
  particles: ParticleSpec[] | AmbientKind;
  area?: 'host' | 'viewport';
  density?: number;
  zIndex?: number;
  className?: string;
}

export interface AmbientHandle {
  set(particles: ParticleSpec[] | AmbientKind): void;
  count(): number;
  destroy(): void;
}

/** Số hạt mặc định khi chỉ đưa tên loại. */
export const KIND_COUNT: Record<AmbientKind, number> = { leaves: 12, petals: 14, snow: 36, fireflies: 10, embers: 10, rain: 50, mist: 3 };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const norm = (p: ParticleSpec[] | AmbientKind): ParticleSpec[] => (typeof p === 'string' ? [{ kind: p, count: KIND_COUNT[p] }] : p);

/** Khung cuộn gần nhất (overflow-y auto hoặc scroll), không có thì cửa sổ. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}

export function mountAmbient(host: HTMLElement, opts: AmbientOpts): AmbientHandle {
  let specs = norm(opts.particles);
  const layer = document.createElement('div');
  layer.className = `amb ${opts.area === 'viewport' ? 'amb-view' : 'amb-host'} ${opts.className ?? ''}`.trim();
  layer.style.zIndex = String(opts.zIndex ?? 1);
  layer.setAttribute('aria-hidden', 'true');
  // Lớp dính phải đứng đầu luồng của host để dính từ mép trên; lớp phủ host thì đặt đâu cũng được.
  if (opts.area === 'viewport') host.prepend(layer); else host.appendChild(layer);

  const view = opts.area === 'viewport' ? scrollParent(host) : null;
  let W = 1, H = 1;
  const measure = () => {
    W = (view ? view.clientWidth : host.clientWidth) || 1;
    H = (view ? view.clientHeight : host.clientHeight) || window.innerHeight || 1;
    if (opts.area === 'viewport') {
      layer.style.height = `${H}px`;
      layer.style.marginBottom = `${-H}px`;
    }
  };

  let n = 0;
  const build = () => {
    layer.textContent = '';
    n = 0;
    if (motionOff()) return;
    measure();
    const k = (opts.density ?? 1) * qualityFactor();
    for (const s of specs) {
      const c = Math.round(s.count * k);
      for (let i = 0; i < c; i++) layer.appendChild(make(s, i, c));
      n += c;
    }
  };

  /** Một hạt: khung ngoài chạy quỹ đạo (rơi, bay, lượn), phần trong lắc, xoay hay chớp. */
  const make = (s: ParticleSpec, i: number, total: number): HTMLElement => {
    const wind = s.wind ?? 0;
    const el = document.createElement('div');
    el.className = `amb-p amb-${s.kind}`;
    const inner = document.createElement('i');
    el.appendChild(inner);
    const st = el.style;
    const set = (k: string, v: string) => st.setProperty(k, v);
    // Rải đều theo chiều ngang (chia ô rồi lệch trong ô) cho khỏi dồn cục.
    const x = ((i + rnd(0.1, 0.9)) / Math.max(1, total)) * 100;
    switch (s.kind) {
      case 'leaves':
      case 'petals': {
        const dur = s.kind === 'leaves' ? rnd(9, 15) : rnd(8, 13);
        st.left = `${x}%`;
        st.top = `${rnd(-6, 60)}%`;
        set('--amb-dur', `${dur.toFixed(1)}s`);
        set('--amb-dx', `${(wind * H * 0.35 + rnd(-40, 40)).toFixed(0)}px`);
        set('--amb-dy', `${(H * rnd(0.4, 0.65)).toFixed(0)}px`);
        st.animationDelay = `${-rnd(0, dur).toFixed(1)}s`;
        inner.style.animationDelay = `${-rnd(0, 3).toFixed(1)}s`;
        inner.style.animationDuration = `${rnd(2.2, 3.4).toFixed(1)}s`;
        if (i % 3 === 1) el.classList.add('amb-alt');
        if (i % 4 === 3) el.classList.add('amb-small');
        break;
      }
      case 'snow': {
        const dur = rnd(10, 18);
        st.left = `${x - wind * 25}%`;
        st.top = '-3%';
        set('--amb-dur', `${dur.toFixed(1)}s`);
        set('--amb-dx', `${(wind * H * 0.5 + rnd(-20, 20)).toFixed(0)}px`);
        set('--amb-dy', `${(H * 1.06).toFixed(0)}px`);
        set('--amb-s', rnd(0.55, 1.25).toFixed(2));
        st.animationDelay = `${-rnd(0, dur).toFixed(1)}s`;
        inner.style.animationDelay = `${-rnd(0, 4).toFixed(1)}s`;
        inner.style.animationDuration = `${rnd(2.8, 4.6).toFixed(1)}s`;
        break;
      }
      case 'rain': {
        const dur = rnd(0.65, 0.95);
        const dy = H * 1.1, dx = wind * dy * 0.3;
        st.left = `${x - wind * 15}%`;
        st.top = '-6%';
        set('--amb-dur', `${dur.toFixed(2)}s`);
        set('--amb-dx', `${dx.toFixed(0)}px`);
        set('--amb-dy', `${dy.toFixed(0)}px`);
        set('--amb-rot', `${(-Math.atan2(dx, dy) * 180 / Math.PI).toFixed(1)}deg`);
        st.animationDelay = `${-rnd(0, dur).toFixed(2)}s`;
        break;
      }
      case 'fireflies': {
        const dur = rnd(9, 15);
        st.left = `${x}%`;
        st.top = `${rnd(35, 92)}%`;
        set('--amb-dur', `${dur.toFixed(1)}s`);
        for (const k of ['x1', 'y1', 'x2', 'y2', 'x3', 'y3']) set(`--amb-${k}`, `${rnd(-38, 38).toFixed(0)}px`);
        st.animationDelay = `${-rnd(0, dur).toFixed(1)}s`;
        inner.style.animationDelay = `${-rnd(0, 3).toFixed(1)}s`;
        inner.style.animationDuration = `${rnd(1.8, 3.4).toFixed(1)}s`;
        break;
      }
      case 'embers': {
        const dur = rnd(6, 10);
        st.left = `${x}%`;
        st.top = `${rnd(55, 100)}%`;
        set('--amb-dur', `${dur.toFixed(1)}s`);
        set('--amb-dx', `${(wind * 60 + rnd(-30, 30)).toFixed(0)}px`);
        set('--amb-dy', `${(-H * rnd(0.3, 0.55)).toFixed(0)}px`);
        set('--amb-s', rnd(0.6, 1.2).toFixed(2));
        st.animationDelay = `${-rnd(0, dur).toFixed(1)}s`;
        inner.style.animationDelay = `${-rnd(0, 1).toFixed(1)}s`;
        break;
      }
      case 'mist': {
        const dur = rnd(60, 100);
        st.top = `${((i + 0.5) / Math.max(1, total)) * 100 + rnd(-8, 8)}%`;
        set('--amb-dur', `${dur.toFixed(0)}s`);
        set('--amb-o', rnd(0.16, 0.28).toFixed(2));
        st.animationDelay = `${-rnd(0, dur).toFixed(0)}s`;
        if (i % 2) el.classList.add('amb-rev');
        break;
      }
    }
    return el;
  };

  // Đổi cỡ khung thì dựng lại (quãng rơi tính theo px). Gom các lần đổi liên tiếp.
  let resizeT = 0;
  let lastWH = '';
  const ro = new ResizeObserver(() => {
    const key = `${(view ?? host).clientWidth}x${(view ?? host).clientHeight}`;
    if (key === lastWH) return;
    const first = !lastWH;
    lastWH = key;
    if (first) return;
    clearTimeout(resizeT);
    resizeT = window.setTimeout(build, 200);
  });
  ro.observe(view ?? host);

  const onVis = () => layer.classList.toggle('amb-paused', document.hidden);
  document.addEventListener('visibilitychange', onVis);
  onVis();
  const unwatch = watchMotion(() => build());
  build();

  return {
    set(p) { specs = norm(p); build(); },
    count: () => n,
    destroy() {
      clearTimeout(resizeT);
      ro.disconnect();
      unwatch();
      document.removeEventListener('visibilitychange', onVis);
      layer.remove();
    }
  };
}
