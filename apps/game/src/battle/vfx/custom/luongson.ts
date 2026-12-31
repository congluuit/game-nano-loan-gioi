// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe Lương Sơn, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Art (hổ, cây liễu, gà, bánh bao có mặt) ở public/vfx/<heroId>_*.webp, cắt bằng art/vfx/<heroId>/build.py, nạp sẵn lúc
// mở trận; chưa nạp xong thì hiệu ứng chỉ còn phần sáng vẽ bằng code. Đồ không có mặt mũi (mũi tên, chiếu chỉ, biển quán,
// bàn cờ, tim, dấu tức giận) vẽ bằng canvas một lần thành texture nhỏ. Bảng tổng
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { expoOut, V2Fx } from '../material/V2Fx';
import type { V2Rect, V2Tex } from '../material/tex';
import type { CastCtx, FxPoint, FxStage } from '../FxStage';
import type { UnitView } from '../../UnitView';
import { vfx } from '../atlas';
import type { CustomFx } from './types';
import { atlasPack, texPack } from '../packs';
import type { V2Atlas } from '../packs';
import type { FxEvent } from '../types';
import { registerRamp } from '../material/ramps';

// Dải màu VFX v2 của phe, mốc 0 đen, đã hạ bão hòa
// ls_ho: hổ Võ Tòng, hổ phách cam đất (không đỏ lửa như Lữ Bố). ls_lieu: lá liễu Lỗ Trí Thâm, lục ngả vàng rêu.
// ls_thiet: rìu sắt Lý Quỳ, chàm xám thép. ls_ke: kế Ngô Dụng, lam ngọc nhạt.
registerRamp('ls_ho', [[0, 0x000000], [0.18, 0x2e1404], [0.42, 0x94501a], [0.66, 0xd09040], [0.85, 0xeecb8e], [1, 0xfff5e4]]);
registerRamp('ls_lieu', [[0, 0x000000], [0.2, 0x13260a], [0.45, 0x4a7426], [0.68, 0x8eb45e], [0.86, 0xd0e4a8], [1, 0xf8fff0]]);
registerRamp('ls_thiet', [[0, 0x000000], [0.2, 0x10142a], [0.45, 0x3c4676], [0.68, 0x7c88b6], [0.86, 0xc4cce4], [1, 0xf6f8ff]]);
registerRamp('ls_ke', [[0, 0x000000], [0.2, 0x062430], [0.45, 0x1e6882], [0.68, 0x5caec4], [0.86, 0xb8e4ec], [1, 0xf4feff]]);
// Siêu Việt (nhánh tc-luongson). ls_phat: kim Phật cũ (vàng đồng xỉn) của chưởng Lỗ Trí Thâm. ls_tuyet: tuyết đêm
// lam xám nhạt hơn frost. ls_men: hơi men tím khói của Ngô Dụng. ls_ngoc: ngọc bạc của kỳ lân Lư Tuấn Nghĩa. ls_tam: hồng
// trầm dây trói Hỗ Tam Nương.
registerRamp('ls_phat', [[0, 0x000000], [0.18, 0x2a1606], [0.42, 0x8a5a22], [0.66, 0xc8a060], [0.85, 0xecd8a8], [1, 0xfffaee]]);
registerRamp('ls_tuyet', [[0, 0x000000], [0.2, 0x0e1a2a], [0.45, 0x3e5e80], [0.68, 0x8aa8c6], [0.86, 0xd2e2f0], [1, 0xffffff]]);
registerRamp('ls_men', [[0, 0x000000], [0.2, 0x1c1028], [0.45, 0x5a4080], [0.68, 0x9a84bc], [0.86, 0xd4c8e6], [1, 0xfaf6ff]]);
registerRamp('ls_ngoc', [[0, 0x000000], [0.2, 0x101c1c], [0.45, 0x3c605c], [0.68, 0x88a6a2], [0.86, 0xcadcd8], [1, 0xf8fffd]]);
registerRamp('ls_tam', [[0, 0x000000], [0.2, 0x2a0c12], [0.45, 0x8a3442], [0.68, 0xc87a7e], [0.86, 0xecc4c0], [1, 0xfff4f0]]);

// Art

// transcend_b/: art chiêu Siêu Việt, cắt bằng art/vfx/transcend_b/build.py.
const ART = ['vo_tong_tiger', 'lo_tri_tham_willow', 'thoi_thien_chicken', 'ton_nhi_nuong_bun', 'transcend_b/lo_tri_tham_palm'] as const;
type ArtName = typeof ART[number];
const art: Partial<Record<ArtName, Texture>> = {};
// Mỗi ảnh một gói (vfx/packs.ts, chủ ở packOwners.ts): nạp trước trận có tướng dùng nó, không nạp lúc mở game. Chưa có ảnh thì
// bỏ phần sprite.
for (const n of ART) texPack(`/vfx/${n}`, t => { if (t) art[n] = t; else delete art[n]; });

// Texture vẽ bằng canvas

const drawnTex: Record<string, Texture> = {};
function drawn(name: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  let t = drawnTex[name];
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  t = drawnTex[name] = Texture.from(c);
  return t;
}

const INK = '#141018';

/** Mũi tên nằm ngang, mũi bên phải. Màu trắng để tint. */
const arrowTex = () => drawn('arrow', 132, 26, (g, w, h) => {
  const m = h / 2;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = 7;
  g.beginPath(); g.moveTo(14, m); g.lineTo(w - 26, m); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(14, m); g.lineTo(w - 26, m); g.stroke();
  // lông đuôi
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(4, m + s * 9); g.lineTo(26, m); g.lineTo(16, m + s * 10); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
  }
  // mũi
  g.beginPath(); g.moveTo(w - 4, m); g.lineTo(w - 30, m - 10); g.lineTo(w - 24, m); g.lineTo(w - 30, m + 10); g.closePath();
  g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
});

/** Vệt sáng mảnh của tên nỏ: đầu bên phải, đuôi nhạt dần. */
const streakTex = () => drawn('streak', 128, 16, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.75, 'rgba(255,255,255,0.7)');
  gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 8, h / 2 - 3); g.lineTo(w, h / 2); g.lineTo(w - 8, h / 2 + 3); g.closePath(); g.fill();
});

function heartPath(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.beginPath();
  g.moveTo(cx, cy + r * 0.9);
  g.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.7, cy - r * 1.2, cx, cy - r * 0.45);
  g.bezierCurveTo(cx + r * 0.7, cy - r * 1.2, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.9);
  g.closePath();
}

const heartTex = () => drawn('heart', 64, 60, (g) => {
  heartPath(g, 32, 32, 24);
  g.fillStyle = '#ff6fb8'; g.fill();
  g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(22, 22, 5, 3, -0.6, 0, Math.PI * 2); g.fillStyle = '#ffd3ea'; g.fill();
});

/** Dấu tức giận kiểu truyện tranh: bốn ngoặc cong quay lưng vào nhau. */
const angerTex = () => drawn('anger', 72, 72, (g) => {
  g.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(36, 36); g.rotate(i * Math.PI / 2);
    for (const [c, wd] of [[INK, 13], ['#ff3b3b', 7]] as const) {
      g.strokeStyle = c; g.lineWidth = wd;
      g.beginPath(); g.moveTo(8, -22); g.quadraticCurveTo(9, -9, 22, -8); g.stroke();
    }
    g.restore();
  }
});

/** Hai mũi tên cong đuổi nhau thành vòng (đổi chỗ). Trắng để tint. */
const swapTex = () => drawn('swap', 96, 96, (g) => {
  g.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a0 = i * Math.PI + 0.35, a1 = a0 + Math.PI - 0.7;
    for (const [c, wd] of [[INK, 14], ['#ffffff', 7]] as const) {
      g.strokeStyle = c; g.lineWidth = wd;
      g.beginPath(); g.arc(48, 48, 32, a0, a1); g.stroke();
    }
    const hx = 48 + Math.cos(a1) * 32, hy = 48 + Math.sin(a1) * 32;
    const tx = -Math.sin(a1), ty = Math.cos(a1);
    g.beginPath();
    g.moveTo(hx + tx * 14, hy + ty * 14);
    g.lineTo(hx - ty * 12 - tx * 2, hy + tx * 12 - ty * 2);
    g.lineTo(hx + ty * 12 - tx * 2, hy - tx * 12 - ty * 2);
    g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  }
});

/** Bàn cờ tướng nhìn từ trên xuống (ép dẹt khi đặt lên mặt đất), có sông ở giữa. Trắng để tint. */
const boardTex = () => drawn('board', 360, 200, (g, w, h) => {
  const x0 = 20, y0 = 16, cw = (w - 40) / 8, ch = (h - 32) / 9;
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3;
  for (let i = 0; i <= 9; i++) { g.beginPath(); g.moveTo(x0, y0 + i * ch); g.lineTo(w - x0, y0 + i * ch); g.stroke(); }
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo(x0 + i * cw, y0); g.lineTo(x0 + i * cw, y0 + 4 * ch);
    g.moveTo(x0 + i * cw, y0 + 5 * ch); g.lineTo(x0 + i * cw, h - y0); g.stroke();
  }
  // cung tướng hai đầu
  g.beginPath();
  g.moveTo(x0 + 3 * cw, y0); g.lineTo(x0 + 5 * cw, y0 + 2 * ch); g.moveTo(x0 + 5 * cw, y0); g.lineTo(x0 + 3 * cw, y0 + 2 * ch);
  g.moveTo(x0 + 3 * cw, h - y0); g.lineTo(x0 + 5 * cw, h - y0 - 2 * ch); g.moveTo(x0 + 5 * cw, h - y0); g.lineTo(x0 + 3 * cw, h - y0 - 2 * ch);
  g.stroke();
  g.lineWidth = 6; g.strokeRect(x0 - 6, y0 - 6, w - 2 * x0 + 12, h - 2 * y0 + 12);
});

/** Chiếu chỉ mở: giấy vàng, hai trục gỗ, dòng chữ nguệch ngoạc và con dấu đỏ. */
const scrollTex = () => drawn('scroll', 260, 120, (g, w, h) => {
  g.lineJoin = 'round';
  g.fillStyle = '#ffe9a8'; g.strokeStyle = INK; g.lineWidth = 6;
  g.beginPath(); g.roundRect(22, 14, w - 44, h - 28, 6); g.fill(); g.stroke();
  g.fillStyle = '#f5cf6a'; g.fillRect(25, h - 34, w - 50, 14);
  for (const x of [8, w - 24]) {
    g.fillStyle = '#9a4b22'; g.beginPath(); g.roundRect(x, 4, 16, h - 8, 7); g.fill(); g.stroke();
    g.fillStyle = '#ffcf4a'; g.beginPath(); g.roundRect(x - 2, 0, 20, 10, 4); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(x - 2, h - 10, 20, 10, 4); g.fill(); g.stroke();
  }
  g.strokeStyle = '#5a3a1a'; g.lineWidth = 4; g.lineCap = 'round';
  for (let r = 0; r < 4; r++) {
    const y = 34 + r * 16;
    g.beginPath(); g.moveTo(44, y);
    for (let x = 44; x < 168; x += 10) g.lineTo(x + 5, y + ((x / 10) % 2 ? -3 : 3));
    g.stroke();
  }
  g.fillStyle = '#e8322a'; g.strokeStyle = '#7a1010'; g.lineWidth = 4;
  g.beginPath(); g.roundRect(182, 36, 46, 46, 6); g.fill(); g.stroke();
  g.strokeStyle = '#ffe2c8'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(192, 48); g.lineTo(218, 48); g.moveTo(205, 44); g.lineTo(205, 74); g.moveTo(192, 62); g.lineTo(218, 62); g.moveTo(194, 74); g.lineTo(216, 74); g.stroke();
});

/** Biển quán gỗ treo hai dây, chữ QUÁN. */
const signTex = () => drawn('sign', 220, 150, (g, w, h) => {
  g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = 6;
  g.beginPath(); g.moveTo(40, 0); g.lineTo(52, 44); g.moveTo(w - 40, 0); g.lineTo(w - 52, 44); g.stroke();
  g.strokeStyle = '#c99a5a'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(40, 0); g.lineTo(52, 44); g.moveTo(w - 40, 0); g.lineTo(w - 52, 44); g.stroke();
  g.fillStyle = '#8a4a24'; g.strokeStyle = INK; g.lineWidth = 7;
  g.beginPath(); g.roundRect(8, 40, w - 16, h - 50, 12); g.fill(); g.stroke();
  g.fillStyle = '#a65e30'; g.fillRect(14, 46, w - 28, 16);
  g.strokeStyle = '#6a3618'; g.lineWidth = 3;
  for (const y of [78, 104]) { g.beginPath(); g.moveTo(16, y); g.lineTo(w - 16, y); g.stroke(); }
  g.font = 'bold 54px "Baloo 2", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = INK; g.strokeText('QUÁN', w / 2, 96);
  g.fillStyle = '#ffd54a'; g.fillText('QUÁN', w / 2, 96);
});

// Tiện ích

const DEG = Math.PI / 180;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (u: number) => 1 - (1 - u) * (1 - u);

/** Gắn sprite vào lớp vẽ, chạy step mỗi khung theo thời gian sim tới hết dur giây, xong thì hủy sprite (giữ texture).
 *  extra: sprite thứ hai ở lớp khác (art blend thường đi kèm quầng add), hủy cùng lúc. */
function animate(stage: FxStage, layer: Container, s: Sprite, dur: number, step: (u: number, t: number) => void, extra?: [Container, Sprite | null]) {
  layer.addChild(s);
  if (extra?.[1]) extra[0].addChild(extra[1]);
  let t = 0;
  step(0, 0);
  stage.addUpdater(dt => {
    t += dt;
    const u = clamp01(t / dur);
    step(u, t);
    return u < 1;
  }, () => { s.destroy(); extra?.[1]?.destroy(); });
}

function sprite(tex: Texture, ax = 0.5, ay = 0.5, tint = 0xffffff) {
  const s = new Sprite(tex);
  s.anchor.set(ax, ay);
  s.tint = tint;
  return s;
}

/** Quầng sáng add bám theo một vật (dưới sprite art). */
function glowSprite(color: number) {
  const s = sprite(vfx('glow'), 0.5, 0.5, color);
  s.blendMode = 'add';
  return s;
}

/** Vài quả cầu sáng bay theo đường cong từ điểm p về giữa người unit (hút nộ, hút máu). */
function orbs(stage: FxStage, p: FxPoint, to: UnitView, color: number, n: number, dur: number) {
  for (let i = 0; i < n; i++) {
    const s = glowSprite(color);
    const delay = i * 0.05, side = (i % 2 ? 1 : -1) * (40 + i * 12);
    animate(stage, stage.glow, s, dur + delay, (_u, t) => {
      const u = clamp01((t - delay) / dur);
      const c = to.center();
      const e = u * u * (3 - 2 * u);
      s.x = p.x + (c.x - p.x) * e;
      s.y = p.y + (c.y - p.y) * e - Math.sin(u * Math.PI) * side;
      s.alpha = t < delay ? 0 : u < 0.85 ? 1 : (1 - u) / 0.15;
      s.scale.set(0.35 + 0.2 * Math.sin(u * Math.PI));
    });
  }
}

// Hiệu ứng

/** Võ Tòng, Đả Hổ: hổ (art) vồ ra từ nắm đấm, bay vồng tới mục tiêu, ngoạm một nhịp rồi tan thành lửa cam.
 *  params: dur (giây bay, nên bằng khoảng cách tới mốc chạm), width (bề ngang hổ, px). */
const tiger: CustomFx = (stage, ev, p, ctx, color) => {
  const c = ctx.caster;
  const fly = Number(ev.params?.dur ?? 0.14);
  const width = Number(ev.params?.width ?? 240);
  const face = c.facing;
  const from = c.hand();
  const tex = art.vo_tong_tiger;
  const g = glowSprite(color);
  const s = tex ? sprite(tex, 0.86, 0.55) : null;
  const base = tex ? width / tex.width : 1;
  const total = fly + 0.5;
  let puffs = 0;
  animate(stage, stage.glow, g, total, (_u, t) => {
    const u = clamp01(t / fly);
    const x = from.x + (p.x - from.x) * easeOut(u), y = from.y + (p.y - from.y) * u - Math.sin(u * Math.PI) * 70;
    const after = Math.max(0, t - fly);
    const bite = after > 0 ? Math.sin(Math.min(1, after / 0.12) * Math.PI) * 0.18 : 0;
    const fade = after > 0.18 ? clamp01(1 - (after - 0.18) / 0.32) : 1;
    const k = (0.45 + 0.55 * easeOut(u) + bite) * base;
    g.position.set(x - face * width * 0.35, y); g.scale.set((1.4 + bite * 2) * (0.6 + 0.4 * u)); g.alpha = 0.3 * fade;
    if (s) {
      s.position.set(x + face * after * 60, y - after * 20);
      s.scale.set(k * face, k * (1 - bite * 0.4));
      s.rotation = face * (u < 1 ? -0.18 + u * 0.18 : 0.06);
      s.alpha = fade * clamp01(t / 0.04);
    }
    // vệt lửa sau đuôi hổ trong lúc bay, rồi lửa tan khi biến mất
    if (u < 1 && t > puffs * 0.03) {
      puffs++;
      stage.sparks.burst(x - face * 60, y, { count: 2, color: 0xffd080, color2: color, frame: 'fire', speed: [30, 90], life: [0.2, 0.35], gravity: -200, size: 0.45, size2: 0.2, priority: 0 });
    }
  }, [stage.over, s]);
};

/** Lỗ Trí Thâm, Nhổ Liễu: cây liễu (art) bám theo cán thiền trượng, gốc ở dưới nắm tay, lá rụng theo đường vung.
 *  Đặt ở mốc lấy đà (t âm), sống params.dur giây. params.scale nhân chiều cao cây. */
const willow: CustomFx = (stage, ev, _p, ctx) => {
  const c = ctx.caster;
  const dur = Number(ev.params?.dur ?? 1.1);
  const tex = art.lo_tri_tham_willow;
  if (!tex) return;
  const s = sprite(tex, 0.5, 0.68);
  const grip = { x: 0, y: 0 }, tip = { x: 0, y: 0 };
  const height = c.height * 1.5 * Number(ev.params?.scale ?? 1);
  let leaves = 0;
  animate(stage, stage.over, s, dur, (u, t) => {
    let ang = -Math.PI / 2;
    if (c.puppet.hasWeapon) {
      c.puppet.weaponPoint(0, grip); c.toWorld(grip.x, grip.y, grip);
      c.puppet.weaponPoint(1, tip); c.toWorld(tip.x, tip.y, tip);
      ang = Math.atan2(tip.y - grip.y, tip.x - grip.x);
    } else {
      const h = c.hand(); grip.x = h.x; grip.y = h.y;
    }
    const grow = easeOut(clamp01(t / 0.12));
    const k = (height / tex.height) * (0.55 + 0.45 * grow);
    s.position.set(grip.x, grip.y);
    s.rotation = ang + Math.PI / 2;
    s.scale.set(k * c.facing, k);
    s.alpha = u < 0.82 ? 1 : (1 - u) / 0.18;
    if (t > leaves * 0.07 && u < 0.85) {
      leaves++;
      const r = height * 0.62;
      stage.dust.burst(grip.x + Math.cos(ang) * r, grip.y + Math.sin(ang) * r, {
        count: 1, color: 0x8fdc5a, frame: 'leaf', speed: [40, 140], life: [0.6, 1], gravity: 140, drag: 1.5, spin: [3, 7], size: 0.55, size2: 0.5, radius: 40, randomRotation: true, priority: 0
      });
    }
  });
};

/** Ngô Dụng, Trí Đa Tinh: bàn cờ tướng sáng lên trên mặt đất dưới cụm địch. params.dur. */
const board: CustomFx = (stage, ev, p, _ctx, color) => {
  const dur = Number(ev.params?.dur ?? 1.3);
  const s = sprite(boardTex(), 0.5, 0.5, color);
  s.blendMode = 'add';
  animate(stage, stage.ground, s, dur, (u) => {
    const a = u < 0.15 ? u / 0.15 : u > 0.75 ? (1 - u) / 0.25 : 1;
    s.position.set(p.x, p.feet);
    s.scale.set(1.05 + 0.1 * u, (1.05 + 0.1 * u) * 0.42);
    s.alpha = a * 0.75;
  });
};

/** Ngô Dụng: vòng hai mũi tên đổi chỗ xoay trên đầu người bị đổi. */
const swap: CustomFx = (stage, ev, p, ctx, color) => {
  const s = sprite(swapTex(), 0.5, 0.5, color);
  const u0 = p.unit;
  const dur = Number(ev.params?.dur ?? 0.8);
  animate(stage, stage.over, s, dur, (u) => {
    const h = u0 ? u0.head() : { x: p.x, y: p.y - 80 };
    s.position.set(h.x, h.y - 26 - u * 12);
    s.rotation = -u * Math.PI * 3 * ctx.caster.facing;
    const pop = u < 0.2 ? easeOut(u / 0.2) * 1.15 : 1.15 - 0.15 * clamp01((u - 0.2) / 0.2);
    s.scale.set(0.8 * pop);
    s.alpha = u > 0.75 ? (1 - u) / 0.25 : 1;
  });
};

/** Yến Thanh, Nỏ Tay: tên nỏ sáng vút từ mũi nỏ vào người địch trong một chớp. */
const bolt: CustomFx = (stage, _ev, p, ctx, color) => {
  const from = ctx.caster.weaponTip();
  const s = sprite(streakTex(), 1, 0.5, color);
  s.blendMode = 'add';
  const dx = p.x - from.x, dy = p.y - from.y, len = Math.max(20, Math.hypot(dx, dy));
  animate(stage, stage.glow, s, 0.2, (_u, t) => {
    const f = clamp01(t / 0.05);
    s.position.set(from.x + dx * f, from.y + dy * f);
    s.rotation = Math.atan2(dy, dx);
    s.scale.set(Math.min(len * f, 180) / 128, 1.6);
    s.alpha = t < 0.06 ? 1 : clamp01(1 - (t - 0.06) / 0.14);
  });
};

/** Hoa Vinh: một mũi tên vút thẳng lên trời từ cung (ba mũi bắn liền ở ba mốc lấy đà). */
const skyshot: CustomFx = (stage, _ev, p, ctx, color) => {
  const face = ctx.caster.facing;
  const s = sprite(arrowTex(), 0.5, 0.5, 0xfff4c0);
  const g = glowSprite(color);
  const a = (face > 0 ? -72 : -108) * DEG;
  animate(stage, stage.glow, g, 0.32, (u) => {
    const d = 1500 * 0.32 * u;
    g.position.set(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
    g.scale.set(0.5, 0.5); g.alpha = 1 - u;
    s.position.copyFrom(g.position);
    s.rotation = a; s.scale.set(0.8); s.alpha = 1 - u * u;
  }, [stage.over, s]);
};

/** Hoa Vinh: tên từ trời cắm xuống từng mục tiêu, cắm lại trên người một nhịp. params.delay lệch mốc giữa các mục tiêu. */
const arrowfall: CustomFx = (stage, ev, p, ctx, color) => {
  const face = ctx.caster.facing;
  const delay = Number(ev.params?.delay ?? 0) * (p.unit ? (ctx.targets.indexOf(p.unit) % 3) : 0);
  const s = sprite(arrowTex(), 0.85, 0.5, 0xfff4c0);
  const fall = 0.09;
  const sx = p.x - face * 120, sy = p.y - 440;
  const ang = Math.atan2(p.y - sy, p.x - sx);
  let landed = false;
  animate(stage, stage.over, s, delay + fall + 0.4, (_u, t) => {
    const lt = t - delay;
    const u = clamp01(lt / fall);
    s.visible = lt >= 0;
    s.position.set(sx + (p.x - sx) * u, sy + (p.y - sy) * u);
    s.rotation = ang;
    s.scale.set(0.95);
    s.alpha = lt < fall + 0.25 ? 1 : clamp01(1 - (lt - fall - 0.25) / 0.15);
    if (u >= 1 && !landed) {
      landed = true;
      stage.sprites.play('flare', p.x, p.y, { tint: color, dur: 0.22, sx0: 0.3, sy0: 0.15, sx1: 1.3, sy1: 0.5, a0: 0.9 });
      stage.sparks.burst(p.x, p.y, { count: 5, color: 0xffffff, color2: color, frame: 'spark', speed: [200, 520], life: [0.12, 0.26], angle: ang + Math.PI, spread: 1.4, gravity: 900, stretch: 0.8, size: 0.5, priority: 2 });
    }
  });
};

/** Tống Giang, Chiêu An: chiếu chỉ mở ra trên đầu, con dấu đỏ đóng xuống ở mốc chạm, rồi cuộn bay lên. params.dur, params.stamp
 *  (giây kể từ lúc hiện tới lúc đóng dấu). */
const scroll: CustomFx = (stage, ev, p, _ctx, color) => {
  const dur = Number(ev.params?.dur ?? 1.2);
  const stampAt = Number(ev.params?.stamp ?? 0.3);
  const s = sprite(scrollTex(), 0.5, 0.5);
  const g = glowSprite(color);
  let stamped = false;
  animate(stage, stage.glow, g, dur, (u, t) => {
    const open = easeOut(clamp01(t / 0.2));
    const out = clamp01((u - 0.78) / 0.22);
    const y = p.y - out * 90;
    s.position.set(p.x, y);
    s.scale.set(0.05 + 0.85 * open, 0.85);
    s.alpha = 1 - out;
    g.position.set(p.x, y); g.scale.set(3.2 * open, 1.8 * open); g.alpha = 0.18 * (1 - out);
    if (!stamped && t >= stampAt) {
      stamped = true;
      stage.sprites.play('ring', p.x + 46, y, { tint: 0xff4a3a, dur: 0.3, sx0: 0.2, sx1: 1.1, a0: 0.9 });
      stage.sparks.burst(p.x + 46, y, { count: 8, color: 0xffffff, color2: color, frame: 'star', speed: [120, 300], life: [0.25, 0.45], gravity: 200, size: 0.5, size2: 0.1, priority: 1 });
    }
  }, [stage.over, s]);
};

/** Thời Thiên, Trộm Gà: con gà (art) bật ra từ mục tiêu, nhảy cẫng chạy về người trộm rồi bị nhét vào túi. */
const chicken: CustomFx = (stage, ev, p, ctx) => {
  const c = ctx.caster;
  const dur = Number(ev.params?.dur ?? 0.55);
  const tex = art.thoi_thien_chicken;
  stage.dust.burst(p.x, p.y, { count: 6, color: 0xfff1d8, frame: 'feather', speed: [120, 320], life: [0.6, 1], angle: -Math.PI / 2, spread: 3, gravity: 160, drag: 2, spin: [3, 8], size: 0.6, size2: 0.6, priority: 0 });
  if (!tex) return;
  const s = sprite(tex, 0.5, 0.9);
  const width = Number(ev.params?.width ?? 110);
  const base = width / tex.width;
  const y0 = p.feet - 10;
  animate(stage, stage.over, s, dur, (u) => {
    const tx = c.root.x + c.body.x, ty = c.root.y - 6;
    const dir = tx >= p.x ? 1 : -1;
    const x = p.x + (tx - p.x) * u, y = y0 + (ty - y0) * u - Math.abs(Math.sin(u * Math.PI * 4)) * 34 - Math.sin(u * Math.PI) * 60;
    const pop = u < 0.12 ? easeOut(u / 0.12) : 1;
    const shrink = u > 0.8 ? 1 - (u - 0.8) / 0.2 * 0.8 : 1;
    s.position.set(x, y);
    s.scale.set(base * pop * shrink * dir, base * pop * shrink);
    s.rotation = Math.sin(u * Math.PI * 8) * 0.15;
    s.alpha = u > 0.85 ? (1 - u) / 0.15 : 1;
  });
};

/** Thời Thiên: nộ bị trộm, mấy quả cầu đỏ bay từ mục tiêu về người trộm. */
const rageSteal: CustomFx = (stage, ev, p, ctx, color) => {
  orbs(stage, p, ctx.caster, color, Number(ev.count ?? 5), Number(ev.dur ?? 0.45));
};

/** Tôn Nhị Nương, Bánh Bao Nhân: bánh bao khổng lồ có mặt (art) bay vồng tới mục tiêu, đè bẹp một cái rồi nảy lên
 *  mờ dần. params.dur (giây bay, nên bằng khoảng cách tới mốc chạm), width. */
const bun: CustomFx = (stage, ev, p, ctx, color) => {
  const c = ctx.caster;
  const fly = Number(ev.params?.dur ?? 0.18);
  const width = Number(ev.params?.width ?? 140);
  const from = c.head();
  const tex = art.ton_nhi_nuong_bun;
  const g = glowSprite(color);
  // Vỏ bánh màu kem: bloom của tuyệt kỹ (ngưỡng 0,72) thổi thành mảng trắng, nên hạ sáng bằng tint.
  const s = tex ? sprite(tex, 0.5, 0.75, 0xb4a89c) : null;
  const base = tex ? width / tex.width : 1;
  let squashed = false;
  animate(stage, stage.glow, g, fly + 0.6, (_u, t) => {
    const u = clamp01(t / fly);
    const after = Math.max(0, t - fly);
    const x = from.x + (p.x - from.x) * u;
    const y = from.y + (p.y - from.y) * u - Math.sin(u * Math.PI) * 170 - (after > 0 ? Math.sin(Math.min(1, after / 0.35) * Math.PI) * 50 : 0);
    const sq = after > 0 ? Math.max(0, 1 - after / 0.18) : 0;
    const fade = after > 0.3 ? clamp01(1 - (after - 0.3) / 0.3) : 1;
    g.position.set(x, y - 20); g.scale.set(1.2); g.alpha = 0.1 * fade;
    if (s) {
      s.position.set(x, y);
      s.scale.set(base * (1 + sq * 0.35) * c.facing, base * (1 - sq * 0.3));
      s.rotation = u < 1 ? u * Math.PI * 2 * c.facing : 0;
      s.alpha = fade;
    }
    if (u >= 1 && !squashed) {
      squashed = true;
      stage.dust.burst(p.x, p.y, { count: 6, color: 0xfff6e6, frame: 'dust', speed: [60, 160], life: [0.5, 0.8], gravity: -60, size: 0.9, size2: 1.6, alpha: 0.6, priority: 0 });
    }
  }, [stage.over, s]);
};

/** Tôn Nhị Nương: tim hồng bay vòng quanh đầu người bị mê hoặc. count tim, dur giây. */
const hearts: CustomFx = (stage, ev, p, _ctx) => {
  const n = ev.count ?? 4, dur = ev.dur ?? 1.1;
  const u0 = p.unit;
  for (let i = 0; i < n; i++) {
    const s = sprite(heartTex(), 0.5, 0.5);
    const ph = (i / n) * Math.PI * 2, delay = i * 0.06;
    animate(stage, stage.over, s, dur + delay, (_u, t) => {
      const u = clamp01((t - delay) / dur);
      const h = u0 ? u0.head() : { x: p.x, y: p.y - 80 };
      const a = ph + u * Math.PI * 2.4;
      s.position.set(h.x + Math.cos(a) * 46, h.y - 10 + Math.sin(a) * 14 - u * 30);
      const pop = u < 0.15 ? easeOut(u / 0.15) : 1;
      s.scale.set(0.55 * pop * (1 + 0.12 * Math.sin(t * 18)));
      s.alpha = t < delay ? 0 : u > 0.75 ? (1 - u) / 0.25 : 1;
    });
  }
};

/** Cố Đại Tẩu, Quán Mẫu Đại: biển quán rơi từ trời xuống cắm sau lưng, nảy một cái, đứng tới hết chiêu. params.dur. */
const sign: CustomFx = (stage, ev, p, ctx) => {
  const dur = Number(ev.params?.dur ?? 1.5);
  const s = sprite(signTex(), 0.5, 1);
  const c = ctx.caster;
  const top = p.feet - c.height * 0.5;
  let landed = false;
  animate(stage, stage.ground, s, dur, (u, t) => {
    const f = clamp01(t / 0.16);
    const bounce = t > 0.16 ? Math.sin(clamp01((t - 0.16) / 0.2) * Math.PI) * 18 : 0;
    s.position.set(p.x, top - 360 * (1 - f * f) - bounce);
    s.scale.set(0.9);
    s.rotation = (1 - f) * 0.3 * c.facing + (t > 0.16 ? Math.sin((t - 0.16) * 20) * 0.04 * Math.max(0, 1 - (t - 0.16) * 3) : 0);
    s.alpha = u > 0.85 ? (1 - u) / 0.15 : clamp01(t / 0.05);
    if (f >= 1 && !landed) {
      landed = true;
      stage.dust.burst(p.x, p.feet, { count: 8, color: 0xa99cb8, frame: 'dust', speed: [80, 220], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 3, flat: 0.35, gravity: -40, size: 0.8, size2: 1.6, alpha: 0.7, priority: 0 });
    }
  });
};

/** Cố Đại Tẩu: dấu tức giận đập nhịp trên đầu người bị khiêu khích. */
const anger: CustomFx = (stage, ev, p, _ctx) => {
  const dur = ev.dur ?? 1.2;
  const u0 = p.unit;
  const s = sprite(angerTex(), 0.5, 0.5);
  animate(stage, stage.over, s, dur, (u, t) => {
    const h = u0 ? u0.head() : { x: p.x, y: p.y - 80 };
    s.position.set(h.x + 24, h.y - 6);
    const beat = 1 + 0.25 * Math.max(0, Math.sin(t * 16));
    s.scale.set(0.6 * beat * (u < 0.1 ? easeOut(u / 0.1) : 1));
    s.alpha = u > 0.8 ? (1 - u) / 0.2 : 1;
  });
};

// Chiêu Siêu Việt

/** Lỗ Trí Thâm, Đại Náo Ngũ Đài: bàn tay tượng Phật bằng đá (art) chúc ngón xuống, từ trời đè xuống điểm đặt sau
 *  params.fall giây (đặt bằng khoảng từ mốc gọi tới mốc chạm), lún nhẹ, giữ một nhịp rồi rạn và mờ. Bóng tối trên mặt đất
 *  lớn dần trong lúc rơi. params.fall, params.dur, params.height (cao bàn tay so với chiều cao tướng). */
const palm: CustomFx = (stage, ev, p, ctx) => {
  const tex = art['transcend_b/lo_tri_tham_palm'];
  const fall = Number(ev.params?.fall ?? 0.2), dur = Number(ev.params?.dur ?? 0.85);
  const h = ctx.caster.height * Number(ev.params?.height ?? 1.5);
  const shadow = sprite(vfx('glow'), 0.5, 0.5, 0x2a2030);
  shadow.alpha = 0;
  let landed = false;
  const s = tex ? sprite(tex, 0.5, 0.03) : null;
  const k = tex ? h / tex.height : 1;
  animate(stage, stage.ground, shadow, dur, (u, t) => {
    const f = clamp01(t / fall);
    const fade = u > 0.75 ? (1 - u) / 0.25 : 1;
    shadow.position.set(p.x, p.feet);
    shadow.scale.set(1.2 + 1.4 * f, (1.2 + 1.4 * f) * 0.3);
    shadow.alpha = 0.55 * f * fade;
    if (s) {
      // bàn tay lật ngược (ngón chúc xuống), neo ở đầu ngón: cổ tay cắt phẳng nằm phía trên
      const sink = t > fall ? Math.sin(clamp01((t - fall) / 0.16) * Math.PI) * 10 : 0;
      s.position.set(p.x, p.feet - 6 - (1 - f * f) * 520 + sink);
      s.rotation = Math.PI;
      s.scale.set(k * (t > fall ? 1.04 : 1), k * (t > fall ? 0.96 : 1));
      s.alpha = clamp01(t / 0.05) * fade;
    }
    if (!landed && t >= fall) {
      landed = true;
      stage.dust.burst(p.x, p.feet - 6, {
        count: 6, color: 0x9a8c7c, frame: 'rock2', speed: [200, 420], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 1.8,
        gravity: 1700, spin: [5, 12], size: 0.8, size2: 0.8, floor: p.feet + 4, priority: 1
      });
    }
  }, [stage.over, s]);
};

// VFX v2: sinh vật, vật bay, luồng, tia nối, vật rơi bằng vật liệu
// Dùng trong timelineV2 của tuyệt kỹ phe, đăng ký dưới tên x_<heroId>_v2* ở cuối file. Mảnh riêng ls_* ở
// art/vfx/v2/luongson/frames.json (sheet nền đen, đơn sắc). Chưa có atlas v2 (stage.v2 null) thì bỏ qua: timelineV2
// chỉ chạy khi v2 bật.

const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const str = (ev: FxEvent, k: string, d: string) => { const v = ev.params?.[k]; return typeof v === 'string' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Điểm trên một đơn vị theo tên: center, feet, head, hand, weapon. */
function spot(u: UnitView, at: string) {
  switch (at) {
    case 'feet': return { x: u.root.x, y: u.root.y - 4 };
    case 'head': return u.head();
    case 'hand': return u.hand();
    case 'weapon': return u.weaponTip();
    default: return u.center();
  }
}

/** Danh sách đích: mục tiêu còn sống (hoặc đồng minh khi params.side là allies); trống thì một điểm trước mặt. */
function ends(ctx: CastCtx, p: FxPoint, ev: FxEvent, aim = str(ev, 'aim', 'center')) {
  const pool = str(ev, 'side', 'targets') === 'allies' ? ctx.allies : ctx.targets;
  const list = pool.filter(u => u.alive).slice(0, num(ev, 'max', 5));
  return list.length ? list.map(u => ({ ...spot(u, aim), unit: u as UnitView | null })) : [{ x: p.x + ctx.caster.facing * 320, y: p.y, unit: null as UnitView | null }];
}

/**
 * Vật bay (sinh vật, binh khí, quả cầu) từ người ra chiêu tới từng đích theo cung, đầu xoay theo hướng bay, kéo vệt.
 * params: frame, ramp, from (hand|weapon|center|head|feet), aim, side, max, fly (giây), arc (px vồng), size, inten,
 * spin (rad/giây; khác 0 thì quay tròn thay vì theo hướng bay), over (giây lao tiếp sau khi tới), trail (giây giữa hai
 * mảnh vệt, 0 tắt), trailFrame, trailSize, trailRamp, trailInten, stagger (giây lệch giữa các đích), ink (bóng mực dưới đất
 * theo vật), back, up (px lùi điểm xuất phát ra sau lưng và lên trên).
 */
function lsFly(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const frame = str(ev, 'frame', 'dot');
  // Mảnh của atlas (ls32_*, ls35_*) bay bằng V2Fx thứ hai; vệt và bóng vẫn dùng atlas v2 chung.
  const v = pickV(stage, frame), base = stage.v2;
  if (!v || !base) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const T = num(ev, 'fly', 0.3), arc = num(ev, 'arc', 60), size = num(ev, 'size', 120), inten = num(ev, 'inten', 1.2);
  const spin = num(ev, 'spin', 0) * ctx.caster.facing, over = num(ev, 'over', 0.12), trail = num(ev, 'trail', 0.025), stagger = num(ev, 'stagger', 0.04);
  const tFrame = str(ev, 'trailFrame', 'puff'), tSize = num(ev, 'trailSize', size * 0.45);
  const tRamp = v.ramp(str(ev, 'trailRamp', '') || undefined, color);
  const src0 = spot(ctx.caster, str(ev, 'from', 'hand'));
  // back, up: lùi điểm xuất phát ra sau lưng và lên trên (px), để vật bay qua đầu người ra chiêu khi đã áp sát mục tiêu.
  const src = { x: src0.x - ctx.caster.facing * num(ev, 'back', 0), y: src0.y - num(ev, 'up', 0) };
  const tInten = num(ev, 'trailInten', inten * 0.7);
  const ink = ev.params?.ink === true;
  ends(ctx, p, ev).forEach((e, j) => {
    const delay = (ev.delay ?? 0) + j * stagger;
    const g = arc ? (8 * arc) / (T * T) : 0;
    const vx = (e.x - src.x) / T, vy = (e.y - src.y - 0.5 * g * T * T) / T;
    const life = T + over;
    const el = v.spawn(src.x, src.y, {
      frame, ramp, size, dur: life, delay, inten, inten2: inten * 0.9, vx, vy, ay: g, from: 0.5, to: 1, grow: 0.45,
      fadeIn: 0.12, fadeAt: Math.min(0.95, (T / life) * 0.92), soft: 0.32, spin, nvx: -1.8, nvy: 0.1, streak: 0.55, flipY: vx < 0
    });
    if (!el) return;
    el.rotVel = spin === 0;
    if (!trail && !ink) return;
    const feet0 = ctx.caster.root.y, feet1 = e.unit ? e.unit.root.y : feet0;
    const shadow = ink ? base.spawn(src.x, feet0, { frame: 'puff', ramp: 'ink', size: size * 0.8, flat: 0.3, dur: life, delay, alpha: 0.3, layer: 'ink', fadeIn: 0.15, fadeAt: 0.7 }) : null;
    let t = -delay, acc = 0;
    stage.addUpdater(dt => {
      t += dt;
      if (t < 0) return true;
      if (t > life || !el.live) return false;
      if (shadow?.live) { shadow.x = el.x; shadow.y = feet0 + (feet1 - feet0) * Math.min(1, t / T); }
      acc += dt;
      while (trail && t < T && acc >= trail) {
        acc -= trail;
        base.spawn(el.x - el.vx * 0.03 + rnd(-8, 8), el.y - el.vy * 0.03 + rnd(-8, 8), {
          frame: tFrame, ramp: tRamp, size: tSize * rnd(0.7, 1.2), dur: rnd(0.25, 0.4), inten: tInten, inten2: tInten * 0.6,
          vx: -el.vx * 0.12 + rnd(-30, 30), vy: -el.vy * 0.12 - 30, drag: 2, from: 0.8, to: 1.3, grow: 0.5, fadeIn: 0.05, fadeAt: 0.25,
          soft: 0.4, rot: rnd(0, 6.28), nvy: -1, ns: 1.3
        });
      }
      return true;
    });
  });
}

/**
 * Luồng mảnh nhỏ bay từ người ra chiêu tới từng đích (vệt sáng, lá, cánh), đầu theo vận tốc, tan khi tới.
 * params: frame, ramp, from, aim, side, max, count (mỗi đích), rate (giây giữa hai mảnh), fly, arc (px, hai phía ngẫu nhiên),
 * size, inten, spread, stretch, layer, spin.
 */
function lsStream(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const frame = str(ev, 'frame', 'streak');
  const v = pickV(stage, frame);
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const n = num(ev, 'count', 5), rate = num(ev, 'rate', 0.04), fly = num(ev, 'fly', 0.25), arc = num(ev, 'arc', 30);
  const size = num(ev, 'size', 80), inten = num(ev, 'inten', 1.25), spread = num(ev, 'spread', 26), stretch = num(ev, 'stretch', 1);
  const spin = num(ev, 'spin', 0), layer = str(ev, 'layer', 'glow') as 'glow' | 'ground';
  const src = spot(ctx.caster, str(ev, 'from', 'center'));
  ends(ctx, p, ev).forEach((e, j) => {
    for (let i = 0; i < n; i++) {
      const T = fly * rnd(0.85, 1.15);
      const sx = src.x + rnd(-0.5, 0.5) * spread, sy = src.y + rnd(-0.5, 0.5) * spread;
      const tx = e.x + rnd(-14, 14), ty = e.y + rnd(-14, 14);
      const g = arc ? (8 * arc) / (T * T) * rnd(0.5, 1.5) * (Math.random() < 0.5 ? 1 : -1) : 0;
      const vx = (tx - sx) / T, vy = (ty - sy - 0.5 * g * T * T) / T;
      const el = v.spawn(sx, sy, {
        frame, ramp, size: size * rnd(0.75, 1.25), stretch, dur: T, delay: (ev.delay ?? 0) + j * 0.03 + i * rate,
        inten, inten2: inten * 0.85, vx, vy, ay: g, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.7, soft: 0.3,
        spin, nvx: -2.4, nvy: 0.3, streak: 0.8, layer, flipY: vx < 0
      });
      if (el) el.rotVel = spin === 0;
    }
  });
}

/**
 * Tia nối người ra chiêu với từng đích: chuỗi đoạn dải hiện dần từ gốc tới đích, thớ cuộn theo hướng đánh, tan từ gốc.
 * params: ramp, from, aim, side, max, width, dur, seg, inten, sag (px võng lên), core (lõi mảnh sáng hơn, mặc định có).
 */
function lsTether(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const W = num(ev, 'width', 40), dur = num(ev, 'dur', 0.5), N = num(ev, 'seg', 7), inten = num(ev, 'inten', 1.15), sag = num(ev, 'sag', 0);
  const core = ev.params?.core !== false;
  const src = spot(ctx.caster, str(ev, 'from', 'center'));
  for (const e of ends(ctx, p, ev)) {
    const pt = (q: number) => ({ x: src.x + (e.x - src.x) * q, y: src.y + (e.y - src.y) * q - Math.sin(q * Math.PI) * sag });
    for (let i = 0; i < N; i++) {
      const a = pt(i / N), b = pt((i + 1) / N);
      const L = Math.hypot(b.x - a.x, b.y - a.y) * 1.35, rot = Math.atan2(b.y - a.y, b.x - a.x);
      const delay = (ev.delay ?? 0) + i * 0.022;
      for (const [w, k] of core ? [[W, 1], [W * 0.32, 1.3]] as const : [[W, 1]] as const) {
        const el = v.spawn((a.x + b.x) / 2, (a.y + b.y) / 2, { frame: 'band', ramp, size: 128, dur: dur - i * 0.02, delay, inten: inten * k, inten2: inten * k * 0.7, from: 1, to: 1, rot, fadeIn: 0.1, fadeAt: 0.45 - i * 0.02, soft: 0.35, nvx: -3.2, nvy: 0.2, ns: 1.4, streak: 0.9 });
        if (el) { el.w0 = el.w1 = L; el.h0 = w * 0.4; el.h1 = w; el.grow = 0.25; }
      }
    }
  }
}

/**
 * Mưa vật rơi xuống từng đích (tên): mỗi đích count vật rơi lệch nhau gap giây, chạm thì chớp nhỏ, vòng sóng, tia văng,
 * nên nhiều nhịp trúng nhìn thấy được (chỉ hình, số bay vẫn theo sim). params: frame, ramp, side, max, count, gap, fall
 * (giây rơi), height (px), slant (px lệch ngang lúc bắt đầu, ngược hướng mặt), size, inten, scatter (px rải quanh chân),
 * splash (cỡ chớp chạm, 0 tắt), rotTan (độ cộng vào hướng bay của mảnh), aim (center: cắm vào thân, feet: cắm đất).
 */
function lsRain(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const frame = str(ev, 'frame', 'streak'), ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const n = num(ev, 'count', 3), gap = num(ev, 'gap', 0.08), fall = num(ev, 'fall', 0.12), H = num(ev, 'height', 460);
  const slant = -num(ev, 'slant', 120) * ctx.caster.facing, size = num(ev, 'size', 150), inten = num(ev, 'inten', 1.3);
  const scatter = num(ev, 'scatter', 30), splash = num(ev, 'splash', 90), rotTan = num(ev, 'rotTan', 0) * DEG;
  const body = str(ev, 'aim', 'center') === 'center';
  ends(ctx, p, ev, 'feet').forEach((e, j) => {
    for (let i = 0; i < n; i++) {
      const tx = e.x + rnd(-1, 1) * scatter, feet = e.y + rnd(-0.3, 0.3) * scatter;
      const hitY = e.unit && body ? feet - e.unit.height * rnd(0.3, 0.55) : feet;
      const sx = tx + slant, sy = hitY - H;
      const delay = (ev.delay ?? 0) + j * 0.03 + i * gap + rnd(0, gap * 0.4);
      const el = v.spawn(sx, sy, { frame, ramp, size, dur: fall + 0.05, delay, inten, inten2: inten, vx: -slant / fall, vy: H / fall, from: 0.8, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.85, soft: 0.28, nvx: -3, streak: 1, flipY: slant > 0 });
      if (el) { el.rotVel = true; el.rotTan = rotTan; }
      if (!splash) continue;
      const at = delay + fall;
      v.spawn(tx, hitY, { frame: 'dot', ramp, size: splash, dur: 0.22, delay: at, inten: inten * 0.95, inten2: 0.7, from: 0.4, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4, nvy: -1.2 });
      v.spawn(tx, feet, { frame: 'ring', ramp, size: splash * 1.4, flat: 0.4, dur: 0.4, delay: at, inten: inten * 0.8, inten2: 0.5, from: 0.25, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
      v.spawn(tx, feet, { frame: 'puff', ramp: 'ink', size: splash * 1.2, flat: 0.4, dur: 0.6, delay: at, alpha: 0.22, layer: 'ink', from: 0.5, to: 1.1, fadeIn: 0.05, fadeAt: 0.4 });
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + rnd(-1.1, 1.1), sp = rnd(180, 420);
        const s = v.spawn(tx, hitY, { frame: 'streak', ramp, size: 38, stretch: 1.4, dur: rnd(0.18, 0.3), delay: at, inten: inten * 1.1, inten2: 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: 900, drag: 2, from: 1, to: 0.5, fadeIn: 0.02, fadeAt: 0.4, soft: 0.2, nvx: -2 });
        if (s) s.rotVel = true;
      }
    }
  });
}

/** Vật bắn vút lên trời từ điểm đặt, kéo vệt sáng. params: frame, ramp, size, angle (độ ngả về trước so với thẳng đứng), speed, inten. */
function lsShootUp(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const face = ctx.caster.facing, delay = ev.delay ?? 0;
  const a = -Math.PI / 2 + face * num(ev, 'angle', 18) * DEG, sp = num(ev, 'speed', 1500), size = num(ev, 'size', 130), inten = num(ev, 'inten', 1.3);
  const el = v.spawn(p.x, p.y, { frame: str(ev, 'frame', 'streak'), ramp, size, dur: 0.34, delay, inten, inten2: inten, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, from: 0.7, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.6, soft: 0.28, nvx: -3, streak: 1 });
  if (el) el.rotVel = true;
  const tr = v.spawn(p.x, p.y, { frame: 'streak', ramp, size: size * 1.6, stretch: 0.6, dur: 0.3, delay, inten: inten * 0.8, inten2: 0.5, vx: Math.cos(a) * sp * 0.7, vy: Math.sin(a) * sp * 0.7, from: 0.4, to: 1.2, grow: 0.4, fadeIn: 0.05, fadeAt: 0.35, soft: 0.35, nvx: -3, streak: 1 });
  if (tr) tr.rotVel = true;
  v.spawn(p.x, p.y, { frame: 'dot', ramp, size: 80, dur: 0.18, delay, inten: 1.1, from: 0.4, to: 1, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
}

/**
 * Sét đánh nhiều nhịp: mỗi mốc trong params.times (giây, chuỗi số cách dấu phẩy) một cột sáng mảnh từ trời xuống từng đích,
 * chớp ở chân, vòng điện dưới đất ở nhịp đầu và nhịp cuối. params: ramp, side, max, times, height, width, inten.
 */
function lsStrikes(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const times = str(ev, 'times', '0').split(',').map(Number);
  const H = num(ev, 'height', 420), W = num(ev, 'width', 1), inten = num(ev, 'inten', 1.3);
  ends(ctx, p, ev, 'feet').forEach((e, j) => {
    times.forEach((t0, i) => {
      const d = (ev.delay ?? 0) + t0 + j * 0.035;
      const x = e.x + rnd(-14, 14);
      v.spawn(x, e.y - H / 2, { frame: 'streak', ramp, size: H, stretch: 0.55 * W, dur: 0.2, delay: d, inten, inten2: 0.8, rot: Math.PI / 2, from: 0.9, to: 1.05, grow: 0.1, fadeIn: 0.01, fadeAt: 0.25, soft: 0.25, nvx: -5, streak: 1 });
      v.spawn(x, e.y - H / 2, { frame: 'streak', ramp, size: H, stretch: 1.6 * W, dur: 0.26, delay: d, inten: inten * 0.55, inten2: 0.4, rot: Math.PI / 2, from: 0.8, to: 1.1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4, nvx: -4, streak: 1 });
      v.spawn(x, e.y - 8, { frame: 'dot', ramp, size: 70, dur: 0.2, delay: d, inten: inten * 0.6, inten2: 0.4, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
      if (i === 0 || i === times.length - 1) v.spawn(x, e.y, { frame: 'flameRing', ramp, size: 170, flat: 0.4, dur: 0.6, delay: d, inten: 1.0, inten2: 0.6, from: 0.3, to: 1.1, grow: 0.35, spin: 3, fadeIn: 0.02, fadeAt: 0.35, soft: 0.3, layer: 'ground', nvx: 0.6 });
    });
  });
}

// Lư Tuấn Nghĩa, Đới Tông, Hỗ Tam Nương, An Đạo Toàn
// Atlas riêng public/vfx/p32_luongson/ (kỳ lân, thần mã, lá giáp mã, thòng lọng), cùng mã hóa với atlas v2 (R cường độ,
// G hình), đóng bằng art/vfx/p32_luongson/build.py từ sheet nền đen. Không thêm mảnh vào atlas v2 dùng chung (hợp đồng
// ): Mỗi FxStage có một V2Fx thứ hai dùng atlas này cùng nhiễu, dải màu của atlas v2; lưới chỉ vẽ khi có mảnh sống
// (thêm tối đa 1 draw call mỗi lớp lúc hiện), updater tự dừng khi hết mảnh.

// Gói nạp theo trận (vfx/packs.ts); chưa có atlas thì bỏ phần sinh vật, còn phần v2 chung.
let p32: V2Atlas | null = null;
atlasPack('/vfx/p32_luongson/atlas', a => { p32 = a; });

const p32fx = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
/** V2Fx của atlas trên stage này (tạo lười), chạy theo thời gian sim. null khi v2 tắt hoặc atlas chưa nạp. */
function ls32(stage: FxStage): V2Fx | null {
  const base = stage.v2;
  if (!base || !p32) return null;
  let s = p32fx.get(stage);
  if (!s) {
    const tex = { main: p32.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: p32.frames, meta: {} } as unknown as V2Tex;
    s = { fx: stage.v2With(tex, 48), run: false };
    p32fx.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); return st.fx.count > 0; }, () => { st.run = false; st.fx.clear(); });
  }
  return st.fx;
}

const clampN = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Góc xoay và cờ lật cho một mảnh vẽ nhìn sang phải đi theo hướng (dx, dy): giữ nằm ngang, nghiêng tối đa tilt rad. */
function faceRot(dx: number, dy: number, fallback: number, tilt = 0.4) {
  const dir = Math.abs(dx) > 4 ? Math.sign(dx) : fallback;
  const a = clampN(Math.atan2(dy, Math.abs(dx) || 1), -tilt, tilt);
  return { dir, rot: dir > 0 ? a : Math.PI - a, flipY: dir < 0 };
}

/**
 * Sinh vật chạy (kỳ lân, thần mã) bằng mảnh atlas, phi nước đại (nảy nhịp), kéo vệt sáng và bóng mực dưới đất.
 * path row: chạy ngang qua mục tiêu chính theo hướng mặt, đi qua mục tiêu đúng giữa đời (đặt sự kiện ở t = -dur/2 thì qua
 * mục tiêu đúng mốc chạm); path aim: từ sau lưng người ra chiêu lao tới cụm mục tiêu, tới nơi ở phần reach của đời rồi lao
 * tiếp. params: frame, ramp, dur, span (px, row), lift (phần chiều cao mục tiêu), back (px, aim), reach, size, inten, bob
 * (px nảy), trail (giây giữa hai vệt, 0 tắt), fadeAt (phần đời bắt đầu tan).
 */
function lsRun(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base) return;
  const c = ctx.caster, face = c.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const dur = num(ev, 'dur', 0.5), size = num(ev, 'size', 300), inten = num(ev, 'inten', 1.05), bob = num(ev, 'bob', 10), trail = num(ev, 'trail', 0.03);
  const live = ctx.targets.filter(u => u.alive);
  let sx: number, sy: number, ex: number, ey: number;
  if (str(ev, 'path', 'row') === 'row') {
    const t0 = live[0];
    const tx = t0 ? t0.root.x : p.x + face * 260, ty = t0 ? t0.root.y - t0.height * num(ev, 'lift', 0.42) : c.root.y - c.height * 0.42;
    const span = num(ev, 'span', 560);
    sx = tx - face * span / 2; ex = tx + face * span / 2; sy = ey = ty;
  } else {
    sx = c.root.x - face * num(ev, 'back', 120); sy = c.root.y - c.height * num(ev, 'lift', 0.45);
    let tx = p.x + face * 400, ty = sy;
    if (live.length) { tx = live.reduce((s, u) => s + u.root.x, 0) / live.length; ty = live.reduce((s, u) => s + u.root.y - u.height * 0.45, 0) / live.length; }
    const k = 1 / Math.max(0.3, num(ev, 'reach', 0.75));
    ex = sx + (tx - sx) * k; ey = sy + (ty - sy) * k;
  }
  const dx = ex - sx, dy = ey - sy;
  const f = faceRot(dx, dy, face);
  const delay = ev.delay ?? 0;
  const vx = dx / dur, vy = dy / dur;
  const el = v.spawn(sx, sy, {
    frame: str(ev, 'frame', 'ls32_qilin'), ramp, size, dur, delay, inten, inten2: inten * 0.85, vx, vy, from: 0.8, to: 1.05, grow: 0.25,
    fadeIn: 0.14, fadeAt: num(ev, 'fadeAt', 0.7), soft: 0.3, rot: f.rot, flipY: f.flipY, nvx: -1.4, nvy: 0.1, streak: 0.45
  });
  if (!el) return;
  const shadow = base.spawn(sx, sy + size * 0.32, { frame: 'puff', ramp: 'ink', size: size * 0.8, flat: 0.26, dur, delay, alpha: 0.28, layer: 'ink', fadeIn: 0.15, fadeAt: 0.7, vx, vy });
  void shadow;
  let t = -delay, acc = 0;
  const w = Math.PI * 2 / 0.22;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    if (t > dur || !el.live) return false;
    // nảy theo nhịp phi (đổi vận tốc dọc quanh vận tốc gốc)
    el.vy = vy - bob * w * Math.sin(w * t);
    acc += dt;
    while (trail && acc >= trail) {
      acc -= trail;
      const s = base.spawn(el.x - f.dir * size * 0.3 + rnd(-10, 10), el.y + rnd(-size * 0.12, size * 0.12), {
        frame: 'streak', ramp, size: size * rnd(0.4, 0.6), stretch: 0.45, dur: rnd(0.22, 0.32), inten: inten * 0.8, inten2: 0.5,
        vx: -vx * 0.12, vy: 0, from: 0.7, to: 1.1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, rot: f.rot, flipY: f.flipY, nvx: -3, streak: 1
      });
      void s;
    }
    return true;
  });
}

/**
 * Lá giáp mã (Đới Tông) bay từ tay người ra chiêu dán vào chân từng đích, phấp phới một lúc rồi tan. side self thì hiện
 * ngay ở hai chân người ra chiêu (vỗ giáp mã). params: side (self, allies, targets), fly, stick, size, ramp, inten, max.
 */
function lsCharms(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage);
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const fly = num(ev, 'fly', 0.22), stick = num(ev, 'stick', 0.9), size = num(ev, 'size', 62), inten = num(ev, 'inten', 1.1);
  const delay0 = ev.delay ?? 0;
  const c = ctx.caster;
  const pin = (u: UnitView, d: number, side: number) => {
    const x = u.root.x + side * u.height * 0.09, y = u.root.y - u.height * 0.17;
    v.spawn(x, y, { frame: 'ls32_charm', ramp, size, dur: stick, delay: d, inten, inten2: inten * 0.8, from: 1.4, to: 1, grow: 0.15, fadeIn: 0.05, fadeAt: 0.6, soft: 0.3, rot: side * 0.18, spin: side * 0.15, unit: u, nvy: -1.2 });
  };
  if (str(ev, 'side', 'self') === 'self') {
    pin(c, delay0, c.facing);
    if (ev.params?.both !== false) pin(c, delay0 + 0.07, -c.facing);
    return;
  }
  const pool = (str(ev, 'side', 'allies') === 'allies' ? ctx.allies : ctx.targets).filter(u => u.alive).slice(0, num(ev, 'max', 5));
  const src = c.hand();
  pool.forEach((u, j) => {
    const d = delay0 + j * 0.04;
    const tx = u.root.x, ty = u.root.y - u.height * 0.2;
    const g = 8 * 60 / (fly * fly);
    const vx = (tx - src.x) / fly, vy = (ty - src.y - 0.5 * g * fly * fly) / fly;
    const el = v.spawn(src.x, src.y, { frame: 'ls32_charm', ramp, size: size * 0.8, dur: fly, delay: d, inten, inten2: inten, vx, vy, ay: g, from: 0.6, to: 1, grow: 0.4, fadeIn: 0.1, fadeAt: 0.95, soft: 0.3, spin: 9 * c.facing });
    void el;
    pin(u, d + fly, j % 2 ? -1 : 1);
  });
}

/** Vệt tốc chạy ngược sau lưng từng đích trong dur giây (cả đội tăng tốc). params: side, dur, rate, size, ramp, inten, max. */
function lsSpeed(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const D = num(ev, 'dur', 1.0), rate = num(ev, 'rate', 0.07), size = num(ev, 'size', 120), inten = num(ev, 'inten', 1.0);
  const side = str(ev, 'side', 'allies');
  const pool = (side === 'self' ? [ctx.caster] : side === 'allies' ? ctx.allies : ctx.targets).filter(u => u.alive).slice(0, num(ev, 'max', 5));
  if (!pool.length) return;
  let t = -(ev.delay ?? 0), acc = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    acc += dt;
    while (acc >= rate) {
      acc -= rate;
      for (const u of pool) {
        if (!u.alive) continue;
        const f = u.facing;
        const y = u.root.y - u.height * rnd(0.12, 0.7);
        const el = v.spawn(u.root.x - f * u.height * rnd(0.15, 0.35), y, {
          frame: 'streak', ramp, size: size * rnd(0.7, 1.2), stretch: 0.3, dur: rnd(0.18, 0.28), inten: inten * rnd(0.8, 1.1), inten2: 0.5,
          vx: -f * rnd(380, 620), from: 0.6, to: 1.1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.35, soft: 0.35, rot: f > 0 ? Math.PI : 0, flipY: f > 0, nvx: -3, streak: 1
        });
        void el;
      }
    }
    return t < D;
  });
}

/**
 * Thòng lọng xoáy trên đầu người ra chiêu (lấy đà), rồi bay tới mục tiêu chính lúc release (giây kể từ khi gọi), tới nơi ở
 * mốc chạm. params: dur (tổng, bằng khoảng từ mốc gọi tới mốc chạm), release, size, ramp, inten.
 */
function lsLassoSpin(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage);
  if (!v) return;
  const c = ctx.caster;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const dur = num(ev, 'dur', 0.45), rel = num(ev, 'release', 0.32), size = num(ev, 'size', 150), inten = num(ev, 'inten', 1.05);
  const el = v.spawn(c.root.x, c.root.y - c.height, { frame: 'ls32_lasso', ramp, size, dur: dur + 0.08, inten, inten2: inten, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: 0.92, soft: 0.3, flat: 0.42, nvx: -2 });
  if (!el) return;
  const W = el.w1, H = el.h1;
  let t = 0, fx = 0, fy = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    if (t < rel) {
      // xoay quanh trục đứng: bề ngang co giãn theo cos, tâm bám trên nắm tay
      const h = c.hand(), ph = t * Math.PI * 2 / 0.18;
      el.x = h.x - c.facing * 10; el.y = h.y - c.height * 0.42 + Math.sin(ph) * 6;
      el.w1 = el.w0 = W * (0.45 + 0.55 * Math.abs(Math.cos(ph)));
      el.h1 = el.h0 = H;
      fx = el.x; fy = el.y;
      return true;
    }
    const tgt = ctx.targets.find(u => u.alive);
    const to = tgt ? tgt.center() : { x: p.x + c.facing * 300, y: fy };
    const u = clampN((t - rel) / Math.max(0.05, dur - rel), 0, 1);
    el.x = fx + (to.x - fx) * u; el.y = fy + (to.y - fy) * u - Math.sin(u * Math.PI) * 60;
    el.w1 = el.w0 = W * (1 - 0.3 * u); el.h1 = el.h0 = H * (1 - 0.2 * u);
    return t < dur + 0.08;
  });
}

/**
 * Thòng lọng siết quanh thân từng mục tiêu (bám theo người khi bị kéo), co lại hai nhịp rồi tan. params: dur, size, ramp,
 * inten, max, side.
 */
function lsBind(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage);
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const dur = num(ev, 'dur', 1.0), size = num(ev, 'size', 130), inten = num(ev, 'inten', 1.05);
  const frame = str(ev, 'frame', 'ls32_lasso');
  // rows: các tầng thòng lọng theo phần chiều cao thân, cách nhau 0,07 giây (mặc định hai tầng ngực, bụng).
  const rows = str(ev, 'rows', '0.38,0.62').split(',').map(Number);
  for (const e of ends(ctx, p, ev, 'center')) {
    const u = e.unit;
    for (const [i, dy] of rows.entries()) {
      const d = i * 0.07;
      const y = u ? u.root.y - u.height * dy : e.y;
      v.spawn(e.x, y, { frame, ramp, size, dur, delay: (ev.delay ?? 0) + d, inten, inten2: inten * 0.8, from: num(ev, 'from', 1.5), to: num(ev, 'to', 0.72), grow: 0.22, flat: num(ev, 'flat', 0.32), fadeIn: 0.04, fadeAt: 0.7, soft: 0.3, unit: u, nvx: -2.5 });
    }
  }
}

/** Dây thừng thật (nét mực, lõi gai, vân bện) từ tay người ra chiêu tới từng mục tiêu, căng dần, bám theo mục tiêu bị kéo,
 *  giật một nhịp rồi rơi mờ. Blend thường như đồ vật có viền. params: dur, sag, hand (front, back, both: hai tay cho hai
 *  mục tiêu), max, side. */
function lsRope(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster;
  const dur = num(ev, 'dur', 0.9), sag0 = num(ev, 'sag', 70);
  const both = str(ev, 'hand', 'front') === 'both';
  ends(ctx, p, ev, 'center').forEach((e, j) => {
    const g = new Graphics();
    stage.over.addChild(g);
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      const u = t / dur;
      if (u >= 1) return false;
      const hand = c.hand();
      const from = both && j % 2 ? { x: c.root.x - c.facing * c.height * 0.24, y: hand.y + 6 } : hand;
      const to = e.unit ? e.unit.center() : e;
      const reach = clampN(t / 0.1, 0, 1);
      const ex = from.x + (to.x - from.x) * reach, ey = from.y + (to.y - from.y) * reach;
      // võng lúc bay, căng thẳng sau 0,15 giây, giật một nhịp (võng ngược) ở 0,25
      const sag = t < 0.15 ? sag0 * (1 - t / 0.15) : t < 0.35 ? -Math.sin((t - 0.15) / 0.2 * Math.PI) * 14 : 0;
      const mx = (from.x + ex) / 2, my = (from.y + ey) / 2 + sag;
      g.clear();
      g.moveTo(from.x, from.y).quadraticCurveTo(mx, my, ex, ey).stroke({ width: 7, color: 0x141018, cap: 'round' });
      g.moveTo(from.x, from.y).quadraticCurveTo(mx, my, ex, ey).stroke({ width: 3.4, color: 0xc8b48c, cap: 'round' });
      // vân bện: nét chéo ngắn dọc dây
      const L = Math.hypot(ex - from.x, ey - from.y), n = Math.floor(L / 11);
      for (let i = 1; i < n; i++) {
        const q = i / n, a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, cc = q * q;
        const x = a * from.x + b * mx + cc * ex, y = a * from.y + b * my + cc * ey;
        const tx = 2 * (1 - q) * (mx - from.x) + 2 * q * (ex - mx), ty = 2 * (1 - q) * (my - from.y) + 2 * q * (ey - my);
        const tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl, ux = tx / tl, uy = ty / tl;
        g.moveTo(x - nx * 1.6 - ux * 2, y - ny * 1.6 - uy * 2).lineTo(x + nx * 1.6 + ux * 2, y + ny * 1.6 + uy * 2);
      }
      g.stroke({ width: 1.2, color: 0x6e5a3c });
      g.alpha = u > 0.75 ? (1 - u) / 0.25 : 1;
      return true;
    }, () => g.destroy());
  });
}

/** Kim châm (An Đạo Toàn) xếp quạt quanh người ra chiêu, xoay chậm, mũi chĩa ra ngoài, rồi tan (gom). params: count, dur,
 *  radius, size, ramp, inten. */
function lsNeedleFan(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const c = ctx.caster;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const n = num(ev, 'count', 6), dur = num(ev, 'dur', 0.5), R = num(ev, 'radius', 80), size = num(ev, 'size', 70), inten = num(ev, 'inten', 1.2);
  const els = Array.from({ length: n }, () => v.spawn(c.center().x, c.center().y, { frame: 'streak', ramp, size, stretch: 0.22, dur, inten, inten2: inten, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.75, soft: 0.25, nvx: -3, streak: 1 }));
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    const o = c.center();
    els.forEach((el, i) => {
      if (!el?.live) return;
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.42 + Math.sin(t * 5) * 0.06 * c.facing;
      const r = R * (0.6 + 0.4 * expoOut(t / (dur * 0.4)));
      el.x = o.x + Math.cos(a) * r; el.y = o.y + Math.sin(a) * r * 0.9 - 20;
      el.rot = a;
    });
    return t < dur;
  });
}

// VFX Siêu Việt bảy tướng
// Mảnh ls35_* thêm vào chính atlas p32_luongson (sheet_tc_a: chưởng Phật, chuông chùa, vò rượu, bão tuyết; sheet_tc_b: 6 khung
// phi nước đại của thần mã; sheet_tc_c: vệt gậy bổ, dây quấn trói, sương men, dải cánh hoa), đơn sắc, tô dải màu lúc chạy.
// Mọi hàm dưới đây tự bỏ qua khi v2 tắt hoặc atlas chưa nạp (timeline cũ lo phần đó).

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
const TAU = Math.PI * 2;

/** V2Fx chứa mảnh frame: mảnh (ls32_*, ls35_*) ở V2Fx thứ hai, còn lại ở atlas v2 chung. */
function pickV(stage: FxStage, frame: string): V2Fx | null {
  return /^ls3[25]_/.test(frame) ? ls32(stage) : stage.v2;
}

/** Tâm chân cụm mục tiêu còn sống (ctx.targets đổi thành đủ danh sách trúng lúc chạm), trống thì điểm dự phòng. */
function feetCenter(ctx: CastCtx, fx: number, fy: number) {
  const live = ctx.targets.filter(u => u.alive);
  if (!live.length) return { x: fx, y: fy };
  let x = 0, y = 0;
  for (const u of live) { x += u.root.x; y += u.root.y; }
  return { x: x / live.length, y: y / live.length };
}

/** Bắn một mảnh theo cung parabol từ a tới b trong T giây (arc px vồng lên), đầu theo vận tốc. */
function arcShot(v: V2Fx, a: { x: number; y: number }, b: { x: number; y: number }, T: number, arc: number, o: Parameters<V2Fx['spawn']>[2]) {
  const g = arc ? (8 * arc) / (T * T) : 0;
  const vx = (b.x - a.x) / T, vy = (b.y - a.y - 0.5 * g * T * T) / T;
  const el = v.spawn(a.x, a.y, { ...o, vx, vy, ay: g, dur: o.dur ?? T });
  if (el) el.rotVel = true;
  return el;
}

/**
 * Một mảnh đặt ở điểm đặt như fx mat nhưng dùng được mảnh ls35_*, có thêm bám thân, xoay dần tới rot2, lắc lư, trôi.
 * params: frame, ramp, size, dur, delay, from, to, grow, flat, rot (độ), rot2 (độ lúc hết đời), spin (độ/giây), wobble (độ),
 * wobbleHz, inten, inten2, alpha, fadeIn, fadeAt, soft, layer (glow, ground), follow (bám người ở điểm đặt), dx (theo hướng
 * mặt), dy, vx (theo hướng mặt), vy, anchorY, stretch, nvx (theo hướng mặt), nvy, ink (bóng mực dưới chân). Mảnh vẽ nhìn
 * sang phải được lật ngang khi người ra chiêu quay trái.
 */
function lsMat(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const frame = str(ev, 'frame', 'dot');
  const v = pickV(stage, frame), base = stage.v2;
  if (!v || !base) return;
  const face = ctx.caster.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const dur = num(ev, 'dur', 0.6), size = num(ev, 'size', 160), delay = num(ev, 'delay', 0), inten = num(ev, 'inten', 1.1);
  const layer = str(ev, 'layer', 'glow') === 'ground' ? 'ground' : 'glow';
  const x = p.x + num(ev, 'dx', 0) * face, y = (layer === 'ground' ? p.feet : p.y) + num(ev, 'dy', 0);
  const unit = ev.params?.follow === true ? p.unit : null;
  const el = v.spawn(x, y, {
    frame, ramp, size, dur, delay, from: num(ev, 'from', 0.8), to: num(ev, 'to', 1), grow: num(ev, 'grow', 0.3), flat: num(ev, 'flat', 1),
    inten, inten2: num(ev, 'inten2', inten * 0.8), alpha: num(ev, 'alpha', 1), fadeIn: num(ev, 'fadeIn', 0.1), fadeAt: num(ev, 'fadeAt', 0.55),
    soft: num(ev, 'soft', 0.3), layer, vx: num(ev, 'vx', 0) * face, vy: num(ev, 'vy', 0), anchorY: num(ev, 'anchorY', 0.5),
    stretch: num(ev, 'stretch', 1), nvx: num(ev, 'nvx', 0) * face, nvy: num(ev, 'nvy', -0.4), unit
  });
  if (!el) return;
  if (ev.params?.ink === true) base.spawn(x, p.feet, { frame: 'puff', ramp: 'ink', size: size * 1.05, flat: 0.36, dur, delay, alpha: 0.3, layer: 'ink', from: 0.6, to: 1, fadeIn: 0.12, fadeAt: 0.55 });
  const rot0 = num(ev, 'rot', 0) * DEG, rot2 = typeof ev.params?.rot2 === 'number' ? ev.params.rot2 * DEG : rot0;
  const spin = num(ev, 'spin', 0) * DEG, wob = num(ev, 'wobble', 0) * DEG, hz = num(ev, 'wobbleHz', 3);
  const flip = face < 0;
  if (flip) { el.flipY = !el.flipY; el.ancY = 1 - el.ancY; }
  const setRot = (r: number) => { el.rot = flip ? Math.PI - r : r; };
  setRot(rot0);
  if (!spin && !wob && rot2 === rot0) return;
  let t = -delay;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    if (!el.live) return false;
    const u = clamp01(t / dur);
    setRot(rot0 + (rot2 - rot0) * expoOut(u * 1.4) + spin * t + wob * Math.sin(t * hz * TAU));
    return u < 1;
  });
}

/**
 * Lỗ Trí Thâm, Đại Náo Ngũ Đài: chưởng Phật khổng lồ (ls35_palm, ngón chĩa lên, quầng pháp sau tay) từ trời đè xuống tâm cụm
 * mục tiêu, mép dưới chạm đất đúng params.fall giây sau khi gọi (đặt sự kiện ở t = -fall), lún một nhịp, giữ rồi tan. Bám tâm
 * cụm mục tiêu sống mỗi khung. Bóng mực dưới đất lớn dần theo lúc rơi, vệt rơi dọc trên mép tay.
 * params: frame, ramp, fall, hold, size (px cạnh dài), inten, drop (px rơi), sink (px lún), anchorY.
 */
function lsPalm(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const fall = num(ev, 'fall', 0.22), hold = num(ev, 'hold', 0.5), size = num(ev, 'size', 380), inten = num(ev, 'inten', 1.1);
  const drop = num(ev, 'drop', 560), sinkPx = num(ev, 'sink', 14), total = fall + hold;
  const a0 = feetCenter(ctx, p.x, p.feet);
  const el = v.spawn(a0.x, a0.y - drop, {
    frame: str(ev, 'frame', 'ls35_palm'), ramp, size, dur: total, inten, inten2: inten * 0.75, from: 0.8, to: 1, grow: (fall / total) * 1.2,
    fadeIn: (fall / total) * 0.6, fadeAt: (fall + hold * 0.3) / total, soft: 0.3, anchorY: num(ev, 'anchorY', 0.9), nvy: 0.5, ns: 0.8
  });
  if (!el) return;
  const shadow = base.spawn(a0.x, a0.y, { frame: 'puff', ramp: 'ink', size: size * 1.1, flat: 0.3, dur: total, alpha: 0.42, layer: 'ink', from: 0.25, to: 1, grow: (fall / total), fadeIn: 0.1, fadeAt: 0.6 });
  let t = 0, acc = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    const a = feetCenter(ctx, a0.x, a0.y);
    const u = clamp01(t / fall);
    const sink = t > fall ? Math.sin(clamp01((t - fall) / 0.16) * Math.PI) * sinkPx : 0;
    el.x = a.x; el.y = a.y + 8 - drop * (1 - u * u) + sink;
    if (shadow?.live) { shadow.x = a.x; shadow.y = a.y; }
    // vệt rơi dọc phía trên chưởng trong lúc rơi
    acc += dt;
    while (u < 1 && acc >= 0.025) {
      acc -= 0.025;
      const top = el.y - size * 0.9;
      const s = base.spawn(a.x + rnd(-0.3, 0.3) * size, top + rnd(-20, 40), { frame: 'streak', ramp, size: size * rnd(0.5, 0.8), stretch: 0.5, dur: rnd(0.14, 0.22), inten: inten * 0.8, inten2: 0.4, vy: -200, rot: -Math.PI / 2, from: 0.7, to: 1.1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, nvx: -3, streak: 1 });
      void s;
    }
    return true;
  });
}

/**
 * Lỗ Trí Thâm: chuông chùa (ls35_bell) hiện lơ lửng sau đầu người ra chiêu, đung đưa theo bước say, đúng params.ring giây sau
 * khi gọi thì rung mạnh: ba vòng sóng âm nở quanh chuông, sóng âm (gh_wave) bay tới từng mục tiêu (khiêu khích cả cụm).
 * params: ramp, size, dur, ring, up (phần chiều cao người ở tâm chuông), back (px ra sau lưng), inten.
 */
function lsBell(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base) return;
  const c = ctx.caster, face = c.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const size = num(ev, 'size', 170), dur = num(ev, 'dur', 1.1), ring = num(ev, 'ring', 0.3), inten = num(ev, 'inten', 1.05);
  const bx = () => c.root.x - face * num(ev, 'back', 40), by = () => c.root.y - c.height * num(ev, 'up', 1.45);
  // Lớp đất (dưới con rối): chuông treo sau lưng như phông chùa, không che người ra chiêu.
  const el = v.spawn(bx(), by(), { frame: 'ls35_bell', ramp, size, dur, inten, inten2: inten * 0.8, from: 0.6, to: 1, grow: 0.25, fadeIn: 0.18, fadeAt: 0.7, soft: 0.3, anchorY: 0.08, nvy: 0.4, layer: 'ground' });
  if (!el) return;
  if (face < 0) { el.flipY = true; el.ancY = 1 - el.ancY; }
  let t = 0, rung = false;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    el.x = bx(); el.y = by();
    const after = t - ring;
    const sw = after < 0 ? Math.sin(t * 6) * 0.1 : Math.sin(after * 22) * 0.32 * Math.exp(-after * 3.5);
    el.rot = face < 0 ? Math.PI - sw : sw;
    if (after >= 0 && !rung) {
      rung = true;
      el.i0 = el.i1 = inten * 1.35;
      const cy = el.y + size * 0.45;
      for (let i = 0; i < 3; i++) base.spawn(el.x, cy, { frame: 'ring', ramp, size: size * 0.95, dur: 0.5, delay: i * 0.09, inten: 1.0, inten2: 0.5, from: 0.3, to: 1.1 + i * 0.18, grow: 0.6, fadeIn: 0.02, fadeAt: 0.3, soft: 0.35, nvx: 0.8 });
      base.spawn(el.x, cy, { frame: 'dot', ramp, size: size * 1.3, dur: 0.3, inten: 1.0, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
      for (const u of ctx.targets.filter(k => k.alive).slice(0, 5)) {
        const to = u.head();
        const s = arcShot(base, { x: el.x, y: cy }, to, 0.24, -30, { frame: 'gh_wave', ramp, size: 110, inten: 1.15, inten2: 0.8, from: 0.5, to: 1.3, grow: 0.6, fadeIn: 0.05, fadeAt: 0.6, soft: 0.3, nvx: -2 });
        void s;
      }
    }
    return true;
  });
}

/**
 * Lâm Xung, Đêm Tuyết Miếu Hoang: bão tuyết (ls35_blizzard) cuộn từ sau lưng người ra chiêu quét qua cụm mục tiêu, mỗi mảnh
 * bay dài theo hướng đánh ở nửa dưới thân; tuyết rơi lất phất trên cụm mục tiêu tới hết params.snow giây.
 * params: ramp, count, rate, fly, size, inten, spread (px dọc), over (px vượt qua tâm cụm), snow (giây), flakes (hạt mỗi giây).
 */
function lsBlizzard(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base) return;
  const c = ctx.caster, face = c.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const n = num(ev, 'count', 5), rate = num(ev, 'rate', 0.05), fly = num(ev, 'fly', 0.4), size = num(ev, 'size', 420), inten = num(ev, 'inten', 1.0);
  const spread = num(ev, 'spread', 50), over = num(ev, 'over', 240), delay0 = num(ev, 'delay', 0);
  const a = feetCenter(ctx, p.x + face * 300, c.root.y);
  const sx = c.root.x - face * 90, sy = c.root.y - c.height * 0.32;
  const dx = a.x - sx, dy = (a.y - c.height * 0.32) - sy, L = Math.hypot(dx, dy) || 1;
  const ex = a.x + (dx / L) * over, ey = a.y - c.height * 0.32 + (dy / L) * over;
  const f = faceRot(ex - sx, ey - sy, face, 0.3);
  for (let i = 0; i < n; i++) {
    const oy = rnd(-0.5, 0.5) * spread;
    const el = v.spawn(sx, sy + oy, {
      frame: 'ls35_blizzard', ramp, size: size * rnd(0.85, 1.15), dur: fly, delay: delay0 + i * rate, inten: inten * rnd(0.85, 1.1), inten2: inten * 0.6,
      vx: (ex - sx) / fly, vy: (ey - sy) / fly, from: 0.5, to: 1.15, grow: 0.5, fadeIn: 0.18, fadeAt: 0.5, soft: 0.35, rot: f.rot, flipY: f.flipY, nvx: -2.2, streak: 0.8
    });
    void el;
  }
  const snow = num(ev, 'snow', 0), per = 1 / Math.max(1, num(ev, 'flakes', 40));
  if (!snow) return;
  let t = -delay0, acc = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    acc += dt;
    const m = feetCenter(ctx, a.x, a.y);
    while (acc >= per) {
      acc -= per;
      base.spawn(m.x + rnd(-220, 220), m.y - rnd(150, 320), {
        frame: 'dot', ramp, size: rnd(12, 26), dur: rnd(0.8, 1.2), inten: 1.35, inten2: 0.9, vx: -face * rnd(30, 90), vy: rnd(90, 170), from: 1, to: 0.7,
        fadeIn: 0.15, fadeAt: 0.6, soft: 0.3
      });
    }
    return t < snow;
  });
}

/**
 * Ngô Dụng: nộ bị rút. Đốm sáng từ đầu từng mục tiêu bay vòng về người ra chiêu; params.relay giây sau đốm khác bay từ người ra
 * chiêu tới từng đồng minh (cho nộ). params: frame, ramp, ramp2, count, fly, size, inten, arc, relay (âm thì không chia).
 */
function lsDrain(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const frame = str(ev, 'frame', 'dot'), ramp = v.ramp(str(ev, 'ramp', '') || undefined, color), ramp2 = v.ramp(str(ev, 'ramp2', '') || undefined, color);
  const n = num(ev, 'count', 2), fly = num(ev, 'fly', 0.3), size = num(ev, 'size', 46), inten = num(ev, 'inten', 1.3), arc = num(ev, 'arc', 70), relay = num(ev, 'relay', 0.32);
  const c = ctx.caster, mid = c.center();
  const o = (d: number, r: number) => ({ frame, ramp: r, size, delay: d, inten, inten2: inten * 0.9, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.75, soft: 0.3, nvx: -2, streak: 0.6 });
  ctx.targets.filter(u => u.alive).slice(0, 5).forEach((u, j) => {
    for (let i = 0; i < n; i++) arcShot(v, u.head(), { x: mid.x + rnd(-14, 14), y: mid.y + rnd(-14, 14) }, fly * rnd(0.85, 1.15), arc * rnd(0.6, 1.3), o(j * 0.03 + i * 0.05, ramp));
  });
  if (relay < 0) return;
  ctx.allies.filter(u => u.alive && u !== c).slice(0, 5).forEach((u, j) => {
    for (let i = 0; i < n; i++) arcShot(v, mid, u.head(), fly * rnd(0.85, 1.15), arc * rnd(0.6, 1.3), o(relay + j * 0.03 + i * 0.05, ramp2));
  });
}

/**
 * Lư Tuấn Nghĩa, Côn Bổng Hà Bắc: kỳ lân linh thể hiện sau lưng người ra chiêu cao hơn đầu, chồm lên theo từng gậy (beats), rồi
 * ở params.lunge giây lao chéo xuống mục tiêu chính, tới nơi đúng params.strike giây (gậy nghiệm thu), xuyên qua và tan.
 * params: frame, ramp, size, lunge, strike, beats (giây, chuỗi cách dấu phẩy), inten, up (phần chiều cao người), back (px), trail,
 * aimX (px qua mục tiêu theo hướng mặt), aimUp (phần chiều cao mục tiêu ở đích lao), dim (hệ số cường độ lúc lao).
 */
function lsQilinLoom(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base) return;
  const c = ctx.caster, face = c.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const size = num(ev, 'size', 380), lunge = num(ev, 'lunge', 0.3), strike = num(ev, 'strike', 0.42), inten = num(ev, 'inten', 0.95);
  const beats = str(ev, 'beats', '').split(',').filter(Boolean).map(Number);
  const dur = strike + 0.22;
  const hx = () => c.root.x - face * num(ev, 'back', 70), hy = () => c.root.y - c.height * num(ev, 'up', 1.15);
  const el = v.spawn(hx(), hy(), { frame: str(ev, 'frame', 'ls32_qilin'), ramp, size, dur, inten, inten2: inten, from: 0.55, to: 1, grow: 0.35, fadeIn: 0.15, fadeAt: (strike + 0.04) / dur, soft: 0.3, nvx: -1.4, nvy: 0.1, streak: 0.45 });
  if (!el) return;
  const shadow = base.spawn(hx(), c.root.y, { frame: 'puff', ramp: 'ink', size: size * 0.7, flat: 0.26, dur, alpha: 0.24, layer: 'ink', fadeIn: 0.2, fadeAt: 0.75 });
  let t = 0, acc = 0, lx = 0, ly = 0, vx = 0, vy = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    let pulse = 0;
    for (const b of beats) if (t >= b) pulse = Math.max(pulse, Math.exp(-(t - b) * 9));
    el.i0 = el.i1 = inten * (1 + 0.45 * pulse) * (t < lunge ? 1 : num(ev, 'dim', 1));
    if (t < lunge) {
      // đứng chồm sau lưng: đầu ngẩng, nhún theo nhịp gậy
      el.x = hx(); el.y = hy() + Math.sin(t * 9) * 5 - pulse * 14;
      const r = -0.22 - pulse * 0.15;
      el.rot = face < 0 ? Math.PI - r : r; el.flipY = face < 0;
      lx = el.x; ly = el.y;
    } else {
      const tg = ctx.targets.find(u => u.alive);
      // aimX, aimUp: đích lao lệch qua đầu và ra sau mục tiêu để không phủ lên vệt gậy bổ ở khung chạm.
      const ax = num(ev, 'aimX', 30), au = num(ev, 'aimUp', 0.45);
      const to = tg ? { x: tg.root.x + face * ax, y: tg.root.y - tg.height * au } : { x: p.x + face * 300, y: c.root.y - c.height * 0.5 };
      const u = clamp01((t - lunge) / Math.max(0.05, strike - lunge));
      const q = Math.pow(u, 1.7);
      if (u < 1) {
        const nx = lx + (to.x - lx) * q, ny = ly + (to.y - ly) * q;
        vx = (nx - el.x) / Math.max(dt, 1e-3); vy = (ny - el.y) / Math.max(dt, 1e-3);
        el.x = nx; el.y = ny;
      } else { el.x += vx * dt * 0.5; el.y += vy * dt * 0.5; }
      const f = faceRot(to.x - lx, to.y - ly, face, 0.55);
      el.rot = f.rot; el.flipY = f.flipY;
      acc += dt;
      while (acc >= 0.02) {
        acc -= 0.02;
        base.spawn(el.x - f.dir * size * 0.28, el.y + rnd(-size * 0.1, size * 0.1), { frame: 'streak', ramp, size: size * rnd(0.45, 0.65), stretch: 0.45, dur: rnd(0.2, 0.3), inten: inten * 0.85, inten2: 0.5, from: 0.7, to: 1.1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, rot: f.rot, flipY: f.flipY, nvx: -3, streak: 1 });
      }
    }
    if (shadow?.live) shadow.x = el.x;
    return true;
  });
}

/**
 * Đới Tông, Hỏa Tốc: thần mã linh thể phi thật, lật 6 khung ls35_horse0..5 theo nhịp phi (fps), chạy thẳng từ điểm xuất phát
 * tới đích (tới nơi đúng arrive giây sau khi gọi) rồi lao tiếp tới hết dur và tan. Bụi đất bật ở hai khung móng chạm đất, vệt
 * tốc sau đuôi, bóng mực dưới bụng. Chưa có khung thì dùng mảnh tĩnh ls32_horse.
 * params: side (targets: mục tiêu chính; allies: đồng minh đầu tiên, gọi ở t ≥ 0 khi đã biết người được đổi chỗ), from (back:
 * sau lưng người ra chiêu; target: từ mục tiêu chính quay về), back (px), arrive, dur, size, lift, fps, ramp, inten, trail.
 */
function lsGallop(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = ls32(stage), base = stage.v2;
  if (!v || !base || !p32) return;
  const c = ctx.caster, face = c.facing;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const arrive = num(ev, 'arrive', 0.3), dur = num(ev, 'dur', 0.5), size = num(ev, 'size', 300), inten = num(ev, 'inten', 1.0);
  const lift = num(ev, 'lift', 0.42), fps = num(ev, 'fps', 20), trail = num(ev, 'trail', 0.025);
  const frames = [0, 1, 2, 3, 4, 5].map(i => p32!.frames[`ls35_horse${i}`]).filter((f): f is V2Rect => !!f);
  const pool = str(ev, 'side', 'targets') === 'allies' ? ctx.allies.filter(u => u !== c) : ctx.targets;
  const dst = pool.find(u => u.alive);
  const tgt0 = ctx.targets.find(u => u.alive);
  let sx: number, sy: number, feet0: number;
  if (str(ev, 'from', 'back') === 'target' && tgt0) { sx = tgt0.root.x; feet0 = tgt0.root.y; sy = feet0 - tgt0.height * lift; }
  else { sx = c.root.x - face * num(ev, 'back', 150); feet0 = c.root.y; sy = feet0 - c.height * lift; }
  const tx = dst ? dst.root.x : p.x + face * 320, feet1 = dst ? dst.root.y : feet0, ty = dst ? feet1 - dst.height * lift : sy;
  const vx = (tx - sx) / arrive, vy = (ty - sy) / arrive;
  const f = faceRot(tx - sx, ty - sy, face, 0.25);
  const el = v.spawn(sx, sy, {
    frame: frames.length ? 'ls35_horse0' : 'ls32_horse', ramp, size, dur, inten, inten2: inten * 0.85, vx, vy, from: 0.85, to: 1.05, grow: 0.25,
    fadeIn: 0.12, fadeAt: Math.min(0.92, arrive / dur + 0.05), soft: 0.3, rot: f.rot, flipY: f.flipY, nvx: -1.2, nvy: 0.1, streak: 0.4
  });
  if (!el) return;
  const shadow = base.spawn(sx, feet0, { frame: 'puff', ramp: 'ink', size: size * 0.75, flat: 0.24, dur, alpha: 0.3, layer: 'ink', fadeIn: 0.15, fadeAt: 0.7, vx, vy: (feet1 - feet0) / arrive });
  let t = 0, acc = 0, last = -1;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    if (frames.length) {
      const k = Math.floor(t * fps) % frames.length;
      el.frame = frames[k]!;
      // khung 3 (móng trước chạm đất) và khung 4 (chân sau đạp đất): bụi đất bật lên sau vó
      if (k !== last && (k === 3 || k === 4)) {
        const fy = feet0 + (feet1 - feet0) * clamp01(t / arrive);
        base.spawn(el.x + f.dir * size * (k === 3 ? 0.18 : -0.2), fy, { frame: 'puff', ramp: base.ramp('earth'), size: size * 0.32, flat: 0.5, dur: 0.45, inten: 0.6, alpha: 0.5, from: 0.4, to: 1.2, grow: 0.5, fadeIn: 0.05, fadeAt: 0.35, soft: 0.4, layer: 'ink', vx: -f.dir * 90, vy: -20, drag: 3 });
      }
      last = k;
    }
    acc += dt;
    while (trail && acc >= trail) {
      acc -= trail;
      base.spawn(el.x - f.dir * size * 0.32 + rnd(-10, 10), el.y + rnd(-size * 0.14, size * 0.12), { frame: 'streak', ramp, size: size * rnd(0.45, 0.7), stretch: 0.4, dur: rnd(0.2, 0.3), inten: inten * 0.8, inten2: 0.5, vx: -vx * 0.12, from: 0.7, to: 1.1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, rot: f.rot, flipY: f.flipY, nvx: -3, streak: 1 });
    }
    return true;
  });
  void shadow;
}


/**
 * Hỗ Tam Nương, Trói Liên Hoàn: dây sáng nối các mục tiêu liền nhau thành chuỗi, mỗi khung bám thân, rung nhẹ, giật căng ở
 * params.pull giây. Một mục tiêu thì bỏ qua (đã có dây từ tay). params: ramp, width, dur, seg, inten, pull, sag.
 */
function lsLink(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const W = num(ev, 'width', 30), dur = num(ev, 'dur', 0.9), N = num(ev, 'seg', 8), inten = num(ev, 'inten', 1.1), pull = num(ev, 'pull', 0.2), sag0 = num(ev, 'sag', 40);
  const live = ctx.targets.filter(u => u.alive).slice(0, 4);
  if (live.length < 2) return;
  const pairs: Array<[UnitView, UnitView, El[]]> = [];
  for (let j = 0; j + 1 < live.length; j++) {
    const els: El[] = [];
    for (let i = 0; i < N; i++) {
      const e = v.spawn(0, 0, { frame: 'band', ramp, size: 128, dur, delay: i * 0.015, inten, inten2: inten * 0.7, from: 1, to: 1, fadeIn: 0.12, fadeAt: 0.6, soft: 0.35, nvx: -3, nvy: 0.2, ns: 1.4, streak: 0.9 });
      if (e) els.push(e);
    }
    pairs.push([live[j]!, live[j + 1]!, els]);
  }
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    const jerk = t > pull ? Math.sin(clamp01((t - pull) / 0.18) * Math.PI) : 0;
    for (const [a, b, els] of pairs) {
      const A = a.center(), B = b.center();
      const sag = t < pull ? sag0 * (1 - t / pull) : -jerk * 10;
      const pt = (q: number) => ({ x: A.x + (B.x - A.x) * q, y: A.y + (B.y - A.y) * q + Math.sin(q * Math.PI) * sag + Math.sin(t * 40 + q * 9) * 2 });
      els.forEach((e, i) => {
        if (!e.live) return;
        const p0 = pt(i / N), p1 = pt((i + 1) / N);
        e.x = (p0.x + p1.x) / 2; e.y = (p0.y + p1.y) / 2;
        e.rot = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        e.w0 = e.w1 = Math.hypot(p1.x - p0.x, p1.y - p0.y) * 1.35;
        e.h0 = e.h1 = W * (1 + jerk * 0.5);
      });
    }
    return t < dur;
  });
}

/**
 * Mảnh xoay quanh thân (cánh hoa quanh Yến Thanh, thòng lọng quanh Hỗ Tam Nương lúc xoay người). params: side (self, targets,
 * allies), frame, ramp, count, radius, radius2, flat, speed (rad/giây, theo hướng mặt), size, dur, delay, inten, rotTan (độ),
 * up (phần chiều cao người ở tâm quỹ đạo), fadeAt, max.
 */
function lsOrbit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const frame = str(ev, 'frame', 'wisp');
  const v = pickV(stage, frame);
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const side = str(ev, 'side', 'self');
  const who = (side === 'self' ? [ctx.caster] : side === 'allies' ? ctx.allies : ctx.targets).filter(u => u.alive).slice(0, num(ev, 'max', 5));
  const n = num(ev, 'count', 3), R = num(ev, 'radius', 70), R2 = num(ev, 'radius2', R), sp = num(ev, 'speed', 6) * ctx.caster.facing;
  const size = num(ev, 'size', 90), dur = num(ev, 'dur', 0.8), inten = num(ev, 'inten', 1.1), up = num(ev, 'up', 0.5);
  for (const u of who) {
    for (let i = 0; i < n; i++) {
      const e = v.spawn(u.root.x, u.root.y - u.height * up, { frame, ramp, size: size * rnd(0.85, 1.15), dur: dur * rnd(0.9, 1.1), delay: num(ev, 'delay', 0) + i * 0.03, inten, inten2: inten * 0.75, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: num(ev, 'fadeAt', 0.55), soft: 0.3, nvx: -1, nvy: 0.2, streak: 0.5, unit: u });
      if (!e) return;
      e.orbit = 1; e.ang = (i / n) * TAU + rnd(0, 0.5); e.w = sp * rnd(0.9, 1.1);
      e.r0 = R; e.r1 = R2; e.flat = num(ev, 'flat', 0.4); e.rotTan = num(ev, 'rotTan', 0) * DEG;
    }
  }
}

/**
 * Dải mảnh trải dọc đường từ người ra chiêu tới từng đích (dải cánh hoa theo mũi nỏ Yến Thanh), thớ cuộn theo hướng bắn, hiện
 * nhanh rồi tan. params: frame, ramp, from, aim, side, max, size (bề dày px), dur, delay, inten, rotOff (độ cộng để trục mảnh
 * trùng đường bắn), len (hệ số dài), fadeAt, layer (glow, ground).
 */
function lsRibbon(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const frame = str(ev, 'frame', 'band');
  const v = pickV(stage, frame);
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const src = spot(ctx.caster, str(ev, 'from', 'weapon'));
  const size = num(ev, 'size', 90), dur = num(ev, 'dur', 0.5), inten = num(ev, 'inten', 1.1), off = num(ev, 'rotOff', 0) * DEG;
  for (const e of ends(ctx, p, ev)) {
    const dx = e.x - src.x, dy = e.y - src.y, L = Math.hypot(dx, dy) * num(ev, 'len', 1.05);
    const back = dx < 0;
    const el = v.spawn((src.x + e.x) / 2, (src.y + e.y) / 2, { frame, ramp, size, dur, delay: num(ev, 'delay', 0), inten, inten2: inten * 0.7, from: 1, to: 1, fadeIn: 0.12, fadeAt: num(ev, 'fadeAt', 0.45), soft: 0.35, rot: Math.atan2(dy, dx) + (back ? -off : off), flipY: back, nvx: -2.4, nvy: 0.2, streak: 0.7, layer: str(ev, 'layer', 'glow') === 'ground' ? 'ground' : 'glow' });
    if (el) { el.w0 = L * 0.7; el.w1 = L; el.h0 = size * 0.6; el.h1 = size; el.grow = 0.2; }
  }
}

export const LUONGSON_FX: Record<string, CustomFx> = {
  // Siêu Việt
  x_lo_tri_tham_v2mat: lsMat,
  x_lo_tri_tham_v2palm: lsPalm,
  x_lo_tri_tham_bell: lsBell,
  x_lam_xung_blizzard: lsBlizzard,
  x_lam_xung_v2mat: lsMat,
  x_ngo_dung_v2mat: lsMat,
  x_ngo_dung_v2orbit: lsOrbit,
  x_ngo_dung_v2fly: lsFly,
  x_ngo_dung_drain: lsDrain,
  x_yen_thanh_v2orbit: lsOrbit,
  x_yen_thanh_v2ribbon: lsRibbon,
  x_yen_thanh_v2mat: lsMat,
  x_lu_tuan_nghia_loom: lsQilinLoom,
  x_lu_tuan_nghia_v2mat: lsMat,
  x_lu_tuan_nghia_v2orbit: lsOrbit,
  x_lam_xung_speed: lsSpeed,
  x_doi_tong_gallop: lsGallop,
  x_doi_tong_v2mat: lsMat,
  x_doi_tong_v2tether: lsTether,
  x_ho_tam_nuong_v2orbit: lsOrbit,
  x_ho_tam_nuong_v2fly: lsFly,
  x_ho_tam_nuong_link: lsLink,
  x_ho_tam_nuong_drain: lsDrain,
  x_ho_tam_nuong_v2mat: lsMat,
  x_lu_tuan_nghia_qilin: lsRun,
  x_lu_tuan_nghia_v2stream: lsStream,
  x_doi_tong_horse: lsRun,
  x_doi_tong_charm: lsCharms,
  x_doi_tong_speed: lsSpeed,
  x_doi_tong_v2fly: lsFly,
  x_ho_tam_nuong_lasso: lsLassoSpin,
  x_ho_tam_nuong_bind: lsBind,
  x_ho_tam_nuong_rope: lsRope,
  x_ho_tam_nuong_v2tether: lsTether,
  x_an_dao_toan_fan: lsNeedleFan,
  x_an_dao_toan_v2fly: lsFly,
  x_an_dao_toan_v2rain: lsRain,
  x_lo_tri_tham_palm: palm,
  x_vo_tong_tiger: tiger,
  x_lo_tri_tham_willow: willow,
  x_ngo_dung_board: board,
  x_ngo_dung_swap: swap,
  x_yen_thanh_bolt: bolt,
  x_hoa_vinh_skyshot: skyshot,
  x_hoa_vinh_arrowfall: arrowfall,
  x_tong_giang_scroll: scroll,
  x_thoi_thien_chicken: chicken,
  x_thoi_thien_rage: rageSteal,
  x_ton_nhi_nuong_bun: bun,
  x_ton_nhi_nuong_hearts: hearts,
  x_co_dai_tau_sign: sign,
  x_co_dai_tau_anger: anger,
  // VFX v2 (timelineV2) mục VFX v2.
  x_vo_tong_v2fly: lsFly,
  x_vo_tong_v2stream: lsStream,
  x_lo_tri_tham_v2stream: lsStream,
  x_lam_xung_v2fly: lsFly,
  x_lam_xung_v2tether: lsTether,
  x_ngo_dung_v2tether: lsTether,
  x_ngo_dung_v2stream: lsStream,
  x_yen_thanh_v2fly: lsFly,
  x_yen_thanh_v2stream: lsStream,
  x_ly_quy_v2fly: lsFly,
  x_ly_quy_v2stream: lsStream,
  x_hoa_vinh_v2up: lsShootUp,
  x_hoa_vinh_v2rain: lsRain,
  x_tong_giang_v2fly: lsFly,
  x_tong_giang_v2stream: lsStream,
  x_cong_ton_thang_v2strikes: lsStrikes,
  x_cong_ton_thang_v2tether: lsTether
};

