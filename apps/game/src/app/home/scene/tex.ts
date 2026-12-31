// Texture vẽ bằng code cho cảnh màn Nhà: quầng mềm (khói, đèn, bụi), bóng mực, hạt sáng bốn cánh, vệt nước.
// Vẽ một lần bằng canvas 2D, dùng chung mọi công trình; không cần file ảnh cho mấy thứ đơn giản này.
import { Texture } from 'pixi.js';

const made = new Map<string, Texture>();

function draw(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Texture {
  const old = made.get(key);
  if (old && !old.destroyed) return old;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = Texture.from(c);
  made.set(key, t);
  return t;
}

/** Đốm tròn mềm trắng (nhuộm bằng tint): khói, bụi, quầng đèn. */
export const softTex = () => draw('soft', 64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});

/** Bóng mực dẹt dưới chân công trình (elip mờ mép). */
export const shadowTex = () => draw('shadow', 128, 40, g => {
  g.save();
  g.scale(1, 40 / 128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(14,20,19,0.55)');
  r.addColorStop(0.6, 'rgba(14,20,19,0.3)');
  r.addColorStop(1, 'rgba(14,20,19,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  g.restore();
});

/** Hạt sáng bốn cánh nhỏ (sparkle). */
export const starTex = () => draw('star', 32, 32, g => {
  g.translate(16, 16);
  g.fillStyle = 'rgba(255,248,228,1)';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 3 : 15;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
});

/** Vệt nước dọc (thác chảy): sáng giữa, mờ hai đầu. */
export const streakTex = () => draw('streak', 6, 48, g => {
  const r = g.createLinearGradient(0, 0, 0, 48);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(1, 0, 4, 48);
});
