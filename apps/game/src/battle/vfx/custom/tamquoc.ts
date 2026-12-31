// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe Tam Quốc, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Bảng tướng và hiệu ứng
// Hai loại hình:
//   - Sinh vật có mặt mũi (Thanh Long của Quan Vũ, hổ của Hứa Chử, năm con thú của Hoa Đà) là ảnh trong public/vfx/
//     (<heroId>_<tên>.webp, script cắt ở art/vfx/<heroId>/). Nạp lười lúc module được nạp; chưa có ảnh thì chỉ còn quầng sáng
//     và hạt, không vỡ trận.
//   - Hình nhỏ vẽ bằng code (trái tim, nốt nhạc, sóng âm, kim châm, ván cầu) dựng một lần trên một canvas nhỏ, dùng chung một
//     texture nên các sprite gộp batch.
// Sprite lấy từ pool theo từng FxStage, trả lại khi hiệu ứng xong hoặc khi FxStage.clear() gọi dispose. Không cấp phát mỗi khung.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { vfx } from '../atlas';
import type { CastCtx, FxPoint, FxStage } from '../FxStage';
import type { CustomFx } from './types';
import type { FxEvent } from '../types';
import type { UnitView } from '../../UnitView';
import { atlasPack, texPack } from '../packs';
import type { PackHandle, V2Atlas } from '../packs';
import { registerRamp } from '../material/ramps';
import { V2Fx } from '../material/V2Fx';
import type { V2Layer, V2Opts } from '../material/V2Fx';
import type { V2Frame, V2Rect, V2Tex } from '../material/tex';
import { Dragon } from '../Dragon';

// Dải màu VFX v2 của phe
// Mỗi tuyệt kỹ một họ màu, mốc 0 đen, đã hạ bão hòa (luật art không sặc sỡ). Màu chủ đạo là mốc giữa.
registerRamp('tq_dongphong', [[0, 0x000000], [0.2, 0x08242a], [0.45, 0x2c7680], [0.7, 0x86c0c0], [0.88, 0xcfe6e2], [1, 0xf6fffd]]);
registerRamp('tq_tim', [[0, 0x000000], [0.22, 0x1a0c24], [0.48, 0x55306e], [0.72, 0x9a76b6], [1, 0xeadcf4]]);
registerRamp('tq_le', [[0, 0x000000], [0.2, 0x0a1c30], [0.45, 0x2e6890], [0.7, 0x7eb2cf], [0.88, 0xc6e0ee], [1, 0xf6fcff]]);
registerRamp('tq_thanhlong', [[0, 0x000000], [0.2, 0x04261a], [0.45, 0x1c6c48], [0.68, 0x56a67c], [0.86, 0xb4dac2], [1, 0xf2fbf4]]);
registerRamp('tq_nguyet', [[0, 0x000000], [0.22, 0x101626], [0.48, 0x485a7c], [0.72, 0x9eaec4], [1, 0xf0f2f8]]);
registerRamp('tq_gam', [[0, 0x000000], [0.2, 0x10122c], [0.45, 0x3a4288], [0.7, 0x7c86c6], [0.88, 0xc6caec], [1, 0xfbfbff]]);
registerRamp('tq_bac', [[0, 0x000000], [0.2, 0x0e1622], [0.45, 0x44607c], [0.7, 0x9ab2c8], [0.88, 0xdae6f0], [1, 0xffffff]]);
registerRamp('tq_dao', [[0, 0x000000], [0.2, 0x2a0c1c], [0.45, 0x88395c], [0.7, 0xcc88a6], [0.88, 0xf0c8d6], [1, 0xfff6f9]]);
// Trương Liêu (đồng thau thép mờ), Lục Tốn (lửa son trầm, đỏ hơn dải fire của Chu Du).
registerRamp('tq_tieudao', [[0, 0x000000], [0.2, 0x1e1608], [0.45, 0x6e5426], [0.7, 0xb39660], [0.88, 0xdccca2], [1, 0xfaf4e4]]);
registerRamp('tq_liendoanh', [[0, 0x000000], [0.18, 0x2a0806], [0.42, 0x862616], [0.66, 0xc4582c], [0.86, 0xe6a266], [1, 0xfbe4c6]]);
registerRamp('tq_thuoc', [[0, 0x000000], [0.2, 0x10200a], [0.45, 0x4a7636], [0.7, 0x9abe78], [0.88, 0xd6e8bc], [1, 0xfbfff2]]);

const DEG = Math.PI / 180;
/** Tông Giấy Mực cho chiêu Siêu Việt: mực, giấy ngà, son trầm. */
const INK = 0x0e1413, PAPER = 0xf2e5c6, SON = 0xa8402f;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Pool sprite

const pools = new WeakMap<FxStage, Sprite[]>();

function take(stage: FxStage, layer: Container, tex: Texture, blend: 'add' | 'normal'): Sprite {
  let pool = pools.get(stage);
  if (!pool) { pool = []; pools.set(stage, pool); }
  let s = pool.pop();
  while (s && s.destroyed) s = pool.pop();
  if (!s) { s = new Sprite(tex); s.anchor.set(0.5); }
  s.texture = tex;
  s.blendMode = blend;
  s.anchor.set(0.5);
  s.visible = true; s.alpha = 0; s.rotation = 0; s.tint = 0xffffff;
  s.scale.set(1);
  layer.addChild(s);
  return s;
}

function dropAll(stage: FxStage, list: Sprite[]) {
  const pool = pools.get(stage);
  for (const s of list) {
    if (s.destroyed) continue;
    s.visible = false;
    s.parent?.removeChild(s);
    pool?.push(s);
  }
  list.length = 0;
}

/** Đỉnh đầu của đơn vị gắn với điểm đặt (bám theo khi nó bị đẩy lùi), không có đơn vị thì lấy trên điểm đặt. */
function headOf(p: FxPoint, out: { x: number; y: number }) {
  const u = p.unit;
  if (u) { out.x = u.root.x + u.body.x; out.y = u.root.y + u.body.y - u.height - 10; }
  else { out.x = p.x; out.y = p.y - 70; }
  return out;
}

// Art

const ART: Record<string, Texture> = {};
const ART_NAMES = ['quan_vu_dragon', 'hua_chu_tiger', 'hoa_da_beasts',
  'transcend_a/lu_bo_hare', 'transcend_a/quan_vu_cup', 'transcend_a/tu_ma_y_seal', 'transcend_a/gia_cat_luong_stone',
  'p32_tamquoc/luc_ton_tent_a', 'p32_tamquoc/luc_ton_tent_b', 'p32_tamquoc/truong_lieu_pacifier', 'p32_tamquoc/ma_toc_phap',
  'p32_tamquoc/ma_toc_son'];

// Mỗi ảnh một gói (vfx/packs.ts, chủ ở packOwners.ts): nạp trước trận có tướng dùng nó, trả khi lâu không dùng. Tên ngoài
// ART_NAMES thành gói lười (chỉ nạp khi gọi).
const artPacks = new Map<string, PackHandle>();
function artPack(name: string): PackHandle {
  let p = artPacks.get(name);
  if (!p) {
    p = texPack(`/vfx/${name}`, t => { if (t) ART[name] = t; else delete ART[name]; }, !ART_NAMES.includes(name));
    artPacks.set(name, p);
  }
  return p;
}
for (const n of ART_NAMES) artPack(n);

function art(name: string): Texture | null {
  const v = ART[name];
  if (v) return v;
  void artPack(name).ensure();
  return null;
}

/** Năm con thú của Hoa Đà: dải 5 ô vuông (hổ, hươu, gấu, khỉ, hạc), cắt lười theo cỡ ảnh thật. */
let beastTex: Texture[] | null = null;
function beast(i: number): Texture | null {
  const t = art('hoa_da_beasts');
  if (!t) return null;
  // Ảnh nạp lại sau khi gói bị trả (vfx/packs.ts) là texture mới: cắt lại năm ô.
  if (!beastTex || beastTex[0]!.source !== t.source) {
    const cell = t.width / 5;
    beastTex = [];
    for (let k = 0; k < 5; k++) beastTex.push(new Texture({ source: t.source, frame: new Rectangle(k * cell, 0, cell, t.height) }));
  }
  return beastTex[i % 5]!;
}

// Hình nhỏ vẽ bằng code

type Glyph = 'heart' | 'note' | 'note2' | 'needle' | 'wave' | 'plank';
let glyphs: Record<Glyph, Texture> | null = null;

function glyph(n: Glyph): Texture {
  if (!glyphs) glyphs = buildGlyphs();
  return glyphs[n];
}

function buildGlyphs(): Record<Glyph, Texture> {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  const R: Record<Glyph, [number, number, number, number]> = {
    heart: [0, 0, 56, 52], note: [56, 0, 44, 60], note2: [100, 0, 60, 60], needle: [160, 0, 80, 14],
    wave: [0, 60, 48, 68], plank: [56, 66, 84, 26]
  };
  const white = (blur: number) => { g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff'; g.shadowColor = '#ffffff'; g.shadowBlur = blur; };

  // Trái tim: hai cung tròn và mũi nhọn, có quầng mờ để blend add sáng như neon.
  {
    const [x, y, w, h] = R.heart;
    g.save(); white(5); g.translate(x + w / 2, y + h / 2 + 2);
    g.beginPath();
    g.moveTo(0, 16);
    g.bezierCurveTo(-26, 0, -18, -22, 0, -10);
    g.bezierCurveTo(18, -22, 26, 0, 0, 16);
    g.fill(); g.restore();
  }
  // Nốt móc đơn.
  {
    const [x, y] = R.note;
    g.save(); white(4); g.translate(x + 14, y + 46);
    g.beginPath(); g.ellipse(0, 0, 9, 6.5, -0.4, 0, Math.PI * 2); g.fill();
    g.fillRect(6.5, -38, 3.5, 38);
    g.beginPath(); g.moveTo(10, -38); g.quadraticCurveTo(26, -28, 20, -12); g.quadraticCurveTo(22, -24, 10, -28); g.fill();
    g.restore();
  }
  // Hai nốt nối dầm.
  {
    const [x, y] = R.note2;
    g.save(); white(4); g.translate(x + 12, y + 48);
    g.beginPath(); g.ellipse(0, 0, 8.5, 6, -0.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(28, -6, 8.5, 6, -0.4, 0, Math.PI * 2); g.fill();
    g.fillRect(6, -38, 3.2, 38); g.fillRect(34, -44, 3.2, 38);
    g.beginPath(); g.moveTo(6, -38); g.lineTo(37.2, -44); g.lineTo(37.2, -36); g.lineTo(6, -30); g.fill();
    g.restore();
  }
  // Kim châm: thân bạc mảnh, mũi sáng, đốc kim to hơn.
  {
    const [x, y, w, h] = R.needle;
    g.save(); white(3);
    const grad = g.createLinearGradient(x + 4, 0, x + w - 4, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.5)'); grad.addColorStop(0.8, '#ffffff'); grad.addColorStop(1, '#ffffff');
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(x + 4, y + h / 2 - 2); g.lineTo(x + w - 4, y + h / 2); g.lineTo(x + 4, y + h / 2 + 2); g.fill();
    g.fillStyle = '#ffffff'; g.fillRect(x + 4, y + h / 2 - 3, 10, 6);
    g.restore();
  }
  // Sóng âm hình vòng cung ")" dày ở giữa, mảnh hai đầu.
  {
    const [x, y, w, h] = R.wave;
    g.save(); white(6); g.translate(x + 10, y + h / 2);
    g.beginPath();
    g.arc(-30, 0, 52, -0.62, 0.62);
    g.arc(-30, 0, 42, 0.5, -0.5, true);
    g.closePath(); g.fill(); g.restore();
    void w;
  }
  // Ván cầu gỗ: vẽ màu thật (blend thường, không tô màu), viền đen dày như art tướng.
  {
    const [x, y, w, h] = R.plank;
    g.save(); g.shadowBlur = 0;
    g.fillStyle = '#a8682c'; g.strokeStyle = '#140c06'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 3); g.fill(); g.stroke();
    g.strokeStyle = '#7a461a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x + 10, y + 10); g.lineTo(x + w - 18, y + 9); g.moveTo(x + 16, y + h - 9); g.lineTo(x + w - 10, y + h - 10); g.stroke();
    g.fillStyle = '#2a1a0e'; g.beginPath(); g.arc(x + 9, y + h / 2, 2, 0, Math.PI * 2); g.arc(x + w - 9, y + h / 2, 2, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const base = Texture.from(c);
  const out = {} as Record<Glyph, Texture>;
  for (const k of Object.keys(R) as Glyph[]) {
    const [x, y, w, h] = R[k];
    out[k] = new Texture({ source: base.source, frame: new Rectangle(x, y, w, h) });
  }
  return out;
}

// Hiệu ứng

export const TAMQUOC_FX: Record<string, CustomFx> = {
  /**
   * Quan Vũ, Thanh Long Yển Nguyệt: rồng xanh (art) vụt từ sau lưng dọc đường cột về phía địch, lượn sóng nhẹ, quầng
   * xanh add phía sau và lửa xanh rơi theo đuôi. length: quãng bay (px), height: độ cao so với chân, width: bề ngang rồng.
   */
  x_quan_vu_dragon: (stage, ev, p, ctx, color) => {
    const face = ctx.caster.facing;
    const tex = art('quan_vu_dragon');
    const dur = ev.dur ?? 0.75, len = ev.length ?? 700, lift = ev.height ?? 150, width = ev.width ?? 300;
    let dx = ctx.dirX, dy = ctx.dirY;
    const l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = face; dy = 0; } else { dx /= l; dy /= l; }
    const x0 = p.x - dx * 140, y0 = p.feet - lift - dy * 140;
    const flip = dx < 0;
    const head = tex ?? vfx('flare');
    const sc = tex ? width / tex.width : 2.2;
    const list: Sprite[] = [];
    const glow = take(stage, stage.glow, tex ?? vfx('glow'), 'add');
    glow.tint = color;
    const body = take(stage, stage.over, head, 'normal');
    if (!tex) { body.blendMode = 'add'; body.tint = color; }
    list.push(glow, body);
    const base = Math.atan2(dy, dx) - (flip ? Math.PI : 0);
    let t = 0, emit = 0;
    stage.addUpdater(dt => {
      t += dt;
      const u = clamp01(t / dur);
      const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);   // chậm, vụt, chậm
      const wave = Math.sin(u * Math.PI * 3) * 18;
      const x = x0 + dx * len * e, y = y0 + dy * len * e + wave;
      const a = u < 0.15 ? u / 0.15 : u > 0.75 ? (1 - u) / 0.25 : 1;
      const tilt = Math.cos(u * Math.PI * 3) * 0.12 * (flip ? -1 : 1);
      body.position.set(x, y); body.rotation = base + tilt; body.scale.set(flip ? -sc : sc, sc); body.alpha = a;
      glow.position.set(x, y); glow.rotation = body.rotation; glow.scale.set(body.scale.x * 1.08, sc * 1.12); glow.alpha = a * 0.45;
      emit -= dt;
      if (emit <= 0 && a > 0.2) {
        emit = 0.035;
        const tail = tex ? width * 0.42 : 30;
        stage.sparks.burst(x - dx * tail, y - dy * tail + rnd(-12, 12), {
          count: 2, color: 0xb0ffd0, color2: color, frame: 'fire', speed: [20, 70], life: [0.3, 0.5], gravity: -200,
          size: 0.5, size2: 0.15, alpha: 0.8, priority: 0
        });
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Hứa Chử, Cởi Trần Đánh: đầu hổ (art) hiện sau lưng, bật to ra như gầm, rung một lúc rồi tan. Đặt ở lớp ground nên
   * nằm sau con rối; quầng cam add phía sau cho hổ nổi trên nền tối.
   */
  x_hua_chu_tiger: (stage, ev, p, ctx, color) => {
    const tex = art('hua_chu_tiger');
    const dur = ev.dur ?? 1, size = ev.width ?? 150;
    const list: Sprite[] = [];
    const halo = take(stage, stage.ground, vfx('glow'), 'add');
    halo.tint = color;
    list.push(halo);
    const tiger = tex ? take(stage, stage.ground, tex, 'normal') : null;
    if (tiger) list.push(tiger);
    const sc = tex ? size / Math.max(tex.width, tex.height) : 1;
    const face = ctx.caster.facing;
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      const u = t / dur;
      const pop = t < 0.14 ? 0.3 + 0.8 * (t / 0.14) : t < 0.24 ? 1.1 - 0.1 * ((t - 0.14) / 0.1) : 1;
      const a = t < 0.1 ? t / 0.1 : u > 0.7 ? clamp01((1 - u) / 0.3) : 1;
      const shake = u < 0.65 ? Math.sin(t * 90) * 3 : 0;
      halo.position.set(p.x, p.y); halo.scale.set(2.4 * pop); halo.alpha = a * 0.35;
      if (tiger) {
        tiger.position.set(p.x - face * 6 + shake, p.y - 10);
        tiger.scale.set(sc * pop * (face < 0 ? -1 : 1), sc * pop);
        tiger.alpha = a * 0.78;
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Hoa Đà, Ngũ Cầm Hí. params.mode:
   *   parade: năm con thú (art: hổ, hươu, gấu, khỉ, hạc) lần lượt hiện thành vòng cung trên đầu Hoa Đà, nhún nhảy.
   *   fly: mỗi đồng minh được hồi một con thú bay vồng từ Hoa Đà tới, tới nơi nở ra rồi tan thành hạt xanh.
   */
  x_hoa_da_beasts: (stage, ev, p, ctx, color) => {
    const mode = ev.params?.mode ?? 'parade';
    const face = ctx.caster.facing;
    const list: Sprite[] = [];
    const px = 108 / 256;   // cỡ một con trên sân so với ô 256 px
    if (mode === 'parade') {
      const dur = ev.dur ?? 0.8, R = ev.radius ?? 100;
      const items: Array<{ s: Sprite | null; g: Sprite; x: number; y: number; d: number }> = [];
      for (let i = 0; i < 5; i++) {
        const ang = (-165 + i * 37.5) * DEG;
        const x = p.x + Math.cos(ang) * R * face, y = p.y - 30 + Math.sin(ang) * R * 0.75;
        const g = take(stage, stage.glow, vfx('glow'), 'add'); g.tint = color; list.push(g);
        const tex = beast(i);
        const s = tex ? take(stage, stage.over, tex, 'normal') : null;
        if (s) list.push(s);
        items.push({ s, g, x, y, d: i * 0.07 });
      }
      let t = 0;
      stage.addUpdater(dt => {
        t += dt;
        for (let i = 0; i < items.length; i++) {
          const it = items[i]!;
          const lt = t - it.d, life = dur - it.d;
          if (lt < 0) continue;
          const pop = lt < 0.12 ? lt / 0.12 : 1;
          const a = lt > life - 0.2 ? clamp01((life - lt) / 0.2) : 1;
          const bob = Math.sin(lt * 14 + i) * 4;
          it.g.position.set(it.x, it.y + bob); it.g.scale.set(1.2 * pop); it.g.alpha = 0.28 * a;
          if (it.s) { it.s.position.set(it.x, it.y + bob); it.s.scale.set(px * pop * (face < 0 ? -1 : 1), px * pop); it.s.alpha = a; }
        }
        return t < dur;
      }, () => dropAll(stage, list));
      return;
    }
    // fly
    const dur = ev.dur ?? 0.4;
    const idx = Math.max(0, p.unit ? ctx.allies.indexOf(p.unit) : 0);
    const from = ctx.caster.center();
    const tex = beast(idx);
    const g = take(stage, stage.glow, vfx('glow'), 'add'); g.tint = color; list.push(g);
    const s = tex ? take(stage, stage.over, tex, 'normal') : null;
    if (s) list.push(s);
    const flip = p.x < from.x;
    let t = 0, burst = false;
    const tail = 0.3;
    stage.addUpdater(dt => {
      t += dt;
      const u = clamp01(t / dur);
      const x = from.x + (p.x - from.x) * u, y = from.y + (p.y - from.y) * u - Math.sin(u * Math.PI) * 70;
      let sc = px * (0.6 + 0.4 * u), a = Math.min(1, t / 0.08);
      if (t > dur) {
        const v = clamp01((t - dur) / tail);
        sc = px * (1 + 0.5 * v); a = 1 - v;
        if (!burst) {
          burst = true;
          stage.sparks.burst(p.x, p.y, { count: 5, color: 0xffffff, color2: color, frame: 'star', speed: [60, 180], life: [0.35, 0.6], gravity: -120, size: 0.45, size2: 0.1 });
        }
      }
      g.position.set(x, y); g.scale.set(sc / px * 1.1); g.alpha = a * 0.28;
      if (s) { s.position.set(x, y); s.scale.set(flip ? -sc : sc, sc); s.alpha = a; }
      return t < dur + tail;
    }, () => dropAll(stage, list));
  },

  /** Tư Mã Ý, Nằm Chờ: sao vàng xoay vòng trên đầu kẻ bị choáng (bám theo nó). count, radius, dur. */
  x_tu_ma_y_stun: (stage, ev, p, _ctx, color) => {
    const n = ev.count ?? 3, R = ev.radius ?? 26, dur = ev.dur ?? 1.2;
    const list: Sprite[] = [];
    for (let i = 0; i < n; i++) { const s = take(stage, stage.glow, vfx('star'), 'add'); s.tint = color; list.push(s); }
    const h = { x: 0, y: 0 };
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      headOf(p, h);
      const a = t < 0.1 ? t / 0.1 : t > dur - 0.25 ? clamp01((dur - t) / 0.25) : 1;
      for (let i = 0; i < n; i++) {
        const ang = t * 7 + (i / n) * Math.PI * 2;
        const depth = Math.sin(ang);   // dương là phía người xem
        const s = list[i]!;
        s.position.set(h.x + Math.cos(ang) * R, h.y + depth * R * 0.32);
        s.scale.set(0.42 + depth * 0.1);
        s.rotation += dt * 6;
        s.alpha = a * (0.7 + depth * 0.3);
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Điêu Thuyền: trái tim hồng. params.mode rise: tim bay lên lả lơi rồi tan (count, dur). orbit: tim xoay quanh đầu kẻ bị
   * mê hoặc suốt dur giây, đập phập phồng (count, radius, dur).
   */
  x_dieu_thuyen_hearts: (stage, ev, p, _ctx, color) => {
    const n = ev.count ?? 3, dur = ev.dur ?? 0.8;
    const list: Sprite[] = [];
    for (let i = 0; i < n; i++) { const s = take(stage, stage.glow, glyph('heart'), 'add'); s.tint = color; list.push(s); }
    if ((ev.params?.mode ?? 'rise') === 'orbit') {
      const R = ev.radius ?? 30, h = { x: 0, y: 0 };
      let t = 0;
      stage.addUpdater(dt => {
        t += dt;
        headOf(p, h);
        const a = t < 0.15 ? t / 0.15 : t > dur - 0.3 ? clamp01((dur - t) / 0.3) : 1;
        const beat = 1 + Math.max(0, Math.sin(t * 12)) * 0.18;
        for (let i = 0; i < n; i++) {
          const ang = t * 3.2 + (i / n) * Math.PI * 2, depth = Math.sin(ang);
          const s = list[i]!;
          s.position.set(h.x + Math.cos(ang) * R, h.y + 6 + depth * R * 0.35);
          s.scale.set((0.42 + depth * 0.08) * beat);
          s.alpha = a * (0.75 + depth * 0.25);
        }
        return t < dur;
      }, () => dropAll(stage, list));
      return;
    }
    const m = list.map(() => ({ x: p.x + rnd(-18, 18), y: p.y + rnd(-10, 10), vx: rnd(-50, 50), vy: rnd(-150, -90), ph: rnd(0, 6), d: rnd(0, 0.15), sc: rnd(0.35, 0.55) }));
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      for (let i = 0; i < n; i++) {
        const q = m[i]!, s = list[i]!;
        const lt = t - q.d;
        if (lt < 0) continue;
        q.x += q.vx * dt; q.y += q.vy * dt;
        const u = clamp01(lt / (dur - q.d));
        s.position.set(q.x + Math.sin(lt * 8 + q.ph) * 8, q.y);
        s.scale.set(q.sc * (lt < 0.1 ? lt / 0.1 : 1));
        s.rotation = Math.sin(lt * 6 + q.ph) * 0.3;
        s.alpha = u > 0.6 ? (1 - u) / 0.4 : 1;
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /** Tiểu Kiều: nốt nhạc bay lên uốn lượn theo nhịp rồi tan (count, dur). */
  x_tieu_kieu_notes: (stage, ev, p, _ctx, color) => {
    const n = ev.count ?? 3, dur = ev.dur ?? 0.9;
    const list: Sprite[] = [];
    const m: Array<{ x: number; y: number; vx: number; vy: number; ph: number; d: number; sc: number }> = [];
    for (let i = 0; i < n; i++) {
      const s = take(stage, stage.glow, glyph(i % 2 ? 'note2' : 'note'), 'add');
      s.tint = color; list.push(s);
      m.push({ x: p.x + rnd(-16, 16), y: p.y + rnd(-12, 6), vx: rnd(-40, 40), vy: rnd(-120, -70), ph: rnd(0, 6), d: i * 0.08, sc: rnd(0.45, 0.62) });
    }
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      for (let i = 0; i < n; i++) {
        const q = m[i]!, s = list[i]!;
        const lt = t - q.d;
        if (lt < 0) continue;
        q.x += q.vx * dt; q.y += q.vy * dt;
        const u = clamp01(lt / (dur - q.d));
        s.position.set(q.x + Math.sin(lt * 7 + q.ph) * 12, q.y);
        s.scale.set(q.sc * (lt < 0.1 ? lt / 0.1 : 1));
        s.rotation = Math.sin(lt * 7 + q.ph) * 0.25;
        s.alpha = u > 0.55 ? (1 - u) / 0.45 : 1;
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /** Trương Phi, Gầm Cầu Trường Bản: từng vòng sóng âm bật ra từ miệng, bay về phía địch, nở to dần rồi tan. count,
   *  interval (giây giữa hai vòng), velocity (px/giây), dur (đời một vòng). */
  x_truong_phi_roar: (stage, ev, p, ctx, color) => {
    const n = ev.count ?? 5, gap = ev.interval ?? 0.07, v = ev.velocity ?? 520, life = ev.dur ?? 0.7;
    const face = ctx.caster.facing;
    let dx = ctx.dirX, dy = ctx.dirY;
    const l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = face; dy = 0; } else { dx /= l; dy /= l; }
    const rot = Math.atan2(dy, dx);
    const list: Sprite[] = [];
    for (let i = 0; i < n; i++) { const s = take(stage, stage.glow, glyph('wave'), 'add'); s.tint = color; s.rotation = rot; list.push(s); }
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      for (let i = 0; i < n; i++) {
        const lt = t - i * gap, s = list[i]!;
        if (lt < 0 || lt > life) { s.alpha = 0; continue; }
        const u = lt / life, d = 24 + v * lt;
        s.position.set(p.x + dx * d, p.y + dy * d);
        s.scale.set(0.8 + u * 1.2, 0.7 + u * 2.2);
        s.alpha = (u < 0.1 ? u / 0.1 : 1 - u) * 0.85;
      }
      return t < (n - 1) * gap + life;
    }, () => dropAll(stage, list));
  },

  /** Trương Phi: ván cầu gỗ bật tung dưới chân địch rồi rơi xuống nảy trên mặt đất, nằm lại một lúc rồi mờ. count,
   *  radius (vùng rải), dur. */
  x_truong_phi_planks: (stage, ev, p) => {
    const n = ev.count ?? 8, R = ev.radius ?? 110, dur = ev.dur ?? 1.1;
    const list: Sprite[] = [];
    const m: Array<{ x: number; y: number; vx: number; vy: number; spin: number; floor: number; sc: number; rest: boolean }> = [];
    for (let i = 0; i < n; i++) {
      const s = take(stage, stage.over, glyph('plank'), 'normal');
      list.push(s);
      const ox = rnd(-R, R), oy = rnd(-R, R) * 0.35;
      m.push({ x: p.x + ox, y: p.feet + oy, vx: ox * rnd(0.6, 1.4), vy: rnd(-560, -320), spin: rnd(-9, 9), floor: p.feet + oy + 4, sc: rnd(0.48, 0.66), rest: false });
      s.rotation = rnd(-0.4, 0.4);
    }
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      const a = t > dur - 0.3 ? clamp01((dur - t) / 0.3) : 1;
      for (let i = 0; i < n; i++) {
        const q = m[i]!, s = list[i]!;
        if (!q.rest) {
          q.vy += 1500 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
          s.rotation += q.spin * dt;
          if (q.y >= q.floor && q.vy > 0) {
            q.y = q.floor;
            if (q.vy > 260) { q.vy *= -0.3; q.vx *= 0.5; q.spin *= 0.4; }
            else { q.rest = true; s.rotation = Math.round(s.rotation / Math.PI) * Math.PI + rnd(-0.2, 0.2); }
          }
        }
        s.position.set(q.x, q.y);
        s.scale.set(q.sc, q.sc);
        s.alpha = a;
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /** Hoa Đà, Châm Cứu: vài cây kim bạc phóng từ tay Hoa Đà tới đồng minh được hồi, cắm vào thì lóe sáng. count, dur. */
  x_hoa_da_needle: (stage, ev, p, ctx, color) => {
    const n = ev.count ?? 3, dur = ev.dur ?? 0.24;
    const from = ctx.caster.weaponTip();
    const list: Sprite[] = [];
    const m: Array<{ d: number; oy: number; done: boolean }> = [];
    for (let i = 0; i < n; i++) {
      const s = take(stage, stage.glow, glyph('needle'), 'add');
      s.tint = 0xffffff; list.push(s);
      m.push({ d: i * 0.035, oy: (i - (n - 1) / 2) * 7, done: false });
    }
    const rot = Math.atan2(p.y - from.y, p.x - from.x);
    let t = 0;
    const tail = 0.18;
    stage.addUpdater(dt => {
      t += dt;
      for (let i = 0; i < n; i++) {
        const q = m[i]!, s = list[i]!;
        const lt = t - q.d;
        if (lt < 0) continue;
        const u = clamp01(lt / dur);
        s.position.set(from.x + (p.x - from.x) * u, from.y + (p.y - from.y) * u + q.oy * (1 - u * 0.6));
        s.rotation = rot;
        s.scale.set(0.7);
        s.alpha = lt > dur ? clamp01(1 - (lt - dur) / tail) : 1;
        if (!q.done && lt >= dur) {
          q.done = true;
          stage.sparks.burst(s.x, s.y, { count: 3, color: 0xffffff, color2: color, frame: 'spark', speed: [60, 160], life: [0.12, 0.25], size: 0.35, size2: 0.1, priority: 0 });
        }
      }
      return t < (n - 1) * 0.035 + dur + tail;
    }, () => dropAll(stage, list));
  },

  // Chiêu Siêu Việt
  // Tông Giấy Mực: nét mực, giấy ngà, son trầm, art ở public/vfx/transcend_a/ (art/vfx/transcend_a/build.py). Không quầng
  // add lớn, không bloom; hình chính blend thường ở lớp over hoặc ground.

  /**
   * Gia Cát Lượng, Bát Trận Đồ: tám tảng đá (art) trồi lên quanh cụm mục tiêu trên một hình bát giác nét mực vẽ dần dưới đất,
   * trận đồ xoay chậm (đá đi theo vòng), sương giấy bò quanh, hết giờ thì đá lún xuống. radius, dur.
   */
  x_gia_cat_luong_bagua: (stage, ev, p) => {
    const R = ev.radius ?? 170, dur = ev.dur ?? 1.6, n = 8, FLAT = 0.42;
    const stoneTex = art('transcend_a/gia_cat_luong_stone');
    const list: Sprite[] = [];
    const edges: Sprite[] = [];
    for (let i = 0; i < n; i++) {
      const e = take(stage, stage.ground, Texture.WHITE, 'normal');
      e.tint = 0x8a7a64; e.anchor.set(0, 0.5);
      edges.push(e); list.push(e);
    }
    const stones: Sprite[] = [];
    if (stoneTex) for (let i = 0; i < n; i++) { const s = take(stage, stage.over, stoneTex, 'normal'); s.anchor.set(0.5, 1); stones.push(s); list.push(s); }
    const cx = p.x, cy = p.feet;
    let t = 0, emit = 0;
    stage.addUpdater(dt => {
      t += dt;
      const turn = t * 0.5;
      const fade = clamp01((dur - t) / 0.3);
      // Bát giác: cạnh i vẽ dần trong 0,05 đến 0,35 giây, lần lượt quanh vòng.
      for (let i = 0; i < n; i++) {
        const a0 = turn + (i / n) * Math.PI * 2, a1 = turn + ((i + 1) / n) * Math.PI * 2;
        const x0 = cx + Math.cos(a0) * R, y0 = cy + Math.sin(a0) * R * FLAT;
        const x1 = cx + Math.cos(a1) * R, y1 = cy + Math.sin(a1) * R * FLAT;
        const grow = clamp01((t - 0.04 * i) / 0.12);
        const e = edges[i]!;
        e.position.set(x0, y0);
        e.rotation = Math.atan2(y1 - y0, x1 - x0);
        e.width = Math.hypot(x1 - x0, y1 - y0) * grow; e.height = 5;
        e.alpha = 0.8 * fade;
      }
      // Đá trồi lần lượt, đứng sau hay trước cụm theo nửa vòng (đá phía người xem vẽ trên con rối).
      for (let i = 0; i < stones.length; i++) {
        const s = stones[i]!;
        const a = turn + ((i + 0.5) / n) * Math.PI * 2;
        const up = clamp01((t - 0.12 - 0.035 * i) / 0.16);
        const k = stoneTex ? 64 / stoneTex.height : 1;
        s.position.set(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * FLAT * 0.94);
        s.scale.set(k * (Math.cos(a) > 0 ? -1 : 1), k * (up < 1 ? up * 1.08 : 1) * (t > dur - 0.3 ? fade : 1));
        s.alpha = up > 0 ? Math.min(1, up * 3) : 0;
        if (s.parent !== (Math.sin(a) > 0 ? stage.over : stage.ground)) (Math.sin(a) > 0 ? stage.over : stage.ground).addChild(s);
      }
      emit -= dt;
      if (emit <= 0 && t < dur - 0.3) {
        emit = 0.09;
        const a = rnd(0, Math.PI * 2);
        stage.dust.burst(cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * FLAT * 0.8, {
          count: 1, frame: 'dust', color: PAPER, alpha: 0.4, speed: [20, 60], life: [0.6, 1], angle: a + Math.PI / 2, spread: 0.6,
          flat: 0.4, gravity: -10, drag: 1.5, size: 1, size2: 2.6, fadeIn: 0.3, priority: 0
        });
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Lữ Bố, Xích Thố Đạp Trận: Xích Thố (art) phi từ sau lưng dọc hướng cột, tới mục tiêu đầu đúng mốc chạm (t âm của sự kiện),
   * phi tiếp qua cả cột rồi mờ; vó nảy theo nhịp phi, bụi mực cuộn sau vó, than hồng nhỏ rơi theo bờm. length, height, dur.
   */
  x_lu_bo_hare: (stage, ev, p, ctx) => {
    const tex = art('transcend_a/lu_bo_hare');
    const face = ctx.caster.facing;
    let dx = ctx.dirX, dy = ctx.dirY;
    const l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = face; dy = 0; } else { dx /= l; dy /= l; }
    const arrive = Math.max(0.12, -ev.t), dur = ev.dur ?? arrive + 0.45;
    const tgt = ctx.targets[0];
    const reach = tgt ? Math.hypot(tgt.root.x - p.x, tgt.root.y - p.feet) + 40 : 260;
    const back = 150, len = ev.length ?? reach + back + 380;
    const H = ev.height ?? 170;
    const sc = tex ? H / tex.height : 1;
    const x0 = p.x - dx * back, y0 = p.feet - dy * back;
    const list: Sprite[] = [];
    const body = tex ? take(stage, stage.over, tex, 'normal') : null;
    if (body) { body.anchor.set(0.5, 0.92); list.push(body); }
    const flip = dx < 0;
    let t = 0, emit = 0;
    const speed = (reach + back) / arrive;
    stage.addUpdater(dt => {
      t += dt;
      const d = Math.min(len, speed * t * (t > arrive ? 1.15 : 1));
      const x = x0 + dx * d, y = y0 + dy * d;
      const a = Math.min(clamp01(t / 0.08), clamp01((dur - t) / 0.18));
      const gallop = Math.abs(Math.sin(t * 20));
      if (body) {
        body.position.set(x, y - gallop * 10);
        body.scale.set(flip ? -sc : sc, sc * (0.97 + gallop * 0.05));
        body.rotation = (gallop - 0.5) * 0.08 * (flip ? -1 : 1);
        body.alpha = a;
        body.zIndex = y;
      }
      emit -= dt;
      if (emit <= 0 && a > 0.3) {
        emit = 0.03;
        stage.dust.burst(x - dx * H * 0.6, y - 4, {
          count: 2, frame: 'dust', color: 0x4a3428, color2: 0x6e5a50, alpha: 0.55, speed: [40, 140], life: [0.35, 0.6],
          angle: Math.atan2(-dy, -dx), spread: 1.2, flat: 0.4, gravity: -40, drag: 3, size: 0.8, size2: 2, priority: 0
        });
        stage.sparks.burst(x - dx * H * 0.3, y - H * 0.75, {
          count: 1, frame: 'fire', color: 0xd88a4a, color2: 0x7a2a22, speed: [20, 70], life: [0.2, 0.35], gravity: -120,
          size: 0.35, size2: 0.15, alpha: 0.7, priority: 0
        });
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Chu Du, Khúc Có Sai: năm dòng kẻ nhạc bằng mực trải từ người ra chiêu về phía cụm địch, nốt nhạc màu giấy trôi trên dòng
   * kẻ; tới mốc chạm (t âm của sự kiện) một nốt son bật to trên từng mục tiêu, lắc, nứt ra thành lửa nhỏ (Chu Lang lại đốt).
   */
  x_chu_du_staff: (stage, ev, p, ctx) => {
    const face = ctx.caster.facing;
    const hit = Math.max(0.1, -ev.t), dur = ev.dur ?? hit + 0.7;
    let dx = ctx.dirX, dy = ctx.dirY;
    const l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = face; dy = 0; } else { dx /= l; dy /= l; }
    const len = ev.length ?? 520, gap = 9;
    const ang = Math.atan2(dy, dx);
    const nx = -dy, ny = dx;
    const list: Sprite[] = [];
    const lines: Sprite[] = [];
    for (let i = 0; i < 5; i++) {
      const s = take(stage, stage.over, Texture.WHITE, 'normal');
      s.anchor.set(0, 0.5); s.tint = INK; s.rotation = ang;
      lines.push(s); list.push(s);
    }
    const notes: Sprite[] = [];
    for (let i = 0; i < 7; i++) {
      const s = take(stage, stage.over, glyph(i % 3 ? 'note' : 'note2'), 'normal');
      s.tint = i % 2 ? PAPER : 0xd9c8a2;
      notes.push(s); list.push(s);
    }
    const ox = p.x + dx * 40, oy = p.y - 60;
    const wrong: Array<{ s: Sprite; u: UnitView; cracked: boolean }> = [];
    let popped = false;
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      const open = clamp01(t / 0.25), fade = clamp01((dur - t) / 0.3);
      for (let i = 0; i < 5; i++) {
        const s = lines[i]!;
        const off = (i - 2) * gap + Math.sin(t * 4 + i) * 3;
        s.position.set(ox + nx * off, oy + ny * off);
        s.width = len * open; s.height = 2.2;
        s.alpha = 0.75 * fade;
      }
      for (let i = 0; i < notes.length; i++) {
        const s = notes[i]!;
        const u = ((t * 0.9 + i / notes.length) % 1);
        const off = ((i * 3) % 5 - 2) * gap + Math.sin(t * 9 + i) * 2;
        s.position.set(ox + dx * len * u * open + nx * off, oy + dy * len * u * open + ny * off - 8);
        s.scale.set(0.5);
        s.alpha = fade * clamp01(u * 6) * clamp01((1 - u) * 6);
      }
      if (!popped && t >= hit) {
        popped = true;
        for (const u of ctx.targets) {
          if (!u.alive) continue;
          const s = take(stage, stage.top, glyph('note'), 'normal');
          s.tint = SON;
          wrong.push({ s, u, cracked: false }); list.push(s);
        }
      }
      for (const w of wrong) {
        const { s, u } = w;
        const k = t - hit;
        const hx = u.root.x + u.body.x, hy = u.root.y + u.body.y - u.height - 30;
        const crack = k > 0.32;
        s.position.set(hx + (crack ? 0 : Math.sin(k * 60) * 4), hy - Math.min(1, k / 0.12) * 16);
        s.scale.set(k < 0.12 ? 0.4 + k / 0.12 * 0.75 : 1.15);
        s.alpha = crack ? clamp01(1 - (k - 0.32) / 0.12) : 1;
        if (crack && !w.cracked) {
          w.cracked = true;
          stage.sparks.burst(hx, hy, { count: 6, frame: 'fire', color: 0xd88a4a, color2: 0x7a2a22, speed: [60, 200], life: [0.25, 0.45], gravity: -160, size: 0.45, size2: 0.2, alpha: 0.85, priority: 1 });
          stage.dust.burst(hx, hy, { count: 3, frame: 'dust', color: INK, alpha: 0.5, speed: [30, 90], life: [0.4, 0.6], gravity: -50, drag: 2, size: 0.6, size2: 1.6, priority: 0 });
        }
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Quan Vũ, Ôn Tửu Trảm: chén rượu đồng (art) đặt ở chỗ đứng lúc ra chiêu, hơi ấm bốc lên mảnh từ miệng chén suốt dur giây,
   * rồi mờ. dur.
   */
  x_quan_vu_cup: (stage, ev, p) => {
    const tex = art('transcend_a/quan_vu_cup');
    const dur = ev.dur ?? 1.6;
    const list: Sprite[] = [];
    const cup = tex ? take(stage, stage.over, tex, 'normal') : null;
    const x = p.x, y = p.feet;
    if (cup) { cup.anchor.set(0.5, 1); cup.scale.set(46 / tex!.height); cup.position.set(x, y); list.push(cup); }
    let t = 0, emit = 0;
    stage.addUpdater(dt => {
      t += dt;
      const a = Math.min(clamp01(t / 0.12), clamp01((dur - t) / 0.3));
      if (cup) { cup.alpha = a; cup.scale.y = (46 / tex!.height) * (t < 0.12 ? 0.8 + t / 0.12 * 0.2 : 1); }
      emit -= dt;
      if (emit <= 0 && a > 0.4) {
        emit = 0.12;
        stage.dust.burst(x - 4, y - 42, { count: 1, frame: 'dust', color: PAPER, alpha: 0.45, speed: [20, 40], life: [0.7, 1], angle: -Math.PI / 2, spread: 0.4, gravity: -30, drag: 1, size: 0.35, size2: 1.4, fadeIn: 0.3, priority: 0 });
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Tư Mã Ý, Cáo Bệnh Đoạt Quyền: ấn ngọc (art) rơi từ trên xuống đầu mục tiêu, nện đúng mốc chạm (t âm của sự kiện): dấu son
   * vuông in dưới chân, vòng mực, bụi; ấn nảy lên rồi mờ; sáu hạt nộ son sẫm bị hút từ mục tiêu về người ra chiêu. fall.
   */
  x_tu_ma_y_seal: (stage, ev, p, ctx) => {
    const tex = art('transcend_a/tu_ma_y_seal');
    const hit = Math.max(0.12, -ev.t), dur = hit + 0.9;
    const list: Sprite[] = [];
    const seal = tex ? take(stage, stage.top, tex, 'normal') : null;
    const sc = tex ? 70 / tex.height : 1;
    if (seal) { seal.anchor.set(0.5, 1); list.push(seal); }
    const print = take(stage, stage.ground, Texture.WHITE, 'normal');
    print.tint = SON; list.push(print);
    const drains: Sprite[] = [];
    for (let i = 0; i < 6; i++) { const s = take(stage, stage.over, vfx('dust'), 'normal'); s.tint = 0x7a2a22; drains.push(s); list.push(s); }
    const u = p.unit;
    let stamped = false;
    let t = 0;
    stage.addUpdater(dt => {
      t += dt;
      const hx = u ? u.root.x + u.body.x : p.x, top = u ? u.root.y + u.body.y - u.height - 6 : p.y - 70, feet = u ? u.root.y : p.feet;
      if (seal) {
        let y: number;
        if (t < hit) { const k = t / hit; y = top - 260 * (1 - k * k); }
        else { const k = t - hit; y = top - Math.sin(Math.min(1, k / 0.35) * Math.PI) * 40 - k * 20; }
        seal.position.set(hx, y);
        seal.scale.set(sc * (t >= hit && t < hit + 0.06 ? 1.1 : 1), sc * (t >= hit && t < hit + 0.06 ? 0.85 : 1));
        seal.alpha = t < hit ? clamp01(t / 0.08) : clamp01((hit + 0.55 - t) / 0.2);
      }
      if (!stamped && t >= hit) {
        stamped = true;
        stage.ring(hx, feet, INK, 0.3, 1.5, 0.35);
        stage.dust.burst(hx, feet - 4, { count: 8, frame: 'dust', color: INK, color2: 0x4a3428, alpha: 0.6, speed: [80, 220], life: [0.35, 0.6], spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.6, priority: 0 });
        stage.dust.burst(hx, top + 10, { count: 4, frame: 'dust', color: PAPER, alpha: 0.6, speed: [60, 160], life: [0.3, 0.5], spread: Math.PI * 2, gravity: -40, drag: 3, size: 0.5, size2: 1.2, priority: 0 });
      }
      const k = t - hit;
      print.position.set(hx, feet);
      print.anchor.set(0.5);
      print.width = 54; print.height = 54 * 0.42;
      print.skew.set(0, 0);
      print.alpha = k < 0 ? 0 : 0.55 * clamp01((dur - t) / 0.4);
      for (let i = 0; i < drains.length; i++) {
        const s = drains[i]!;
        const q = clamp01((k - 0.1 - i * 0.05) / 0.4);
        const cx = ctx.caster.root.x, cy = ctx.caster.root.y - ctx.caster.height * 0.55;
        s.position.set(hx + (cx - hx) * q, top + 40 + (cy - top - 40) * q - Math.sin(q * Math.PI) * 50);
        s.scale.set(0.35);
        s.alpha = q > 0 && q < 1 ? 0.8 : 0;
      }
      return t < dur;
    }, () => dropAll(stage, list));
  }
};

// VFX v2 (bước V3): phần nối người ra chiêu với mục tiêu
// Phần tử vật liệu lấy từ stage.v2 (V2Fx); chưa nạp atlas v2 thì các hiệu ứng này bỏ qua, timeline cũ vẫn chạy khi v2 tắt.
// Mảnh tq_* ở art/vfx/v2/tamquoc/frames.json, dải tq_* đăng ký ở đầu file.

type V2El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }

const centerOf = (u: UnitView, out: Pt = { x: 0, y: 0 }): Pt => { const c = u.center(); out.x = c.x; out.y = c.y; return out; };

interface FlyOpts {
  frame: V2Frame; ramp: string; size: number;
  /** Thời gian bay (giây) và thời gian tan sau khi tới. */
  travel: number; tail?: number; delay?: number;
  /** Cung bay: nhô lên (px) và lệch ngang so với đường thẳng (px). */
  lift?: number; side?: number;
  /** Mũ gia tốc dọc đường (lớn hơn 1 là chậm đầu nhanh cuối). */
  ease?: number;
  /** Góc cộng thêm để mảnh quay theo hướng bay (radian); null là giữ góc rot cố định. */
  rotOff?: number | null; rot?: number;
  inten?: number; layer?: V2Layer; stretch?: number; streak?: number; nvx?: number; from?: number; to?: number;
  /** Vệt để lại dọc đường: mỗi every giây một phần tử đứng yên tan dần. */
  trail?: { frame: V2Frame; every: number; size: number; life: number; inten?: number; rotOff?: number };
  arrive?: (x: number, y: number) => void;
}

/**
 * Một vật bay theo cung bậc hai từ a tới b() (b đọc lại mỗi khung nên bám theo mục tiêu bị đẩy lùi). Vật quay theo hướng bay,
 * để vệt dọc đường, tới nơi gọi arrive rồi tan bằng erosion trong tail giây. Engine chưa có fx stream nên
 * làm tạm ở đây bằng updater ghi thẳng toạ độ phần tử.
 */
function fly(stage: FxStage, v: V2Fx, a: Pt, b: () => Pt, o: FlyOpts) {
  const tail = o.tail ?? 0.16, total = o.travel + tail;
  const ramp = v.ramp(o.ramp);
  const sx = a.x, sy = a.y;
  let t = -(o.delay ?? 0), emit = 0, arrived = false, e: V2El | null = null, lx = sx, ly = sy;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    const B = b();
    const k = Math.min(1, t / o.travel);
    const u = Math.pow(k, o.ease ?? 1.25);
    const dx = B.x - sx, dy = B.y - sy, len = Math.hypot(dx, dy) || 1;
    const cx = (sx + B.x) / 2 - (dy / len) * (o.side ?? 0), cy = (sy + B.y) / 2 + (dx / len) * (o.side ?? 0) - (o.lift ?? 0);
    const w0 = (1 - u) * (1 - u), w1 = 2 * (1 - u) * u, w2 = u * u;
    const x = w0 * sx + w1 * cx + w2 * B.x, y = w0 * sy + w1 * cy + w2 * B.y;
    const tx = 2 * (1 - u) * (cx - sx) + 2 * u * (B.x - cx), ty = 2 * (1 - u) * (cy - sy) + 2 * u * (B.y - cy);
    const ang = Math.atan2(ty, tx);
    if (!e) {
      const so: V2Opts = {
        frame: o.frame, ramp, size: o.size, dur: total, inten: o.inten ?? 1.2, inten2: (o.inten ?? 1.2) * 0.8,
        from: o.from ?? 0.6, to: o.to ?? 1, grow: 0.25 * o.travel / total, fadeIn: Math.min(0.3, 0.06 / total), fadeAt: o.travel / total,
        soft: 0.3, layer: o.layer ?? 'glow', stretch: o.stretch, streak: o.streak ?? 0.5, nvx: o.nvx ?? -1.5, rot: o.rot ?? 0
      };
      e = v.spawn(x, y, so);
      if (!e) return false;
    }
    if (!e.live) return false;
    if (k < 1) {
      e.x = x; e.y = y;
      if (o.rotOff !== null) e.rot = ang + (o.rotOff ?? 0);
      const tr = o.trail;
      if (tr) {
        emit -= dt;
        if (emit <= 0) {
          emit = tr.every;
          v.spawn((x + lx) / 2, (y + ly) / 2, { frame: tr.frame, ramp, size: tr.size * rnd(0.85, 1.15), dur: tr.life, inten: tr.inten ?? 0.9, inten2: 0.5, from: 1, to: 1.25, grow: 0.5, fadeIn: 0.05, fadeAt: 0.2, soft: 0.35, rot: ang + (tr.rotOff ?? 0), nvx: -2, streak: 0.8, layer: o.layer ?? 'glow' });
        }
      }
      lx = x; ly = y;
    } else if (!arrived) {
      arrived = true;
      // Lao tiếp một quãng ngắn theo đà rồi tan.
      e.vx = Math.cos(ang) * 160; e.vy = Math.sin(ang) * 160; e.drag = 6;
      o.arrive?.(B.x, B.y);
    }
    return t < total;
  });
}

/** Chớp mềm và đốm văng tại điểm tới (dùng chung cho mọi vật bay). */
function pop(v: V2Fx, x: number, y: number, ramp: string, size = 120, inten = 1.2, sparks = 5) {
  const r = v.ramp(ramp);
  v.spawn(x, y, { frame: 'dot', size, dur: 0.26, ramp: r, inten, inten2: 0.7, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4, nvy: -1.2 });
  if (sparks) v.embers(x, y, { count: sparks, ramp: r, speed: [160, 420], gravity: 380, life: 0.35, size: 38, inten: 1.3 });
}

/** Dải màu của sự kiện (ev.ramp) hoặc mặc định của chiêu. */
const rampOf = (ev: FxEvent, def: string) => ev.ramp ?? def;

const V2_FX: Record<string, CustomFx> = {
  /**
   * Gia Cát Lượng, Mượn Gió Đông: lông vũ (tq_feather) bay vòng từ quạt tới mỗi mục tiêu, để vệt gió mảnh; tới nơi bật lốc
   * nhỏ. count lông mỗi mục tiêu, dur thời gian bay, size.
   */
  x_gia_cat_luong_gale: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_dongphong'), n = ev.count ?? 3, travel = ev.dur ?? 0.26;
    const from = { x: p.x, y: p.y };
    ctx.targets.forEach((u, j) => {
      for (let i = 0; i < n; i++) {
        const c = { x: 0, y: 0 };
        fly(stage, v, from, () => centerOf(u, c), {
          frame: 'tq_feather', ramp, size: ev.size ?? 90, travel, delay: i * 0.05 + j * 0.03, lift: 40 + i * 25, side: (i - (n - 1) / 2) * 70,
          // Ngọn lông trong ảnh chỉ lên phải (khoảng -42 độ): quay để ngọn đi trước.
          rotOff: 42 * DEG, inten: 1.0, ease: 1.4, tail: 0.2,
          trail: { frame: 'wispThin', every: 0.035, size: 70, life: 0.28, inten: 0.6, rotOff: -145 * DEG },
          arrive: i === 0 ? (x, y) => { pop(v, x, y, ramp, 80, 0.9, 2); v.wisp(x, y, { count: 2, radius: 50, flat: 0.5, dur: 0.5, speed: 9, size: 95, ramp: v.ramp(ramp), inten: 1.0 }); } : undefined
        });
      }
    });
  },

  /**
   * Tào Tháo, Nhắc Là Tới: vệt khói tím nối người ra chiêu tới mục tiêu, hiện dần theo đường lao (count đốm), mỗi đốm có mực
   * dưới đất, xen vệt sáng mảnh dọc hướng lao. dur: thời gian vệt chạy hết đường.
   */
  x_tao_thao_shadow: (stage, ev, p, ctx) => {
    const v = stage.v2;
    const t0 = ctx.targets[0];
    if (!v || !t0) return;
    const ramp = v.ramp(rampOf(ev, 'tq_tim')), n = ev.count ?? 9, dur = ev.dur ?? 0.2;
    const b = centerOf(t0);
    const dx = b.x - p.x, dy = b.y - p.y, ang = Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, x = p.x + dx * f, y = p.y + dy * f - Math.sin(f * Math.PI) * 24;
      const d = f * dur;
      v.spawn(x, y, { frame: 'puff', size: rnd(80, 110), dur: 0.8, delay: d, ramp, inten: 0.6, inten2: 0.35, from: 0.5, to: 1.3, grow: 0.5, fadeIn: 0.08, fadeAt: 0.3, soft: 0.45, vy: -30, nvy: 0.6, ns: 1.4 });
      v.spawn(x, y + 40, { frame: 'puff', size: 100, flat: 0.4, dur: 0.9, delay: d, ramp: 'ink', alpha: 0.3, from: 0.6, to: 1.1, fadeIn: 0.1, fadeAt: 0.4, layer: 'ink' });
      if (i % 2 === 0) v.spawn(x, y, { frame: 'streak', size: 130, stretch: 0.5, dur: 0.3, delay: d, ramp, inten: 0.9, inten2: 0.55, from: 0.5, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, rot: ang, nvx: -3, streak: 1 });
    }
  },

  /**
   * Lưu Bị, đòn thường Lau Nước Mắt: giọt lệ bay từ mặt Lưu Bị tới người được hồi (at allies, p.unit), để thấy rõ là đang ra
   * đòn. Tự hồi chính mình thì không bay. dur thời gian bay, dy lệch điểm bắn so với giữa thân.
   */
  x_luu_bi_shot: (stage, ev, p, ctx, color) => {
    if (!p.unit || p.unit === ctx.caster) return;
    const c = ctx.caster, from = c.center();
    stage.projectiles.launch(ev.projectile ?? { kind: 'water' }, { caster: c, from: { x: from.x, y: from.y + (ev.dy ?? 0) }, target: p.unit, dur: ev.dur ?? 0.22, color, noImpact: true });
  },

  /**
   * Lưu Bị, Khóc: giọt nước mắt lớn (tq_tear) bay vòng cao từ mặt Lưu Bị rơi xuống từng đồng minh; tới nơi nở gợn nước dưới
   * chân và đốm sáng bay lên. dur thời gian bay, size.
   */
  x_luu_bi_tears: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_le'), travel = ev.dur ?? 0.34;
    const head = { x: p.x, y: p.y };
    const list = ctx.allies.length ? ctx.allies : [ctx.caster];
    list.forEach((u, j) => {
      const c = { x: 0, y: 0 };
      fly(stage, v, head, () => centerOf(u, c), {
        frame: 'tq_tear', ramp, size: ev.size ?? 70, travel, delay: j * 0.04, lift: 140 + j * 12, ease: 1.1,
        // Đuôi giọt trong ảnh chỉ lên: quay cho bầu giọt đi trước.
        rotOff: -90 * DEG, inten: 1.2, tail: 0.12,
        trail: { frame: 'dot', every: 0.025, size: 34, life: 0.3, inten: 0.8 },
        arrive: (x, y) => {
          const feet = u.root.y, r = v.ramp(ramp);
          for (let i = 0; i < 2; i++) v.spawn(x, feet, { frame: 'ring', size: 150, flat: 0.38, dur: 0.6, delay: i * 0.12, ramp: r, inten: 1.0, inten2: 0.5, from: 0.2, to: 1.2 - i * 0.3, grow: 0.7, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, layer: 'ground', nvx: 0.6 });
          pop(v, x, y, ramp, 90, 0.85, 0);
          v.embers(x, feet - 20, { count: 4, ramp: r, angle: -Math.PI / 2, spread: 1.2, speed: [80, 200], gravity: -160, life: 0.6, size: 30, inten: 1.3 });
        }
      });
    });
  },

  /**
   * Quan Vũ: lưỡi trăng Yển Nguyệt (tq_crescent) phóng từ đao dọc đường cột tới mục tiêu, mép lồi đi trước, để vệt gió.
   * dur thời gian bay, size bề ngang lưỡi.
   */
  x_quan_vu_crescent: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_thanhlong'), travel = ev.dur ?? 0.2;
    const u = ctx.targets[0];
    const far = { x: p.x + ctx.caster.facing * 420, y: p.y };
    const c = { x: 0, y: 0 };
    fly(stage, v, { x: p.x, y: p.y }, () => (u ? centerOf(u, c) : far), {
      // Mép lồi của lưỡi trong ảnh ở bên trái: quay nửa vòng để mép lồi đi trước.
      frame: 'tq_crescent', ramp, size: ev.size ?? 230, travel, lift: 0, ease: 1.0, rotOff: Math.PI, inten: 1.0, from: 0.55, to: 1.15, tail: 0.14, stretch: 1.1, nvx: -2.5, streak: 0.8,
      trail: { frame: 'wispThin', every: 0.02, size: 120, life: 0.3, inten: 0.85, rotOff: -145 * DEG }
    });
  },

  /**
   * Trương Phi: sóng gầm (tq_roar) bật ra liên tiếp từ miệng, trôi về phía địch, nở to dần rồi tan. count, interval,
   * velocity (px/giây), dur (đời một sóng), size.
   */
  x_truong_phi_roarv2: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_gam'));
    const n = ev.count ?? 5, gap = ev.interval ?? 0.08, sp = ev.velocity ?? 520, life = ev.dur ?? 0.6;
    let dx = ctx.dirX, dy = ctx.dirY;
    const l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = ctx.caster.facing; dy = 0; } else { dx /= l; dy /= l; }
    const rot = Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) {
      v.spawn(p.x + dx * 40, p.y + dy * 40, { frame: 'tq_roar', size: ev.size ?? 150, dur: life, delay: i * gap, ramp, inten: 1.0, inten2: 0.6, from: 0.45, to: 1.7, grow: 0.8, fadeIn: 0.06, fadeAt: 0.35, soft: 0.3, rot, vx: dx * sp, vy: dy * sp, drag: 1.6, nvx: -2.5, streak: 0.8 });
    }
  },

  /**
   * Triệu Vân, Bảy Lần Vào Ra: count mũi thương (tq_spear) đâm liên tiếp, mỗi mũi một mục tiêu theo vòng (danh sách mục tiêu
   * đọc lúc đâm), lệch xen kẽ như vào ra; mỗi mũi trúng lóe sáng. interval giữa hai mũi, dur thời gian một mũi bay, size.
   */
  x_trieu_van_spears: (stage, ev, _p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_bac'), n = ev.count ?? 7, gap = ev.interval ?? 0.07, travel = ev.dur ?? 0.1;
    let t = 0, k = 0;
    stage.addUpdater(dt => {
      t += dt;
      while (k < n && t >= k * gap) {
        const i = k++;
        const u = ctx.targets.length ? ctx.targets[i % ctx.targets.length]! : null;
        const cc = ctx.caster.center();
        const s = i % 2 ? 1 : -1;
        const from = { x: cc.x - ctx.caster.facing * 30, y: cc.y + s * 26 };
        const c = { x: 0, y: 0 };
        const off = rnd(-6, 6) - s * 10;
        fly(stage, v, from, () => { if (!u) return { x: from.x + ctx.caster.facing * 300, y: from.y }; centerOf(u, c); c.y += off; return c; }, {
          frame: 'tq_spear', ramp, size: ev.size ?? 190, travel, ease: 0.8, side: s * 18, inten: 0.85, from: 0.8, to: 1.05, tail: 0.1, stretch: 0.6, nvx: -3, streak: 1,
          arrive: (x, y) => pop(v, x, y, ramp, 60, 0.8, 1)
        });
      }
      return k < n;
    });
  },

  /** Điêu Thuyền: tim (tq_heart) bay lả lơi từ tay tới mục tiêu theo cung uốn xen kẽ hai bên, để vệt đốm. count, dur, size. */
  x_dieu_thuyen_kiss: (stage, ev, p, ctx) => {
    const v = stage.v2;
    const u = ctx.targets[0];
    if (!v || !u) return;
    const ramp = rampOf(ev, 'tq_dao'), n = ev.count ?? 5, travel = ev.dur ?? 0.28;
    for (let i = 0; i < n; i++) {
      const c = { x: 0, y: 0 };
      fly(stage, v, { x: p.x, y: p.y }, () => centerOf(u, c), {
        frame: 'tq_heart', ramp, size: (ev.size ?? 64) * rnd(0.8, 1.15), travel, delay: i * 0.045, lift: 30, side: (i % 2 ? 1 : -1) * (40 + i * 12), ease: 1.2,
        rotOff: null, rot: rnd(-0.25, 0.25), inten: 1.2, tail: 0.14, nvx: -0.8, streak: 0.3,
        trail: { frame: 'dot', every: 0.03, size: 26, life: 0.35, inten: 0.9 },
        arrive: i === n - 1 ? (x, y) => pop(v, x, y, ramp, 150, 1.15, 4) : undefined
      });
    }
  },

  /** Điêu Thuyền: tim xoay quanh đầu kẻ bị mê hoặc suốt dur giây (bám theo nó). count, radius, dur. */
  x_dieu_thuyen_bond: (stage, ev, p) => {
    const v = stage.v2;
    const u = p.unit;
    if (!v || !u) return;
    const ramp = v.ramp(rampOf(ev, 'tq_dao')), n = ev.count ?? 3, R = ev.radius ?? 34, dur = ev.dur ?? 2.2;
    const hy = u.root.y + u.body.y - u.height - 4;
    for (let i = 0; i < n; i++) {
      const e = v.spawn(u.root.x + u.body.x, hy, { frame: 'tq_heart', size: 52, dur, delay: 0.05 * i, ramp, inten: 1.15, inten2: 0.9, from: 0.4, to: 1, grow: 0.12, fadeIn: 0.08, fadeAt: 0.82, soft: 0.3, unit: u, nvx: 0.6, streak: 0.2 });
      if (!e) return;
      // Quỹ đạo quanh đầu; tim quay theo tiếp tuyến nên bù góc để đỉnh tim hướng ra ngoài vòng.
      e.orbit = 1; e.ang = (i / n) * Math.PI * 2; e.w = 3.2; e.r0 = R; e.r1 = R; e.flat = 0.35; e.rotTan = 0;
    }
  },

  /**
   * Hoa Đà, Ngũ Cầm Hí: linh khí (nét quệt) bay từ Hoa Đà tới từng đồng minh được hồi; tới nơi nở vòng ấn nhỏ và đốm sáng
   * bay lên. dur thời gian bay.
   */
  x_hoa_da_spirits: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_thuoc'), travel = ev.dur ?? 0.36;
    const list = ctx.allies.length ? ctx.allies : [ctx.caster];
    list.forEach((u, j) => {
      const c = { x: 0, y: 0 };
      fly(stage, v, { x: p.x, y: p.y }, () => centerOf(u, c), {
        frame: 'wisp', ramp, size: 110, travel, delay: j * 0.06, lift: 90, side: (j % 2 ? 1 : -1) * 40, ease: 1.2,
        rotOff: -145 * DEG, inten: 0.95, tail: 0.18,
        trail: { frame: 'wispThin', every: 0.035, size: 80, life: 0.3, inten: 0.6, rotOff: -145 * DEG },
        arrive: (x, y) => {
          const r = v.ramp(ramp);
          v.sigil(x, u.root.y, { size: 130, dur: 0.9, spin: 1.5, ramp: r, inten: 1.0 });
          pop(v, x, y, ramp, 90, 0.85, 0);
          v.embers(x, u.root.y - 20, { count: 5, ramp: r, angle: -Math.PI / 2, spread: 1.2, speed: [80, 220], gravity: -160, life: 0.6, size: 30, inten: 1.3 });
        }
      });
    });
  },

  /**
   * Tư Mã Ý, Nằm Chờ: bóng khiên quanh người (vòng đứng mềm, lõi sương mờ, hai nét quệt quay chậm), bám theo đơn vị suốt dur
   * giây. size đường kính.
   */
  x_tu_ma_y_shell: (stage, ev, p) => {
    const v = stage.v2;
    const u = p.unit;
    if (!v || !u) return;
    const ramp = v.ramp(rampOf(ev, 'tq_nguyet')), dur = ev.dur ?? 2;
    const c = u.center(), size = ev.size ?? Math.max(130, u.height * 1.35);
    v.spawn(c.x, c.y, { frame: 'ring', size, flat: 1.05, dur, ramp, inten: 0.6, inten2: 0.5, from: 0.6, to: 1, grow: 0.15, fadeIn: 0.06, fadeAt: 0.8, soft: 0.35, unit: u, nvx: 0.3, nvy: -0.2, spin: 0.4 });
    v.spawn(c.x, c.y, { frame: 'puff', size: size * 0.95, dur, ramp, inten: 0.32, inten2: 0.22, from: 0.6, to: 1, grow: 0.15, fadeIn: 0.06, fadeAt: 0.8, soft: 0.45, unit: u, nvy: -0.3, ns: 1.3 });
    v.wisp(c.x, c.y, { count: 2, radius: size * 0.45, flat: 0.9, dur, speed: 2.2, size: size * 0.6, ramp, inten: 0.75, unit: u });
  },

  /** Tư Mã Ý: tia phản đòn mảnh từ người ra chiêu bắn ngược về kẻ vừa đánh (mục tiêu), tới nơi lóe sáng. dur. */
  x_tu_ma_y_reflect: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = rampOf(ev, 'tq_nguyet');
    ctx.targets.forEach((u, j) => {
      const c = { x: 0, y: 0 };
      fly(stage, v, { x: p.x, y: p.y }, () => centerOf(u, c), {
        frame: 'streak', ramp, size: 150, travel: ev.dur ?? 0.16, delay: j * 0.05, lift: 50, ease: 0.9, inten: 1.3, stretch: 0.5, tail: 0.1, nvx: -3, streak: 1,
        trail: { frame: 'streak', every: 0.02, size: 90, life: 0.22, inten: 0.8 },
        arrive: (x, y) => pop(v, x, y, ramp, 110, 1.2, 4)
      });
    });
  }
};

Object.assign(TAMQUOC_FX, V2_FX);

// Trương Liêu, Lục Tốn, Mã Tốc
// Art ở art/vfx/p32_tamquoc/ (prompt_sheet_a.txt, build.py), xuất public/vfx/p32_tamquoc/. Rồng liên doanh dùng lại rồng
// art có sẵn (vfx/Dragon.ts, art/vfx/dragon/) nhưng là một con riêng của mỗi FxStage, bay đường khác hẳn rồng Chu Du.

/** Hướng đánh chuẩn hóa (không có thì theo hướng mặt). */
function dirOf(ctx: { dirX: number; dirY: number; caster: UnitView }) {
  let dx = ctx.dirX, dy = ctx.dirY;
  const l = Math.hypot(dx, dy);
  if (l < 0.01) { dx = ctx.caster.facing; dy = 0; } else { dx /= l; dy /= l; }
  return { dx, dy };
}

/** Chạy fn sau d giây thời gian sim (theo hit-stop, tốc độ trận). */
function later(stage: FxStage, d: number, fn: () => void) {
  if (d <= 0) { fn(); return; }
  let t = 0;
  stage.addUpdater(dt => { t += dt; if (t >= d) { fn(); return false; } return true; });
}

const backOut = (x: number) => { const c = 1.7, u = x - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

/** Rồng liên doanh của Lục Tốn: một con mỗi FxStage, tách khỏi rồng của fx dragon (Chu Du cùng đội tung cùng lúc vẫn đủ). */
const lienDoanh = new WeakMap<FxStage, Dragon>();

const P32_FX: Record<string, CustomFx> = {
  /**
   * Trương Liêu, Uy Chấn Tiêu Dao Tân: vệt tốc độ và bụi bám theo người lúc lướt (đọc vị trí con rối mỗi khung nên khớp
   * animation lướt), một vệt cày dài sát đất dọc đường lướt. dur: thời gian phát (mặc định tới mốc chạm cộng 0,15), length.
   */
  x_truong_lieu_dash: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_tieudao'));
    const { dx, dy } = dirOf(ctx);
    const ang = Math.atan2(dy, dx);
    const dur = ev.dur ?? Math.max(0.12, -ev.t) + 0.15, len = ev.length ?? 320;
    const mx = p.x + dx * len * 0.5, my = p.feet + dy * len * 0.5;
    // Vệt cày sát đất (lớp ground, có mực dưới) hiện dần theo người lướt.
    v.spawn(mx, my, { frame: 'streak', size: len, stretch: 0.55, flat: 0.45, dur: 1.0, delay: dur * 0.35, ramp, inten: 0.85, inten2: 0.4, from: 0.4, to: 1.05, grow: 0.35, fadeIn: 0.04, fadeAt: 0.35, soft: 0.35, rot: ang, nvx: -2.5, streak: 1, layer: 'ground' });
    v.spawn(mx, my, { frame: 'streak', ramp: 'ink', size: len, stretch: 0.6, flat: 0.45, dur: 1.1, delay: dur * 0.35, alpha: 0.18, from: 0.4, to: 1.05, fadeIn: 0.05, fadeAt: 0.4, rot: ang, layer: 'ink' });
    let t = 0, emit = 0;
    const u = ctx.caster;
    stage.addUpdater(dt => {
      t += dt; emit -= dt;
      if (emit <= 0) {
        emit = 0.03;
        const c = u.center(), fx = u.root.x + u.body.x;
        v.spawn(c.x - dx * 30, c.y + rnd(-60, 45), { frame: 'streak', size: rnd(150, 230), stretch: 0.3, dur: 0.3, ramp, inten: 0.85, inten2: 0.4, from: 0.5, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.2, soft: 0.3, rot: ang, nvx: -3, streak: 1, vx: -dx * 160, vy: -dy * 160, drag: 3 });
        stage.dust.burst(fx - dx * 34, u.root.y - 4, {
          count: 2, frame: 'dust', color: 0x6e5a46, color2: 0x4a3c30, alpha: 0.55, speed: [40, 150], life: [0.3, 0.55],
          angle: Math.atan2(-dy, -dx), spread: 1, flat: 0.4, gravity: -40, drag: 3, size: 0.7, size2: 1.8, priority: 0
        });
      }
      return t < dur;
    });
  },

  /**
   * Trương Liêu: nhát chém xuyên trên từng người trúng theo thứ tự xa dần (người lướt qua ai trước thì người đó trúng
   * trước), vệt chém ngang theo hướng lướt, tia văng. interval giữa hai người, size.
   */
  x_truong_lieu_cuts: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_tieudao'));
    const { dx, dy } = dirOf(ctx);
    // Góc vệt chém kẹp gần nằm ngang (địch ở trên hay dưới thì vệt không dựng đứng), lật theo hướng đánh.
    const lean = Math.max(-0.5, Math.min(0.5, Math.atan2(dy, Math.abs(dx) || 1)));
    const ang = dx < 0 ? Math.PI - lean : lean;
    const list = ctx.targets.filter(u => u.alive);
    // Cụm đông thì mỗi vệt dịu đi (chồng add nhiều lớp cháy trắng); đứng sát nhau thì giãn nhịp.
    const n = list.length, k = 1 / Math.sqrt(Math.max(1, n / 2));
    const close = list.some((a, i) => list.some((b, j) => j > i && Math.hypot(a.root.x - b.root.x, a.root.y - b.root.y) < 90));
    const gap = Math.max(ev.interval ?? 0.06, close ? 0.07 : 0);
    const d2 = (w: UnitView) => Math.hypot(w.root.x - p.x, w.root.y - p.feet);
    [...list].sort((a, b) => d2(a) - d2(b)).forEach((w, i) => {
      const c = w.center(), d = i * gap, tilt = (i % 2 ? 1 : -1) * 0.3;
      v.spawn(c.x, c.y, { frame: 'slashArc', size: ev.size ?? 220, stretch: 0.6, dur: 0.42, delay: d, ramp, inten: 0.8 * k, inten2: 0.45 * k, from: 0.7, to: 1.12, grow: 0.25, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, rot: ang + tilt, flipY: dx < 0, nvx: -2.2, streak: 0.9, unit: w });
      v.spawn(c.x, c.y, { frame: 'streak', size: 260, stretch: 0.24, dur: 0.22, delay: d, ramp, inten: 0.85 * k, inten2: 0.45 * k, from: 0.3, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: ang, nvx: -3, streak: 1, unit: w });
      later(stage, d, () => {
        const q = w.center();
        v.embers(q.x, q.y, { count: 3, ramp, angle: ang, spread: 0.9, speed: [220, 520], gravity: 500, life: 0.32, size: 30, inten: 1.1 * k });
      });
    });
  },

  /**
   * Trương Liêu, Dỗ Trẻ Nín Khóc: núm vú giả (art) bật vào miệng từng địch trúng (bị giảm Công), lắc nhẹ, giữ dur giây rồi
   * rơi xuống đất mờ đi. Chưa nạp ảnh thì bỏ qua. size chiều cao núm (px).
   */
  x_truong_lieu_hush: (stage, ev, p) => {
    const tex = art('p32_tamquoc/truong_lieu_pacifier');
    const u = p.unit;
    if (!tex || !u) return;
    const hold = ev.dur ?? 1.0, sc = (ev.size ?? 34) / tex.height;
    const s = take(stage, stage.over, tex, 'normal');
    const list = [s];
    const face = u.facing;
    let t = 0, fall = 0, vy = 0;
    stage.addUpdater(dt => {
      t += dt;
      if (t < hold) {
        // Miệng: khoảng 70% chiều cao tính từ chân, lệch về phía mặt.
        const k = backOut(clamp01(t / 0.18));
        s.position.set(u.root.x + u.body.x + face * u.height * 0.14, u.root.y + u.body.y - u.height * 0.7);
        s.scale.set(sc * k * face, sc * k);
        s.rotation = Math.sin(t * 18) * 0.12 * Math.max(0, 1 - t / 0.5);
        s.alpha = clamp01(t / 0.05);
      } else {
        fall += dt; vy += 1400 * dt;
        s.y += vy * dt; s.rotation += dt * 6 * face;
        const floor = u.root.y - 6;
        if (s.y > floor) { s.y = floor; vy = -vy * 0.3; }
        s.alpha = clamp01(1 - fall / 0.45);
      }
      s.zIndex = u.root.y + 1;
      return t < hold + 0.45;
    }, () => dropAll(stage, list));
  },

  /**
   * Lục Tốn: đuốc bén lửa, lưỡi lửa nhỏ bốc liên tục ở đầu đuốc (đọc mũi vũ khí mỗi khung) trong dur giây, mạnh theo power.
   * Dùng cho tuyệt kỹ và Thiên Mệnh.
   */
  x_luc_ton_torch: (stage, ev, _p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_liendoanh'));
    const dur = ev.dur ?? 1.0, pw = ev.power ?? 1, size = ev.size ?? 46;
    let t = 0, emit = 0;
    const u = ctx.caster;
    stage.addUpdater(dt => {
      t += dt; emit -= dt;
      if (emit <= 0) {
        emit = 0.028;
        const tip = u.weaponTip(), k = Math.min(1, t / 0.15) * (t > dur - 0.25 ? clamp01((dur - t) / 0.25) : 1);
        v.spawn(tip.x + rnd(-6, 6), tip.y + 6, { frame: 'lick', ramp, size: size * rnd(0.8, 1.2) * (0.5 + 0.5 * k), dur: rnd(0.2, 0.3), inten: 1.1 * pw, inten2: 0.5, from: 0.6, to: 1.1, anchorY: 1, fadeIn: 0.08, fadeAt: 0.2, soft: 0.35, vy: -70, rot: rnd(-0.25, 0.25), nvy: 1.8, ns: 0.6, streak: 0.3 });
        if (Math.random() < 0.25) stage.sparks.burst(tip.x, tip.y - 10, { count: 1, frame: 'fire', color: 0xe6a266, color2: 0x862616, speed: [30, 90], life: [0.25, 0.45], angle: -Math.PI / 2, spread: 1, gravity: -160, size: 0.3, size2: 0.12, alpha: 0.8, priority: 0 });
      }
      return t < dur;
    });
  },

  /**
   * Lục Tốn, Hỏa Thiêu Liên Doanh: rồng lửa (art rồng có sẵn, dải lửa son trầm) chui ra từ đầu đuốc, bay thấp sát mặt trận
   * qua một gò tới trại đầu đúng mốc chạm (arrive = -t), rồi luồn lần lượt qua từng trại địch theo đúng thứ tự lửa lan của
   * sim (ctx.targets sau mốc chạm), mỗi bước lửa bùng to hơn (growth 15% như sim), xong vút lên tan. Khác rồng Chu Du (bay
   * cao cuộn vòng rồi bổ nhào vào một cụm). width, amplitude, velocity (nhịp lượn), growth.
   */
  x_luc_ton_dragon: (stage, ev, p, ctx) => {
    let d = lienDoanh.get(stage);
    if (!d || d.view.destroyed) {
      d = new Dragon({ width: ev.width ?? 34, segments: 30, spacing: 11, wave: 20, waveHz: 3.2, fireRate: 70 }, stage.budget);
      stage.glow.addChild(d.view);
      lienDoanh.set(stage, d);
    }
    const dragon = d;
    const v = stage.v2;
    const rampName = rampOf(ev, 'tq_liendoanh');
    const { dx } = dirOf(ctx);
    const arrive = Math.max(0.2, -ev.t), seg = arrive / 2, growth = Number(ev.params?.growth ?? 0.15);
    const first = ctx.targets;
    const low = 62;
    const tp = (w: UnitView) => ({ x: w.root.x + w.body.x, y: w.root.y - low });
    const T1 = first[0] ? tp(first[0]) : { x: p.x + dx * 320, y: p.feet - low };
    // Đường 7 điểm, mỗi đoạn seg giây: đầu đuốc, gò thấp, trại 1, ba bước lan (dự đoán, thay bằng trại thật khi sim báo),
    // điểm vút lên. flyPath giữ nguyên mảng nên ghi đè các điểm phía trước đầu rồng không làm thân giật.
    const pts = [
      { x: p.x, y: p.y },
      { x: (p.x + T1.x) / 2, y: Math.min(p.y, T1.y) - 70 },
      { ...T1 },
      { x: T1.x + dx * 150, y: T1.y + 40 },
      { x: T1.x + dx * 260, y: T1.y - 30 },
      { x: T1.x + dx * 360, y: T1.y + 30 },
      { x: T1.x + dx * 480, y: T1.y - 220 }
    ];
    const total = seg * (pts.length - 1);
    dragon.tune({ fire: 0xb8402a, wave: ev.amplitude ?? 20, waveHz: ev.velocity ?? 3.2 });
    dragon.flyPath(pts, total, { ease: 1, plunge: 0, wave: 0.7 });
    dragon.view.visible = true; dragon.view.alpha = 1; dragon.dissolve = 0;
    let t = 0, chain: UnitView[] | null = null, step = 0, fade = -1;
    stage.addUpdater(dt => {
      t += dt;
      // Sau mốc chạm sim báo đủ chuỗi lửa: thay các điểm lan bằng trại thật, thiếu trại thì vút lên sớm.
      if (!chain && (ctx.targets !== first || t >= arrive + 0.02)) {
        chain = ctx.targets.slice(0, 4);
        const last = chain.length ? tp(chain[chain.length - 1]!) : T1;
        // Dời điểm lan tới trại thật trong 0,1 giây (Dragon.setPathPoint), không gán thẳng để đầu rồng không bẻ gấp.
        let q5 = pts[5]!;
        for (let i = 1; i < 4; i++) {
          const w = chain[i];
          const k = i - chain.length + 1;
          const q = w ? tp(w) : { x: last.x + dx * 120 * k, y: last.y - 80 * k };
          dragon.setPathPoint(2 + i, q, 0.1);
          if (i === 3) q5 = q;
        }
        dragon.setPathPoint(6, { x: q5.x + dx * 140, y: q5.y - 220 }, 0.1);
      }
      // Lửa bùng ở từng trại khi đầu rồng tới (bước k lúc arrive + k * seg).
      if (chain && v) {
        while (step < chain.length && t >= arrive + step * seg) {
          const w = chain[step]!, g = 1 + growth * step, ramp = v.ramp(rampName);
          const c = w.center(), feet = w.root.y;
          // Trại đứng sát trại khác (dưới 80 px) thì bỏ chớp tròn, chỉ giữ vòng lửa: chồng chớp làm cả cụm cháy trắng.
          const tight = chain.some(o => o !== w && Math.hypot(o.root.x - w.root.x, o.root.y - w.root.y) < 80);
          if (!tight) v.spawn(c.x, c.y, { frame: 'dot', size: 190 * g, dur: 0.3, ramp, inten: 1.2, inten2: 0.6, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
          v.spawn(c.x, feet, { frame: 'flameRing', size: 200 * g, flat: 0.42, dur: 0.9, ramp, inten: 1.0, inten2: 0.5, from: 0.35, to: 1.15, grow: 0.3, fadeIn: 0.02, fadeAt: 0.4, soft: 0.35, spin: 1.2, layer: 'ground' });
          v.spawn(c.x, feet, { frame: 'puff', ramp: 'ink', size: 210 * g, flat: 0.42, dur: 1.0, alpha: 0.3, from: 0.4, to: 1.1, fadeIn: 0.05, fadeAt: 0.4, layer: 'ink' });
          v.flames(c.x, feet, { count: Math.round(5 + 2 * step), radius: 38 * g, height: 80 * g, dur: 0.5, life: 0.55, ramp, inten: 1.0 + 0.1 * step });
          v.embers(c.x, c.y, { count: 4 + step, ramp, angle: -Math.PI / 2, spread: 1.6, speed: [160, 420], gravity: 300, life: 0.45, size: 34, inten: 1.3 });
          step++;
        }
      }
      // Qua trại cuối thì vút lên rồi tan.
      const end = chain ? arrive + Math.max(0, chain.length - 1) * seg + seg * 0.8 : total;
      if (fade < 0 && t >= end) fade = 0;
      if (fade >= 0) {
        fade += dt;
        dragon.dissolve = Math.min(1, fade / 0.35);
        dragon.view.alpha = Math.max(0, 1 - fade / 0.35);
      }
      dragon.update(dt);
      if (fade >= 0.35 || t > total + 0.5) { dragon.view.visible = false; return false; }
      return true;
    }, () => { dragon.view.visible = false; });
  },

  /**
   * Lục Tốn, Bảy Trăm Dặm: đường lửa mồi chạy sát đất từ chân Lục Tốn tới địch đầu trong dur giây (mặc định tới mốc chạm),
   * lưỡi lửa nhỏ bốc dọc đường, mực dưới đất.
   */
  x_luc_ton_fuse: (stage, ev, p, ctx) => {
    const v = stage.v2;
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_liendoanh'));
    const dur = ev.dur ?? Math.max(0.15, -ev.t);
    const { dx, dy } = dirOf(ctx);
    const t0 = ctx.targets[0];
    const ex = t0 ? t0.root.x : p.x + dx * 360, ey = t0 ? t0.root.y : p.feet + dy * 360;
    const sx = p.x + dx * 30, sy = p.feet;
    let t = 0, emit = 0;
    stage.addUpdater(dt => {
      t += dt; emit -= dt;
      if (emit <= 0) {
        emit = 0.022;
        const k = Math.min(1, t / dur), x = sx + (ex - sx) * k, y = sy + (ey - sy) * k + Math.sin(k * Math.PI * 3) * 8;
        v.spawn(x, y, { frame: 'lick', ramp, size: rnd(34, 50), dur: rnd(0.3, 0.42), inten: 0.85, inten2: 0.4, from: 0.6, to: 1.05, anchorY: 1, fadeIn: 0.08, fadeAt: 0.3, soft: 0.35, vy: -30, rot: rnd(-0.2, 0.2), nvy: 1.8, ns: 0.6, streak: 0.3 });
        v.spawn(x, y, { frame: 'puff', ramp: 'ink', size: 60, flat: 0.4, dur: 1.2, alpha: 0.28, from: 0.7, to: 1.05, fadeIn: 0.05, fadeAt: 0.5, layer: 'ink' });
      }
      return t < dur;
    });
  },

  /**
   * Lục Tốn, Bảy Trăm Dặm Doanh Trại: lều doanh trại (art, hai kiểu xen nhau) bật lên sau lưng từng địch, bén lửa, cháy sạm,
   * xẹp xuống rồi mờ; khói xám dưới chân (địch bị chậm). dur đời một lều, size chiều cao lều (px).
   */
  x_luc_ton_camps: (stage, ev, p, ctx) => {
    const u = p.unit;
    if (!u) return;
    const i = Math.max(0, ctx.targets.indexOf(u));
    const tex = art(i % 2 ? 'p32_tamquoc/luc_ton_tent_b' : 'p32_tamquoc/luc_ton_tent_a');
    const v = stage.v2;
    const dur = ev.dur ?? 2.0, H = ev.size ?? 78, delay = i * 0.06;
    const away = ctx.caster.facing;
    const x = u.root.x + away * 34, y = u.root.y - 10;
    const list: Sprite[] = [];
    const s = tex ? take(stage, stage.ground, tex, 'normal') : null;
    if (s) { s.anchor.set(0.5, 0.96); list.push(s); }
    const sc = tex ? H / tex.height : 1;
    const ramp = v ? v.ramp(rampOf(ev, 'tq_liendoanh')) : 0;
    let t = -delay, lit = false;
    stage.addUpdater(dt => {
      t += dt;
      if (t < 0) return true;
      if (s) {
        const pop = backOut(clamp01(t / 0.22));
        const sink = clamp01((t - dur * 0.7) / (dur * 0.3));
        s.position.set(x, y);
        s.scale.set(sc * (away < 0 ? -1 : 1) * (1 + sink * 0.08), sc * pop * (1 - sink * 0.55));
        // Cháy sạm: vải lều ngả nâu than.
        const burn = clamp01((t - 0.2) / (dur * 0.6));
        const r = Math.round(255 - 170 * burn), g = Math.round(255 - 200 * burn), b = Math.round(255 - 205 * burn);
        s.tint = (r << 16) | (g << 8) | b;
        s.alpha = clamp01(t / 0.06) * (1 - sink);
        s.zIndex = y - 1;
      }
      if (!lit && t >= 0.18) {
        lit = true;
        if (v) {
          v.flames(x, y, { count: 8, radius: H * 0.45, flat: 0.3, height: H * 1.15, dur: dur * 0.6, life: 0.6, ramp, inten: 0.9 });
          v.spawn(x, y - H * 0.4, { frame: 'dot', size: H * 1.4, dur: 0.3, ramp, inten: 0.7, inten2: 0.4, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.2, soft: 0.4 });
        }
        stage.dust.burst(u.root.x, u.root.y - 8, {
          count: 5, frame: 'dust', color: 0x3a3230, color2: 0x5a4c46, alpha: 0.5, speed: [20, 70], life: [0.8, 1.3], angle: -Math.PI / 2,
          spread: 2.4, flat: 0.4, gravity: -30, drag: 2, size: 0.8, size2: 2.2, fadeIn: 0.2, radius: 30, priority: 0
        });
      }
      return t < dur;
    }, () => dropAll(stage, list));
  },

  /**
   * Mã Tốc, Đọc Binh Thư: thêm hai tờ chữ (法, 山, art) bay vồng xoay tròn từ cuộn binh thư tới quanh mục tiêu, tới nơi tan
   * thành vụn giấy. Đạn chính (chữ 兵) là projectile của dữ liệu. dur thời gian bay, size cạnh tờ giấy (px).
   */
  x_ma_toc_pages: (stage, ev, p, ctx) => {
    const u = ctx.targets[0];
    const travel = ev.dur ?? 0.34, size = ev.size ?? 30;
    ['p32_tamquoc/ma_toc_phap', 'p32_tamquoc/ma_toc_son'].forEach((n, j) => {
      const tex = art(n);
      if (!tex) return;
      const s = take(stage, stage.over, tex, 'normal');
      const list = [s];
      const sc = size / tex.height, side = j ? 1 : -1;
      const sx = p.x, sy = p.y;
      let t = -j * 0.05;
      stage.addUpdater(dt => {
        t += dt;
        if (t < 0) return true;
        const c = u ? u.center() : { x: sx + ctx.caster.facing * 300, y: sy };
        const ex = c.x + side * 8, ey = c.y + side * 34;
        const k = Math.min(1, t / travel);
        s.position.set(sx + (ex - sx) * k, sy + (ey - sy) * k - Math.sin(k * Math.PI) * (60 + j * 25));
        s.rotation = t * 9 * side;
        s.scale.set(sc * (0.6 + 0.4 * Math.min(1, t / 0.08)));
        s.alpha = 1;
        s.zIndex = 99999;
        if (k < 1) return true;
        stage.dust.burst(s.x, s.y, {
          count: 5, frame: 'dust', color: 0xe8dcc0, color2: 0xcbbd9e, alpha: 0.75, speed: [80, 220], life: [0.3, 0.5],
          spread: Math.PI * 2, gravity: 200, drag: 2, size: 0.35, size2: 0.2, priority: 0
        });
        return false;
      }, () => dropAll(stage, list));
    });
  }
};

Object.assign(TAMQUOC_FX, P32_FX);

// VFX Siêu Việt v2
// Atlas riêng public/vfx/p32_tamquoc/tc_atlas.* (Xích Thố linh thể sáu khung phi, trận đồ Bát Trận, đá trận, cổ cầm, lưỡi Yển
// Nguyệt Đao, chén rượu tước, ấn ngọc, dấu ấn, lều trại, kiếm Ỷ Thiên, nốt nhạc nứt), đóng bằng art/vfx/p32_tamquoc/build_tc.py
// từ ba sheet nền đen, cùng mã hóa với atlas v2 (R cường độ, G hình). Mọi hình là texture trắng xám tô dải màu lúc chạy,
// không dùng art có màu. Mỗi FxStage có một V2Fx thứ hai dùng atlas này cùng nhiễu, dải màu của atlas v2 (như Lương Sơn
// ): Lưới chỉ vẽ khi có mảnh sống, updater tự dừng khi hết mảnh.

// Dải màu riêng của chiêu Siêu Việt (mốc 0 đen, đã hạ bão hòa).
registerRamp('tq_xich', [[0, 0x000000], [0.18, 0x300804], [0.42, 0x8e2410], [0.66, 0xc85226], [0.85, 0xe8a06a], [1, 0xfbe8d2]]);
registerRamp('tq_battran', [[0, 0x000000], [0.2, 0x0c1a22], [0.45, 0x35606e], [0.7, 0x8fb3c4], [0.88, 0xd8e2dc], [1, 0xfbf8ee]]);
registerRamp('tq_mong', [[0, 0x000000], [0.2, 0x120c22], [0.45, 0x4a3a78], [0.7, 0x8a6fae], [0.88, 0xcfc0e2], [1, 0xf6f2fb]]);
registerRamp('tq_cam', [[0, 0x000000], [0.2, 0x24120a], [0.45, 0x7a4226], [0.7, 0xc27849], [0.88, 0xe8c09a], [1, 0xfbefe2]]);
registerRamp('tq_tuu', [[0, 0x000000], [0.2, 0x26160a], [0.45, 0x7a5a2c], [0.7, 0xc9a466], [0.88, 0xeedcb4], [1, 0xfdf8ec]]);
registerRamp('tq_son', [[0, 0x000000], [0.2, 0x2a0806], [0.45, 0x8a2a1c], [0.7, 0xc45a3e], [0.88, 0xe8a68c], [1, 0xfbe8de]]);

// Gói nạp theo trận (vfx/packs.ts); chưa có atlas thì các hiệu ứng Siêu Việt chỉ còn phần dùng atlas v2 chung.
let tc35: V2Atlas | null = null;
atlasPack('/vfx/p32_tamquoc/tc_atlas', a => { tc35 = a; });

const tcfx = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
/** V2Fx của atlas trên stage này (tạo lười), chạy theo thời gian sim. null khi v2 tắt hoặc atlas chưa nạp. */
function tq35(stage: FxStage): V2Fx | null {
  const base = stage.v2;
  if (!base || !tc35) return null;
  let s = tcfx.get(stage);
  if (!s) {
    const tex = { main: tc35.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: tc35.frames, meta: {} } as unknown as V2Tex;
    s = { fx: stage.v2With(tex, 120), run: false };
    tcfx.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); return st.fx.count > 0; }, () => { st.run = false; st.fx.clear(); });
  }
  return st.fx;
}

/** Cho phần tử tan bằng erosion trong s giây kể từ bây giờ (cắt ngắn đời đã đặt). */
function endIn(e: V2El | null, s: number) {
  if (!e || !e.live) return;
  const left = e.dur - e.t;
  if (left <= s) return;
  e.dur = e.t + s;
  e.fadeAt = Math.min(e.fadeAt, e.t / e.dur);
}

const HORSE = ['tq35_horse0', 'tq35_horse1', 'tq35_horse2', 'tq35_horse3', 'tq35_horse4', 'tq35_horse5'];

interface SteedOpts {
  /** Bề ngang ngựa (px), cường độ, đời tối đa (giây). */
  size: number; inten?: number; life?: number;
  /** Quãng (px) cho một chu kỳ sáu khung, pha đầu (0..1). */
  stride?: number; phase?: number;
  /** Giây giữa hai bóng mờ, hai cụm khói vó, hai vệt tốc (0 tắt). */
  ghost?: number; smoke?: number; streak?: number;
  /** Bóng mực dưới bụng (đọc được trên nền sáng). */
  shadow?: boolean;
  /** Than hồng bay từ bờm. */
  embers?: number;
}

/**
 * Ngựa linh thể của atlas (Xích Thố, kỵ binh Trương Liêu): mỗi khung nhận điểm móng trước trên mặt đất, tự quay
 * theo hướng chạy (lật khi chạy sang trái), lật sáu khung phi nước đại theo quãng đã chạy nên chân khớp tốc độ, để bóng mờ,
 * khói vó, vệt tốc và bóng mực đi theo.
 */
class Steed {
  el: V2El | null = null;
  private shadow: V2El | null = null;
  private dist = 0;
  private lx = NaN;
  private ly = 0;
  private ll = 0;
  private dir = 1;
  private tg = 0; private ts = 0; private tk = 0; private te = 0;
  private fr: V2Rect[];

  constructor(private v: V2Fx, private base: V2Fx, private ramp: number, private o: SteedOpts, dir: number) {
    this.dir = dir < 0 ? -1 : 1;
    this.fr = HORSE.map(n => v.tex.frames[n] ?? v.tex.frames.dot);
  }

  get live() { return !!this.el && this.el.live; }

  /** Đặt móng trước của ngựa ở (x, y) mặt đất; lift là độ cao nhảy (px) so với mặt đất. */
  step(x: number, y: number, dt: number, lift = 0) {
    const o = this.o, size = o.size, f0 = this.fr[0]!;
    const H = size * f0.h / f0.w;
    if (Number.isNaN(this.lx)) { this.lx = x; this.ly = y; this.ll = lift; }
    const mx = x - this.lx, my = y - this.ly, ml = lift - this.ll;
    this.lx = x; this.ly = y; this.ll = lift;
    if (Math.abs(mx) > 0.3) this.dir = mx > 0 ? 1 : -1;
    const d = this.dir;
    this.dist += Math.hypot(mx, my);
    const cyc = this.dist / (o.stride ?? size * 0.95) + (o.phase ?? 0);
    // Trên không: khung duỗi hết (đang bay lên) hoặc khung móng trước sắp chạm (đang rơi).
    const idx = lift > 10 ? (ml > 0 ? 2 : 3) : ((Math.floor(cyc * 6) % 6) + 6) % 6;
    const tilt = Math.max(-0.22, Math.min(0.22, Math.atan2(my - ml, Math.abs(mx) || 1)));
    const rot = d > 0 ? tilt : Math.PI - tilt, flip = d < 0;
    // Quay nửa vòng thì neo dọc bị lật theo: móng (90% chiều cao khung) thành 10%.
    const anc = flip ? 0.1 : 0.9;
    const cx = x - d * size * 0.36, cy = y - lift - Math.abs(Math.sin(cyc * Math.PI * 2)) * size * 0.012;
    const inten = o.inten ?? 1.05;
    if (!this.el) {
      this.el = this.v.spawn(cx, cy, {
        frame: HORSE[idx], ramp: this.ramp, size, dur: o.life ?? 2.5, inten, inten2: inten * 0.9, from: 1, to: 1,
        fadeIn: 0.12 / (o.life ?? 2.5), fadeAt: 0.97, soft: 0.3, anchorY: anc, rot, flipY: flip, nvx: -1.6 * d, nvy: 0.1, streak: 0.5
      });
      if (o.shadow !== false) this.shadow = this.base.spawn(cx, y, { frame: 'puff', ramp: 'ink', size: size * 0.85, flat: 0.2, dur: o.life ?? 2.5, alpha: 0.3, layer: 'ink', from: 1, to: 1, fadeIn: 0.05, fadeAt: 0.95 });
      if (!this.el) return;
    }
    const e = this.el;
    if (!e.live) return;
    e.x = cx; e.y = cy; e.rot = rot; e.flipY = flip; e.ancY = anc; e.frame = this.fr[idx]!;
    if (this.shadow?.live) { this.shadow.x = cx + d * size * 0.05; this.shadow.y = y - 2; }
    // Đang tan thì thôi rải thêm.
    if (e.t / e.dur > e.fadeAt) return;
    const base = this.base, r = this.ramp;
    this.tg -= dt; this.ts -= dt; this.tk -= dt; this.te -= dt;
    if (o.ghost && this.tg <= 0) {
      this.tg = o.ghost;
      this.v.spawn(cx, cy, { frame: HORSE[idx], ramp: r, size, dur: 0.16, inten: inten * 0.38, inten2: inten * 0.15, from: 1, to: 1.02, fadeIn: 0.02, fadeAt: 0.08, soft: 0.45, anchorY: anc, rot, flipY: flip, nvx: -2.5 * d, streak: 0.8 });
    }
    if (o.smoke && this.ts <= 0 && lift < 8) {
      this.ts = o.smoke;
      base.spawn(x - d * size * rnd(0.05, 0.55), y - 6, { frame: 'puff', ramp: r, size: size * rnd(0.22, 0.32), flat: 0.6, dur: rnd(0.4, 0.6), inten: 0.6, inten2: 0.3, from: 0.5, to: 1.3, grow: 0.5, fadeIn: 0.08, fadeAt: 0.3, soft: 0.45, vx: -d * 60, vy: -24, drag: 2, nvy: -0.6, ns: 1.3, layer: 'ground' });
      base.spawn(x - d * size * 0.3, y, { frame: 'puff', ramp: 'ink', size: size * 0.3, flat: 0.4, dur: 0.6, alpha: 0.22, layer: 'ink', from: 0.6, to: 1.2, fadeIn: 0.05, fadeAt: 0.4 });
    }
    if (o.streak && this.tk <= 0) {
      this.tk = o.streak;
      base.spawn(cx - d * size * 0.35, cy - H * rnd(0.25, 0.8), { frame: 'streak', ramp: r, size: size * rnd(0.5, 0.8), stretch: 0.35, dur: rnd(0.2, 0.3), inten: 0.85, inten2: 0.4, from: 0.6, to: 1.1, grow: 0.3, fadeIn: 0.03, fadeAt: 0.25, soft: 0.3, rot: d > 0 ? 0 : Math.PI, flipY: flip, vx: -d * 120, nvx: -3 * d, streak: 1 });
    }
    if (o.embers && this.te <= 0) {
      this.te = o.embers;
      base.embers(x - d * size * 0.3, cy - H * 0.75, { count: 1, ramp: r, angle: d > 0 ? -2.6 : -0.55, spread: 0.8, speed: [80, 220], gravity: -120, life: 0.45, size: 26, inten: 1.2 });
    }
  }

  /** Tan trong s giây. */
  end(s: number) { endIn(this.el, s); endIn(this.shadow, s); }
}

/** Dậm móng (Xích Thố giẫm một mục tiêu): vòng lửa, sóng đất, vết nứt, chớp, bụi, tia lửa. power nhân cỡ. */
function stomp(stage: FxStage, x: number, feet: number, cy: number, ramp: number, power: number) {
  const b = stage.v2;
  if (!b) return;
  b.spawn(x, feet, { frame: 'flameRing', ramp, size: 205 * power, flat: 0.42, dur: 0.8, inten: 1.15, inten2: 0.5, from: 0.3, to: 1.15, grow: 0.3, fadeIn: 0.02, fadeAt: 0.4, soft: 0.35, spin: 1.6, layer: 'ground' });
  b.spawn(x, feet, { frame: 'ring', ramp, size: 300 * power, flat: 0.4, dur: 0.5, inten: 1.0, inten2: 0.4, from: 0.2, to: 1.2, grow: 0.6, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
  b.spawn(x, feet, { frame: 'puff', ramp: 'ink', size: 240 * power, flat: 0.42, dur: 1.1, alpha: 0.38, layer: 'ink', from: 0.4, to: 1.05, fadeIn: 0.03, fadeAt: 0.5 });
  b.spawn(x, cy, { frame: 'dot', ramp, size: 170 * power, dur: 0.22, inten: 1.25, inten2: 0.6, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
  b.flames(x, feet, { count: 5, radius: 44 * power, height: 78 * power, dur: 0.25, life: 0.5, ramp, inten: 1.0 });
  b.embers(x, cy, { count: 6, ramp, angle: -Math.PI / 2, spread: 2.2, speed: [220, 520], gravity: 700, life: 0.4, size: 36, inten: 1.3 });
  stage.crack(x, feet, 0xc2442e, 0.75 * power, 1.3);
  stage.dust.burst(x, feet - 6, { count: 7, frame: 'dust', color: 0x3a2622, color2: 0x5a4038, alpha: 0.6, speed: [90, 260], life: [0.4, 0.7], spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.7, size2: 1.9, priority: 0 });
}

/** Mục tiêu còn sống, xếp theo khoảng cách tới (x, y) gần trước. */
const byDist = (list: UnitView[], x: number, y: number) => list.filter(u => u.alive).sort((a, b) => Math.hypot(a.root.x - x, a.root.y - y) - Math.hypot(b.root.x - x, b.root.y - y));

const P35_FX: Record<string, CustomFx> = {
  /**
   * Lữ Bố, Xích Thố Đạp Trận: Xích Thố linh thể (sáu khung phi, tô lửa son) lấy đà từ sau lưng Lữ Bố, tung vó vượt qua đầu
   * Lữ Bố, móng trước giẫm mục tiêu đầu đúng mốc chạm (arrive = -t), rồi nhảy lần lượt sang từng người trong cột theo thứ tự
   * gần xa (đọc lại danh sách trúng của sim sau mốc chạm, bám theo người bị đẩy lùi), mỗi lần đáp là một cú dậm (vòng lửa,
   * nứt đất, bụi, tia lửa); qua người cuối phi sát đất thêm một quãng rồi tan. Nhảy vồng nên dáng ngựa nổi trên đầu các con
   * rối thay vì lẫn vào thân. size bề ngang ngựa (mặc định 2,9 lần chiều cao Lữ Bố), ramp, power.
   */
  x_lu_bo_chitu: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_xich'));
    const { dx, dy } = dirOf(ctx);
    const c = ctx.caster;
    const arrive = Math.max(0.15, -ev.t), size = ev.size ?? c.height * 2.9, pw = ev.power ?? 1;
    const sx = c.root.x - dx * 150, sy = c.root.y - dy * 150;
    const first = ctx.targets[0] ?? null;
    const horse = new Steed(v, base, ramp, { size, inten: 1.2 * pw, life: 3, ghost: 0.05, smoke: 0.04, streak: 0.045, embers: 0.06 }, dx);
    const feetOf = (u: UnitView) => ({ x: u.root.x + u.body.x, y: u.root.y });
    const done = new Set<UnitView>();
    const H0 = c.height * 0.7, HOP = c.height * 0.62;
    let t = 0, nx = sx, ny = sy, lift = 0, vx = dx, vy = dy, queue: UnitView[] | null = null, run = -1, ended = false;
    let hop: UnitView | null = null, hopLen = 1;
    const SPEED = 540;
    const hit = (u: UnitView, k: number) => {
      done.add(u);
      const f = feetOf(u);
      stomp(stage, f.x, f.y, u.center().y, ramp, (k ? 0.8 : 1.05) * pw);
      if (k) stage.fire({ t: 0, fx: 'shake', amount: 0.35 }, ctx as CastCtx);
    };
    stage.addUpdater(dt => {
      t += dt;
      if (t < arrive) {
        // Lấy đà rồi tung vó qua đầu Lữ Bố, đáp đúng mục tiêu đầu (đọc lại mỗi khung).
        const T = first ? feetOf(first) : { x: sx + dx * 520, y: sy + dy * 520 };
        const k = Math.pow(t / arrive, 1.3);
        nx = sx + (T.x - sx) * k; ny = sy + (T.y - sy) * k;
        lift = Math.sin(Math.PI * Math.min(1, k * 1.1)) * H0 * Math.min(1, k * 3);
      } else {
        if (first && !done.has(first)) hit(first, 0);
        if (!queue) queue = byDist(ctx.targets, c.root.x, c.root.y).filter(u => !done.has(u));
        let step = SPEED * dt;
        lift = 0;
        while (step > 0) {
          const w = queue[0];
          if (w && !w.alive) { queue.shift(); hop = null; continue; }
          if (w) {
            const f = feetOf(w), ex = f.x - nx, ey = f.y - ny, l = Math.hypot(ex, ey);
            if (hop !== w) { hop = w; hopLen = Math.max(1, l); }
            if (l <= step) { nx = f.x; ny = f.y; step -= l; if (l > 1) { vx = ex / l; vy = ey / l; } queue.shift(); hop = null; hit(w, done.size); continue; }
            vx = ex / l; vy = ey / l; nx += vx * step; ny += vy * step; step = 0;
            const q = Math.min(1, Math.max(0, 1 - (l - SPEED * dt) / hopLen));
            lift = Math.sin(Math.PI * q) * Math.min(HOP, hopLen * 0.45);
          } else {
            // Qua người cuối: phi sát đất thêm một quãng rồi tan.
            if (run < 0) run = 0;
            nx += vx * step; ny += vy * step * 0.3; run += step; step = 0;
            if (run > 220 && !ended) { ended = true; horse.end(0.3); }
          }
        }
      }
      horse.step(nx, ny, dt, lift);
      if (t > 4) return false;
      return horse.live || t < arrive;
    }, () => horse.end(0.01));
  },

  /**
   * Gia Cát Lượng, Bát Trận Đồ (lấy đà): quạt vẽ một trận đồ nhỏ lên không trước ngực (bám đầu quạt, xoay nhanh, sáng dần
   * theo hai vòng quạt), tới mốc chạm thì trận đồ phóng vụt xuống cụm địch (rồi x_gia_cat_luong_battran trải trận lớn).
   */
  x_gia_cat_luong_draw: (stage, ev, _p, ctx) => {
    const v = tq35(stage);
    if (!v) return;
    const ramp = v.ramp(rampOf(ev, 'tq_battran'));
    const hit = Math.max(0.12, -ev.t), size = ev.size ?? 130;
    const c = ctx.caster;
    const e = v.spawn(c.weaponTip().x, c.weaponTip().y, { frame: 'tq35_bagua', ramp, size, dur: hit + 0.24, inten: 1.0, inten2: 1.3, from: 0.25, to: 1, grow: 0.8, fadeIn: 0.45, fadeAt: 0.82, soft: 0.3, spin: 5 * c.facing, nvx: 0.6, nvy: 0.3 });
    if (!e) return;
    const W = e.w1, Hh = e.h1;
    let t = 0, lx = 0, ly = 0;
    stage.addUpdater(dt => {
      t += dt;
      if (!e.live) return false;
      if (t < hit) {
        const tip = c.weaponTip(), h = c.hand();
        // Giữa đầu quạt và tay, hơi ra trước mặt.
        lx = (tip.x + h.x) / 2 + c.facing * 20; ly = (tip.y + h.y) / 2 - 10;
        e.x = lx; e.y = ly;
      } else {
        // Phóng xuống tâm cụm địch, dẹt dần thành mặt đất.
        const k = Math.min(1, (t - hit) / 0.2);
        const tg = ctx.targets.filter(u => u.alive);
        const gx = tg.length ? tg.reduce((s, u) => s + u.root.x, 0) / tg.length : lx + c.facing * 300;
        const gy = tg.length ? tg.reduce((s, u) => s + u.root.y, 0) / tg.length : c.root.y;
        const q = k * k;
        e.x = lx + (gx - lx) * q; e.y = ly + (gy - ly) * q;
        e.w0 = e.w1 = W * (1 + k * 1.5); e.h0 = e.h1 = Hh * (1 + k * 1.5) * (1 - 0.58 * k);
      }
      return true;
    });
    // Gió cuốn vào quạt lúc vẽ.
    const base = stage.v2;
    if (base) base.wisp(c.center().x, c.center().y, { count: 4, radius: 90, dur: hit, speed: 6 * c.facing, size: 110, ramp, inten: 0.95, inward: true });
  },

  /**
   * Gia Cát Lượng, Bát Trận Đồ: trận đồ bát quái lớn trải dưới cả cụm địch (bán kính theo độ rộng cụm), hiện dần như nét
   * bút lông được tô, xoay chậm; vòng trong (cùng hình, nhỏ hơn) xoay ngược như mê cung chuyển cửa; bóng mực của trận nằm
   * dưới cho nền sáng. Tám đá trận trồi lên ở tám cửa (đá phía sau dưới con rối, đá phía trước trên con rối), bụi ở chân
   * đá. Mỗi địch có gió lốc mê hồn quấn thân và một trận đồ nhỏ xoay trên đầu suốt thời gian bị chậm. dur.
   */
  x_gia_cat_luong_battran: (stage, ev, p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_battran'));
    const dur = ev.dur ?? 2.4, FLAT = 0.42;
    const tg = ctx.targets.filter(u => u.alive);
    const cx = p.x, cy = p.feet;
    let R = 150;
    for (const u of tg) R = Math.max(R, Math.hypot(u.root.x - cx, (u.root.y - cy) / FLAT) + 70);
    R = Math.min(R, ev.radius ?? 270);
    const spin = 0.32 * ctx.caster.facing;
    // Bóng mực của nét trận (blend thường) dưới phần sáng.
    v.spawn(cx, cy, { frame: 'tq35_bagua', ramp: 'ink', size: R * 2.1, flat: FLAT, dur, alpha: 0.55, layer: 'ink', from: 0.9, to: 1, grow: 0.3, fadeIn: 0.16, fadeAt: 0.8, soft: 0.3, spin });
    base.spawn(cx, cy, { frame: 'puff', ramp: 'ink', size: R * 2.3, flat: FLAT, dur, alpha: 0.3, layer: 'ink', from: 0.8, to: 1, fadeIn: 0.1, fadeAt: 0.75 });
    // Trận lớn: hiện dần như nét bút (erosion lùi chậm), sáng lên nhịp ở 0,3 giây.
    v.spawn(cx, cy, { frame: 'tq35_bagua', ramp, size: R * 2, flat: FLAT, dur, inten: 1.25, inten2: 0.95, from: 0.86, to: 1, grow: 0.25, fadeIn: 0.17, fadeAt: 0.72, soft: 0.22, spin, nvx: 0.15, nvy: 0.1, layer: 'ground' });
    v.spawn(cx, cy, { frame: 'tq35_bagua', ramp, size: R * 1.02, flat: FLAT, dur: dur - 0.15, delay: 0.12, inten: 1.05, inten2: 0.8, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.2, fadeAt: 0.7, soft: 0.25, spin: -spin * 2.6, nvx: -0.2, layer: 'ground' });
    base.spawn(cx, cy, { frame: 'dot', ramp, size: R * 1.2, flat: FLAT, dur: 0.45, delay: 0.3, inten: 0.9, inten2: 0.3, from: 0.4, to: 1.3, grow: 0.4, fadeIn: 0.05, fadeAt: 0.3, soft: 0.4, layer: 'ground' });
    for (let i = 0; i < 2; i++) base.spawn(cx, cy, { frame: 'ring', ramp, size: R * 2.2, flat: FLAT, dur: 0.6, delay: 0.05 + i * 0.5, inten: 1.0, inten2: 0.4, from: 0.2 + i * 0.5, to: 1.05, grow: 0.6, fadeIn: 0.02, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.6 });
    // Tám đá trận ở tám cửa.
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const x = cx + Math.cos(a) * R * 0.9, y = cy + Math.sin(a) * R * FLAT * 0.9;
      const d = 0.1 + 0.045 * i;
      const front = Math.sin(a) > 0;
      v.spawn(x, y + 4, { frame: 'tq35_stone', ramp, size: 124 * (front ? 1.05 : 0.9), dur: dur - d - 0.1, delay: d, inten: 1.2, inten2: 0.85, from: 0.35, to: 1, grow: 0.22, anchorY: 1, fadeIn: 0.1, fadeAt: 0.78, soft: 0.25, nvy: 0.4, layer: front ? 'glow' : 'ground' });
      v.spawn(x, y + 4, { frame: 'tq35_stone', ramp: 'ink', size: 124 * (front ? 1.05 : 0.9), dur: dur - d - 0.1, delay: d, alpha: 0.4, from: 0.35, to: 1, grow: 0.22, anchorY: 1, fadeIn: 0.1, fadeAt: 0.78, layer: 'ink' });
      later(stage, d, () => stage.dust.burst(x, y, { count: 3, frame: 'dust', color: 0x6e6a5a, color2: 0x8a8670, alpha: 0.5, speed: [40, 120], life: [0.4, 0.7], spread: Math.PI * 2, flat: 0.35, gravity: -30, drag: 3, size: 0.6, size2: 1.5, priority: 0 }));
    }
    // Gió lốc mê hồn quấn từng địch, trận đồ nhỏ xoay trên đầu.
    tg.forEach((u, j) => {
      const c = u.center();
      base.wisp(c.x, c.y, { count: 2, radius: 62, flat: 0.5, dur: 1.5, speed: (j % 2 ? -7 : 7), size: 110, ramp, inten: 1.0, delay: 0.15 + j * 0.04, unit: u });
      const hx = u.root.x + u.body.x, hy = u.root.y + u.body.y - u.height - 18;
      v.spawn(hx, hy, { frame: 'tq35_bagua', ramp, size: 74, flat: 0.38, dur: 2.6, delay: 0.25 + j * 0.05, inten: 1.2, inten2: 0.9, from: 0.3, to: 1, grow: 0.2, fadeIn: 0.08, fadeAt: 0.8, soft: 0.3, spin: 4, unit: u });
    });
  },

  /**
   * Tào Tháo, Mộng Trung Sát Nhân: sương mộng cuộn quanh người đang ngủ, kiếm Ỷ Thiên linh thể hiện trên đầu chĩa vào kẻ vừa
   * đánh, rung một nhịp rồi vụt tới xuyên qua đúng mốc chạm (hai bóng kiếm nhỏ bám sau), lao thêm một đoạn rồi tan. size.
   */
  x_tao_thao_dreamsword: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    const u = ctx.targets[0];
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_mong'));
    const hit = Math.max(0.15, -ev.t), size = ev.size ?? 420, c = ctx.caster;
    const launch = hit * 0.6;
    const swords = [[0, 1, 0], [0.035, 0.6, -40], [0.07, 0.5, 36]] as const;
    for (const [lag, k, off] of swords) {
      const sx = c.root.x - c.facing * 20, sy = c.root.y - c.height - 60 + off * 0.6;
      const e = v.spawn(sx, sy, { frame: 'tq35_jian', ramp, size: size * k, dur: hit + 0.3, delay: lag, inten: k === 1 ? 1.5 : 0.85, inten2: 0.95, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.25, fadeAt: 0.82, soft: 0.3, nvx: -1.5, streak: 0.6, flipY: c.facing < 0, rot: c.facing < 0 ? Math.PI : 0 });
      if (!e) continue;
      // Lõi sáng của kiếm chính: cùng hình, nhỏ hơn chút, cường độ cao, đi theo kiếm.
      const core = k === 1 ? v.spawn(sx, sy, { frame: 'tq35_jian', ramp, size: size * 0.96, dur: hit + 0.3, inten: 1.65, inten2: 1.0, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.25, fadeAt: 0.8, soft: 0.18, nvx: -2, streak: 0.8 }) : null;
      let t = -lag, ox = sx, oy = sy, trail = 0;
      const tc = { x: 0, y: 0 };
      stage.addUpdater(dt => {
        t += dt;
        if (t < 0) return true;
        if (!e.live) return false;
        const T = u ? centerOf(u, tc) : { x: sx + c.facing * 420, y: sy + 60 };
        const ty = T.y + off * 0.3;
        const ang = Math.atan2(ty - oy, T.x - ox);
        if (t < launch) {
          // Hiện ra, chĩa dần vào mục tiêu, rung nhẹ.
          e.x = sx + Math.sin(t * 50) * 2 * (t / launch); e.y = sy - (t / launch) * 10;
          e.rot = ang; e.flipY = Math.cos(ang) < 0;
          ox = e.x; oy = e.y;
        } else {
          const k2 = Math.min(1, (t - launch) / (hit - launch));
          const q = k2 * k2;
          // Tới mục tiêu rồi xuyên thêm 140 px.
          const len = Math.hypot(T.x - ox, ty - oy) || 1;
          const over = t > hit ? Math.min(140, (t - hit) * 900) : 0;
          e.x = ox + (T.x - ox) * q + (T.x - ox) / len * over; e.y = oy + (ty - oy) * q + (ty - oy) / len * over;
          e.rot = ang; e.flipY = Math.cos(ang) < 0;
          trail -= dt;
          if (trail <= 0 && t < hit + 0.1) {
            trail = 0.02;
            base.spawn(e.x - Math.cos(ang) * size * k * 0.3, e.y - Math.sin(ang) * size * k * 0.3, { frame: 'streak', ramp, size: size * k * 1.1, stretch: 0.55, dur: 0.26, inten: 1.0, inten2: 0.5, from: 0.6, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.25, soft: 0.3, rot: ang, nvx: -3, streak: 1 });
          }
        }
        if (core?.live) { core.x = e.x; core.y = e.y; core.rot = e.rot; core.flipY = e.flipY; }
        return true;
      });
    }
  },

  /**
   * Tào Tháo: khói mộng dày cuộn quanh người (đang ngủ, tàng hình): cụm khói tím bốc chậm, xoáy nhẹ, lớp mực dưới chân để
   * đọc được trên nền sáng. dur, count (cụm mỗi giây), size.
   */
  x_tao_thao_dreammist: (stage, ev, p) => {
    const base = stage.v2;
    const u = p.unit;
    if (!base || !u) return;
    const ramp = base.ramp(rampOf(ev, 'tq_mong'));
    const dur = ev.dur ?? 1.2, rate = 1 / (ev.count ?? 22), size = ev.size ?? u.height * 1.4;
    base.spawn(u.root.x, u.root.y, { frame: 'puff', ramp: 'ink', size: size * 1.6, flat: 0.4, dur: dur + 0.4, alpha: 0.42, layer: 'ink', from: 0.5, to: 1.1, fadeIn: 0.1, fadeAt: 0.6, unit: u });
    let t = 0, acc = 0;
    stage.addUpdater(dt => {
      t += dt; acc -= dt;
      while (acc <= 0 && t < dur) {
        acc += rate;
        const a = rnd(0, Math.PI * 2), r = rnd(0.15, 0.5) * size;
        const x = u.root.x + u.body.x + Math.cos(a) * r, y = u.root.y - u.height * rnd(0.1, 0.75) + Math.sin(a) * r * 0.3;
        base.spawn(x, y, { frame: 'puff', ramp, size: size * rnd(0.55, 0.85), dur: rnd(0.7, 1.0), inten: 0.75, inten2: 0.35, from: 0.5, to: 1.3, grow: 0.5, fadeIn: 0.15, fadeAt: 0.4, soft: 0.45, vy: -40, vx: rnd(-20, 20), spin: rnd(-1, 1), nvy: 0.6, ns: 1.4 });
      }
      return t < dur;
    });
  },

  /**
   * Chu Du, Khúc Có Sai: cổ cầm linh thể hiện trước mặt Chu Du (dây đàn rung, vệt sáng chạy dọc dây), mỗi nhịp gảy bật một
   * sóng âm lan về phía cụm địch và nốt nhạc bay vồng tới từng người; tới mốc chạm dây đứt (chớp, sóng âm lớn) rồi đàn tan.
   */
  x_chu_du_qin: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_cam'));
    const hit = Math.max(0.15, -ev.t), c = ctx.caster, f = c.facing;
    const size = ev.size ?? 340;
    const qx = c.root.x + f * 80, qy = c.root.y - c.height * 0.16;
    v.spawn(qx, qy, { frame: 'tq35_qin', ramp, size, dur: hit + 0.55, inten: 1.4, inten2: 1.0, from: 0.6, to: 1, grow: 0.25, fadeIn: 0.1, fadeAt: 0.75, soft: 0.3, nvx: 1.2, streak: 0.8, rot: f < 0 ? Math.PI : -0.08, flipY: f < 0 });
    v.spawn(qx, qy + 26, { frame: 'tq35_qin', ramp: 'ink', size, flat: 0.3, dur: hit + 0.55, alpha: 0.3, layer: 'ink', fadeIn: 0.12, fadeAt: 0.75 });
    const tg = () => ctx.targets.filter(u => u.alive);
    const centroid = () => { const l = tg(); return l.length ? { x: l.reduce((s, u) => s + u.center().x, 0) / l.length, y: l.reduce((s, u) => s + u.center().y, 0) / l.length } : { x: qx + f * 420, y: qy }; };
    const beats = [hit * 0.2, hit * 0.45, hit * 0.7];
    beats.forEach((b, i) => later(stage, b, () => {
      // Dây rung: vệt sáng chạy dọc thân đàn.
      for (let k = 0; k < 3; k++) base.spawn(qx, qy - 8 + k * 7, { frame: 'streak', ramp, size: size * 0.95, stretch: 0.12, dur: 0.22, delay: k * 0.02, inten: 1.0, inten2: 0.5, from: 0.9, to: 1, fadeIn: 0.05, fadeAt: 0.4, soft: 0.3, rot: f < 0 ? Math.PI : -0.08, nvx: 4 * f, streak: 1 });
      // Sóng âm lan về cụm địch.
      const C = centroid(), dx = C.x - qx, dy = C.y - qy, l = Math.hypot(dx, dy) || 1;
      base.spawn(qx + f * size * 0.5, qy - 10, { frame: 'tq_roar', ramp, size: 110 + i * 20, dur: 0.55, inten: 0.75, inten2: 0.4, from: 0.5, to: 1.7, grow: 0.8, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, rot: Math.atan2(dy, dx), vx: dx / l * 520, vy: dy / l * 520, drag: 1.2, nvx: -2.5, streak: 0.8 });
      // Nốt nhạc bay vồng tới từng người.
      tg().forEach((u, j) => {
        const tc = { x: 0, y: 0 };
        fly(stage, v, { x: qx, y: qy - 20 }, () => centerOf(u, tc), { frame: 'tq35_note', ramp: rampOf(ev, 'tq_cam'), size: 62, travel: 0.32, delay: j * 0.03, lift: 70 + i * 20, side: (j % 2 ? 1 : -1) * 30, ease: 1.1, rotOff: null, rot: rnd(-0.3, 0.3), inten: 1.1, tail: 0.1, nvx: -0.8, streak: 0.3, trail: { frame: 'dot', every: 0.03, size: 22, life: 0.3, inten: 0.8 } });
      });
    }));
    // Đứt dây ở mốc chạm: chớp, sóng vòng lớn, dây bung thành roi lửa quất một cung ngang qua cả đội địch.
    later(stage, hit, () => {
      const fire = base.ramp(typeof ev.params?.fire === 'string' ? ev.params.fire : 'tq_liendoanh');
      base.spawn(qx, qy, { frame: 'dot', ramp, size: 260, dur: 0.28, inten: 1.4, inten2: 0.6, from: 0.4, to: 1.25, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
      base.spawn(c.root.x, c.root.y, { frame: 'ring', ramp, size: 640, flat: 0.38, dur: 0.75, inten: 1.1, inten2: 0.4, from: 0.15, to: 1.2, grow: 0.7, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
      base.embers(qx, qy, { count: 10, ramp: fire, angle: f > 0 ? -0.4 : Math.PI + 0.4, spread: 2.2, speed: [240, 560], gravity: 500, life: 0.45, size: 38, inten: 1.35 });
      const l = tg();
      const C = centroid();
      let R = Math.hypot(C.x - qx, C.y - qy);
      for (const u of l) R = Math.max(R, Math.abs(u.root.x - qx));
      R = Math.max(220, R);
      // Cung quất từ trên xuống dưới, tâm ở đầu đàn: một dải trên không (thân roi) và một dải sát đất có mực.
      const a0 = f > 0 ? -55 * DEG : Math.PI + 55 * DEG, a1 = f > 0 ? 60 * DEG : Math.PI - 60 * DEG;
      base.band(qx, qy, { radius: R, flat: 0.62, a0, a1, sweep: 0.16, hold: 0.22, fade: 0.4, width: 120, ramp: fire, inten: 1.5, flow: 3, layer: 'glow', ink: false });
      base.band(c.root.x, c.root.y, { radius: R * 1.02, flat: 0.38, a0, a1, sweep: 0.18, hold: 0.35, fade: 0.5, width: 150, ramp: fire, inten: 1.25, flow: 2.4, layer: 'ground', ink: true });
      l.forEach((u, j) => later(stage, 0.04 + j * 0.03, () => {
        const q = u.center();
        base.spawn(q.x, q.y, { frame: 'slashArc', ramp: fire, size: 230, stretch: 0.7, dur: 0.4, inten: 1.2, inten2: 0.5, from: 0.7, to: 1.15, grow: 0.25, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, rot: f > 0 ? 1.2 : Math.PI - 1.2, flipY: f < 0, nvx: -2.2, streak: 0.9 });
        base.flames(q.x, u.root.y, { count: 6, radius: 40, height: 100, dur: 0.3, life: 0.55, ramp: fire, inten: 1.1 });
      }));
    });
  },

  /**
   * Chu Du: nốt nhạc nứt bật to trên đầu từng địch (nốt sai), rung một lúc rồi vỡ thành lửa (Chu Lang quay lại đốt): chớp,
   * vòng lửa dưới chân, lưỡi lửa bốc, than văng. Đặt ở at target. size, ramp (nốt), params.fire (dải lửa).
   */
  x_chu_du_wrongnote: (stage, ev, p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    const u = p.unit;
    if (!v || !base || !u) return;
    const ramp = v.ramp(rampOf(ev, 'tq_cam')), fire = v.ramp(typeof ev.params?.fire === 'string' ? ev.params.fire : 'tq_liendoanh');
    const i = Math.max(0, ctx.targets.indexOf(u)), d = i * 0.05, size = ev.size ?? 160;
    const hx = u.root.x + u.body.x, hy = u.root.y + u.body.y - u.height - 64;
    const e = v.spawn(hx, hy, { frame: 'tq35_note', ramp, size, dur: 0.5, delay: d, inten: 1.35, inten2: 1.5, from: 0.3, to: 1.1, grow: 0.25, fadeIn: 0.05, fadeAt: 0.62, soft: 0.3, nvy: -1, unit: u });
    let t = -d;
    stage.addUpdater(dt => {
      t += dt;
      if (t < 0) return true;
      if (e?.live && t < 0.3) e.ox = hx - u.root.x + Math.sin(t * 70) * 4 * Math.min(1, t / 0.1);
      if (t >= 0.3) {
        const c = u.center(), feet = u.root.y;
        base.spawn(hx, hy, { frame: 'dot', ramp: fire, size: 240, dur: 0.28, inten: 1.4, inten2: 0.6, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
        base.spawn(c.x, feet, { frame: 'flameRing', ramp: fire, size: 300, flat: 0.42, dur: 1.0, inten: 1.05, inten2: 0.5, from: 0.3, to: 1.15, grow: 0.3, fadeIn: 0.02, fadeAt: 0.42, soft: 0.35, spin: 1.4, layer: 'ground' });
        base.spawn(c.x, feet, { frame: 'puff', ramp: 'ink', size: 280, flat: 0.42, dur: 1.1, alpha: 0.36, layer: 'ink', from: 0.4, to: 1.05, fadeIn: 0.05, fadeAt: 0.45 });
        base.spawn(c.x, c.y, { frame: 'vortex', ramp: fire, size: 230, dur: 0.6, inten: 1.15, inten2: 0.5, from: 0.5, to: 1.35, grow: 0.3, fadeIn: 0.02, fadeAt: 0.35, soft: 0.3, spin: -5 });
        base.flames(c.x, feet, { count: 12, radius: 56, height: 160, dur: 0.5, life: 0.65, ramp: fire, inten: 1.2 });
        base.embers(hx, hy, { count: 10, ramp: fire, angle: -Math.PI / 2, spread: 2.8, speed: [200, 520], gravity: 500, life: 0.5, size: 36, inten: 1.35 });
        return false;
      }
      return true;
    });
  },

  /**
   * Quan Vũ, Ôn Tửu Trảm: chén rượu tước linh thể đặt ở chỗ đứng lúc ra chiêu, hơi ấm bốc lên ba dải mảnh suốt dur giây
   * (chém xong về rượu vẫn còn ấm). dur.
   */
  x_quan_vu_warmcup: (stage, ev, p) => {
    const v = tq35(stage), base = stage.v2;
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_tuu'));
    const dur = ev.dur ?? 1.9, size = ev.size ?? 84, x = p.x, y = p.feet;
    v.spawn(x, y, { frame: 'tq35_cup', ramp, size, dur, inten: 1.35, inten2: 1.1, from: 0.6, to: 1, grow: 0.15, anchorY: 1, fadeIn: 0.08, fadeAt: 0.85, soft: 0.3, nvy: 0.5 });
    v.spawn(x, y, { frame: 'tq35_cup', ramp: 'ink', size, dur, alpha: 0.45, anchorY: 1, layer: 'ink', fadeIn: 0.08, fadeAt: 0.85 });
    let t = 0, acc = 0;
    stage.addUpdater(dt => {
      t += dt; acc -= dt;
      if (acc <= 0 && t < dur - 0.3) {
        acc = 0.07;
        base.spawn(x + rnd(-8, 8), y - size * 0.9, { frame: 'wispThin', ramp, size: rnd(46, 64), dur: rnd(0.6, 0.8), inten: 0.75, inten2: 0.3, from: 0.5, to: 1.2, grow: 0.5, fadeIn: 0.15, fadeAt: 0.35, soft: 0.4, vy: -55, vx: rnd(-10, 10), rot: -Math.PI / 2 + rnd(-0.3, 0.3), spin: rnd(-1, 1), nvy: 1.2, streak: 0.6 });
      }
      return t < dur;
    });
  },

  /**
   * Quan Vũ: lưỡi Thanh Long Yển Nguyệt Đao khổng lồ hiện trên cao sau lưng mục tiêu (kẻ yếu máu nhất), vung một cung bổ
   * xuống đúng mốc chạm (bóng lưỡi đao để lại vệt cung), cắm xuống rồi tan. size.
   */
  x_quan_vu_bigblade: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    const u = ctx.targets[0];
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_thanhlong'));
    const hit = Math.max(0.12, -ev.t), size = ev.size ?? 250, f = ctx.caster.facing;
    const pos = () => (u ? { x: u.root.x + u.body.x, y: u.root.y - u.height * 0.5 } : { x: ctx.caster.root.x + f * 300, y: ctx.caster.root.y - 60 });
    // Trong ảnh chuôi ở góc dưới trái (0,08; 0,92 của khung), mũi lưỡi chĩa lên phải khoảng -45 độ. Xoay quanh chuôi từ
    // giơ ngược ra sau (mũi chĩa -150 độ) tới bổ xuống (mũi chĩa +20 độ), giữa lưỡi rơi đúng thân mục tiêu ở mốc chạm.
    const r0 = -1.83, r1 = 1.13;
    const P0 = pos();
    const e = v.spawn(P0.x, P0.y, { frame: 'tq35_guandao', ramp, size, dur: hit + 0.5, inten: 1.15, inten2: 0.8, from: 0.85, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.7, soft: 0.28, nvx: -1.5, streak: 0.7 });
    if (!e) return;
    const w = e.w1, h = e.h1, L = Math.hypot(0.87 * w, 0.87 * h);
    const ox = 0.42 * w, oy = -0.42 * h;
    let t = 0, ghost = 0;
    stage.addUpdater(dt => {
      t += dt;
      if (!e.live) return false;
      const P = pos();
      const k = Math.min(1, t / hit), q = k * k * k;
      const r = r0 + (r1 - r0) * q;
      // Chuôi đặt sao cho tâm lưỡi (0,78 chiều dài) tới thân mục tiêu theo hướng +20 độ lúc bổ xong; cắm lún nhẹ sau mốc chạm.
      const gx = -0.73 * L, gy = -0.27 * L + (t > hit ? Math.min(14, (t - hit) * 110) : 0);
      const cx = gx + Math.cos(r) * ox - Math.sin(r) * oy, cy = gy + Math.sin(r) * ox + Math.cos(r) * oy;
      e.x = P.x + f * cx; e.y = P.y + cy;
      e.rot = f > 0 ? r : Math.PI - r; e.flipY = f < 0;
      ghost -= dt;
      if (k < 1 && k > 0.6 && ghost <= 0) {
        ghost = 0.03;
        v.spawn(e.x, e.y, { frame: 'tq35_guandao', ramp, size, dur: 0.07, inten: 0.32, inten2: 0.1, from: 1, to: 1, fadeIn: 0.01, fadeAt: 0.05, soft: 0.4, rot: e.rot, flipY: e.flipY, nvx: -2, streak: 0.8 });
      }
      return true;
    });
  },

  /** Quan Vũ, Ôn Tửu Trảm (hút máu 30%): ba đốm sáng bay vồng từ người trúng về Quan Vũ, tới nơi nở chớp nhỏ. */
  x_quan_vu_drink: (stage, ev, p, ctx) => {
    const base = stage.v2;
    const u = p.unit;
    if (!base || !u) return;
    const ramp = rampOf(ev, 'tq_thanhlong'), cc = { x: 0, y: 0 }, from = u.center();
    for (let i = 0; i < 3; i++) {
      fly(stage, base, { x: from.x, y: from.y }, () => centerOf(ctx.caster, cc), {
        frame: 'dot', ramp, size: 42, travel: 0.4, delay: i * 0.06, lift: 70 + i * 16, side: (i - 1) * 30, ease: 1.25, rotOff: null, inten: 1.3, tail: 0.1,
        trail: { frame: 'dot', every: 0.025, size: 20, life: 0.25, inten: 0.9 },
        arrive: i === 2 ? (x, y) => pop(base, x, y, ramp, 90, 1.0, 0) : undefined
      });
    }
  },

  /**
   * Tư Mã Ý, Cáo Bệnh Đoạt Quyền: ấn ngọc linh thể hiện trên cao đầu kẻ mạnh nhất, treo lắc một nhịp, rơi gia tốc nện xuống
   * đúng mốc chạm (bẹp, nảy lên rồi tan); dấu ấn son in to dưới chân, vòng sóng, bụi; năm hạt nộ bị hút về Tư Mã Ý.
   */
  x_tu_ma_y_jadeseal: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    const u = ctx.targets[0];
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_nguyet')), son = v.ramp('tq_son');
    const hit = Math.max(0.12, -ev.t), size = ev.size ?? 130;
    const top = () => (u ? { x: u.root.x + u.body.x, y: u.root.y + u.body.y - u.height + 6 } : { x: ctx.caster.root.x + ctx.caster.facing * 300, y: ctx.caster.root.y - 100 });
    const T0 = top();
    const e = v.spawn(T0.x, T0.y - 230, { frame: 'tq35_seal', ramp, size, dur: hit + 0.38, inten: 1.25, inten2: 0.8, from: 0.7, to: 1, grow: 0.2, anchorY: 1, fadeIn: 0.12, fadeAt: (hit + 0.1) / (hit + 0.38), soft: 0.3, nvy: 0.6 });
    if (!e) return;
    const W = e.w1, Hh = e.h1;
    let t = 0, stamped = false, trail = 0;
    stage.addUpdater(dt => {
      t += dt;
      if (!e.live) return false;
      const T = top();
      if (t < hit) {
        const hang = hit * 0.4;
        let y: number;
        if (t < hang) y = T.y - 230 + Math.sin(t * 18) * 4;
        else { const k = (t - hang) / (hit - hang); y = T.y - 230 + 230 * k * k * k; }
        e.x = T.x; e.y = y; e.rot = t < hang ? Math.sin(t * 12) * 0.08 : 0;
        trail -= dt;
        if (t > hang && trail <= 0) {
          trail = 0.02;
          base.spawn(T.x, y - Hh * 0.5, { frame: 'streak', ramp, size: Hh * 1.4, stretch: 0.5, dur: 0.18, inten: 0.7, inten2: 0.3, from: 0.8, to: 1, fadeIn: 0.02, fadeAt: 0.2, soft: 0.35, rot: Math.PI / 2, nvx: -3, streak: 1 });
        }
      } else {
        const k = t - hit;
        // Bẹp rồi nảy lên.
        const sq = k < 0.08 ? 1 - Math.sin(k / 0.08 * Math.PI) * 0.22 : 1;
        e.w0 = e.w1 = W * (2 - sq); e.h0 = e.h1 = Hh * sq;
        e.x = T.x; e.y = T.y - Math.sin(Math.min(1, k / 0.3) * Math.PI) * 36;
      }
      if (!stamped && t >= hit) {
        stamped = true;
        const fx = u ? u.root.x : T.x, fy = u ? u.root.y : T.y + 100;
        v.spawn(fx, fy, { frame: 'tq35_stamp', ramp: son, size: 230, flat: 0.42, dur: 1.6, inten: 1.3, inten2: 0.8, from: 1.4, to: 1, grow: 0.12, fadeIn: 0.02, fadeAt: 0.7, soft: 0.3, layer: 'ground', nvx: 0.2 });
        v.spawn(fx, fy, { frame: 'tq35_stamp', ramp: 'ink', size: 230, flat: 0.42, dur: 1.6, alpha: 0.5, from: 1.4, to: 1, grow: 0.12, fadeIn: 0.02, fadeAt: 0.7, layer: 'ink' });
        base.spawn(fx, fy, { frame: 'ring', ramp, size: 300, flat: 0.4, dur: 0.5, inten: 1.0, inten2: 0.4, from: 0.2, to: 1.2, grow: 0.6, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
        base.spawn(T.x, T.y, { frame: 'dot', ramp, size: 170, dur: 0.22, inten: 1.25, inten2: 0.6, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
        stage.dust.burst(fx, fy - 4, { count: 8, frame: 'dust', color: INK, color2: 0x4a3428, alpha: 0.55, speed: [80, 240], life: [0.35, 0.6], spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.7, priority: 0 });
        // Nộ bị hút về Tư Mã Ý (rút 10 nộ).
        const cc = { x: 0, y: 0 };
        for (let i = 0; i < 5; i++) fly(stage, base, { x: T.x + rnd(-20, 20), y: T.y + 30 }, () => centerOf(ctx.caster, cc), { frame: 'dot', ramp: 'tq_son', size: 34, travel: 0.4, delay: 0.15 + i * 0.05, lift: 60 + i * 10, side: (i % 2 ? 1 : -1) * 30, ease: 1.3, rotOff: null, inten: 1.3, tail: 0.08, trail: { frame: 'dot', every: 0.025, size: 18, life: 0.25, inten: 0.9 } });
      }
      return true;
    });
  },

  /**
   * Trương Liêu, Tám Trăm Phá Mười Vạn: count kỵ binh linh thể (ngựa sáu khung của Xích Thố, cỡ nhỏ, tô đồng thau) phi từ sau
   * lưng Trương Liêu thành hình nêm, dàn ngang theo hàng địch, móng trước qua hàng địch quanh mốc chạm (arrive = -t), phi
   * tiếp một quãng rồi tan. count, size.
   */
  x_truong_lieu_cavalry: (stage, ev, _p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    if (!v || !base) return;
    const ramp = v.ramp(rampOf(ev, 'tq_tieudao'));
    const { dx } = dirOf(ctx);
    const d = dx < 0 ? -1 : 1, c0 = ctx.caster;
    const arrive = Math.max(0.15, -ev.t), n = ev.count ?? 6, size = ev.size ?? c0.height * 2.1;
    const c = c0;
    const tg = ctx.targets.filter(u => u.alive);
    const lineX = tg.length ? tg.reduce((s, u) => s + u.root.x, 0) / tg.length : c.root.x + d * 220;
    let y0 = c.root.y - 90, y1 = c.root.y + 90;
    if (tg.length) { y0 = Math.min(...tg.map(u => u.root.y)) - 60; y1 = Math.max(...tg.map(u => u.root.y)) + 50; }
    if (y1 - y0 < 180) { const m = (y0 + y1) / 2; y0 = m - 90; y1 = m + 90; }
    for (let i = 0; i < n; i++) {
      const lane = n > 1 ? i / (n - 1) : 0.5;
      const y = y0 + (y1 - y0) * lane;
      // Hình nêm: con giữa đi trước, hai cánh lùi sau.
      const lagX = Math.abs(lane - 0.5) * 200;
      const delay = (i % 2) * 0.05 + rnd(0, 0.03);
      const x0 = c.root.x - d * (170 + lagX), x1 = lineX - d * lagX * 0.4;
      const T = arrive - delay;
      const sp = Math.abs(x1 - x0) / T;
      // Nhảy vồng qua hàng quân mình (dáng ngựa nổi trên đầu các con rối), đáp xuống ngay trước hàng địch.
      const leap = c.height * rnd(0.45, 0.7);
      const horse = new Steed(v, base, ramp, { size: size * rnd(0.92, 1.05), inten: 1.15, life: 2, phase: rnd(0, 1), smoke: 0.07, streak: 0.09, shadow: true }, d);
      let t = -delay, x = x0;
      stage.addUpdater(dt => {
        t += dt;
        if (t < 0) return true;
        x += d * sp * dt * (t > T ? 1.15 : 1);
        const k = Math.min(1, t / (T * 0.85));
        horse.step(x, y, dt, Math.sin(Math.PI * k) * leap);
        if (t > T + 0.32) horse.end(0.22);
        return horse.live && t < 2;
      }, () => horse.end(0.01));
    }
  },

  /**
   * Lục Tốn, Bảy Trăm Dặm Doanh Trại (v2): lều trại linh thể (texture trắng tô lửa son) bật lên sau lưng từng địch, cháy
   * sáng dần rồi tan thành tro theo nhiễu (đốt rụi), lửa bốc quanh lều, khói mực dưới chân. dur, size (chiều cao lều).
   */
  x_luc_ton_tents: (stage, ev, p, ctx) => {
    const v = tq35(stage), base = stage.v2;
    const u = p.unit;
    if (!v || !base || !u) return;
    const ramp = v.ramp(rampOf(ev, 'tq_liendoanh'));
    const i = Math.max(0, ctx.targets.indexOf(u));
    const dur = ev.dur ?? 2.0, H = ev.size ?? 150, delay = i * 0.06;
    const away = ctx.caster.facing;
    const x = u.root.x + away * 40, y = u.root.y - 12;
    v.spawn(x, y, { frame: 'tq35_tent', ramp, size: H, dur, delay, inten: 0.7, inten2: 1.35, from: 0.4, to: 1.05, grow: 0.12, anchorY: 1, fadeIn: 0.08, fadeAt: 0.5, soft: 0.35, nvy: 1.4, ns: 1.2, streak: 0.4, flipY: false, layer: 'ground' });
    v.spawn(x, y, { frame: 'tq35_tent', ramp: 'ink', size: H, dur, delay, alpha: 0.5, from: 0.4, to: 1.05, grow: 0.12, anchorY: 1, fadeIn: 0.08, fadeAt: 0.5, layer: 'ink' });
    later(stage, delay + 0.18, () => {
      base.flames(x, y, { count: 9, radius: H * 0.4, flat: 0.3, height: H * 1.2, dur: dur * 0.5, life: 0.6, ramp, inten: 1.0 });
      base.spawn(x, y - H * 0.4, { frame: 'dot', ramp, size: H * 1.6, dur: 0.3, inten: 0.8, inten2: 0.4, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.2, soft: 0.4 });
      stage.dust.burst(u.root.x, u.root.y - 8, {
        count: 5, frame: 'dust', color: 0x3a3230, color2: 0x5a4c46, alpha: 0.5, speed: [20, 70], life: [0.8, 1.3], angle: -Math.PI / 2,
        spread: 2.4, flat: 0.4, gravity: -30, drag: 2, size: 0.8, size2: 2.2, fadeIn: 0.2, radius: 30, priority: 0
      });
    });
  }
};

Object.assign(TAMQUOC_FX, P35_FX);
