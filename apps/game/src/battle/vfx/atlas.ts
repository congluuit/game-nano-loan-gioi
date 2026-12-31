// Atlas VFX dùng chung, vẽ bằng code lúc khởi động (canvas 2D, khoảng 30 ms), không tải ảnh nào.
// Mọi hạt, vệt, vòng sáng, mảnh vỡ, cây tre, đồ ăn nằm chung một texture: ParticleContainer bắt buộc chung nguồn,
// và sprite additive chung texture thì gộp được một draw call.
// Quy ước màu: mảnh dùng blend add vẽ trắng rồi tô bằng tint; mảnh dùng blend thường (bụi, đá, lá, tre, đồ ăn) vẽ sẵn
// màu theo phong cách con rối (viền đen dày, tô cel 2 sắc độ).
import { Rectangle, Texture } from 'pixi.js';

export type VfxFrame =
  | 'glow' | 'spark' | 'shard' | 'star' | 'ring' | 'ringSoft' | 'slash' | 'cut' | 'flare' | 'fire'
  | 'dust' | 'rock' | 'rock2' | 'crack' | 'crackGlow' | 'trail' | 'leaf' | 'bamboo' | 'bun' | 'drumstick' | 'beam'
  | 'bubble' | 'bubbleTail' | 'tear' | 'feather'
  // Đầu đạn, dải đuôi đối xứng, hình trúng đòn theo nguyên tố, khiên vòm.
  | 'streak' | 'orb' | 'arrow' | 'dart' | 'talisman' | 'note' | 'petal' | 'bottle' | 'coin' | 'skull' | 'star5' | 'waveArc'
  | 'crystal' | 'bub' | 'dome' | 'pillar';

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
interface Spec { name: VfxFrame; w: number; h: number; draw: Draw }

const PAD = 3;
const SIZE = 1024;

let frames: Record<VfxFrame, Texture> | null = null;

/** Texture một mảnh trong atlas VFX. Gọi sau khi app đã khởi tạo (host.getApp). */
export function vfx(name: VfxFrame): Texture {
  if (!frames) frames = buildAtlas();
  return frames[name];
}

// Tiện ích vẽ

/** RNG tất định để vết nứt và đá vụn lần nào vẽ cũng giống nhau (crack và crackGlow phải trùng nét). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Elip mềm: gradient tròn kéo giãn theo hai trục. */
function softEllipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, stops: Array<[number, number]>) {
  g.save();
  g.translate(cx, cy); g.scale(rx, ry);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [o, a] of stops) r.addColorStop(o, `rgba(255,255,255,${a})`);
  g.fillStyle = r;
  g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** Tô theo từng điểm ảnh: f(u, v) trả alpha 0..1 của màu trắng. Vẽ qua canvas tạm vì putImageData bỏ qua translate. */
function fillAlpha(g: CanvasRenderingContext2D, w: number, h: number, f: (u: number, v: number) => number) {
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tg = tmp.getContext('2d')!;
  const img = tg.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, Math.min(1, f((x + 0.5) / w, (y + 0.5) / h)));
    const i = (y * w + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
  }
  tg.putImageData(img, 0, 0);
  g.drawImage(tmp, 0, 0);
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Nét nứt rẽ nhánh từ tâm, tất định theo seed. */
function crackPaths(w: number, h: number, seed: number): Array<Array<[number, number]>> {
  const r = rng(seed);
  const paths: Array<Array<[number, number]>> = [];
  const cx = w / 2, cy = h / 2;
  const arms = 7;
  for (let i = 0; i < arms; i++) {
    const a0 = (i / arms) * Math.PI * 2 + r() * 0.5;
    let a = a0, x = cx, y = cy;
    const pts: Array<[number, number]> = [[x, y]];
    const len = 0.55 + r() * 0.45;
    for (let s = 0; s < 9; s++) {
      a += (r() - 0.5) * 0.9;
      const step = (w / 2) * len / 9;
      x += Math.cos(a) * step; y += Math.sin(a) * step * (h / w) * 1.1;
      pts.push([x, y]);
      if (s === 3 && r() < 0.7) {
        // Nhánh phụ.
        let b = a + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.5), bx = x, by = y;
        const br: Array<[number, number]> = [[bx, by]];
        for (let q = 0; q < 4; q++) { b += (r() - 0.5) * 0.8; bx += Math.cos(b) * step * 0.8; by += Math.sin(b) * step * 0.8 * (h / w) * 1.1; br.push([bx, by]); }
        paths.push(br);
      }
    }
    paths.push(pts);
  }
  return paths;
}

function strokeTapered(g: CanvasRenderingContext2D, pts: Array<[number, number]>, w0: number, w1: number) {
  for (let i = 1; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    g.lineWidth = w0 + (w1 - w0) * t;
    g.beginPath(); g.moveTo(pts[i - 1]![0], pts[i - 1]![1]); g.lineTo(pts[i]![0], pts[i]![1]); g.stroke();
  }
}

function outlinePath(g: CanvasRenderingContext2D, fill: string, line = 3) {
  g.fillStyle = fill; g.fill();
  g.lineWidth = line; g.strokeStyle = '#0b1110'; g.lineJoin = 'round'; g.stroke();
}

// Các mảnh

const SPECS: Spec[] = [
  { name: 'glow', w: 64, h: 64, draw: (g) => softEllipse(g, 32, 32, 32, 32, [[0, 1], [0.35, 0.6], [1, 0]]) },
  // Tia lửa: đầu sáng bên phải, đuôi mờ bên trái; xoay theo vận tốc nên luôn bay đầu trước.
  { name: 'spark', w: 64, h: 12, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const dv = Math.abs(v - 0.5) * 2;
    const head = smooth(0, 0.85, u) * (1 - smooth(0.9, 1, u));
    return head * Math.pow(1 - dv, 1.6) * (0.35 + 0.65 * smooth(0.5, 1, u));
  }) },
  { name: 'shard', w: 32, h: 48, draw: (g) => {
    g.beginPath(); g.moveTo(16, 1); g.lineTo(30, 20); g.lineTo(16, 47); g.lineTo(2, 20); g.closePath();
    const lg = g.createLinearGradient(2, 0, 30, 48);
    lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.45)'); lg.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = lg; g.fill();
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 2; g.stroke();
  } },
  { name: 'star', w: 48, h: 48, draw: (g) => {
    softEllipse(g, 24, 24, 24, 3.2, [[0, 1], [1, 0]]);
    softEllipse(g, 24, 24, 3.2, 24, [[0, 1], [1, 0]]);
    softEllipse(g, 24, 24, 9, 9, [[0, 1], [1, 0]]);
  } },
  { name: 'ring', w: 128, h: 128, draw: (g) => {
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 8;
    g.shadowColor = 'white'; g.shadowBlur = 10;
    g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  } },
  // Vòng sóng dày mềm, dùng cho sóng chấn trên mặt đất (bẹp theo trục y).
  { name: 'ringSoft', w: 128, h: 128, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    return smooth(0.62, 0.86, r) * (1 - smooth(0.88, 0.99, r)) + 0.25 * smooth(0.3, 0.86, r) * (1 - smooth(0.86, 0.99, r));
  }) },
  { name: 'slash', w: 256, h: 96, draw: (g) => {
    // Vệt chém hình lưỡi liềm, đậm ở giữa, mờ hai đầu.
    const lg = g.createLinearGradient(0, 0, 256, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(0, 60); g.quadraticCurveTo(128, -10, 256, 60); g.quadraticCurveTo(128, 20, 0, 60); g.fill();
  } },
  // Đường cắt thẳng, nhọn hai đầu, lõi trắng.
  { name: 'cut', w: 256, h: 20, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const dv = Math.abs(v - 0.5) * 2;
    const along = Math.sin(Math.PI * u);
    const width = 0.15 + 0.85 * along;
    return smooth(width, width * 0.25, dv) * Math.pow(along, 0.7);
  }) },
  { name: 'flare', w: 256, h: 32, draw: (g) => {
    softEllipse(g, 128, 16, 128, 9, [[0, 1], [0.2, 0.5], [1, 0]]);
    softEllipse(g, 128, 16, 40, 14, [[0, 0.8], [1, 0]]);
  } },
  { name: 'fire', w: 64, h: 64, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    // Ngọn lửa mềm: lõi tròn đậm ở dưới, vuốt mảnh dần lên trên, mép mờ hẳn (chồng nhiều ngọn không thành giọt nước).
    const x = (u - 0.5) * 2, y = v;                       // y: 0 đỉnh, 1 đáy
    const wid = 0.12 + 0.62 * Math.pow(smooth(0.02, 0.72, y), 0.8) * (1 - smooth(0.78, 1, y) * 0.6);
    const d = Math.abs(x) / wid;
    const core = Math.exp(-Math.pow((y - 0.68) / 0.22, 2));
    return Math.pow(Math.max(0, 1 - d), 1.6) * (0.35 + 0.65 * core) * smooth(0.0, 0.25, y) * (1 - smooth(0.86, 1, y));
  }) },
  { name: 'dust', w: 64, h: 64, draw: (g) => {
    const r = rng(7);
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2, d = r() * 10;
      softEllipse(g, 32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 15 + r() * 8, 13 + r() * 7, [[0, 0.55], [0.6, 0.3], [1, 0]]);
    }
  } },
  { name: 'rock', w: 22, h: 22, draw: (g) => {
    g.beginPath(); g.moveTo(4, 9); g.lineTo(10, 3); g.lineTo(18, 6); g.lineTo(19, 15); g.lineTo(11, 19); g.lineTo(4, 16); g.closePath();
    outlinePath(g, '#6b5f7c', 2.5);
    g.beginPath(); g.moveTo(8, 8); g.lineTo(12, 6); g.lineTo(14, 10); g.closePath(); g.fillStyle = '#9a8fae'; g.fill();
  } },
  { name: 'rock2', w: 18, h: 16, draw: (g) => {
    g.beginPath(); g.moveTo(3, 7); g.lineTo(8, 2); g.lineTo(15, 5); g.lineTo(13, 13); g.lineTo(5, 13); g.closePath();
    outlinePath(g, '#57506a', 2.5);
  } },
  { name: 'crack', w: 256, h: 112, draw: (g, w, h) => {
    g.strokeStyle = 'rgba(14,8,24,0.9)'; g.lineCap = 'round';
    for (const p of crackPaths(w, h, 11)) strokeTapered(g, p, 6, 1);
    softEllipse(g, w / 2, h / 2, 26, 12, [[0, 0], [1, 0]]);
    g.fillStyle = 'rgba(14,8,24,0.55)'; g.beginPath(); g.ellipse(w / 2, h / 2, 22, 9, 0, 0, Math.PI * 2); g.fill();
  } },
  { name: 'crackGlow', w: 256, h: 112, draw: (g, w, h) => {
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineCap = 'round';
    g.shadowColor = 'white'; g.shadowBlur = 8;
    for (const p of crackPaths(w, h, 11)) strokeTapered(g, p, 3.2, 0.6);
  } },
  // Dải vệt sáng: u dọc vệt (0 là đầu mới, 1 là đuôi cũ), v ngang vệt (0 là mép mũi vũ khí, 1 là mép trong).
  { name: 'trail', w: 128, h: 32, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const along = Math.pow(1 - u, 1.4) * smooth(0, 0.04, u);
    const across = smooth(0, 0.12, v) * Math.pow(1 - v, 1.3);
    return along * (0.25 + 0.75 * across) * smooth(0, 0.02, 1 - v);
  }) },
  // Dải tia thẳng đều (tia sáng, đường cột của Thánh Gióng): sáng giữa, mờ hai mép, không mờ theo chiều dài.
  { name: 'beam', w: 32, h: 32, draw: (g, w, h) => fillAlpha(g, w, h, (_u, v) => Math.pow(Math.sin(Math.PI * v), 2.2)) },
  { name: 'leaf', w: 44, h: 18, draw: (g) => {
    g.beginPath(); g.moveTo(2, 9); g.quadraticCurveTo(18, -1, 42, 8); g.quadraticCurveTo(20, 18, 2, 9); g.closePath();
    outlinePath(g, '#8fd14f', 2.5);
    g.beginPath(); g.moveTo(5, 9); g.quadraticCurveTo(20, 6, 38, 8); g.lineWidth = 1.5; g.strokeStyle = '#4e8a2a'; g.stroke();
  } },
  // Cây tre trồi lên khi Thánh Gióng nện đất: đầu vát nhọn, đốt tre, lá non, viền đen dày như con rối.
  { name: 'bamboo', w: 72, h: 300, draw: (g) => {
    const x0 = 22, x1 = 50;
    g.beginPath();
    g.moveTo(x0, 296); g.lineTo(x0, 40); g.lineTo(x1, 12); g.lineTo(x1, 296); g.closePath();
    const lg = g.createLinearGradient(x0, 0, x1, 0);
    lg.addColorStop(0, '#5f9f2c'); lg.addColorStop(0.35, '#9be05a'); lg.addColorStop(0.55, '#8fd14f'); lg.addColorStop(1, '#4b8222');
    g.fillStyle = lg; g.fill();
    g.lineWidth = 4; g.strokeStyle = '#0b1110'; g.lineJoin = 'round'; g.stroke();
    // Mặt vát sáng.
    g.beginPath(); g.moveTo(x0 + 2, 40); g.lineTo(x1 - 2, 15); g.lineTo(x1 - 2, 26); g.lineTo(x0 + 2, 48); g.closePath();
    g.fillStyle = '#e8f7b8'; g.fill();
    for (const y of [92, 160, 228]) {
      g.fillStyle = '#d9b84a'; g.fillRect(x0 + 1, y - 4, x1 - x0 - 2, 8);
      g.lineWidth = 2.5; g.strokeStyle = '#0b1110';
      g.beginPath(); g.moveTo(x0, y - 4); g.lineTo(x1, y - 4); g.moveTo(x0, y + 4); g.lineTo(x1, y + 4); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x0 + 6, 50, 4, 240);
    // Lá non mọc ở đốt.
    for (const [y, dir] of [[160, 1], [228, -1]] as const) {
      g.save(); g.translate(dir > 0 ? x1 : x0, y); g.scale(dir, 1); g.rotate(-0.5);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(10, -10, 22, -4); g.quadraticCurveTo(10, 4, 0, 0); g.closePath();
      outlinePath(g, '#8fd14f', 2);
      g.restore();
    }
  } },
  // Bóng thoại tướng: khung bo tròn giấy sương (paper) viền mực outline dày (kéo giãn 9 mảnh) và đuôi nhọn chỉ xuống đầu tướng.
  { name: 'bubble', w: 64, h: 48, draw: (g) => {
    g.beginPath(); g.roundRect(3, 3, 58, 42, 16);
    g.fillStyle = '#eef1ea'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#0b1110'; g.stroke();
  } },
  { name: 'bubbleTail', w: 26, h: 18, draw: (g) => {
    g.beginPath(); g.moveTo(1, 0); g.lineTo(13, 16); g.lineTo(25, 0); g.closePath();
    g.fillStyle = '#eef1ea'; g.fill();
    g.beginPath(); g.moveTo(3, 1); g.lineTo(13, 16); g.lineTo(23, 1); g.lineWidth = 4; g.strokeStyle = '#0b1110'; g.lineJoin = 'round'; g.stroke();
  } },
  // Giọt nước mắt (tuyệt kỹ Khóc của Lưu Bị): xanh nước, viền đen, vệt sáng; đầu nhọn hướng lên (anchor giữa).
  { name: 'tear', w: 26, h: 34, draw: (g) => {
    g.beginPath(); g.moveTo(13, 2); g.bezierCurveTo(17, 10, 24, 16, 24, 23); g.arc(13, 23, 11, 0, Math.PI); g.bezierCurveTo(2, 16, 9, 10, 13, 2); g.closePath();
    const lg = g.createLinearGradient(0, 2, 0, 34); lg.addColorStop(0, '#bff0ff'); lg.addColorStop(1, '#4fb8ff');
    outlinePath(g, lg as unknown as string, 2.5);
    g.beginPath(); g.ellipse(9, 22, 2.5, 5, 0.3, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
  } },
  // Lông vũ trắng (quạt lông vũ của Gia Cát Lượng) bay theo gió.
  { name: 'feather', w: 48, h: 16, draw: (g) => {
    g.beginPath(); g.moveTo(2, 8); g.quadraticCurveTo(16, 0, 46, 6); g.quadraticCurveTo(18, 16, 2, 8); g.closePath();
    outlinePath(g, '#f4f8ff', 2);
    g.strokeStyle = '#9fb4d8'; g.lineWidth = 1.2;
    for (let x = 10; x < 42; x += 5) { g.beginPath(); g.moveTo(x, 7.5); g.lineTo(x + 4, 3); g.moveTo(x, 8.5); g.lineTo(x + 4, 12); g.stroke(); }
    g.beginPath(); g.moveTo(0, 8); g.lineTo(44, 7); g.lineWidth = 1.6; g.strokeStyle = '#6b7fa8'; g.stroke();
  } },
  // Bánh bao (tuyệt kỹ Hám Ăn của Trư Bát Giới).
  { name: 'bun', w: 54, h: 46, draw: (g) => {
    g.beginPath(); g.moveTo(5, 38); g.quadraticCurveTo(3, 10, 27, 7); g.quadraticCurveTo(51, 10, 49, 38); g.quadraticCurveTo(27, 44, 5, 38); g.closePath();
    outlinePath(g, '#fff4dc', 3);
    g.beginPath(); g.moveTo(9, 36); g.quadraticCurveTo(27, 41, 45, 36); g.lineTo(45, 30); g.quadraticCurveTo(27, 36, 9, 30); g.closePath();
    g.fillStyle = '#e8d2ad'; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = '#0b1110';
    for (const dx of [-9, 0, 9]) { g.beginPath(); g.moveTo(27, 9); g.quadraticCurveTo(27 + dx * 1.2, 16, 27 + dx * 1.6, 22); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(17, 20, 5, 3, -0.5, 0, Math.PI * 2); g.fill();
  } },
  { name: 'drumstick', w: 62, h: 38, draw: (g) => {
    g.beginPath(); g.ellipse(22, 19, 18, 14, -0.15, 0, Math.PI * 2); outlinePath(g, '#c96a2b', 3);
    g.beginPath(); g.ellipse(18, 15, 9, 6, -0.3, 0, Math.PI * 2); g.fillStyle = '#e8944a'; g.fill();
    g.beginPath(); g.moveTo(38, 16); g.lineTo(52, 14); g.lineTo(52, 22); g.lineTo(38, 23); g.closePath(); outlinePath(g, '#fff4dc', 2.5);
    g.beginPath(); g.arc(54, 13, 5, 0, Math.PI * 2); outlinePath(g, '#fff4dc', 2.5);
    g.beginPath(); g.arc(54, 23, 5, 0, Math.PI * 2); outlinePath(g, '#fff4dc', 2.5);
  } },

  // Đạn (vfx/Projectiles.ts)
  // Đầu đạn vẽ nằm ngang, mũi hướng sang phải (xoay theo hướng bay). Mảnh blend thường có viền đen như con rối; mảnh
  // tô bằng tint (nốt nhạc, cánh hoa, sao, đầu lâu) vẽ nền sáng để tint ra đúng màu chiêu.

  // Dải đuôi đạn: u dọc dải (0 đầu đạn, 1 đuôi), v ngang dải, sáng giữa và mờ đều hai mép (trail lệch về một mép).
  { name: 'streak', w: 64, h: 32, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const along = Math.pow(1 - u, 1.2) * smooth(0, 0.05, u);
    return along * Math.pow(Math.sin(Math.PI * v), 1.5);
  }) },
  // Quả cầu năng lượng: lõi đặc, vành sáng, quầng mờ (blend add, tô theo màu chiêu).
  { name: 'orb', w: 64, h: 64, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    const core = 1 - smooth(0.32, 0.5, r);
    const rim = Math.exp(-Math.pow((r - 0.52) / 0.08, 2)) * 0.9;
    const halo = (1 - smooth(0.4, 1, r)) * 0.4;
    return Math.max(core, rim, halo);
  }) },
  { name: 'arrow', w: 84, h: 18, draw: (g) => {
    // Lông đuôi đỏ, thân gỗ, mũi thép.
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(4, 9); g.lineTo(0, 9 + s * 8); g.lineTo(16, 9 + s * 7); g.lineTo(22, 9); g.closePath();
      outlinePath(g, '#ff5a4d', 2);
    }
    g.beginPath(); g.rect(6, 7, 60, 4); outlinePath(g, '#d9a35b', 2);
    g.beginPath(); g.moveTo(62, 2); g.lineTo(82, 9); g.lineTo(62, 16); g.lineTo(66, 9); g.closePath();
    outlinePath(g, '#dfe8f2', 2.5);
    g.beginPath(); g.moveTo(66, 6); g.lineTo(78, 9); g.lineTo(66, 9); g.closePath(); g.fillStyle = '#ffffff'; g.fill();
  } },
  // Phi tiêu bốn cánh (xoay tròn khi bay).
  { name: 'dart', w: 44, h: 44, draw: (g) => {
    // Bốn cánh nhọn xen bốn khấc lõm, lỗ tròn giữa, vệt sáng trên một cánh.
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - Math.PI / 2, r = i % 2 ? 6.5 : 20;
      const x = 22 + Math.cos(a) * r, y = 22 + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); outlinePath(g, '#c9d4e4', 2.5);
    g.beginPath(); g.moveTo(22, 4); g.lineTo(25, 17); g.lineTo(22, 19); g.closePath(); g.fillStyle = '#ffffff'; g.fill();
    g.beginPath(); g.arc(22, 22, 4, 0, Math.PI * 2); outlinePath(g, '#3a3550', 2);
  } },
  // Lá bùa vàng chữ đỏ (nằm ngang, đầu bùa hướng bay).
  { name: 'talisman', w: 52, h: 26, draw: (g) => {
    g.beginPath(); g.rect(3, 3, 46, 20); outlinePath(g, '#ffd84a', 2.5);
    g.strokeStyle = '#d4202c'; g.lineWidth = 2.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(10, 13); g.lineTo(42, 13); g.moveTo(14, 8); g.quadraticCurveTo(18, 13, 14, 18);
    g.moveTo(24, 7); g.lineTo(24, 19); g.moveTo(30, 8); g.quadraticCurveTo(36, 10, 32, 18); g.moveTo(38, 8); g.lineTo(42, 18); g.stroke();
    g.beginPath(); g.arc(45, 13, 2.5, 0, Math.PI * 2); g.fillStyle = '#d4202c'; g.fill();
  } },
  // Nốt nhạc móc đơn, nền trắng để tô theo màu chiêu.
  { name: 'note', w: 34, h: 44, draw: (g) => {
    g.beginPath(); g.ellipse(11, 34, 9, 7, -0.4, 0, Math.PI * 2); outlinePath(g, '#ffffff', 3);
    g.beginPath(); g.rect(17, 6, 4, 29); outlinePath(g, '#ffffff', 2.5);
    g.beginPath(); g.moveTo(19, 4); g.quadraticCurveTo(32, 10, 30, 22); g.quadraticCurveTo(27, 14, 21, 14); g.closePath(); outlinePath(g, '#ffffff', 2.5);
  } },
  { name: 'petal', w: 34, h: 20, draw: (g) => {
    g.beginPath(); g.moveTo(2, 10); g.bezierCurveTo(10, -1, 26, 0, 32, 8); g.lineTo(28, 10); g.lineTo(32, 12); g.bezierCurveTo(26, 20, 10, 21, 2, 10); g.closePath();
    const lg = g.createLinearGradient(0, 0, 34, 0); lg.addColorStop(0, '#ffffff'); lg.addColorStop(1, '#ffd6e8');
    outlinePath(g, lg as unknown as string, 2);
    g.beginPath(); g.moveTo(5, 10); g.quadraticCurveTo(16, 8, 26, 10); g.lineWidth = 1.2; g.strokeStyle = 'rgba(200,90,140,0.7)'; g.stroke();
  } },
  // Bình rượu (hồ lô) nút đỏ, dây buộc.
  { name: 'bottle', w: 32, h: 48, draw: (g) => {
    g.beginPath(); g.arc(16, 33, 13, 0, Math.PI * 2); outlinePath(g, '#c98a3a', 3);
    g.beginPath(); g.arc(16, 15, 8, 0, Math.PI * 2); outlinePath(g, '#c98a3a', 3);
    g.beginPath(); g.ellipse(12, 30, 4, 6, 0.3, 0, Math.PI * 2); g.fillStyle = 'rgba(255,230,170,0.75)'; g.fill();
    g.beginPath(); g.rect(10, 21, 12, 4); outlinePath(g, '#d4202c', 2);
    g.beginPath(); g.rect(12, 3, 8, 6); outlinePath(g, '#d4202c', 2);
  } },
  // Đồng xu cổ lỗ vuông.
  { name: 'coin', w: 34, h: 34, draw: (g) => {
    g.beginPath(); g.arc(17, 17, 15, 0, Math.PI * 2); outlinePath(g, '#ffcf3f', 3);
    g.beginPath(); g.arc(17, 17, 11, 0, Math.PI * 2); g.lineWidth = 1.5; g.strokeStyle = '#b8860b'; g.stroke();
    g.beginPath(); g.rect(13, 13, 8, 8); outlinePath(g, '#2a1a3e', 2);
    g.beginPath(); g.ellipse(11, 10, 3, 2, -0.6, 0, Math.PI * 2); g.fillStyle = '#fff6c9'; g.fill();
  } },
  // Đầu lâu hoạt hình, nền sáng để tô màu khói (tím, xanh độc).
  { name: 'skull', w: 40, h: 40, draw: (g) => {
    g.beginPath(); g.moveTo(6, 20); g.bezierCurveTo(4, 4, 36, 4, 34, 20); g.lineTo(32, 28); g.lineTo(28, 29); g.lineTo(28, 35); g.lineTo(12, 35); g.lineTo(12, 29); g.lineTo(8, 28); g.closePath();
    outlinePath(g, '#ffffff', 3);
    g.fillStyle = '#0b1110';
    g.beginPath(); g.ellipse(14, 20, 4.5, 5, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(26, 20, 4.5, 5, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(20, 24); g.lineTo(18, 28); g.lineTo(22, 28); g.closePath(); g.fill();
    g.fillRect(16, 31, 1.6, 4); g.fillRect(20, 31, 1.6, 4); g.fillRect(24, 31, 1.6, 4);
  } },
  // Sao năm cánh hoạt hình, nền trắng để tô.
  { name: 'star5', w: 40, h: 40, draw: (g) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 7.5 : 18;
      g.lineTo(20 + Math.cos(a) * r, 21 + Math.sin(a) * r);
    }
    g.closePath(); outlinePath(g, '#ffffff', 2.5);
  } },
  // Sóng âm: ba vòng cung lồng nhau lồi về phía trước (blend add).
  { name: 'waveArc', w: 40, h: 96, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const x = u * 40, y = (v - 0.5) * 96;
    const r = Math.hypot(x + 60, y);
    let a = 0;
    for (const [rr, k] of [[96, 1], [84, 0.7], [72, 0.45]] as const) a = Math.max(a, k * Math.exp(-Math.pow((r - rr) / 2.6, 2)));
    return a * (1 - smooth(0.6, 1, Math.abs(v - 0.5) * 2));
  }) },
  // Tinh thể băng (trúng đòn ice), blend thường, viền tối.
  { name: 'crystal', w: 18, h: 34, draw: (g) => {
    g.beginPath(); g.moveTo(9, 1); g.lineTo(16, 12); g.lineTo(12, 33); g.lineTo(5, 33); g.lineTo(2, 12); g.closePath();
    const lg = g.createLinearGradient(0, 0, 18, 34); lg.addColorStop(0, '#f2fdff'); lg.addColorStop(1, '#7fd6ff');
    outlinePath(g, lg as unknown as string, 2);
    g.beginPath(); g.moveTo(9, 3); g.lineTo(9, 31); g.lineTo(6, 31); g.lineTo(4, 12); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
  } },
  // Bọt khí (độc sủi bọt, nước): vành sáng, lõi rỗng, chấm bóng.
  { name: 'bub', w: 32, h: 32, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    const rim = smooth(0.6, 0.82, r) * (1 - smooth(0.86, 0.98, r));
    const spot = Math.exp(-(Math.pow(u - 0.36, 2) + Math.pow(v - 0.34, 2)) / 0.004);
    return Math.max(rim, 0.25 * (1 - smooth(0.6, 0.9, r)), spot);
  }) },
  // Khiên vòm bán cầu: vành mép, lưới lục giác mờ, vệt bóng (blend add).
  { name: 'dome', w: 160, h: 96, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const x = (u - 0.5) * 2, y = (v - 1) * 1.6;            // tâm ở đáy giữa
    const r = Math.hypot(x, y * 0.95);
    if (r > 1.02 || v > 0.985) return 0;
    const rim = Math.exp(-Math.pow((r - 0.97) / 0.035, 2));
    const fill = 0.12 + 0.25 * Math.pow(r, 3);
    // Lưới lục giác: khoảng cách tới đường kẻ của ba họ đường thẳng lệch 60 độ.
    const k = 9, a = x * k, b = (y * 0.95) * k;
    const l1 = Math.abs(((a) % 1 + 1) % 1 - 0.5), l2 = Math.abs(((a * 0.5 + b * 0.866) % 1 + 1) % 1 - 0.5), l3 = Math.abs(((a * 0.5 - b * 0.866) % 1 + 1) % 1 - 0.5);
    const grid = Math.max(0, 1 - Math.min(l1, l2, l3) * 9) * 0.22 * r;
    const shine = Math.exp(-(Math.pow(x + 0.4, 2) / 0.02 + Math.pow(y + 0.9, 2) / 0.01)) * 0.6;
    return Math.min(1, rim + fill + grid + shine);
  }) },
  // Cột sáng dựng đứng: sáng giữa theo chiều ngang, mờ dần lên trên (anchor đáy).
  { name: 'pillar', w: 48, h: 128, draw: (g, w, h) => fillAlpha(g, w, h, (u, v) => {
    const across = Math.pow(Math.sin(Math.PI * u), 2);
    const core = Math.exp(-Math.pow((u - 0.5) / 0.08, 2)) * 0.6;
    return Math.min(1, across * 0.8 + core) * Math.pow(v, 0.8) * smooth(0, 0.04, 1 - v + 0.02);
  }) }
];

function buildAtlas(): Record<VfxFrame, Texture> {
  const c = document.createElement('canvas');
  c.width = SIZE; c.height = SIZE;
  const g = c.getContext('2d')!;
  // Xếp theo kệ: cao trước, mỗi mảnh cách nhau PAD để lọc tuyến tính không lem sang mảnh bên cạnh.
  const order = [...SPECS].sort((a, b) => b.h - a.h);
  const rects = new Map<VfxFrame, Rectangle>();
  let x = 0, y = 0, rowH = 0;
  for (const s of order) {
    const fw = s.w + PAD * 2, fh = s.h + PAD * 2;
    if (x + fw > SIZE) { x = 0; y += rowH; rowH = 0; }
    g.save(); g.translate(x + PAD, y + PAD);
    g.beginPath(); g.rect(0, 0, s.w, s.h); g.clip();
    s.draw(g, s.w, s.h);
    g.restore();
    rects.set(s.name, new Rectangle(x + PAD, y + PAD, s.w, s.h));
    x += fw; rowH = Math.max(rowH, fh);
  }
  const base = Texture.from(c);
  const out = {} as Record<VfxFrame, Texture>;
  for (const [name, r] of rects) out[name] = new Texture({ source: base.source, frame: r });
  return out;
}

/** Canvas atlas để xem trong VFX Lab (soát mảnh trên nền tối). */
export function atlasSource() { vfx('glow'); return frames!.glow.source; }
