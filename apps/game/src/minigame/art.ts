// Hình vẽ bằng code cho mini game: không tải ảnh nào ngoài rối của tướng, để trang playable nhẹ.
// Theo: viền đen dày, tô cel 2 đến 3 sắc độ, neon trên nền tối.
import { Container, Graphics, Rectangle, Texture } from 'pixi.js';
import type { Renderer } from 'pixi.js';

const INK = 0x14101c;

/** Ô của mỗi hình trong atlas hạt, cạnh 32 pixel, vẽ ở bán kính 13 (gấp 2 lần bán kính hiển thị cho màn nét). */
export const CELL = 32;
export const ART_R = 13;
const FRAMES = ['gold', 'troop', 'lava', 'water', 'rock', 'slag', 'glow', 'puff', 'spark', 'chunk'] as const;
export type FrameName = (typeof FRAMES)[number];

export function buildAtlas(renderer: Renderer): Record<FrameName, Texture> {
  const g = new Graphics();
  const c = (i: number) => ({ x: i * CELL + CELL / 2, y: CELL / 2 });
  FRAMES.forEach((name, i) => {
    const { x, y } = c(i);
    switch (name) {
      case 'gold':
        g.circle(x, y, ART_R).fill(0xffc83a).stroke({ color: INK, width: 3 });
        g.circle(x, y, ART_R - 5).stroke({ color: 0xd8890f, width: 2 });
        g.circle(x - 4, y - 4, 3).fill(0xfff4c2);
        break;
      case 'troop':
        // Lính chibi: mũ xanh nửa trên, mặt nửa dưới, hai mắt chấm.
        g.circle(x, y, ART_R).fill(0xffd2a6);
        g.poly(halfDisc(x, y - 1, ART_R - 1)).fill(0x2f7dff);
        g.rect(x - ART_R + 1, y - 3, ART_R * 2 - 2, 4).fill(0xff4d4d);
        g.circle(x - 4, y + 5, 2).fill(INK); g.circle(x + 4, y + 5, 2).fill(INK);
        g.circle(x, y, ART_R).stroke({ color: INK, width: 3 });
        break;
      case 'lava':
        g.circle(x, y, ART_R).fill(0xff4d1a);
        g.circle(x - 1, y - 1, ART_R - 5).fill(0xff9a2e);
        g.circle(x - 3, y - 3, 3).fill(0xffe27a);
        break;
      case 'water':
        g.circle(x, y, ART_R).fill(0x2a8cff);
        g.circle(x - 2, y - 2, ART_R - 6).fill(0x58b4ff);
        g.circle(x - 4, y - 5, 2.5).fill(0xd5f0ff);
        break;
      case 'rock':
        g.poly([x - 12, y - 3, x - 6, y - 12, x + 7, y - 11, x + 13, y - 1, x + 8, y + 11, x - 7, y + 12]).fill(0x6c6f86).stroke({ color: INK, width: 3 });
        g.poly([x - 6, y - 9, x + 6, y - 8, x + 2, y - 2, x - 7, y - 3]).fill(0x8e92ab);
        break;
      case 'slag':
        g.circle(x, y, ART_R - 1).fill(0x3b2a26).stroke({ color: INK, width: 3 });
        g.circle(x + 3, y + 2, 3).fill(0xa8471c);
        break;
      case 'glow':
        for (let k = 0; k < 8; k++) g.circle(x, y, 15 - k * 1.8).fill({ color: 0xffffff, alpha: 0.11 });
        break;
      case 'puff':
        g.circle(x, y, 12).fill({ color: 0xffffff, alpha: 0.55 });
        g.circle(x - 3, y - 3, 8).fill({ color: 0xffffff, alpha: 0.5 });
        break;
      case 'spark':
        g.poly([x, y - 13, x + 3, y - 3, x + 13, y, x + 3, y + 3, x, y + 13, x - 3, y + 3, x - 13, y, x - 3, y - 3]).fill(0xffffff);
        break;
      case 'chunk':
        g.poly([x - 9, y - 2, x - 3, y - 9, x + 8, y - 6, x + 9, y + 5, x - 4, y + 9]).fill(0x7a7d93).stroke({ color: INK, width: 3 });
        break;
    }
  });
  const tex = renderer.generateTexture({ target: g, resolution: 2, frame: new Rectangle(0, 0, CELL * FRAMES.length, CELL) });
  g.destroy();
  const out = {} as Record<FrameName, Texture>;
  FRAMES.forEach((name, i) => { out[name] = new Texture({ source: tex.source, frame: new Rectangle(i * CELL, 0, CELL, CELL) }); });
  return out;
}

/** Nửa hình tròn phía trên, dạng đa giác (mũ lính). */
function halfDisc(cx: number, cy: number, r: number) {
  const pts: number[] = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI + (Math.PI * i) / 12; pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  return pts;
}

/**
 * Chốt Rút: phản diện Hội Nhà Phát Hành Láo, một cái chốt biết đi. Đầu là vòng tay cầm của chốt, lỗ vòng chính là
 * cái miệng (ngoạm vàng). Gốc tọa độ ở bàn chân.
 */
export class ChotRut extends Container {
  readonly body = new Container();
  private mouth = new Graphics();
  private legL = new Graphics();
  private legR = new Graphics();
  private t = Math.random() * 3;
  private chomp = 0;
  walking = false;

  constructor() {
    super();
    const pink = 0xff5470, pinkDark = 0xc22a4c;
    this.legL.roundRect(-5, -4, 10, 16, 4).fill(0x9aa0b8).stroke({ color: INK, width: 3 });
    this.legR.roundRect(-5, -4, 10, 16, 4).fill(0x9aa0b8).stroke({ color: INK, width: 3 });
    this.legL.position.set(-10, -12); this.legR.position.set(10, -12);
    const shaft = new Graphics()
      .roundRect(-13, -40, 26, 32, 8).fill(0xc9cee0).stroke({ color: INK, width: 3.5 })
      .rect(-9, -36, 5, 24).fill(0xeef1fa)
      .rect(-13, -24, 26, 4).fill(0x8a90a8);
    // Tô cel bằng hai hình tròn chồng nhau (bóng tối dưới, sáng lệch lên trên), không dùng arc để khỏi dính nét nối.
    const head = new Graphics()
      .circle(0, -62, 26).fill(pinkDark)
      .circle(-3, -66, 22).fill(pink)
      .circle(0, -62, 26).stroke({ color: INK, width: 4 });
    // Mắt trên đỉnh vòng, mày chụm giận.
    const eyes = new Graphics()
      .ellipse(-10, -84, 7, 8).fill(0xffffff).stroke({ color: INK, width: 3 })
      .ellipse(10, -84, 7, 8).fill(0xffffff).stroke({ color: INK, width: 3 })
      .circle(-8, -83, 3).fill(INK).circle(8, -83, 3).fill(INK)
      .moveTo(-18, -96).lineTo(-3, -90).stroke({ color: INK, width: 4, cap: 'round' })
      .moveTo(18, -96).lineTo(3, -90).stroke({ color: INK, width: 4, cap: 'round' });
    this.drawMouth(1);
    this.body.addChild(shaft, head, this.mouth, eyes);
    this.addChild(this.legL, this.legR, this.body);
  }

  private drawMouth(open: number) {
    const m = this.mouth.clear();
    const h = 4 + 10 * open;
    m.ellipse(0, -60, 13, h).fill(0x2a0912).stroke({ color: INK, width: 3 });
    // Răng là hai tam giác trắng.
    m.poly([-8, -60 - h + 1, -4, -60 - h + 7, 0, -60 - h + 1]).fill(0xffffff);
    m.poly([2, -60 + h - 1, 6, -60 + h - 7, 10, -60 + h - 1]).fill(0xffffff);
  }

  bite() { this.chomp = 1; }

  update(dt: number) {
    this.t += dt;
    this.chomp = Math.max(0, this.chomp - dt * 4);
    const open = 0.35 + 0.25 * Math.sin(this.t * 3) + this.chomp * 0.6;
    this.drawMouth(Math.max(0, Math.min(1, open)));
    const bob = Math.sin(this.t * (this.walking ? 14 : 3));
    this.body.y = this.walking ? -Math.abs(bob) * 4 : bob * 1.5;
    this.body.rotation = this.walking ? bob * 0.08 : 0;
    this.legL.y = -12 - (this.walking ? Math.max(0, bob) * 5 : 0);
    this.legR.y = -12 - (this.walking ? Math.max(0, -bob) * 5 : 0);
  }
}

/** Tảng đá tròn, gốc ở tâm. */
export function drawBoulder(r: number) {
  return new Graphics()
    .circle(0, 0, r).fill(0x6c6f86).stroke({ color: INK, width: 4 })
    .circle(-r * 0.3, -r * 0.3, r * 0.45).fill(0x8e92ab)
    .moveTo(r * 0.1, -r * 0.2).lineTo(r * 0.45, r * 0.15).lineTo(r * 0.2, r * 0.55).stroke({ color: INK, width: 2.5 })
    .moveTo(-r * 0.55, r * 0.25).lineTo(-r * 0.2, r * 0.4).stroke({ color: INK, width: 2.5 });
}

/** Bàn tay chỉ của quảng cáo, đầu ngón trỏ ở gốc tọa độ. Chỉ là hình giữ chỗ, sau có thể thay bằng ảnh. */
export function drawAdHand() {
  const skin = 0xffd9b8;
  const g = new Graphics();
  g.roundRect(-7, -2, 14, 34, 7).fill(skin).stroke({ color: INK, width: 3 });
  g.roundRect(-8, 22, 40, 34, 14).fill(skin).stroke({ color: INK, width: 3 });
  g.roundRect(6, 18, 11, 16, 5).fill(skin).stroke({ color: INK, width: 3 });
  g.roundRect(16, 20, 11, 15, 5).fill(skin).stroke({ color: INK, width: 3 });
  g.roundRect(-3, 52, 30, 18, 4).fill(0x2f7dff).stroke({ color: INK, width: 3 });
  g.ellipse(-1, 4, 3, 4).fill(0xfff1e4);
  g.rotation = -0.35;
  return g;
}
