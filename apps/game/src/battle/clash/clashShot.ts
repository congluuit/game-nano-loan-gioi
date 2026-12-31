// Đạn nhẹ cho đòn thường đánh xa trên cảnh trận rút gọn (ClashStage): trước đây tướng đánh xa vung tay rồi mục tiêu tự trúng,
// nhìn như đánh vào không khí. Ở đây có chớp nhỏ ở mũi vũ khí, đầu đạn bay tới ngực mục tiêu, nổ nhỏ lúc chạm. Vồng, cách
// xoay, lượn lấy theo KINDS của trận nên cùng một tướng bắn ra cùng một thứ ở cả hai nơi; cỡ nhân theo tỉ lệ con rối.
// Đầu đạn vật thể (lông vũ, bùa, hoa, nốt nhạc, đá, mũi tên, đồng xu, phi tiêu, chén, bánh bao, đầu lâu) là mảnh trắng xám
// của atlas VFX v2 tô dải màu theo màu chiêu, vẽ bằng ShotLayer dùng chung với trận (vfx/material/ShotV2.ts), ở đây bản đầy
// đủ (SHOT_STYLE_FULL). Đạn mảng sáng (cầu, cầu lửa, sóng, kiếm khí, sét) và lúc atlas v2 chưa nạp thì vẽ hình atlas cũ.
import { Container, Sprite } from 'pixi.js';
import gsap from 'gsap';
import { vfx } from '../vfx/atlas';
import type { VfxFrame } from '../vfx/atlas';
import { KINDS } from '../vfx/Projectiles';
import type { ProjectileKind } from '../vfx/types';
import { shotRamp } from '../vfx/material/ShotV2';
import type { ShotDraw, ShotLayer, ShotPose } from '../vfx/material/ShotV2';

export { ShotLayer, shotFrame } from '../vfx/material/ShotV2';

/** Chiều cao tướng trong trận (HERO_HEIGHT x UNIT_K), mốc để quy cỡ đạn của trận sang cỡ con rối trên cảnh. */
export const BATTLE_UNIT_H = 136 * 0.8;
/** Số bóng mờ đuổi sau đầu đạn atlas cũ (thay dải đuôi Ribbon của trận). */
const GHOSTS = 3;
/** Khoảng cách giữa hai bóng, tính bằng số khung. */
const GAP = 3;

export interface ShotOpts {
  kind: ProjectileKind;
  color: number;
  /** Tỉ lệ cỡ so với trận (chiều cao con rối trên cảnh / BATTLE_UNIT_H). */
  k: number;
  from: { x: number; y: number };
  /** Đích đọc mỗi khung (ngực mục tiêu, mục tiêu có thể đang giật). */
  to: () => { x: number; y: number };
  dur: number;
  /** Mảnh v2 (shotFrame). */
  frame?: string | null;
}

function add(layer: Container, frame: VfxFrame, tint: number, additive = true): Sprite {
  const s = new Sprite(vfx(frame));
  s.anchor.set(0.5);
  s.tint = tint;
  if (additive) s.blendMode = 'add';
  layer.addChild(s);
  return s;
}

/** Sprite tự lớn rồi tan (chớp, quầng, vòng). */
function pop(layer: Container, frame: VfxFrame, x: number, y: number, tint: number, s0: number, s1: number, dur: number, a0 = 0.8, rot = 0) {
  const s = add(layer, frame, tint);
  s.position.set(x, y);
  s.rotation = rot;
  s.scale.set(s0);
  s.alpha = a0;
  gsap.to(s.scale, { x: s1, y: s1, duration: dur, ease: 'power2.out' });
  gsap.to(s, { alpha: 0, duration: dur, ease: 'power1.in', onComplete: () => s.destroy() });
}

/** Chớp nhỏ ở mũi vũ khí lúc bắn. */
export function muzzle(layer: Container, x: number, y: number, ang: number, color: number, k: number) {
  pop(layer, 'glow', x, y, color, 0.35 * k, 1 * k, 0.14, 0.75);
  const f = add(layer, 'flare', 0xffffff);
  f.position.set(x, y);
  f.rotation = ang;
  f.scale.set(0.1 * k, 0.45 * k);
  f.alpha = 0.7;
  gsap.to(f.scale, { x: 0.32 * k, y: 0.18 * k, duration: 0.1 });
  gsap.to(f, { alpha: 0, duration: 0.1, onComplete: () => f.destroy() });
}

/**
 * Bắn một viên từ from tới to() trong dur giây. layer là lớp sprite (chớp, đạn atlas cũ), shots là lớp v2 của cảnh. Trả lời
 * hứa giải lúc chạm (hoặc lúc lớp bị hủy).
 */
export function shoot(layer: Container, shots: ShotLayer, o: ShotOpts): Promise<void> {
  const st = KINDS[o.kind] ?? KINDS.orb;
  const frame: VfxFrame = o.kind === 'bolt' ? 'orb' : st.frame;
  const t0 = o.to();
  const ang0 = Math.atan2(t0.y - o.from.y, t0.x - o.from.x);
  muzzle(layer, o.from.x, o.from.y, ang0, o.color, o.k);

  // Mảnh v2: cạnh dài bằng hình atlas cùng loại, nhân thêm vì mép mảnh v2 tan mờ.
  const fr = vfx(frame).frame;
  const draw: ShotDraw | null = shots.start(o.frame, shotRamp(o.kind, o.color), Math.max(fr.width, fr.height) * st.size * o.k * 1.5);

  // Đạn atlas cũ (mảng sáng hoặc chưa có v2): sprite như trận. Đạn v2 chỉ giữ quầng sáng ở lớp này.
  const shot = new Container();
  layer.addChild(shot);
  const size = (o.kind === 'bolt' ? 0.5 : st.size) * o.k;
  const ghosts = draw ? [] : Array.from({ length: GHOSTS }, (_, i) => {
    const g = add(shot, frame, o.color, st.add);
    g.alpha = 0.42 - i * 0.12;
    return g;
  });
  const halo = st.halo > 0 || st.add || draw ? add(shot, 'glow', o.color) : null;
  if (halo) halo.alpha = draw ? 0.3 : 0.5;
  const head = draw ? null : add(shot, frame, st.tint ? o.color : 0xffffff, st.add);

  let rot = st.orient === 'spin' ? Math.random() * Math.PI * 2 : 0;
  const spinDir = Math.random() < 0.5 ? -1 : 1;
  const dist = Math.hypot(t0.x - o.from.x, t0.y - o.from.y);
  const arc = st.arc * o.k * Math.min(1.4, dist / (300 * o.k));
  const wob = st.wobble * o.k;
  const phase = Math.random() * Math.PI * 2;
  const hist: ShotPose[] = [];
  const p = { u: 0 };
  let lastT = 0;

  return new Promise(resolve => {
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      shots.remove(draw);
      if (!shot.destroyed) shot.destroy({ children: true });
      resolve();
    };
    gsap.to(p, {
      u: 1,
      duration: o.dur,
      ease: 'none',
      onUpdate: () => {
        if (shot.destroyed) { gsap.killTweensOf(p); done(); return; }
        const u = p.u, t = u * o.dur, dt = t - lastT;
        lastT = t;
        const e = o.to();
        const dx = e.x - o.from.x, dy = e.y - o.from.y, len = Math.hypot(dx, dy) || 1;
        const bell = Math.sin(u * Math.PI);
        const w = wob ? wob * Math.sin(t * st.hz * Math.PI * 2 + phase) * bell : 0;
        const x = o.from.x + dx * u - (dy / len) * w;
        const y = o.from.y + dy * u + (dx / len) * w - bell * arc;
        const prev = hist[hist.length - 1];
        const ang = prev ? Math.atan2(y - prev.y, x - prev.x) : ang0;
        const grow = Math.min(1, t / 0.05);
        let sx = o.kind === 'wave' ? 0.6 + 0.8 * u : 1;
        switch (st.orient) {
          case 'travel': rot = ang + st.rot; break;
          case 'spin': rot += spinDir * st.spin * Math.PI * 2 * dt; break;
          case 'flip': rot = Math.sin(t * 9) * 0.12; if (Math.cos(ang) < 0) sx = -sx; break;
          case 'upright': rot = Math.sin(t * 10 + phase) * 0.3; break;
          case 'coin': sx *= Math.cos(t * st.spin * Math.PI * 2); rot = 0; break;
        }
        // Mảnh v2 vẽ nằm ngang chĩa phải nên bay theo đúng hướng bay, không cộng góc lệch rot của hình atlas.
        const pose: ShotPose = { x, y, r: draw && st.orient === 'travel' ? ang : rot, sx };
        if (halo) { halo.position.set(x, y); halo.scale.set(Math.max(0.5, st.halo) * o.k * grow); }
        if (draw) { shots.pose(draw, t, pose); return; }
        hist.push(pose);
        if (hist.length > GHOSTS * GAP + 1) hist.shift();
        head!.position.set(x, y);
        head!.rotation = rot;
        head!.scale.set(size * grow * sx, size * grow);
        ghosts.forEach((g, i) => {
          const h = hist[hist.length - 1 - (i + 1) * GAP];
          g.visible = !!h;
          if (!h) return;
          g.position.set(h.x, h.y);
          g.rotation = h.r;
          g.scale.set(size * h.sx * (0.85 - i * 0.12), size * (0.85 - i * 0.12));
        });
      },
      onComplete: done
    });
  });
}

/** Nổ nhỏ lúc đạn chạm: quầng, vòng mỏng, vài tia bắn ra theo hướng bay. */
export function burst(layer: Container, x: number, y: number, ang: number, color: number, k: number) {
  pop(layer, 'glow', x, y, color, 0.5 * k, 1.6 * k, 0.22, 0.7);
  pop(layer, 'ringSoft', x, y, color, 0.15 * k, 0.75 * k, 0.24, 0.65);
  pop(layer, 'glow', x, y, 0xffffff, 0.25 * k, 0.6 * k, 0.12, 0.6);
  for (let i = 0; i < 5; i++) {
    const a = ang + (Math.random() - 0.5) * 2.2;
    const s = add(layer, 'spark', i % 2 ? 0xffffff : color);
    s.position.set(x, y);
    s.rotation = a;
    s.scale.set(0.35 * k, 0.3 * k);
    const d = (40 + Math.random() * 45) * k;
    gsap.to(s, { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, duration: 0.16 + Math.random() * 0.08, ease: 'power2.out', onComplete: () => s.destroy() });
    gsap.to(s.scale, { x: 0.1 * k, duration: 0.2 });
  }
}
