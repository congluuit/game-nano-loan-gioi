// Hiệu ứng trạng thái bám thân tướng (vẽ mỗi khung, sống đúng bằng hạn trạng thái), bổ sung cho icon trên đầu (StatusIcons):
//   khiên        bong bóng sương lam bao quanh thân, đậm theo lượng khiên còn, gợn sáng khi đỡ đòn, vỡ thành mảnh khi hết;
//   miễn thương  bong bóng cùng hình, dải ngọc sáng hơn (che khiên nếu có cả hai);
//   choáng       ba ngôi sao quay quanh đầu;      mê hoặc  tim hồng bay lên từ đầu;
//   thiêu        lưỡi lửa liếm quanh thân dưới;    độc      bọt độc nổi lên;
//   chậm         lớp băng bám dưới chân;           ghi tên  vòng ngắm son xoay quanh thân;
//   khiêu khích  vòng son nhịp dưới chân;          miễn khống chế  ấn ngọc xoay dưới chân;
//   cường hóa    mũi tên kim nhũ bay lên sau lưng; tăng, giảm chỉ số  mũi tên ngọc bay lên hoặc son rơi xuống, thưa.
// Ẩn thân, hút máu, phản đòn, giảm thương, câm lặng chỉ có icon (ẩn thân đã làm con rối mờ).
// Texture trắng tô dải màu như mọi VFX v2 (art/vfx/v2/status, mảnh st_*), ghi tức thời vào lưới chung của FxStage nên không
// thêm draw call. Mỗi tướng tối đa MAX_PER_UNIT hiệu ứng theo thứ tự quan trọng để sân đông không rối.
import type { UnitView } from '../UnitView';
import type { IconKind } from '../StatusIcons';
import { STAT_ICON_KEYS } from '../StatusIcons';
import { mat } from './material/VfxBatch';
import type { Mat, V2Batch } from './material/VfxBatch';
import { registerRamp, rampV } from './material/ramps';
import type { V2Rect, V2Tex } from './material/tex';
import type { V2Fx } from './material/V2Fx';

const TAU = Math.PI * 2;
const MAX_PER_UNIT = 3;

// Dải riêng: khiên sương xám lam (STATUS_COLOR.shield), không ngả xanh băng của frost.
registerRamp('st_shield', [[0, 0x000000], [0.22, 0x0c1a20], [0.48, 0x3b6676], [0.72, 0x93bcc8], [0.9, 0xd8ebf0], [1, 0xf6fbfc]]);

type Aura = 'immune' | 'shield' | 'stun' | 'charm' | 'burn' | 'poison' | 'slow' | 'mark' | 'taunt' | 'ccImmune' | 'empower' | 'statUp' | 'statDown';

/** Thứ tự ưu tiên khi một tướng có nhiều trạng thái. */
const PRIORITY: Aura[] = ['immune', 'shield', 'stun', 'charm', 'burn', 'poison', 'slow', 'mark', 'taunt', 'ccImmune', 'empower', 'statUp', 'statDown'];

const UP_KINDS = STAT_ICON_KEYS.map(k => `up_${k}` as IconKind);
const DN_KINDS = STAT_ICON_KEYS.map(k => `dn_${k}` as IconKind);

interface UnitState {
  /** Thời điểm (thời gian trận) bong bóng xuất hiện, để bung ra; -1 là chưa có. */
  bubbleAt: number;
  /** Gợn sáng khi đỡ đòn, giảm dần về 0. */
  ripple: number;
  /** Lệch pha riêng để các tướng không nhịp cùng lúc. */
  phase: number;
  hadBubble: boolean;
}

/** Bộ khung: mảnh st_* nếu atlas đã có, không thì mảnh gốc gần nhất. */
interface Frames {
  bubble: V2Rect; star: V2Rect; heart: V2Rect; reticle: V2Rect; bubbles: V2Rect; frost: V2Rect; shards: V2Rect;
  chevron: V2Rect; lick: V2Rect; ring: V2Rect; sigil: V2Rect;
}

export class StatusAuras {
  private st = new Map<UnitView, UnitState>();
  private t = 0;
  private f: Frames | null;
  private ramp = {
    shield: rampV('st_shield'), immune: rampV('jade'), gold: rampV('gold'), sakura: rampV('sakura'), fire: rampV('fire'),
    poison: rampV('poison'), frost: rampV('frost'), blood: rampV('blood'), jade: rampV('jade'), ember: rampV('ember'), dark: rampV('dark')
  };
  private m: Mat = mat(0);
  private on: Aura[] = [];

  /** glow: lưới add trên con rối; ground: lưới add dưới con rối. fx: để bắn mảnh vỡ khi khiên vỡ (một lần). */
  constructor(tex: V2Tex, private glow: V2Batch, private ground: V2Batch, private fx: V2Fx | null) {
    const fr = tex.frames;
    const pick = (a: string, b: string) => fr[a] ?? fr[b]!;
    this.f = fr.ring && fr.dot ? {
      bubble: pick('st_bubble', 'ring'), star: pick('st_star', 'dot'), heart: pick('st_heart', 'dot'), reticle: pick('st_reticle', 'sigil'),
      bubbles: pick('st_bubbles', 'dot'), frost: pick('st_frost', 'puff'), shards: pick('st_shards', 'dot'), chevron: pick('st_chevron', 'lick'),
      lick: fr.lick, ring: fr.ring, sigil: fr.sigil
    } : null;
  }

  /** Khiên của u vừa đỡ một đòn: gợn sáng trên bong bóng. */
  ripple(u: UnitView) {
    const s = this.st.get(u);
    if (s) s.ripple = 1;
  }

  clear() { this.st.clear(); }

  /** Mỗi khung sau FxStage.update (cùng số khung của lưới chung). dt là thời gian trận; dt 0 (tạm dừng) thì giữ hình cũ. */
  update(dt: number, slots: ReadonlyArray<{ view: UnitView }>) {
    if (dt <= 0 || !this.f) return;
    this.t += dt;
    const now = this.t;
    for (const sl of slots) {
      const u = sl.view;
      let s = this.st.get(u);
      if (!u.alive || u.gone || u.isGate || !u.root.visible) {
        if (s) { s.bubbleAt = -1; s.hadBubble = false; }
        continue;
      }
      if (!s) { s = { bubbleAt: -1, ripple: 0, phase: Math.random() * TAU, hadBubble: false }; this.st.set(u, s); }
      s.ripple = Math.max(0, s.ripple - dt * 3.5);
      this.collect(u);
      const bubble = this.on.includes('immune') || this.on.includes('shield');
      if (bubble && s.bubbleAt < 0) s.bubbleAt = now;
      if (!bubble && s.hadBubble) this.shatter(u);
      if (!bubble) s.bubbleAt = -1;
      s.hadBubble = bubble;
      let n = 0;
      for (const a of PRIORITY) {
        if (n >= MAX_PER_UNIT) break;
        if (!this.on.includes(a)) continue;
        // Miễn thương và khiên chung một bong bóng.
        if (a === 'shield' && this.on.includes('immune')) continue;
        this.draw(a, u, s, now);
        n++;
      }
    }
  }

  /** Các hiệu ứng đang bật của u (ghi vào this.on, không cấp phát). */
  private collect(u: UnitView) {
    const on = this.on;
    on.length = 0;
    const st = u.status;
    // Hạn trong StatusIcons theo thời gian sim; icon nào còn trong view là còn hạn (update đã bỏ cái hết hạn).
    const has = (k: IconKind) => st.active(k);
    if (has('immune')) on.push('immune');
    if (u.shield > 0 || has('shield')) on.push('shield');
    if (has('stun')) on.push('stun');
    if (has('charm')) on.push('charm');
    if (has('burn')) on.push('burn');
    if (has('poison')) on.push('poison');
    if (has('slow')) on.push('slow');
    if (has('mark')) on.push('mark');
    if (has('taunt')) on.push('taunt');
    if (has('ccImmune')) on.push('ccImmune');
    if (has('empower')) on.push('empower');
    if (UP_KINDS.some(has)) on.push('statUp');
    if (DN_KINDS.some(has)) on.push('statDown');
  }

  private draw(a: Aura, u: UnitView, s: UnitState, now: number) {
    const f = this.f!, m = this.m;
    const x = u.root.x + u.body.x, feet = u.root.y + u.body.y, h = u.height;
    const cy = feet - h * 0.5;
    const ph = s.phase;
    // Mặc định cho mỗi phần tử: nhiễu cuộn theo thời gian cho thớ sáng chạy, không tan.
    const base = (ramp: number, inten: number, alpha: number, soft = 0.3) => {
      m.ramp = ramp; m.ero = 0; m.soft = soft; m.inten = inten; m.alpha = alpha;
      m.nx = now * 0.07 + ph; m.ny = now * 0.11; m.ns = 1; m.nsy = 1; m.streak = 0.3;
      return m;
    };
    switch (a) {
      case 'immune':
      case 'shield': {
        // Bung ra bằng expoOut trong 0,3 giây, thở nhẹ; độ đậm theo phần khiên so với máu tối đa.
        const age = now - s.bubbleAt;
        const grow = age >= 0.3 ? 1 : 1 - Math.pow(2, -10 * age / 0.3);
        const breathe = 1 + 0.025 * Math.sin(now * 3 + ph);
        const w = h * 0.92 * (0.55 + 0.45 * grow) * breathe, hh = h * 1.12 * (0.55 + 0.45 * grow) * breathe;
        const imm = a === 'immune';
        const frac = imm ? 1 : Math.min(1, u.shield / Math.max(1, u.snap.maxHp) * 4);
        const alpha = (imm ? 0.85 : 0.5 + 0.35 * frac) * Math.min(1, age / 0.12);
        this.glow.quad(f.bubble, x, cy - h * 0.04, w, hh, 0, base(imm ? this.ramp.immune : this.ramp.shield, (imm ? 1.25 : 1.05) + s.ripple * 0.9, alpha));
        // Gợn khi đỡ đòn: một vòng sáng phồng ra trên bề mặt.
        if (s.ripple > 0.02) {
          const k = 1 + (1 - s.ripple) * 0.12;
          this.glow.quad(f.bubble, x, cy - h * 0.04, w * k, hh * k, 0, base(imm ? this.ramp.immune : this.ramp.shield, 1.6, s.ripple * 0.7));
        }
        return;
      }
      case 'stun': {
        // Ba sao quay quanh đỉnh đầu theo elip dẹt; sao phía sau nhỏ và mờ hơn.
        const r = h * 0.26, y0 = feet - h * 0.97;
        for (let i = 0; i < 3; i++) {
          const ang = now * 4.2 + (i / 3) * TAU;
          const depth = 0.5 + 0.5 * Math.sin(ang);
          const sz = h * (0.2 + 0.07 * depth);
          this.glow.quad(f.star, x + Math.cos(ang) * r, y0 + Math.sin(ang) * r * 0.32, sz, sz, ang * 0.6, base(this.ramp.gold, 1.5, 0.6 + 0.4 * depth));
        }
        return;
      }
      case 'charm': {
        for (let i = 0; i < 3; i++) {
          const p = (now * 0.75 + i / 3 + ph) % 1;
          const fade = Math.sin(p * Math.PI);
          const sz = h * (0.17 + 0.07 * p);
          this.glow.quad(f.heart, x + Math.sin(p * 5 + i * 2) * h * 0.18, feet - h * (0.75 + p * 0.5), sz, sz, Math.sin(p * 4 + i) * 0.25, base(this.ramp.sakura, 1.4, fade));
        }
        return;
      }
      case 'burn': {
        // Lưỡi lửa neo đáy quanh thân dưới, cao thấp theo nhịp riêng mỗi lưỡi.
        for (let i = 0; i < 4; i++) {
          const fl = 0.7 + 0.3 * Math.sin(now * (9 + i * 2.3) + ph + i * 1.7);
          const ox = (i - 1.5) * h * 0.15;
          const big = i === 1 || i === 2;
          this.glow.quad(f.lick, x + ox, feet - h * (big ? 0.1 : 0.03), h * (big ? 0.26 : 0.2), h * (big ? 0.62 : 0.42) * fl, Math.sin(now * 3 + i) * 0.1 + (i - 1.5) * 0.12, base(this.ramp.fire, 1.45, 0.95, 0.35), 0.5, 1);
        }
        return;
      }
      case 'poison': {
        for (let i = 0; i < 2; i++) {
          const p = (now * 0.6 + i * 0.5 + ph) % 1;
          const sz = h * (0.34 + 0.1 * p);
          this.glow.quad(f.bubbles, x + (i ? 1 : -1) * h * 0.16, feet - h * (0.3 + p * 0.55), sz * 0.74, sz, 0, base(this.ramp.poison, 1.5, Math.sin(p * Math.PI)));
        }
        return;
      }
      case 'slow': {
        const w = h * 0.62;
        this.glow.quad(f.frost, x, feet + h * 0.03, w, w * 0.6, 0, base(this.ramp.frost, 1.05, 0.8), 0.5, 1);
        return;
      }
      case 'mark': {
        const k = 1 + 0.06 * Math.sin(now * 5 + ph);
        const sz = h * 0.62 * k;
        this.glow.quad(f.reticle, x, cy, sz, sz, now * 0.9, base(this.ramp.blood, 1.45, 0.9));
        return;
      }
      case 'taunt': {
        const p = (now * 1.4 + ph) % 1;
        const sz = h * (0.55 + 0.25 * p);
        this.ground.quad(f.ring, x, feet, sz, sz * 0.38, 0, base(this.ramp.blood, 1.1, 0.8 * (1 - p)));
        return;
      }
      case 'ccImmune': {
        const sz = h * 0.66;
        this.ground.quad(f.sigil, x, feet, sz, sz * 0.38, 0, base(this.ramp.jade, 0.95, 0.5));
        return;
      }
      case 'empower':
      case 'statUp':
      case 'statDown': {
        // Mũi tên đôi trôi lên (tăng) hoặc rơi xuống (giảm, lật dọc) hai bên thân. Cường hóa đậm và dày hơn.
        const down = a === 'statDown', emp = a === 'empower';
        const ramp = emp ? this.ramp.gold : down ? this.ramp.blood : this.ramp.jade;
        const count = emp ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const p = (now * (emp ? 0.9 : 0.6) + i * 0.5 + ph * 0.3) % 1;
          const side = (i + (down ? 1 : 0)) % 2 ? 1 : -1;
          const y = down ? feet - h * (0.95 - p * 0.55) : feet - h * (0.3 + p * 0.6);
          const sz = h * (emp ? 0.28 : 0.24);
          this.glow.quad(f.chevron, x + side * h * 0.3, y, sz * 0.84, sz, 0, base(ramp, 1.4, Math.sin(p * Math.PI) * (emp ? 1 : 0.85)), 0.5, 0.5, down);
        }
        return;
      }
    }
  }

  /** Khiên, miễn thương hết: mảnh vỡ bay ra một lần. */
  private shatter(u: UnitView) {
    const fx = this.fx, f = this.f;
    if (!fx || !f) return;
    const x = u.root.x + u.body.x, cy = u.root.y + u.body.y - u.height * 0.5;
    fx.spawn(x, cy, { frame: 'st_shards', ramp: 'st_shield', size: u.height * 0.95, from: 0.7, to: 1.35, grow: 0.5, dur: 0.45, inten: 1.3, inten2: 0.6, fadeIn: 0.02, fadeAt: 0.25, soft: 0.3, layer: 'glow' });
  }
}
