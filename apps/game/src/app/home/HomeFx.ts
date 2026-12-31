// Hiệu ứng trang trí bản đồ màn Nhà: sương trôi
// chậm, chim xa thỉnh thoảng bay qua, hạt theo mùa và giờ (AmbientLayer: cánh đào, lá, tuyết, đom đóm, mưa), lọc màu theo mùa và
// giờ áp lên tranh bản đồ và canvas con rối (chuyển dần 3 giây khi đổi giờ hay đổi mùa). Sương, chim là phần tử DOM chạy
// animation CSS chỉ đổi transform và opacity (home-fx.css); hạt ở src/ambient.
// API cho ui-home-map:
//   const fx = mountHomeFx(host, opts?)   // host: phần tử bản đồ cỡ toàn tranh, position khác static, nằm trong khung cuộn
//   fx.destroy()
//   opts.mist    số dải sương (mặc định 4, 0 là tắt)
//   opts.leaves  0 là tắt hạt mùa (tên giữ từ bản lá rơi cũ); số khác là hệ số nhân số hạt theo 10 (10 là đủ)
//   opts.birds   chim bay qua (mặc định true, ban đêm không bay)
//   opts.top     lớp hiệu ứng đặt dưới hay trên ghim công trình: z-index của lớp (mặc định 1, dưới ghim công trình z 2)
//   opts.grade   phần tử nhận lọc màu (mặc định tranh .home-map-tiles hoặc .home-map-fallback, sương phong ấn .home-mist-layer và canvas con rối .hl-crew-canvas
//                trong host); false là không lọc. Bản đồ ba lớp của ux-home truyền hàm trả mặt đất và lớp công trình.
// Hạt và lọc theo seasons.ts của @nxt/data qua src/ambient/scene.ts (gameNow, settings.homeSeason). Ban đêm lớp có lớp
// hfx-night (sương mờ hơn); mảnh glow của ux-home đọc currentScene().night.
// Tắt khi settings.quality là low, settings.reduceMotion hoặc prefers-reduced-motion (đổi giữa chừng thì tự gỡ, dựng lại);
// lọc màu vẫn giữ khi tắt chuyển động (không phải chuyển động) nhưng đổi ngay không chuyển dần.
// Tab ẩn thì dừng animation và hẹn giờ chim. homeMotionOff và watchHomeMotion dùng chung với HomeCrew.
import { mountAmbient } from '../../ambient/AmbientLayer';
import { mountGrade } from '../../ambient/grade';
import { motionOff, watchMotion } from '../../ambient/motion';
import { currentScene, watchScene } from '../../ambient/scene';
import './home-fx.css';

export interface HomeFxOpts {
  mist?: number;
  leaves?: number;
  birds?: boolean;
  top?: number;
  grade?: false | (() => HTMLElement[]);
}

export interface HomeFxHandle { destroy(): void }

/** Hiệu ứng chuyển động màn Nhà có bị tắt không (chất lượng Thấp, Giảm chuyển động, hoặc hệ điều hành yêu cầu). */
export const homeMotionOff = motionOff;
/** Gọi cb(off) mỗi khi trạng thái tắt, bật đổi (store hoặc media query). Trả hàm hủy theo dõi. */
export const watchHomeMotion = watchMotion;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function mountHomeFx(host: HTMLElement, opts: HomeFxOpts = {}): HomeFxHandle {
  let inner: (() => void) | null = null;
  const start = () => { if (!inner) inner = build(host, opts); };
  const stop = () => { inner?.(); inner = null; };
  if (!homeMotionOff()) start();
  const unwatch = watchHomeMotion(off => (off ? stop() : start()));

  // Lọc màu theo mùa và giờ, sống cả khi tắt chuyển động.
  const defTargets = () => [...host.querySelectorAll<HTMLElement>('.home-map-tiles, .home-map-fallback, .home-mist-layer, .hl-crew-canvas')];
  const grade = opts.grade === false ? null : mountGrade(opts.grade ?? defTargets, currentScene().matrix);
  // Canvas con rối gắn sau (nạp rig bất đồng bộ), tranh có thể đổi từ tranh tạm sang tranh thật: gặp phần tử mới thì áp lại.
  let known = 0;
  const mo = grade ? new MutationObserver(() => {
    const n = (opts.grade || defTargets)().length;
    if (n !== known) { known = n; grade.refresh(); }
  }) : null;
  mo?.observe(host, { childList: true, subtree: true });
  const unscene = watchScene(sc => grade?.set(sc.matrix, homeMotionOff() ? 0 : 3000));

  return { destroy() { unwatch(); unscene(); stop(); mo?.disconnect(); grade?.destroy(); } };
}

function build(host: HTMLElement, opts: HomeFxOpts): () => void {
  const layer = document.createElement('div');
  layer.className = 'hfx';
  layer.style.zIndex = String(opts.top ?? 1);
  layer.setAttribute('aria-hidden', 'true');
  host.appendChild(layer);

  // Sương: dải mây mỏng và nhạt (tối đa 0,3 nhân nền 0,6) để tranh vẫn đọc được, rải dọc bản đồ, trôi ngang qua lại rất chậm, lệch pha nhau.
  const mistN = opts.mist ?? 4;
  for (let i = 0; i < mistN; i++) {
    const m = document.createElement('div');
    m.className = 'hfx-mist';
    m.style.top = `${((i + 0.5) / mistN) * 100 + rnd(-8, 8)}%`;
    m.style.setProperty('--hfx-dur', `${rnd(70, 110).toFixed(0)}s`);
    m.style.animationDelay = `${-rnd(0, 90).toFixed(0)}s`;
    m.style.setProperty('--hfx-o', rnd(0.18, 0.3).toFixed(2));
    if (i % 2) m.classList.add('hfx-mist-rev');
    layer.appendChild(m);
  }

  // Hạt theo mùa và giờ: lớp dính khung nhìn của khung cuộn nên luôn ở trong màn hình. z cao hơn lớp này một bậc để nổi trên
  // sương phong ấn (home-mist-layer z 1) nhưng đứng đầu host nên vẫn dưới ghim công trình cùng z 2.
  const leafK = opts.leaves === undefined ? 1 : opts.leaves / 10;
  const amb = leafK > 0 ? mountAmbient(host, { particles: currentScene().particles, area: 'viewport', density: leafK, zIndex: (opts.top ?? 1) + 1 }) : null;
  const setNight = (night: boolean) => layer.classList.toggle('hfx-night', night);
  setNight(currentScene().night);
  const unscene = watchScene(sc => { amb?.set(sc.particles); setNight(sc.night); });

  // Chim: một đàn 2 đến 4 con nét mực bay ngang phần trên bản đồ, cách nhau 18 đến 40 giây.
  let birdTimer = 0;
  const flock = () => {
    const f = document.createElement('div');
    f.className = 'hfx-flock';
    if (Math.random() < 0.5) f.classList.add('hfx-flock-rev');
    f.style.top = `${rnd(3, 30)}%`;
    f.style.setProperty('--hfx-dur', `${rnd(16, 24).toFixed(0)}s`);
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const b = document.createElement('span');
      b.className = 'hfx-bird';
      b.style.left = `${i * rnd(14, 22)}px`;
      b.style.top = `${(i % 2) * rnd(6, 12) + i * 3}px`;
      f.appendChild(b);
    }
    f.addEventListener('animationend', e => { if (e.target === f) f.remove(); });
    layer.appendChild(f);
  };
  const schedule = (first = false) => {
    birdTimer = window.setTimeout(() => {
      if (!document.hidden && !currentScene().night) flock();
      schedule();
    }, (first ? rnd(3, 8) : rnd(18, 40)) * 1000);
  };
  if (opts.birds ?? true) schedule(true);

  const onVis = () => layer.classList.toggle('hfx-paused', document.hidden);
  document.addEventListener('visibilitychange', onVis);
  onVis();

  return () => {
    clearTimeout(birdTimer);
    unscene();
    amb?.destroy();
    document.removeEventListener('visibilitychange', onVis);
    layer.remove();
  };
}
