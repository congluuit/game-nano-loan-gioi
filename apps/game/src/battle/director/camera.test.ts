// Camera đạo diễn: phần tính toán thuần (kẹp biên, cụm đông, đích camera, đuổi theo đích) và hành vi bật tắt,
// cảnh phóng, hợp kích, kết liễu của DirectorCamera, chạy không cần Pixi.
import { describe, expect, it } from 'vitest';
import {
  approach, bgBounds, cameraTarget, clampFocus, clusterOf, coverScale, DirectorCamera, focusOf, pivotOf, poseOf, shotWins, viewRect
} from './Camera';
import type { Bounds, Focus, Pt } from './Camera';
import { clipFrame } from './types';
import type { CamPose, DirectorFrame, DirectorUnit, Rect } from './types';

const W = 390, H = 844;
/** Camera BattleView ở trận thường (layout): phủ chiều cao, chừa sân 600 px. */
function layoutPose(w: number, h: number): CamPose {
  const s = Math.min(Math.max(w / 720, h / 1280), w / 600);
  return { scale: s, ox: (w - 720 * s) / 2, oy: (h - 1280 * s) / 2 };
}

function unit(uid: string, x: number, y: number, o: Partial<DirectorUnit> = {}): DirectorUnit {
  return { uid, heroId: 'h', side: 0, x, y, h: 136, alive: true, hp: 1, hero: true, big: false, ...o };
}

/** Lineup đầu trận thường: ta ở dưới, địch ở trên (FIELD.rows). */
const LINEUP: DirectorUnit[] = [
  unit('a0', 190, 790), unit('a1', 360, 790), unit('a2', 530, 920), unit('a3', 260, 1050), unit('a4', 460, 1050),
  unit('e0', 190, 560, { side: 1 }), unit('e1', 360, 560, { side: 1 }), unit('e2', 530, 430, { side: 1 }),
  unit('e3', 260, 300, { side: 1 }), unit('e4', 460, 300, { side: 1 })
];

/** Phần world nhìn thấy trong khung nhìn ở tiêu điểm f nằm trong nền (sai số nhỏ). */
function inside(f: Focus, view: Rect, pivot: Pt, b: Bounds) {
  const left = f.x - (pivot.x - view.x) / f.s, right = f.x + (view.x + view.w - pivot.x) / f.s;
  const top = f.y - (pivot.y - view.y) / f.s, bottom = f.y + (view.y + view.h - pivot.y) / f.s;
  const e = 1e-6;
  return left >= b.x0 - e && right <= b.x1 + e && top >= b.y0 - e && bottom <= b.y1 + e;
}

function frameOf(o: Partial<DirectorFrame> = {}): DirectorFrame {
  return {
    realDt: 1 / 60, time: 0, screen: { w: W, h: H }, base: layoutPose(W, H), units: LINEUP, mode: 'normal', live: true, ...o
  };
}

describe('kẹp biên', () => {
  const view = clipFrame(W, H);
  const pivot = pivotOf(view, 'normal', true);
  const b = bgBounds('normal');

  it('khung Rạp 9:16 ở 390x844', () => {
    expect(view.w).toBeCloseTo(390);
    expect(view.h).toBeCloseTo(693.33, 1);
    expect(viewRect({ w: W, h: H }, null)).toEqual({ x: 0, y: 0, w: W, h: H });
  });

  it('kéo tiêu điểm sát mép về trong nền', () => {
    const s = 0.9;
    for (const [x, y] of [[0, 0], [720, 1280], [-500, 640], [360, 5000]] as const) {
      const f = clampFocus({ x, y, s }, view, pivot, b);
      expect(inside(f, view, pivot, b)).toBe(true);
    }
  });

  it('tiêu điểm đã trong nền thì giữ nguyên', () => {
    const f = { x: 360, y: 640, s: 0.8 };
    expect(clampFocus(f, view, pivot, b)).toEqual(f);
  });

  it('nền hẹp hơn khung thì căn giữa, liên tục với lúc vừa khít', () => {
    const cover = coverScale(view, b);
    const small = clampFocus({ x: 100, y: 100, s: cover * 0.9 }, view, pivot, b);
    expect(small.x).toBeCloseTo(360);
    expect(small.y).toBeCloseTo(640);
    const exact = clampFocus({ x: 100, y: 100, s: cover }, view, pivot, b);
    expect(exact.x).toBeCloseTo(360);
  });

  it('pivot lệch (giữa vùng không bị HUD che) vẫn kẹp đúng', () => {
    const full = viewRect({ w: W, h: H }, null);
    const p = pivotOf(full, 'defense', false);
    expect(p.y).toBeCloseTo(H * 0.475);
    const bd = bgBounds('defense');
    const f = clampFocus({ x: 360, y: -300, s: 0.6 }, full, p, bd);
    expect(inside(f, full, p, bd)).toBe(true);
  });
});

describe('pose và tiêu điểm', () => {
  it('đổi qua lại không sai', () => {
    const p: CamPose = { scale: 0.73, ox: -41, oy: 12 };
    const pivot = { x: 195, y: 400 };
    const back = poseOf(focusOf(p, pivot), pivot);
    expect(back.scale).toBeCloseTo(p.scale);
    expect(back.ox).toBeCloseTo(p.ox);
    expect(back.oy).toBeCloseTo(p.oy);
  });
});

describe('cụm đông', () => {
  it('không ai sống thì null', () => {
    expect(clusterOf([unit('x', 100, 100, { alive: false })])).toBeNull();
  });

  it('tâm nghiêng về đám đông, không về người đứng lẻ', () => {
    const crowd = [unit('a', 300, 600), unit('b', 340, 620), unit('c', 320, 580, { side: 1 }), unit('d', 360, 600, { side: 1 })];
    const lone = unit('z', 650, 1100);
    const c = clusterOf([...crowd, lone])!;
    const plainX = (300 + 340 + 320 + 360 + 650) / 5;
    expect(c.x).toBeLessThan(plainX);
    expect(Math.abs(c.x - 330)).toBeLessThan(Math.abs(plainX - 330));
  });

  it('bỏ qua đơn vị đã gục', () => {
    const c = clusterOf([unit('a', 200, 600), unit('b', 600, 600, { alive: false })])!;
    expect(c.x).toBeCloseTo(200);
  });
});

describe('đích camera', () => {
  const view = clipFrame(W, H);
  const pivot = pivotOf(view, 'normal', true);
  const base = layoutPose(W, H);
  const basePivot = pivotOf(viewRect({ w: W, h: H }, null), 'normal', false);
  const b = bgBounds('normal');

  it('đầu trận (hai phe dàn hết sân): lùi gần vừa khít nền, không lộ mép', () => {
    const t = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units: LINEUP, shot: null });
    expect(t.s).toBeLessThan(coverScale(view, b) * 1.15);
    expect(inside(t, view, pivot, b)).toBe(true);
  });

  it('đánh nhau dồn một chỗ: phóng vào, tâm về chỗ đó', () => {
    const crowd = [unit('a', 260, 700), unit('b', 320, 720), unit('c', 280, 640, { side: 1 }), unit('d', 330, 660, { side: 1 })];
    const wide = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units: LINEUP, shot: null });
    const t = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units: crowd, shot: null });
    expect(t.s).toBeGreaterThan(wide.s * 1.2);
    expect(Math.abs(t.y - 620)).toBeLessThan(60);
    expect(inside(t, view, pivot, b)).toBe(true);
  });

  it('cảnh phóng (cut-in) nhân tỉ lệ và kéo về người tung; cảnh lùi nhỏ hơn mặc định', () => {
    const units = [unit('a', 300, 700), unit('b', 420, 700), unit('c', 360, 500, { side: 1 })];
    const def = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units, shot: null });
    const punch = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units,
      shot: { kind: 'punch', x: 300, y: 630, pull: 0.8, zoom: 1.35, rate: 7, until: 1 } });
    const wide = cameraTarget({ mode: 'normal', view, pivot, base, basePivot, units,
      shot: { kind: 'wide', x: 360, y: 640, pull: 0.4, zoom: 0.8, rate: 4, until: 1 } });
    expect(punch.s).toBeGreaterThan(def.s);
    expect(Math.abs(punch.x - 300)).toBeLessThan(Math.abs(def.x - 300));
    expect(wide.s).toBeLessThan(def.s);
    expect(wide.s).toBeGreaterThanOrEqual(Math.min(coverScale(view, b), base.scale) - 1e-9);
  });

  it('ngoài Rạp ở Giữ Cổng không ai trên sân: đúng bằng camera BattleView', () => {
    const full = viewRect({ w: W, h: H }, null);
    const p = pivotOf(full, 'defense', false);
    const gate: CamPose = { scale: 0.6, ox: -21, oy: -150 };
    const t = cameraTarget({ mode: 'defense', view: full, pivot: p, base: gate, basePivot: p, units: [], shot: null });
    const pose = poseOf(t, p);
    expect(pose.scale).toBeCloseTo(gate.scale);
    expect(pose.ox).toBeCloseTo(gate.ox);
    expect(pose.oy).toBeCloseTo(gate.oy);
  });

  it('Săn Boss: chỉ nhích quanh mốc, không quá NUDGE', () => {
    const full = viewRect({ w: W, h: H }, null);
    const p = pivotOf(full, 'boss', false);
    const bossBase: CamPose = { scale: 0.55, ox: -3, oy: 60 };
    const a = focusOf(bossBase, p);
    const far = [unit('boss', 700, -200, { big: true, h: 272, side: 1 })];
    const t = cameraTarget({ mode: 'boss', view: full, pivot: p, base: bossBase, basePivot: p, units: far, shot: null });
    expect(Math.abs(t.x - a.x)).toBeLessThanOrEqual(60 + 1e-6);
    expect(Math.abs(t.y - a.y)).toBeLessThanOrEqual(60 + 1e-6);
    expect(inside(t, full, p, bgBounds('boss'))).toBe(true);
  });
});

describe('đuổi theo đích', () => {
  it('không phụ thuộc tốc độ khung', () => {
    const a = { x: 0, y: 0, s: 0.5 }, t = { x: 100, y: -50, s: 1 };
    let f30 = a, f120 = a;
    for (let i = 0; i < 30; i++) f30 = approach(f30, t, 1 / 30, 2);
    for (let i = 0; i < 120; i++) f120 = approach(f120, t, 1 / 120, 2);
    expect(f30.x).toBeCloseTo(f120.x, 6);
    expect(f30.s).toBeCloseTo(f120.s, 6);
    expect(f30.x).toBeCloseTo(100 * (1 - Math.exp(-2)), 6);
  });

  it('dt 0 đứng yên', () => {
    const a = { x: 3, y: 4, s: 0.7 };
    expect(approach(a, { x: 9, y: 9, s: 1 }, 0, 5)).toEqual(a);
  });
});

describe('ưu tiên cảnh', () => {
  const punch = { kind: 'punch' as const, x: 0, y: 0, pull: 1, zoom: 1, rate: 1, until: 5 };
  it('cảnh thấp không đè cảnh cao còn giờ, đè được khi hết giờ', () => {
    expect(shotWins('tc', punch, 1)).toBe(false);
    expect(shotWins('tc', punch, 5)).toBe(true);
    expect(shotWins('wide', punch, 1)).toBe(true);
    expect(shotWins('punch', null, 0)).toBe(true);
  });
});

describe('DirectorCamera', () => {
  it('tắt thì trả null (BattleView giữ camera)', () => {
    const cam = new DirectorCamera();
    expect(cam.update(frameOf(), clipFrame(W, H))).toBeNull();
  });

  it('bật giữa trận bắt đầu đúng từ camera BattleView rồi trôi dần', () => {
    const cam = new DirectorCamera();
    cam.enabled = true;
    const base = layoutPose(W, H);
    const first = cam.update(frameOf({ realDt: 0 }), clipFrame(W, H))!;
    expect(first.scale).toBeCloseTo(base.scale);
    expect(first.ox).toBeCloseTo(base.ox);
    expect(first.oy).toBeCloseTo(base.oy);
    const next = cam.update(frameOf(), clipFrame(W, H))!;
    expect(Math.abs(next.scale - first.scale)).toBeLessThan(0.02);
  });

  it('tắt giữa trận trôi về camera BattleView rồi mới nhả', () => {
    const cam = new DirectorCamera();
    cam.enabled = true;
    const frame = clipFrame(W, H);
    for (let i = 0; i < 120; i++) cam.update(frameOf(), frame);
    cam.enabled = false;
    expect(cam.enabled).toBe(true);
    const base = layoutPose(W, H);
    const p = cam.update(frameOf(), null)!;
    expect(p).not.toBeNull();
    let n = 0;
    while (cam.update(frameOf(), null) && n < 600) n++;
    expect(n).toBeLessThan(120);
    expect(cam.enabled).toBe(false);
    expect(p.scale).not.toBe(base.scale);
  });

  it('cut-in lớn phóng vào người tung rồi trả về', () => {
    const cam = new DirectorCamera();
    cam.enabled = true;
    const frame = clipFrame(W, H);
    for (let i = 0; i < 240; i++) cam.update(frameOf(), frame);
    const before = cam.update(frameOf(), frame)!;
    cam.cue({ t: 'ult', uid: 'a0', heroId: 'h', side: 0, name: 'x', sub: '', full: true, x: 190, y: 790 });
    let peak = before.scale;
    for (let i = 0; i < 60; i++) peak = Math.max(peak, cam.update(frameOf(), frame)!.scale);
    expect(peak).toBeGreaterThan(before.scale * 1.2);
    let after = before;
    for (let i = 0; i < 300; i++) after = cam.update(frameOf(), frame)!;
    expect(after.scale).toBeCloseTo(before.scale, 2);
  });

  it('hai tuyệt kỹ trong 1,5 giây: lùi ra thay vì phóng', () => {
    const cam = new DirectorCamera();
    cam.enabled = true;
    const frame = clipFrame(W, H);
    const crowd = [unit('a', 260, 700), unit('b', 320, 720), unit('c', 280, 640, { side: 1 }), unit('d', 330, 660, { side: 1 })];
    for (let i = 0; i < 300; i++) cam.update(frameOf({ units: crowd }), frame);
    const before = cam.update(frameOf({ units: crowd }), frame)!;
    cam.cue({ t: 'ult', uid: 'a', heroId: 'h', side: 0, name: 'x', sub: '', full: true, x: 260, y: 700 });
    for (let i = 0; i < 30; i++) cam.update(frameOf({ units: crowd }), frame);
    cam.cue({ t: 'ult', uid: 'c', heroId: 'h', side: 1, name: 'y', sub: '', full: false, x: 280, y: 640 });
    let low = Infinity;
    for (let i = 0; i < 60; i++) low = Math.min(low, cam.update(frameOf({ units: crowd }), frame)!.scale);
    expect(low).toBeLessThan(before.scale);
  });

  it('đòn kết liễu gọi slowMo một lần và phóng vào chỗ gục', () => {
    const cam = new DirectorCamera();
    const calls: [number, number][] = [];
    cam.attach({ app: null as never, layer: null as never, slowMo: (f, ms) => { calls.push([f, ms]); } });
    cam.enabled = true;
    const frame = clipFrame(W, H);
    for (let i = 0; i < 240; i++) cam.update(frameOf(), frame);
    const before = cam.update(frameOf(), frame)!;
    cam.cue({ t: 'down', uid: 'e1', side: 1, hero: true, last: false, x: 360, y: 560 });
    expect(calls.length).toBe(0);
    cam.cue({ t: 'down', uid: 'e2', side: 1, hero: true, last: true, x: 530, y: 430 });
    cam.cue({ t: 'down', uid: 'e3', side: 1, hero: true, last: true, x: 260, y: 300 });
    expect(calls.length).toBe(1);
    let peak = before.scale;
    for (let i = 0; i < 60; i++) peak = Math.max(peak, cam.update(frameOf(), frame)!.scale);
    expect(peak).toBeGreaterThan(before.scale * 1.15);
  });

  it('tắt thì cue không làm gì (trận y hệt)', () => {
    const cam = new DirectorCamera();
    const calls: number[] = [];
    cam.attach({ app: null as never, layer: null as never, slowMo: f => { calls.push(f); } });
    cam.cue({ t: 'down', uid: 'e2', side: 1, hero: true, last: true, x: 530, y: 430 });
    expect(calls.length).toBe(0);
    expect(cam.update(frameOf(), null)).toBeNull();
  });

  it('khung luôn trong nền suốt một trận giả lập', () => {
    const cam = new DirectorCamera();
    cam.enabled = true;
    const frame = clipFrame(W, H);
    const pivot = pivotOf(frame, 'normal', true);
    let t = 0;
    for (let i = 0; i < 900; i++) {
      t += 1 / 60;
      const units = LINEUP.map((u, k) => ({ ...u, x: u.x + Math.sin(t + k) * 120, y: u.y + (u.side ? 1 : -1) * Math.min(200, t * 40) }));
      if (i === 200) cam.cue({ t: 'ult', uid: 'a0', heroId: 'h', side: 0, name: 'x', sub: '', full: true, x: 40, y: 1200 });
      if (i === 600) cam.cue({ t: 'down', uid: 'e4', side: 1, hero: true, last: true, x: 700, y: 250 });
      const p = cam.update(frameOf({ units }), frame)!;
      expect(inside(focusOf(p, pivot), frame, pivot, bgBounds('normal'))).toBe(true);
    }
  });
});
