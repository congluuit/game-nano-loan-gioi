// Bộ hạt không khí bản Pixi: cùng preset ParticleSpec với AmbientLayer (DOM), dùng khi cảnh đã là một canvas
// Pixi (cảnh màn Nhà ba lớp của ux-home, nền trận) hoặc khi cần trên 200 hạt.
// API:
//   const amb = createAmbientPixi(renderer, opts)   // renderer: app.renderer (tạo texture hạt một lần)
//   scene.addChild(amb.view)                         // Container, đặt trên mặt đất và công trình
//   amb.resize(w, h)                                 // khung hạt theo px của khung nhìn (không phải cả bản đồ dài)
//   amb.update(dtGiây)                               // gọi trong ticker của cảnh
//   amb.set(particles)                               // đổi bộ hạt
//   amb.count(), amb.destroy()
//   opts.particles, opts.density như AmbientLayer; số hạt cũng nhân hệ số chất lượng, Thấp hay giảm chuyển động thì rỗng.
// Gọi update theo ticker của chủ cảnh nên tab ẩn (ticker dừng) thì hạt dừng theo.
// Phần vẽ và nhịp hạt chuyển sang lõi không đọc store (pixiCore.ts) để trận dùng chung mà không kéo store vào trang
// thử. File này chỉ còn lớp bọc lấy hệ số từ settings; hành vi của cảnh Nhà không đổi. Preset hạt riêng của trận (theo chương)
// ở battle/stage/theme.ts, loại hạt mới (jade, motes, paper) ở pixiCore.ts.
import type { Container, Renderer } from 'pixi.js';
import type { AmbientKind, ParticleSpec } from '@nxt/data';
import { KIND_COUNT } from './AmbientLayer';
import { motionOff, qualityFactor } from './motion';
import { createAmbientCore } from './pixiCore';

export type { PixiKind, PixiSpec } from './pixiCore';

export interface AmbientPixiOpts {
  particles: ParticleSpec[] | AmbientKind;
  density?: number;
}

export interface AmbientPixi {
  view: Container;
  resize(w: number, h: number): void;
  update(dt: number): void;
  set(p: ParticleSpec[] | AmbientKind): void;
  count(): number;
  destroy(): void;
}

const norm = (p: ParticleSpec[] | AmbientKind): ParticleSpec[] => (typeof p === 'string' ? [{ kind: p, count: KIND_COUNT[p] }] : p);

export function createAmbientPixi(renderer: Renderer, opts: AmbientPixiOpts): AmbientPixi {
  const core = createAmbientCore(renderer, {
    particles: norm(opts.particles), density: opts.density,
    factor: () => (motionOff() ? 0 : qualityFactor())
  });
  return {
    view: core.view,
    resize: core.resize,
    update: core.update,
    set: p => core.set(norm(p)),
    count: core.count,
    destroy: core.destroy
  };
}
