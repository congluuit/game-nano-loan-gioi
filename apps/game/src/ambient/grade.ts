// Lọc màu theo mùa và giờ. Ma trận 5x4 từ @nxt/data seasons.ts (sceneMatrix, gradeMatrix) áp được cho:
//   - DOM: mountGrade(() => [phần tử...]) đặt `filter: url(#...)` trỏ tới một SVG feColorMatrix (sRGB, khớp hàm CSS);
//     grade.set(matrix, ms) chuyển dần (mặc định 3 giây) bằng cách tween giá trị ma trận, không đổi chuỗi filter mỗi khung.
//     Ma trận đơn vị thì gỡ filter để không tốn gì.
//   - Pixi: setPixiGrade(colorMatrixFilter, matrix) hoặc tweenMatrix(from, to, ms, m => setPixiGrade(f, m)).
import { IDENTITY_MATRIX, lerpMatrix } from '@nxt/data';
import type { ColorMatrix } from '@nxt/data';
import type { ColorMatrixFilter } from 'pixi.js';

export interface GradeHandle {
  /** Đổi lọc, chuyển dần trong ms (0 là ngay). */
  set(m: readonly number[], ms?: number): void;
  current(): ColorMatrix;
  /** Áp lại cho các phần tử (khi danh sách phần tử đổi). */
  refresh(): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let seq = 0;

const isIdentity = (m: readonly number[]) => m.every((v, i) => Math.abs(v - IDENTITY_MATRIX[i]!) < 1e-4);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Tween ma trận bằng rAF; trả hàm hủy. */
export function tweenMatrix(from: readonly number[], to: readonly number[], ms: number, step: (m: ColorMatrix) => void, done?: () => void): () => void {
  if (ms <= 0) { step([...to]); done?.(); return () => {}; }
  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    step(lerpMatrix(from, to, ease(k)));
    if (k < 1) raf = requestAnimationFrame(tick); else done?.();
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

export function setPixiGrade(f: ColorMatrixFilter, m: readonly number[]): void {
  f.matrix = [...m] as unknown as ColorMatrixFilter['matrix'];
}

export function mountGrade(targets: () => HTMLElement[], initial: readonly number[] = IDENTITY_MATRIX): GradeHandle {
  const id = `amb-grade-${++seq}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.id = id;
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const fe = document.createElementNS(SVG_NS, 'feColorMatrix');
  fe.setAttribute('type', 'matrix');
  filter.appendChild(fe);
  svg.appendChild(filter);
  document.body.appendChild(svg);

  let cur: ColorMatrix = [...initial];
  let on = false;
  let applied: HTMLElement[] = [];
  const write = (m: ColorMatrix) => {
    cur = m;
    fe.setAttribute('values', m.map(v => v.toFixed(4)).join(' '));
    const want = !isIdentity(m);
    if (want !== on) { on = want; apply(); }
  };
  const apply = () => {
    for (const el of applied) el.style.filter = '';
    applied = on ? targets() : [];
    for (const el of applied) el.style.filter = `url(#${id})`;
  };
  write(cur);

  let cancel: () => void = () => {};
  return {
    set(m, ms = 3000) {
      cancel();
      cancel = tweenMatrix(cur, m, ms, write);
    },
    current: () => [...cur],
    refresh: apply,
    destroy() {
      cancel();
      for (const el of applied) el.style.filter = '';
      applied = [];
      svg.remove();
    }
  };
}
