// Lưới gộp của VFX v2: cả một lớp vẽ (cùng blend) là một Mesh, một draw call.
// Vẽ kiểu tức thời: mỗi khung begin(), các hiệu ứng ghi quad hoặc dải vào buffer cấp phát một lần, end() đẩy lên GPU.
// Tham số vật liệu (dải màu, erosion, softness, intensity, alpha, nhiễu) đi theo đỉnh nên không vỡ batch.
// Index thừa của khung trước được đưa về 0 (tam giác suy biến) vì Mesh của Pixi vẽ cả buffer index.
// Lưới chung (giảm draw call): FxStage giữ ba lưới chung (mực, đất, sáng) nhiều atlas; mỗi hệ VFX (v2 chung, atlas
// riêng từng phe) ghi vào qua BatchView mang chỉ số atlas của nó. Lưới chung tự xóa mỗi khung theo số khung của chủ
// (frame()): lần ghi đầu của khung mới xóa dữ liệu cũ, onRender đẩy lên GPU trước khi vẽ; khung không ai ghi thì rỗng.
import { Buffer, BufferUsage, Geometry, Mesh } from 'pixi.js';
import type { Shader, Texture } from 'pixi.js';
import { makeMaterialShader, setMaterialSlot, VFX_SLOTS } from './shader';
import type { V2Rect, V2Tex } from './tex';

/** Tham số vật liệu của một phần tử. */
export interface Mat {
  /** v của dải màu (rampV). */
  ramp: number;
  /** 0 nguyên vẹn, 1 tan hết. */
  ero: number;
  soft: number;
  /** Nhân cường độ trước khi tra dải; trên 1 đẩy về trắng. */
  inten: number;
  alpha: number;
  /** Nhiễu: gốc (cuộn theo thời gian), cỡ (bao nhiêu lần lặp trên cả phần tử), trộn thớ (0 fbm, 1 thớ). */
  nx: number; ny: number; ns: number; nsy: number; streak: number;
}

export function mat(ramp: number, o: Partial<Mat> = {}): Mat {
  return { ramp, ero: 0, soft: 0.25, inten: 1, alpha: 1, nx: 0, ny: 0, ns: 1, nsy: 1, streak: 0, ...o };
}

const F = 13; // số float mỗi đỉnh: x y u v nu nv ramp ero soft inten alpha streak texId

export class VfxBatch {
  readonly mesh: Mesh<never, never>;
  private v: Float32Array;
  private idx: Uint32Array;
  private vbuf: Buffer;
  private ibuf: Buffer;
  private nv = 0;
  private ni = 0;
  private lastNi = 0;
  private full = false;
  /** Chỉ số atlas ghi vào đỉnh (lưới chung). */
  slot = 0;
  /** Lưới chung: số khung của chủ, khung đã xóa, khung đã đẩy lên GPU. */
  private frameOf: (() => number) | null = null;
  private drawnFrame = -1;
  private sentFrame = -1;

  constructor(readonly tex: V2Tex, mode: 'add' | 'normal', private capVerts = 4096, slots = 1) {
    this.v = new Float32Array(capVerts * F);
    this.idx = new Uint32Array(capVerts * 3);
    this.vbuf = new Buffer({ data: this.v, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, label: 'vfx-v2' });
    this.ibuf = new Buffer({ data: this.idx, usage: BufferUsage.INDEX | BufferUsage.COPY_DST, label: 'vfx-v2-idx' });
    const S = F * 4;
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vbuf, format: 'float32x2', stride: S, offset: 0 },
        aUV: { buffer: this.vbuf, format: 'float32x2', stride: S, offset: 8 },
        aNoise: { buffer: this.vbuf, format: 'float32x2', stride: S, offset: 16 },
        aParam: { buffer: this.vbuf, format: 'float32x4', stride: S, offset: 24 },
        aExtra: { buffer: this.vbuf, format: 'float32x2', stride: S, offset: 40 },
        aTexId: { buffer: this.vbuf, format: 'float32', stride: S, offset: 48 }
      },
      indexBuffer: this.ibuf
    });
    const shader = makeMaterialShader(mode, tex.main, tex.noise, tex.ramp, slots);
    this.mesh = new Mesh({ geometry: geometry as never, shader: shader as never });
    this.mesh.blendMode = mode === 'add' ? 'add' : 'normal';
  }

  /**
   * Biến lưới này thành lưới chung theo khung của chủ: ghi đầu tiên mỗi khung tự xóa, onRender tự đẩy (khung không ai ghi
   * thì ẩn). Các hệ ghi qua BatchView, không gọi begin, end.
   */
  shareByFrame(frame: () => number) {
    this.frameOf = frame;
    this.mesh.onRender = () => this.flushShared();
  }

  /** Gán atlas cho ô i (lưới chung). */
  setSlotTexture(i: number, main: Texture) { setMaterialSlot(this.mesh.shader as unknown as Shader, i, main); }

  /** Lưới chung: lần ghi đầu của khung mới thì xóa dữ liệu khung trước. */
  touch() {
    if (!this.frameOf) return;
    const f = this.frameOf();
    if (f !== this.drawnFrame) { this.drawnFrame = f; this.begin(); this.sentFrame = -1; }
  }

  private flushShared() {
    const f = this.frameOf!();
    if (this.drawnFrame !== f) { this.drawnFrame = f; this.begin(); this.sentFrame = -1; }
    if (this.sentFrame === f) return;
    this.sentFrame = f;
    this.end();
    // end() ẩn lưới khi rỗng; lưới chung giữ hiện để onRender còn được gọi khung sau, rỗng thì không vẽ gì (index 0).
    this.mesh.visible = true;
    this.mesh.renderable = this.ni > 0;
  }

  /** Số đỉnh đã ghi khung này (cho HUD). */
  get verts() { return this.nv; }

  begin() { this.nv = 0; this.ni = 0; this.full = false; }

  end() {
    const idx = this.idx;
    if (this.ni < this.lastNi) idx.fill(0, this.ni, this.lastNi);
    const n = Math.max(this.ni, this.lastNi);
    this.lastNi = this.ni;
    this.mesh.visible = this.ni > 0;
    if (!n) return;
    this.vbuf.update(Math.max(1, this.nv) * F * 4);
    this.ibuf.update(n * 4);
  }

  private vert(x: number, y: number, u: number, v: number, nu: number, nv: number, m: Mat) {
    const o = this.nv * F, a = this.v;
    a[o] = x; a[o + 1] = y; a[o + 2] = u; a[o + 3] = v; a[o + 4] = nu; a[o + 5] = nv;
    a[o + 6] = m.ramp; a[o + 7] = m.ero; a[o + 8] = m.soft; a[o + 9] = m.inten;
    a[o + 10] = m.alpha; a[o + 11] = m.streak; a[o + 12] = this.slot;
    return this.nv++;
  }

  private room(verts: number, inds: number) {
    if (this.full || this.nv + verts > this.capVerts || this.ni + inds > this.idx.length) { this.full = true; return false; }
    return true;
  }

  /**
   * Quad của mảnh r, tâm (x, y), cỡ w x h, xoay rot. ax, ay là điểm neo theo phần của mảnh (0.5 là giữa).
   * flipY lật dọc (hướng mặt).
   */
  quad(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, m: Mat, ax = 0.5, ay = 0.5, flipY = false) {
    if (!this.room(4, 6) || m.alpha <= 0.002 || m.ero >= 0.999) return;
    const c = Math.cos(rot), s = Math.sin(rot);
    const l = -ax * w, rr = (1 - ax) * w, t = -ay * h, b = (1 - ay) * h;
    const vt = flipY ? r.v1 : r.v0, vb = flipY ? r.v0 : r.v1;
    const base = this.nv;
    const corner = (px: number, py: number, u: number, v: number, cu: number, cv: number) =>
      this.vert(x + px * c - py * s, y + px * s + py * c, u, v, m.nx + cu * m.ns, m.ny + cv * m.nsy, m);
    corner(l, t, r.u0, vt, 0, 0);
    corner(rr, t, r.u1, vt, 1, 0);
    corner(rr, b, r.u1, vb, 1, 1);
    corner(l, b, r.u0, vb, 0, 1);
    const i = this.idx, k = this.ni;
    i[k] = base; i[k + 1] = base + 1; i[k + 2] = base + 2; i[k + 3] = base; i[k + 4] = base + 2; i[k + 5] = base + 3;
    this.ni += 6;
  }

  /**
   * Quad nằm trên mặt sàn: xoay rot trong mặt phẳng đất rồi mới ép dọc theo flat (phối cảnh), nên vòng tròn quay quanh trục
   * đứng như đĩa nằm. quad() thường ép trước rồi xoay, hình dẹt quay thành elip nghiêng trượt ngang.
   * w, h là cỡ chưa ép.
   */
  quadPlane(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, flat: number, m: Mat, ax = 0.5, ay = 0.5, flipY = false) {
    if (!this.room(4, 6) || m.alpha <= 0.002 || m.ero >= 0.999) return;
    const c = Math.cos(rot), s = Math.sin(rot);
    const l = -ax * w, rr = (1 - ax) * w, t = -ay * h, b = (1 - ay) * h;
    const vt = flipY ? r.v1 : r.v0, vb = flipY ? r.v0 : r.v1;
    const base = this.nv;
    const corner = (px: number, py: number, u: number, v: number, cu: number, cv: number) =>
      this.vert(x + px * c - py * s, y + (px * s + py * c) * flat, u, v, m.nx + cu * m.ns, m.ny + cv * m.nsy, m);
    corner(l, t, r.u0, vt, 0, 0);
    corner(rr, t, r.u1, vt, 1, 0);
    corner(rr, b, r.u1, vb, 1, 1);
    corner(l, b, r.u0, vb, 0, 1);
    const i = this.idx, k = this.ni;
    i[k] = base; i[k + 1] = base + 1; i[k + 2] = base + 2; i[k + 3] = base; i[k + 4] = base + 2; i[k + 5] = base + 3;
    this.ni += 6;
  }

  // Dải
  private stripStart = -1;
  private stripRect: V2Rect | null = null;

  /** Mở một dải theo mặt cắt r (u giữa mảnh, v ngang dải). */
  stripBegin(r: V2Rect) { this.stripStart = this.nv; this.stripRect = r; }

  /**
   * Một điểm của dải: mép a (v0 của mảnh) và mép b (v1). s là quãng đường dọc dải (px) để cuộn nhiễu; m riêng từng điểm
   * nên alpha, erosion đổi dọc dải được (đầu đuôi mờ, đuôi tan trước).
   */
  stripPoint(ax: number, ay: number, bx: number, by: number, nu: number, m: Mat) {
    if (!this.room(2, 6)) return;
    const r = this.stripRect!;
    const u = (r.u0 + r.u1) / 2;
    this.vert(ax, ay, u, r.v0, nu, m.ny, m);
    this.vert(bx, by, u, r.v1, nu, m.ny + m.nsy, m);
  }

  /**
   * Điểm của dải dán cả mảnh (không chỉ mặt cắt): fu là vị trí dọc mảnh (0 mép trái, 1 mép phải), mép a lấy v0 (mép trên
   * của mảnh), mép b lấy v1. Dùng cho rồng liền khối uốn theo xương.
   */
  stripPointUV(ax: number, ay: number, bx: number, by: number, fu: number, nu: number, m: Mat) {
    if (!this.room(2, 6)) return;
    const r = this.stripRect!;
    const u = r.u0 + (r.u1 - r.u0) * Math.min(1, Math.max(0, fu));
    this.vert(ax, ay, u, r.v0, nu, m.ny, m);
    this.vert(bx, by, u, r.v1, nu, m.ny + m.nsy, m);
  }

  stripEnd() {
    const a = this.stripStart, n = (this.nv - a) / 2;
    this.stripStart = -1;
    if (n < 2) { this.nv = a; return; }
    if (this.ni + (n - 1) * 6 > this.idx.length) { this.nv = a; this.full = true; return; }
    const i = this.idx;
    for (let j = 0; j < n - 1; j++) {
      const p = a + j * 2, k = this.ni;
      i[k] = p; i[k + 1] = p + 1; i[k + 2] = p + 2; i[k + 3] = p + 1; i[k + 4] = p + 3; i[k + 5] = p + 2;
      this.ni += 6;
    }
  }
}

/** Mặt ghi của một hệ VFX vào lưới (riêng hoặc chung): cùng các hàm vẽ của VfxBatch. */
export interface V2Batch {
  readonly tex: V2Tex;
  readonly verts: number;
  begin(): void;
  end(): void;
  quad(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, m: Mat, ax?: number, ay?: number, flipY?: boolean): void;
  quadPlane(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, flat: number, m: Mat, ax?: number, ay?: number, flipY?: boolean): void;
  stripBegin(r: V2Rect): void;
  stripPoint(ax: number, ay: number, bx: number, by: number, nu: number, m: Mat): void;
  stripPointUV(ax: number, ay: number, bx: number, by: number, fu: number, nu: number, m: Mat): void;
  stripEnd(): void;
}

/**
 * Một hệ VFX ghi vào lưới chung với ô atlas slot. begin, end không làm gì (lưới chung tự xóa mỗi khung theo chủ); mỗi
 * lần vẽ đặt ô atlas rồi gọi thẳng lưới chung.
 */
export class BatchView implements V2Batch {
  constructor(private b: VfxBatch, private slot: number, readonly tex: V2Tex) {}
  get verts() { return this.b.verts; }
  begin() { /* lưới chung tự xóa theo khung */ }
  end() { /* onRender của lưới chung đẩy lên GPU */ }
  quad(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, m: Mat, ax?: number, ay?: number, flipY?: boolean) {
    this.b.touch(); this.b.slot = this.slot; this.b.quad(r, x, y, w, h, rot, m, ax, ay, flipY);
  }
  quadPlane(r: V2Rect, x: number, y: number, w: number, h: number, rot: number, flat: number, m: Mat, ax?: number, ay?: number, flipY?: boolean) {
    this.b.touch(); this.b.slot = this.slot; this.b.quadPlane(r, x, y, w, h, rot, flat, m, ax, ay, flipY);
  }
  stripBegin(r: V2Rect) { this.b.touch(); this.b.slot = this.slot; this.b.stripBegin(r); }
  stripPoint(ax: number, ay: number, bx: number, by: number, nu: number, m: Mat) { this.b.slot = this.slot; this.b.stripPoint(ax, ay, bx, by, nu, m); }
  stripPointUV(ax: number, ay: number, bx: number, by: number, fu: number, nu: number, m: Mat) { this.b.slot = this.slot; this.b.stripPointUV(ax, ay, bx, by, fu, nu, m); }
  stripEnd() { this.b.stripEnd(); }
}

/** Ba lưới chung (mực, đất, sáng) của một sân, cấp ô atlas theo texture. Hết ô thì trả null (hệ đó dùng lưới riêng). */
export class SharedV2Layers {
  readonly ink: VfxBatch;
  readonly ground: VfxBatch;
  readonly glow: VfxBatch;
  private slots: Texture[] = [];

  constructor(base: V2Tex, frame: () => number) {
    this.ink = new VfxBatch(base, 'normal', 4096, VFX_SLOTS);
    this.ground = new VfxBatch(base, 'add', 8192, VFX_SLOTS);
    this.glow = new VfxBatch(base, 'add', 8192, VFX_SLOTS);
    for (const b of [this.ink, this.ground, this.glow]) b.shareByFrame(frame);
  }

  /** Ba mặt ghi cho hệ dùng atlas tex.main (cùng nhiễu, dải màu với base). null khi đã hết ô. */
  views(tex: V2Tex): { ink: BatchView; ground: BatchView; glow: BatchView } | null {
    let i = this.slots.indexOf(tex.main);
    if (i < 0) {
      if (this.slots.length >= VFX_SLOTS) return null;
      i = this.slots.length;
      this.slots.push(tex.main);
      for (const b of [this.ink, this.ground, this.glow]) b.setSlotTexture(i, tex.main);
    }
    return { ink: new BatchView(this.ink, i, tex), ground: new BatchView(this.ground, i, tex), glow: new BatchView(this.glow, i, tex) };
  }
}
