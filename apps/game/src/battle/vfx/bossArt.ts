// Đồ vẽ của hiệu ứng Săn Boss (BossFx và hiệu ứng riêng của 7 boss trong custom/monsters.ts).
// Một texture canvas 512x512 vẽ một lần: vết mực bắn (ba dáng), giọt mực, vòng bút lông (enso), cung nét bút (ghép vòng vẽ
// dần), nét quệt khô, khói mực mép loang, mảnh giấy. Vẽ trắng có độ trong, tô màu bằng tint (blend thường), nên mọi sprite
// của lớp boss chung một texture và gộp chung batch. Chỉ là hình trừu tượng, không có mặt mũi (không cần art).
import { Rectangle, Texture } from 'pixi.js';
import type { Sprite } from 'pixi.js';

export type BossArtFrame =
  | 'splatA' | 'splatB' | 'splatC' | 'drop' | 'enso' | 'seg' | 'streak' | 'smoke' | 'paperA' | 'paperB' | 'dot';

const RECTS: Record<BossArtFrame, [number, number, number, number]> = {
  enso: [0, 0, 256, 256],
  splatA: [256, 0, 128, 128],
  splatB: [384, 0, 128, 128],
  smoke: [256, 128, 128, 128],
  paperA: [384, 128, 64, 64],
  paperB: [448, 128, 64, 64],
  drop: [384, 192, 32, 48],
  dot: [424, 196, 40, 40],
  seg: [0, 256, 192, 96],
  streak: [192, 256, 192, 48],
  splatC: [384, 256, 128, 128]
};

let frames: Record<BossArtFrame, Texture> | null = null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

type R = () => number;

/** Vết mực bắn: lõi loang, tia mực đâm ra có đầu tròn, giọt văng quanh. */
function splat(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, r: R, rays: number) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = 'rgba(255,255,255,0.96)';
  const pts = 40;
  g.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rr = size * (0.36 + Math.sin(a * 3 + r()) * 0.04 + (r() - 0.5) * 0.08);
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + (r() - 0.5) * 0.6;
    const len = size * (0.5 + r() * 0.42);
    const w = size * (0.05 + r() * 0.06);
    const ex = Math.cos(a) * len, ey = Math.sin(a) * len;
    const px = -Math.sin(a) * w, py = Math.cos(a) * w;
    g.beginPath();
    g.moveTo(Math.cos(a) * size * 0.3 + px * 1.6, Math.sin(a) * size * 0.3 + py * 1.6);
    g.lineTo(ex + px * 0.5, ey + py * 0.5);
    g.lineTo(ex - px * 0.5, ey - py * 0.5);
    g.lineTo(Math.cos(a) * size * 0.3 - px * 1.6, Math.sin(a) * size * 0.3 - py * 1.6);
    g.closePath();
    g.fill();
    g.beginPath(); g.arc(ex, ey, w * 0.9, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2, d = size * (0.55 + r() * 0.4), s = size * (0.015 + r() * 0.035);
    g.globalAlpha = 0.6 + r() * 0.4;
    g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** Nét bút lông dọc một cung tròn: đầu nét đậm, đuôi mảnh và khô (có vệt xước). */
function brushArc(g: CanvasRenderingContext2D, cx: number, cy: number, rad: number, a0: number, a1: number, w0: number, r: R) {
  g.save();
  g.translate(cx, cy);
  g.lineCap = 'round';
  const steps = 64;
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps, u1 = (i + 1) / steps;
    const b0 = a0 + (a1 - a0) * u0, b1 = a0 + (a1 - a0) * u1;
    // Dày ở đầu (ấn bút), mỏng dần, rung nhẹ cho ra nét tay.
    const w = w0 * (0.3 + 0.7 * Math.pow(1 - u0, 0.7)) * (0.9 + 0.2 * r());
    g.strokeStyle = `rgba(255,255,255,${0.97 - u0 * 0.35})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(Math.cos(b0) * rad, Math.sin(b0) * rad);
    g.lineTo(Math.cos(b1) * rad, Math.sin(b1) * rad);
    g.stroke();
    // Vệt xước của bút khô ở nửa sau nét.
    if (u0 > 0.45) {
      g.strokeStyle = 'rgba(0,0,0,1)';
      g.globalCompositeOperation = 'destination-out';
      g.lineWidth = 1.2;
      for (let k = 0; k < 2; k++) {
        const off = (r() - 0.5) * w * 0.8;
        g.beginPath();
        g.moveTo(Math.cos(b0) * (rad + off), Math.sin(b0) * (rad + off));
        g.lineTo(Math.cos(b1) * (rad + off), Math.sin(b1) * (rad + off));
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
    }
  }
  g.restore();
}

function build(): Record<BossArtFrame, Texture> {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  const r = rng(53);

  // Vòng enso: một nét gần kín vòng, đầu nét đậm, đuôi khô hở.
  brushArc(g, 128, 128, 100, -Math.PI * 0.55, Math.PI * 1.32, 22, r);
  splat(g, 320, 64, 62, r, 9);
  splat(g, 448, 64, 62, r, 6);
  splat(g, 448, 320, 60, r, 12);

  // Khói mực: nhiều đốm mờ chồng lên nhau, mép loang, giữa đặc vừa.
  g.save();
  g.translate(320, 192);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = r() * 22, s = 14 + r() * 20;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
  }
  g.restore();

  // Mảnh giấy: tứ giác mép rách, viền hơi sẫm (tint ngà ra giấy có mép nâu).
  const paper = (cx: number, cy: number, w: number, h: number) => {
    g.save();
    g.translate(cx, cy);
    g.rotate((r() - 0.5) * 0.3);
    g.beginPath();
    const n = 7;
    const edge = (x0: number, y0: number, x1: number, y1: number, first: boolean) => {
      for (let i = first ? 0 : 1; i <= n; i++) {
        const u = i / n;
        const jitter = i === 0 || i === n ? 0 : (r() - 0.5) * 4;
        const x = x0 + (x1 - x0) * u + jitter, y = y0 + (y1 - y0) * u + jitter;
        if (first && i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    };
    edge(-w / 2, -h / 2, w / 2, -h / 2, true);
    edge(w / 2, -h / 2, w / 2, h / 2, false);
    edge(w / 2, h / 2, -w / 2, h / 2, false);
    edge(-w / 2, h / 2, -w / 2, -h / 2, false);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fill();
    g.strokeStyle = 'rgba(150,140,130,1)';
    g.lineWidth = 2;
    g.stroke();
    // Vài dòng chữ mờ như trang sách.
    g.strokeStyle = 'rgba(120,110,100,0.55)';
    g.lineWidth = 1.5;
    for (let y = -h / 2 + 8; y < h / 2 - 6; y += 7) {
      g.beginPath(); g.moveTo(-w / 2 + 6, y); g.lineTo(-w / 2 + 6 + (w - 12) * (0.5 + r() * 0.5), y); g.stroke();
    }
    g.restore();
  };
  paper(416, 160, 46, 54);
  paper(480, 160, 52, 40);

  // Giọt mực: đầu tròn dưới, đuôi nhọn trên (anchor giữa, xoay theo hướng bay).
  g.save();
  g.translate(400, 216);
  g.fillStyle = 'rgba(255,255,255,0.97)';
  g.beginPath();
  g.moveTo(0, -22);
  g.bezierCurveTo(4, -8, 11, 2, 11, 9);
  g.arc(0, 9, 11, 0, Math.PI);
  g.bezierCurveTo(-11, 2, -4, -8, 0, -22);
  g.fill();
  g.restore();
  // Chấm mực tròn mép hơi méo (vết nhỏ trên đất, đốm quay của vòng tải).
  g.save();
  g.translate(444, 216);
  g.fillStyle = 'rgba(255,255,255,0.97)';
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI * 2, rr = 14 + (r() - 0.5) * 3;
    if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.fill();
  g.restore();

  // Cung nét bút 100 độ (ghép 4 đến 8 cung thành vòng vẽ dần), tâm cung ở giữa đáy ô.
  brushArc(g, 96, 256 + 96 + 30, 112, -Math.PI / 2 - 0.87, -Math.PI / 2 + 0.87, 20, r);
  // Nét quệt khô thẳng: đậm đầu trái, xơ dần sang phải.
  g.save();
  g.translate(192, 256);
  for (let i = 0; i < 90; i++) {
    const u = i / 90;
    const x = 10 + u * 172;
    const w = 30 * (0.35 + 0.65 * Math.pow(1 - u, 0.6));
    g.fillStyle = `rgba(255,255,255,${0.95 - u * 0.3})`;
    g.fillRect(x, 24 - w / 2 + (r() - 0.5) * 2, 2.4, w);
  }
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,1)';
  for (let k = 0; k < 7; k++) {
    const y = 24 + (r() - 0.5) * 22;
    g.fillRect(60 + r() * 60, y, 120, 1.3);
  }
  g.restore();

  const src = Texture.from(c).source;
  const out = {} as Record<BossArtFrame, Texture>;
  for (const k of Object.keys(RECTS) as BossArtFrame[]) {
    const [x, y, w, h] = RECTS[k];
    out[k] = new Texture({ source: src, frame: new Rectangle(x, y, w, h) });
  }
  return out;
}

/** Texture một mảnh vẽ (dựng lần đầu gọi). */
export function bossArt(name: BossArtFrame): Texture {
  if (!frames) frames = build();
  return frames[name];
}

/** Bảng màu Giấy Mực cho hiệu ứng boss (cùng giá trị GATE_COLOR, thêm son sẫm cho quầng giận). */
export const BOSS_COLOR = {
  ivory: 0xeadfc4,
  paper: 0xd9c8a2,
  tan: 0x9a8264,
  ink: 0x0e1413,   // mực Sơn Thủy (palette.ts PAL.ink)
  inkBrown: 0x4a3428,
  vermilion: 0xa8402f,
  vermilionDeep: 0x7a2a22,
  indigo: 0x46557e,
  indigoDeep: 0x2b3350,
  ochre: 0xb08a4a
} as const;

/**
 * Hình nằm trên mặt đất: xoay góc a trong mặt phẳng đất rồi ép y theo flat, tức ma trận [kx*cos, -ky*sin; flat*kx*sin,
 * flat*ky*cos]. Sprite không nhận ma trận tự do nên tách ra scale và skew với rotation 0 (Pixi: a = cos(skew.y)*scale.x,
 * b = sin(skew.y)*scale.x, c = sin(skew.x)*scale.y, d = cos(skew.x)*scale.y).
 */
export function groundTurn(s: Sprite, a: number, kx: number, ky: number, flat: number) {
  const c = Math.cos(a), n = Math.sin(a);
  const ax = kx * c, ay = flat * kx * n, bx = -ky * n, by = flat * ky * c;
  s.rotation = 0;
  s.scale.set(Math.hypot(ax, ay), Math.hypot(bx, by));
  s.skew.set(Math.atan2(bx, by), Math.atan2(ay, ax));
}
