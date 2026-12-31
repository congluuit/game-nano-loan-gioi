// Lưới biến dạng của một mảnh rối (3 chuyển động mượt). Mảnh vẫn là một ảnh phẳng trong atlas, nhưng vẽ
// bằng lưới tam giác nhỏ thay cho Sprite, mỗi đỉnh xoay quanh một tâm theo một góc nhân trọng số của đỉnh đó. Nhờ vậy một
// mảnh uốn được mà không phải cắt lại art:
//  - cổ tay: phần nắm đấm của cẳng tay xoay theo vũ khí, phần gần khuỷu đứng yên (nắm tay không còn là khối cứng dính cẳng tay);
//  - gối: nửa dưới của chân gập quanh gối;
//  - đung đưa: tóc, lông mũ ở đỉnh đầu, vạt áo dưới hông uốn theo quán tính.
// Cách làm như mesh có trọng số của Spine, bản tối giản: mỗi mảnh một tâm xoay, một góc. Lưới không quá 100 đỉnh nên Pixi gộp
// chung batch với Sprite cùng atlas (Mesh.batched), số draw call của con rối không đổi. Tọa độ đỉnh là pixel của ảnh mảnh
// (gốc ở góc trên trái frame), nên lưới nhận đúng ma trận như Sprite của mảnh đó (Puppet.place không phải đổi).
import { Mesh, MeshGeometry } from 'pixi.js';
import type { Texture } from 'pixi.js';

export class Warp {
  readonly mesh: Mesh;
  private geo: MeshGeometry;
  private base: Float32Array;
  private pos: Float32Array;
  private w: Float32Array;
  private last = 0;

  /**
   * @param cols, rows số ô lưới theo ngang, dọc ((cols + 1) x (rows + 1) đỉnh, giữ dưới 100).
   * @param cx, cy tâm xoay (pixel của ảnh mảnh).
   * @param weight trọng số 0..1 của điểm (x, y): 0 là đứng yên, 1 là xoay đủ góc.
   */
  constructor(tex: Texture, cols: number, rows: number, private cx: number, private cy: number, weight: (x: number, y: number) => number) {
    const W = tex.orig.width, H = tex.orig.height, n = (cols + 1) * (rows + 1);
    const pos = new Float32Array(n * 2), uvs = new Float32Array(n * 2), idx = new Uint32Array(cols * rows * 6);
    this.w = new Float32Array(n);
    let any = false;
    for (let j = 0, k = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++, k++) {
        const u = i / cols, v = j / rows;
        pos[k * 2] = u * W; pos[k * 2 + 1] = v * H;
        uvs[k * 2] = u; uvs[k * 2 + 1] = v;
        const wt = Math.min(1, Math.max(0, weight(u * W, v * H)));
        this.w[k] = wt;
        if (wt > 0) any = true;
      }
    }
    for (let j = 0, t = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
        idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = b; idx[t++] = d; idx[t++] = c;
      }
    }
    this.base = pos.slice();
    this.pos = pos;
    this.geo = new MeshGeometry({ positions: pos, uvs, indices: idx });
    this.mesh = new Mesh({ geometry: this.geo, texture: tex });
    this.live = any;
  }

  /** Có đỉnh nào chịu biến dạng không (mảnh quá nhỏ, trọng số toàn 0 thì không cần lưới). */
  readonly live: boolean;

  /** Thêm một lưới nữa dùng chung hình (bóng chớp trắng của mảnh): uốn cùng lúc với lưới chính. */
  twin(tex: Texture): Mesh { return new Mesh({ geometry: this.geo, texture: tex }); }

  /** Đặt góc xoay (radian). Không cấp phát; góc gần như không đổi thì bỏ qua để Pixi khỏi dựng lại batch. */
  set(angle: number) {
    if (Math.abs(angle - this.last) < 5e-4) return;
    this.last = angle;
    const { base, pos, w, cx, cy } = this;
    for (let k = 0, n = w.length; k < n; k++) {
      const a = angle * w[k]!, x = base[k * 2]!, y = base[k * 2 + 1]!;
      if (a === 0) { pos[k * 2] = x; pos[k * 2 + 1] = y; continue; }
      const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
      pos[k * 2] = cx + c * dx - s * dy;
      pos[k * 2 + 1] = cy + s * dx + c * dy;
    }
    this.geo.getBuffer('aPosition').update();
  }
}

/**
 * Miếng tròn cắt từ ảnh một mảnh (tâm cx, cy, bán kính r, pixel của ảnh mảnh), vẽ bằng lưới hình quạt nên không cần texture
 * riêng. Dùng làm miếng che vai: phần thân quanh khớp vai vẽ thêm một lần nữa trên bắp tay.
 */
export function discMesh(tex: Texture, cx: number, cy: number, r: number, sides = 14): Mesh {
  const W = tex.orig.width, H = tex.orig.height, n = sides + 1;
  const pos = new Float32Array(n * 2), uvs = new Float32Array(n * 2), idx = new Uint32Array(sides * 3);
  const put = (k: number, x: number, y: number) => {
    x = Math.min(W, Math.max(0, x)); y = Math.min(H, Math.max(0, y));
    pos[k * 2] = x; pos[k * 2 + 1] = y; uvs[k * 2] = x / W; uvs[k * 2 + 1] = y / H;
  };
  put(0, cx, cy);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    put(i + 1, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    idx[i * 3] = 0; idx[i * 3 + 1] = i + 1; idx[i * 3 + 2] = ((i + 1) % sides) + 1;
  }
  return new Mesh({ geometry: new MeshGeometry({ positions: pos, uvs, indices: idx }), texture: tex });
}

/** Chuyển mượt 0..1 giữa hai mốc (a < b hoặc a > b đều được). */
export function smoothstep(a: number, b: number, x: number) {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
