// Đầu đạn đòn thường đánh xa bằng texture trắng của atlas VFX v2 (sheet nền đen ở art/vfx/v2/shots/, mảnh sh_*), tô dải
// màu theo màu chiêu như tuyệt kỹ v2. Dùng chung cho trận (vfx/Projectiles.ts, bản gọn để không che tuyệt kỹ) và cảnh Tháp
// rút gọn (clash/clashShot.ts). Mỗi lớp là hai Mesh VfxBatch: mực mờ (blend thường) dưới, sáng (add) trên; mọi viên một
// lượt vẽ. Nơi dùng ghi tư thế đầu đạn vào ShotDraw mỗi khung rồi gọi render().
import { Container } from 'pixi.js';
import type { ProjectileKind } from '../types';
import { loadVfxV2 } from './tex';
import type { V2Rect, V2Tex } from './tex';
import { VfxBatch, mat } from './VfxBatch';
import type { V2Batch } from './VfxBatch';
import { rampFor, rampV } from './ramps';

/** Mảnh v2 theo loại đạn. Loại không có (cầu, cầu lửa, sóng, kiếm khí, sét) vẽ hình atlas cũ. */
const KIND_V2: Partial<Record<ProjectileKind, string>> = {
  feather: 'sh_feather', talisman: 'sh_talisman', petal: 'sh_flower', note: 'sh_note', rock: 'sh_rock', arrow: 'sh_arrow',
  coin: 'sh_coin', dart: 'sh_dart', bottle: 'sh_cup', skull: 'tm_skull'
};
/** Chiêu có ảnh riêng trong dữ liệu (projectile.tex) thì lấy mảnh v2 cùng món. */
const TEX_V2: Record<string, string> = {
  '/vfx/ton_nhi_nuong_bun.webp': 'sh_bun', '/vfx/tieu_nhi_rot_ruou_cup.webp': 'sh_cup', '/vfx/bach_cot_tinh_skull.webp': 'tm_skull'
};
/** Dải màu cố định theo chất liệu (đá nâu vàng theo màu chiêu sẽ thành lửa); loại khác theo màu chiêu (rampFor). */
const KIND_RAMP: Partial<Record<ProjectileKind, string>> = { rock: 'earth', coin: 'gold' };

/** Tên mảnh v2 của một viên (null là vẽ hình atlas cũ). */
export function shotFrame(kind: ProjectileKind, tex?: string): string | null {
  return (tex && TEX_V2[tex]) || KIND_V2[kind] || null;
}

/** Toạ độ v dải màu của một viên. */
export function shotRamp(kind: ProjectileKind, color: number): number {
  return rampV(KIND_RAMP[kind] ?? rampFor(color));
}

/** Tư thế đầu đạn: góc (mảnh v2 vẽ nằm ngang chĩa phải), sx là hệ số ngang (lật, lật đồng xu). */
export interface ShotPose { x: number; y: number; r: number; sx: number }

export interface ShotDraw {
  rect: V2Rect;
  ramp: number;
  /** Cỡ đầu đạn (px). */
  w: number; h: number;
  /** Thời gian đã bay (giây), cho hiện dần và cuộn nhiễu. */
  t: number;
  head: ShotPose | null;
  /** Tư thế các khung trước (mới nhất cuối), cho bóng mờ. */
  hist: ShotPose[];
}

export interface ShotStyle {
  /** Số bóng mờ đuổi sau và khoảng cách giữa hai bóng (số khung). */
  ghosts: number; gap: number;
  /** Độ đậm lớp mực dưới, độ sáng và độ mờ đầu đạn, độ mờ bóng đầu tiên. */
  ink: number; inten: number; alpha: number; ghostAlpha: number;
}

export const SHOT_STYLE_FULL: ShotStyle = { ghosts: 3, gap: 3, ink: 0.38, inten: 1.35, alpha: 1, ghostAlpha: 0.5 };
/** Trận: gọn, mờ hơn, ít bóng, để không che tuyệt kỹ và VFX chiêu. */
export const SHOT_STYLE_LITE: ShotStyle = { ghosts: 2, gap: 3, ink: 0.26, inten: 1.2, alpha: 0.88, ghostAlpha: 0.32 };

export class ShotLayer {
  readonly view = new Container();
  private ink: VfxBatch | null = null;
  private glow: V2Batch | null = null;
  private ownGlow: VfxBatch | null = null;
  /** Atlas đã nạp (để xin lưới chung). */
  tex: V2Tex | null = null;
  /** Lớp sáng đang ghi vào lưới chung của sân: bớt một draw call. */
  shared = false;
  private frames: Record<string, V2Rect | undefined> = {};
  private live = new Set<ShotDraw>();
  private dead = false;

  constructor(readonly style: ShotStyle = SHOT_STYLE_FULL) {
    void loadVfxV2().then(t => {
      if (!t || this.dead) return;
      this.frames = t.frames;
      this.tex = t;
      this.ink = new VfxBatch(t, 'normal', 256);
      this.ownGlow = new VfxBatch(t, 'add', 512);
      this.glow = this.ownGlow;
      this.view.addChild(this.ink.mesh, this.ownGlow.mesh);
    });
  }

  get ready() { return !!this.glow; }

  /**
   * Lớp sáng (add) ghi vào lưới chung của sân thay cho lưới riêng: add không phụ thuộc thứ tự nên chuyển chỗ không đổi
   * hình. Lớp mực (blend thường) giữ lưới riêng để vẫn nằm trên con rối.
   */
  shareGlow(view: V2Batch) {
    if (this.ownGlow) { this.ownGlow.mesh.destroy(); this.ownGlow = null; }
    this.glow = view;
    this.shared = true;
  }

  rect(name: string | null | undefined): V2Rect | null {
    return this.glow && name ? this.frames[name] ?? null : null;
  }

  /** Bắt đầu vẽ một viên: cạnh dài long px. Trả null khi atlas v2 chưa nạp hoặc thiếu mảnh. */
  start(frame: string | null | undefined, ramp: number, long: number): ShotDraw | null {
    const rect = this.rect(frame);
    if (!rect) return null;
    const s = long / Math.max(rect.w, rect.h);
    const d: ShotDraw = { rect, ramp, w: rect.w * s, h: rect.h * s, t: 0, head: null, hist: [] };
    this.live.add(d);
    return d;
  }

  /** Ghi tư thế khung này. */
  pose(d: ShotDraw, t: number, p: ShotPose) {
    d.t = t;
    d.head = p;
    d.hist.push(p);
    if (d.hist.length > this.style.ghosts * this.style.gap + 1) d.hist.shift();
  }

  remove(d: ShotDraw | null) { if (d) this.live.delete(d); }
  clear() { this.live.clear(); }

  render() {
    const ink = this.ink, glow = this.glow;
    if (!ink || !glow) return;
    const st = this.style;
    ink.begin(); glow.begin();
    const inkV = rampV('ink');
    for (const d of this.live) {
      if (!d.head) continue;
      const fade = Math.min(1, d.t / 0.06);
      const nx = d.t * 0.8, ny = -d.t * 0.5;
      // Bóng mờ cũ trước, đầu đạn sau cùng.
      for (let i = st.ghosts - 1; i >= 0; i--) {
        const p = d.hist[d.hist.length - 1 - (i + 1) * st.gap];
        if (!p) continue;
        const k = 0.9 - i * 0.12;
        glow.quad(d.rect, p.x, p.y, d.w * p.sx * k, d.h * k, p.r, mat(d.ramp, { inten: 0.95, alpha: (st.ghostAlpha - i * 0.14) * fade, soft: 0.3, nx, ny, streak: 0.4 }));
      }
      const p = d.head;
      ink.quad(d.rect, p.x, p.y + 2, d.w * p.sx * 1.08, d.h * 1.08, p.r, mat(inkV, { alpha: st.ink * fade, soft: 0.35 }));
      glow.quad(d.rect, p.x, p.y, d.w * p.sx, d.h, p.r, mat(d.ramp, { inten: st.inten, alpha: st.alpha * fade, soft: 0.22, ero: 1 - fade, nx, ny, streak: 0.3 }));
    }
    ink.end(); glow.end();
  }

  destroy() {
    this.dead = true;
    this.live.clear();
    this.view.destroy({ children: true });
  }
}
