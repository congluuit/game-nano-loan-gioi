// Đồ vẽ của hiệu ứng Giữ Cổng (GateFx):
//   - Hai mảnh vẽ bằng canvas một lần (vũng mực mép loang, vòng xoáy nét bút lông), cùng một texture nên các cổng dịch
//     chuyển trên sân gộp chung một draw call. Vẽ trắng có độ trong, tô màu bằng tint (blend thường).
//   - Mảnh vỡ của Cổng lấy từ public/ui/gate/debris.webp (art của), cắt theo ô `trim` trong gate.json.
// Chỉ là hình trừu tượng và mảnh đồ vật, không có mặt mũi.
import { Assets, Rectangle, Texture } from 'pixi.js';
import { assetUrl } from '../../assets/url';

export type GateArtFrame = 'inkPool' | 'swirl';

/** Tên mảnh trong debris.webp (gate.json debris.frames). */
export type DebrisName =
  | 'page' | 'page_torn' | 'page_crumpled' | 'paper_strip'
  | 'plank' | 'brush_handle' | 'brush_tip' | 'wood_chip'
  | 'book_red' | 'book_open' | 'book_small' | 'seal_chip';

/** Mảnh giấy (bay phấp phới) và mảnh nặng (văng, rơi, nảy). */
export const PAPER: readonly DebrisName[] = ['page', 'page_torn', 'paper_strip', 'page_crumpled'];
export const CHUNKS: readonly DebrisName[] = ['plank', 'brush_handle', 'wood_chip', 'book_red', 'book_open', 'book_small', 'seal_chip', 'brush_tip'];

let canvasFrames: Record<GateArtFrame, Texture> | null = null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function build(): Record<GateArtFrame, Texture> {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const r = rng(29);

  // Vũng mực: lõi đặc, mép loang răng cưa như mực thấm giấy, vài giọt bắn quanh.
  g.save();
  g.translate(128, 128);
  const pts = 48;
  g.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rr = 92 + Math.sin(a * 5 + 0.7) * 6 + (r() - 0.5) * 14;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  const rad = g.createRadialGradient(0, 0, 10, 0, 0, 104);
  rad.addColorStop(0, 'rgba(255,255,255,0.95)');
  rad.addColorStop(0.7, 'rgba(255,255,255,0.85)');
  rad.addColorStop(1, 'rgba(255,255,255,0.35)');
  g.fillStyle = rad;
  g.fill();
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 102 + r() * 18, s = 2 + r() * 5;
    g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, Math.PI * 2);
    g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.4})`; g.fill();
  }
  g.restore();

  // Vòng xoáy: ba nét bút lông cuộn xoắn vào tâm, đầu nét đậm, đuôi mảnh và nhạt (như mép trang sách lật).
  g.save();
  g.translate(384, 128);
  g.lineCap = 'round';
  for (let arm = 0; arm < 3; arm++) {
    const base = (arm / 3) * Math.PI * 2;
    const steps = 40;
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps, u1 = (i + 1) / steps;
      const a0 = base + u0 * Math.PI * 1.35, a1 = base + u1 * Math.PI * 1.35;
      const r0 = 118 - u0 * 78, r1 = 118 - u1 * 78;
      g.beginPath();
      g.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
      g.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
      // Đậm ở đầu (vành ngoài), mảnh dần vào trong; rung nhẹ độ dày cho ra nét tay.
      g.lineWidth = 3 + 13 * (1 - u0) * (0.85 + 0.3 * r());
      g.strokeStyle = `rgba(255,255,255,${0.95 - u0 * 0.6})`;
      g.stroke();
    }
  }
  g.restore();

  const src = Texture.from(c).source;
  const sub = (x: number) => new Texture({ source: src, frame: new Rectangle(x, 0, 256, 256) });
  return { inkPool: sub(0), swirl: sub(256) };
}

/** Mảnh vẽ bằng canvas (gọi sau khi app đã khởi tạo). */
export function gateArt(name: GateArtFrame): Texture {
  if (!canvasFrames) canvasFrames = build();
  return canvasFrames[name];
}

// Mảnh vỡ từ debris.webp

interface DebrisJson { debris: { image: string; frames: Array<{ name: DebrisName; trim: [number, number, number, number] }> } }

let debris: Map<DebrisName, Texture> | null = null;
let loading: Promise<boolean> | null = null;

/** Nạp debris.webp và cắt mảnh theo gate.json. Gọi nhiều lần cũng chỉ nạp một lần; lỗi thì GateFx dùng mảnh trong atlas VFX. */
export function loadGateDebris(base = '/ui/gate/'): Promise<boolean> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const meta = (await (await fetch(assetUrl(base + 'gate.json'))).json()) as DebrisJson;
      const tex = (await Assets.load(assetUrl(base + meta.debris.image))) as Texture;
      const m = new Map<DebrisName, Texture>();
      for (const f of meta.debris.frames) {
        const [x, y, w, h] = f.trim;
        m.set(f.name, new Texture({ source: tex.source, frame: new Rectangle(x, y, w, h) }));
      }
      debris = m;
      return true;
    } catch (e) {
      console.warn('Không nạp được mảnh vỡ Cổng', e);
      loading = null;
      return false;
    }
  })();
  return loading;
}

/** Texture một mảnh vỡ, chưa nạp xong thì null. */
export function debrisTex(name: DebrisName): Texture | null {
  return debris?.get(name) ?? null;
}
