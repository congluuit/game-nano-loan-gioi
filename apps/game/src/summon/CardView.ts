// Một thẻ trong màn lật thẻ: mặt sau Thiên Thư có viền màu bậc, mặt trước gồm chân dung (tranh ngầu cắt phần trên hoặc
// con rối chụp sẵn thành texture), khung theo bậc, tên, bậc, nhãn MỚI hoặc "+N mảnh". Hoạt cảnh (bay, lật, nổ) do
// CardReveal chạy; lớp này chỉ dựng hình và đổi mặt. Tọa độ trong thẻ theo hệ CARD_W x CARD_H, tâm ở giữa.
import { BitmapText, Container, Graphics, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import { content } from '@nxt/data';
import { vfx } from '../battle/vfx/atlas';
import { CARD_H, CARD_W, FONT_CARD, RARITY_COLOR, RARITY_TEXT } from './assets';
import type { SummonKit } from './assets';
import type { RevealCard } from './CardReveal';

/** Màu phe trong giao diện (bản trầm) làm nền ô chân dung; factions.json giữ màu neon cho VFX trận. */
const FACTION_UI: Record<string, number> = { tamquoc: 0xc8553a, giangho: 0x5a87b5, luongson: 0x5d9a5f, thanma: 0xd4a23a, datviet: 0xb65a96 };

const HX = CARD_W / 2, HY = CARD_H / 2;

/** Viên nhãn: nền màu viền đen dày kiểu nhãn dán, chữ bitmap ở giữa. Gốc ở tâm. */
export function pill(text: string, fill: number, size = 34, textTint = 0xffffff): Container {
  const c = new Container();
  const t = new BitmapText({ text, style: { fontFamily: FONT_CARD, fontSize: size } });
  t.anchor.set(0.5); t.tint = textTint;
  const w = t.width + size * 0.9, h = size * 1.25;
  const g = new Graphics()
    .roundRect(-w / 2, -h / 2 + 4, w, h, h / 2).fill(0x1b110b)
    .roundRect(-w / 2, -h / 2, w, h, h / 2).fill(fill).stroke({ color: 0x1b110b, width: 5 });
  t.y = -1;
  c.addChild(g, t);
  return c;
}

/** Dựng một viên nhãn (pill hoặc bản đã nướng thành Sprite của CardReveal). Gốc ở tâm. */
export type PillMaker = (text: string, fill: number, size: number) => Container;

/** Co chữ cho vừa bề rộng. */
export function fitText(t: BitmapText, maxW: number, base = 1) {
  t.scale.set(base);
  if (t.width > maxW) t.scale.set((base * maxW) / t.width);
}

export class CardView {
  /** Vị trí và cỡ hiển thị. */
  readonly root = new Container();
  /** Quầng và tia (blend add) nằm ở lớp riêng dưới mọi thẻ để cả lượt gộp chung draw call; bám theo root mỗi khung. */
  readonly under = new Container();
  /** Nghiêng, nảy, lật (scale.x). */
  readonly body = new Container();
  readonly back = new Container();
  readonly front = new Container();
  readonly glow: Sprite;
  readonly rim: Sprite;
  readonly rays: Sprite | null;
  /** Nhãn MỚI hoặc "+N mảnh", bật lên sau khi lật. */
  readonly badge: Container;
  readonly color: number;
  landed = false;
  revealed = false;
  busy = false;
  pendingFlip = false;
  private t = Math.random() * 6;

  /**
   * makePill: nhãn MỚI, "+N mảnh", NỔI BẬT. CardReveal truyền bản nướng sẵn thành Sprite: Graphics bo tròn có viền quá 200
   * đỉnh nên Pixi không gộp batch, mỗi nhãn một draw call và cắt đôi batch của cả lớp thẻ (10 thẻ đỉnh 31 draw call).
   */
  constructor(readonly card: RevealCard, kit: SummonKit, portrait: Texture, makePill: PillMaker = pill) {
    const r = card.rarity;
    this.color = RARITY_COLOR[r];
    const def = content.heroes[card.heroId];

    this.glow = new Sprite(vfx('glow'));
    this.glow.anchor.set(0.5);
    this.glow.width = CARD_W * 1.7; this.glow.height = CARD_H * 1.45;
    this.glow.tint = this.color; this.glow.blendMode = 'add';
    this.glow.alpha = r === 'SSR' || r === 'UR' ? 0.75 : r === 'SR' ? 0.5 : 0.22;

    if (r === 'SSR' || r === 'UR') {
      this.rays = new Sprite(kit.rays);
      this.rays.anchor.set(0.5);
      this.rays.width = this.rays.height = CARD_H * 1.9;
      this.rays.tint = this.color; this.rays.blendMode = 'add'; this.rays.alpha = 0.55;
    } else this.rays = null;

    // Mặt sau.
    const back = new Sprite(kit.back);
    back.position.set(-HX, -HY); back.width = CARD_W; back.height = CARD_H;
    this.rim = new Sprite(kit.rim);
    this.rim.anchor.set(0.5); this.rim.tint = this.color;
    this.rim.alpha = kit.art ? 0.85 : 1;
    this.back.addChild(back, this.rim);

    // Mặt trước.
    const win = kit.window[r];
    const wx = win.x - HX, wy = win.y - HY;
    const fc = FACTION_UI[def?.faction ?? ''] ?? 0x9a7ab0;
    const backdrop = new Sprite(kit.halo);
    backdrop.position.set(wx, wy); backdrop.width = win.w; backdrop.height = win.h;
    backdrop.tint = mix(fc, 0x2f221c, 0.45);
    const pic = new Sprite(portrait);
    pic.position.set(wx, wy); pic.width = win.w; pic.height = win.h;
    const frame = new Sprite(kit.frame[r]);
    frame.position.set(-HX, -HY); frame.width = CARD_W; frame.height = CARD_H;

    // Khung ảnh có tấm nhãn bậc và dải tên giấy (cards.json): chữ bậc ngà (SSR đỏ son) giữa tấm nhãn, tên nâu mực giữa dải
    // giấy, như HeroCard. Khung vẽ bằng code thì giữ cách cũ: bậc ở góc ô ảnh, tên giữa phần dưới ô ảnh.
    const tierBox = kit.tier[r], nameBox = kit.name[r];
    const rar = new BitmapText({ text: r, style: { fontFamily: FONT_CARD, fontSize: r === 'SSR' || r === 'UR' ? 64 : 56 } });
    if (tierBox) {
      rar.anchor.set(0.5);
      rar.tint = r === 'SSR' ? 0xc4452f : r === 'UR' ? 0xd8bb72 : 0xf3e8d0;
      rar.position.set(tierBox.x + tierBox.w / 2 - HX, tierBox.y + tierBox.h / 2 - HY);
      fitText(rar, tierBox.w * 0.86);
      if (rar.height > tierBox.h * 1.1) rar.scale.set(rar.scale.x * (tierBox.h * 1.1) / rar.height);
    } else {
      rar.tint = RARITY_TEXT[r];
      rar.position.set(wx + 12, wy + 2);
    }

    const name = new BitmapText({ text: def?.name ?? card.heroId, style: { fontFamily: FONT_CARD, fontSize: 52 } });
    name.anchor.set(0.5);
    if (nameBox) {
      name.tint = 0x3a2a1d;
      name.position.set(nameBox.x + nameBox.w / 2 - HX, nameBox.y + nameBox.h / 2 - HY);
      fitText(name, nameBox.w - 24);
      if (name.height > nameBox.h * 0.95) name.scale.set(name.scale.x * (nameBox.h * 0.95) / name.height);
    } else {
      const bandTop = win.y + win.h, bandMid = (bandTop + CARD_H - 16) / 2 - HY;
      name.position.set(0, bandMid - 2);
      fitText(name, CARD_W - 64);
    }

    this.front.addChild(backdrop, pic, frame, rar, name);
    if (card.featured) {
      const f = makePill('NỔI BẬT', 0xc4452f, 26);
      f.position.set(wx + win.w - f.width / 2 - 10, wy + win.h - 24);
      this.front.addChild(f);
    }
    this.badge = card.isNew || card.shards <= 0
      ? makePill('MỚI', 0xc4452f, 44)
      : makePill(`+${card.shards} mảnh`, 0x3f8a79, 44);
    this.badge.position.set(card.isNew || card.shards <= 0 ? wx + win.w - 56 : 0, card.isNew || card.shards <= 0 ? wy + 34 : wy + win.h - 14);
    this.badge.visible = false;
    this.front.addChild(this.badge);
    this.front.visible = false;

    this.body.addChild(this.back, this.front);
    if (this.rays) this.under.addChild(this.rays);
    this.under.addChild(this.glow);
    this.root.addChild(this.body);
  }

  showFront() {
    this.back.visible = false;
    this.front.visible = true;
  }

  /** Mỗi khung: tia SSR xoay, quầng thở theo bậc. */
  update(dt: number) {
    this.t += dt;
    const u = this.under, r = this.root;
    u.position.copyFrom(r.position); u.scale.copyFrom(r.scale); u.rotation = r.rotation; u.alpha = r.alpha;
    if (this.rays) this.rays.rotation += dt * (this.revealed ? 0.5 : 0.9);
    const base = this.card.rarity === 'SSR' || this.card.rarity === 'UR' ? 0.7 : this.card.rarity === 'SR' ? 0.45 : 0.2;
    const amp = this.card.rarity === 'R' ? 0.04 : 0.15;
    if (!this.busy) this.glow.alpha = base + Math.sin(this.t * (this.revealed ? 2 : 3.4)) * amp;
  }

  destroy() {
    this.under.destroy({ children: true });
    this.root.destroy({ children: true });
  }
}

/** Pha hai màu, k là phần của màu b. */
export function mix(a: number, b: number, k: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
