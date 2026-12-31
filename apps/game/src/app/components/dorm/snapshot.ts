// Chép một khoảng sân ra canvas 2D để làm ảnh chia sẻ: các lớp nền, đồ, trạm lấy theo đúng chỗ đang hiện, rồi tới khung WebGL của tướng.
// Biển tên, bóng thoại và nút không vào ảnh.
import { loadCardImage } from '../shareCard';
import type { DormSceneHandle } from './scene';

const LAYERS = '.dm-back, .dd-partition img, .dd-layer .dd-art, .dm-station-art, .dm-canvas';
const urlOf = (el: Element): string => (el instanceof HTMLImageElement ? el.src : /url\("(.+?)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1] ?? '');

export async function snapshotYard(root: HTMLElement, world: HTMLElement, lane: HTMLElement, scene: DormSceneHandle, w: number, h: number): Promise<HTMLCanvasElement> {
  const out = document.createElement('canvas');
  out.width = Math.round(w);
  out.height = Math.round(h);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Máy này không vẽ được ảnh');
  const all = [...root.querySelectorAll<HTMLElement>(LAYERS)];
  const urls = [...new Set(all.map(urlOf).filter(Boolean))];
  const images = new Map(await Promise.all(urls.map(async u => [u, await loadCardImage(u)] as const)));

  scene.shot(people => {
    const yard = world.getBoundingClientRect(), box = lane.getBoundingClientRect();
    const span = Math.min(yard.width, (yard.height * w) / h), k = w / span;
    const x0 = Math.max(yard.left, Math.min(yard.right - span, box.left + box.width / 2 - span / 2));
    ctx.fillStyle = getComputedStyle(root).backgroundColor;
    ctx.fillRect(0, 0, w, h);
    for (const el of all) {
      const r = el.getBoundingClientRect(), x = (r.left - x0) * k, y = (r.top - yard.top) * k, rw = r.width * k, rh = r.height * k;
      if (el === people) { ctx.drawImage(people, x, y, rw, rh); continue; }
      const im = images.get(urlOf(el));
      if (!im) continue;
      if (el.classList.contains('dm-back')) {
        // Dải lặp ngang: lấp cả bề ngang ảnh, kể cả chỗ lớp trôi chậm chưa phủ tới.
        const tile = (rh * im.naturalWidth) / im.naturalHeight;
        for (let tx = (x % tile) - tile; tx < w; tx += tile) ctx.drawImage(im, tx, y, tile + 1, rh);
        continue;
      }
      let sx = 0, sy = 0, sw = im.naturalWidth, sh = im.naturalHeight;
      if (!(el instanceof HTMLImageElement)) {
        const [cw = 100, ch = 100] = el.style.backgroundSize.split(' ').map(parseFloat), [px = 0, py = 0] = el.style.backgroundPosition.split(' ').map(parseFloat);
        sw = (sw * 100) / cw;
        sh = (sh * 100) / ch;
        sx = (px / 100) * (im.naturalWidth - sw);
        sy = (py / 100) * (im.naturalHeight - sh);
      }
      const fit = el.closest('.dd-partition') ? null : Math.min(rw / sw, rh / sh);
      const dw = fit ? sw * fit : rw, dh = fit ? sh * fit : rh;
      ctx.drawImage(im, sx, sy, sw, sh, x + (rw - dw) / 2, y + (rh - dh) / 2, dw, dh);
    }
  });
  return out;
}
