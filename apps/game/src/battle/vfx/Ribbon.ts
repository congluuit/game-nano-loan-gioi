// Dải lưới hai mép (triangle strip) cấp phát một lần, mỗi khung chỉ ghi số vào buffer có sẵn.
// Dùng cho vệt vũ khí (mép ngoài là mũi, mép trong là chân lưỡi) và vòng quét của tuyệt kỹ.
// Khác MeshRope của Pixi (một đường, bề ngang đều): ở đây hai mép tự do nên vệt có đúng bề rộng lưỡi vũ khí lúc vung,
// đúng kỹ thuật "trail hai điểm" của MeleeWeaponTrail (Unity) và r3f-gamedev weapon-trail.
// u chạy dọc dải (0 là đầu mới, 1 là đuôi cũ), v ngang dải (0 mép ngoài, 1 mép trong); texture 'trail' mờ dần theo u.
// Blend add, batchMode 'batch': gộp chung draw call với các sprite additive khác dùng atlas VFX.
import { Mesh, MeshGeometry } from 'pixi.js';
import type { Texture } from 'pixi.js';

export class Ribbon {
  readonly mesh: Mesh<MeshGeometry>;
  readonly cap: number;
  private pos: Float32Array;
  private uv: Float32Array;
  private geo: MeshGeometry;

  constructor(cap: number, texture: Texture) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 4);
    this.uv = new Float32Array(cap * 4);
    const idx = new Uint32Array((cap - 1) * 6);
    for (let i = 0; i < cap - 1; i++) {
      const a = i * 2;
      idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
    }
    this.geo = new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: idx });
    this.geo.batchMode = 'batch';
    this.mesh = new Mesh({ geometry: this.geo, texture });
    this.mesh.blendMode = 'add';
    this.mesh.visible = false;
  }

  /** Điểm thứ i: mép ngoài (ax, ay), mép trong (bx, by), u dọc dải. */
  set(i: number, ax: number, ay: number, bx: number, by: number, u: number, v0 = 0, v1 = 1) {
    const k = i * 4;
    const p = this.pos, q = this.uv;
    p[k] = ax; p[k + 1] = ay; p[k + 2] = bx; p[k + 3] = by;
    q[k] = u; q[k + 1] = v0; q[k + 2] = u; q[k + 3] = v1;
  }

  /** Chốt n điểm đã ghi; các điểm thừa dồn về điểm cuối (tam giác suy biến, không vẽ gì). */
  commit(n: number) {
    if (n < 2) { this.mesh.visible = false; return; }
    const p = this.pos, q = this.uv, last = (n - 1) * 4;
    for (let i = n; i < this.cap; i++) {
      const k = i * 4;
      p[k] = p[last]!; p[k + 1] = p[last + 1]!; p[k + 2] = p[last + 2]!; p[k + 3] = p[last + 3]!;
      q[k] = 1; q[k + 1] = 0; q[k + 2] = 1; q[k + 3] = 1;
    }
    this.geo.getBuffer('aPosition').update();
    this.geo.getBuffer('aUV').update();
    this.mesh.visible = true;
  }

  hide() { this.mesh.visible = false; }
}
