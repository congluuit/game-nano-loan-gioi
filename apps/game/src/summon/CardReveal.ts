// Hoạt cảnh lật thẻ chiêu mộ bằng Pixi: thẻ bay vào, viền màu theo bậc
// (R xám xanh, SR tím, SSR vàng có tia), lật từng thẻ khi chạm hoặc Lật Hết, SSR có cut-in phóng to và câu thoại gacha,
// 10 thẻ xếp lưới 2x5 trên màn dọc. Filter chỉ bật dưới 0,5 giây.
// Dùng chung Application của trận (battle/host.ts): gắn canvas vào host khi play, gỡ khi destroy. Mọi tween GSAP đi qua
// this.track để destroy giết hết trước khi hủy hình (Container đã hủy mà tween còn ghi vào sẽ ném lỗi). Texture chụp con
// rối và texture cắt tranh hủy sau mỗi lượt, tranh ngầu nạp bằng Assets gỡ khi destroy.
import gsap from 'gsap';
import { Assets, BitmapText, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Application, FederatedPointerEvent, Ticker } from 'pixi.js';
import { ZoomBlurFilter } from 'pixi-filters';
import { content } from '@nxt/data';
import type { Rarity } from '@nxt/sim';
import { getApp } from '../battle/host';
import { createPuppet, ensureRigs } from '../battle/puppet/rigs';
import type { Puppet } from '../battle/puppet/Puppet';
import { vfx } from '../battle/vfx/atlas';
import { gachaLine } from '../story/barks';
import { gachaSfx } from '../audio/gacha';
import { CARD_H, CARD_W, FONT_CARD, RARITY_TEXT, cropTop, installCardFont, loadKit, splashManifest, splashUrl } from './assets';
import type { SummonKit } from './assets';
import { CardView, fitText, mix, pill } from './CardView';
import './summon.css';

/** Một thẻ cần lật, lấy thẳng từ result.gacha của lệnh gacha_pull. */
export interface RevealCard {
  heroId: string;
  rarity: Rarity;
  isNew: boolean;
  /** Mảnh riêng nhận vì trùng (hiện "+N mảnh"); 0 khi tướng mới. */
  shards: number;
  featured: boolean;
}

export interface CardRevealOptions {
  /** Gọi khi người chơi bấm xong (đã lật hết và chạm đóng). */
  onDone: () => void;
  /** Vẽ nút Lật Hết trong canvas (mặc định có khi từ 2 thẻ). Màn có nút DOM riêng gọi revealAll thì tắt. */
  revealButton?: boolean;
}

type Phase = 'idle' | 'fly' | 'pick' | 'done' | 'closing';

const A = CARD_W / CARD_H;
/** Thời gian bật filter toàn màn khi SSR lộ ra (giây), luôn dưới 0,5. */
const FILTER_SEC = 0.4;
/** Cut-in tự tắt sau ngần này giây nếu người chơi không chạm. */
const CUT_AUTO = 4;

interface Slot { x: number; y: number; s: number }

/** Ô cho n thẻ trong vùng w x h (đơn vị màn hình). 1 thẻ to ở giữa; 10 thẻ lưới 2x5, chọn chiều xếp cho thẻ to nhất. */
export function gridSlots(n: number, w: number, h: number): Slot[] {
  const top = 54, bottom = n > 1 ? 92 : 70, pad = 12, gap = 12;
  const aw = w - pad * 2, ah = h - top - bottom;
  if (n <= 1) {
    const ch = Math.min(ah * 0.86, (aw * 0.8) / A, 640);
    return [{ x: w / 2, y: top + ah / 2, s: ch / CARD_H }];
  }
  const fit = (cols: number, rows: number) =>
    Math.min((ah - (rows - 1) * gap) / rows, (aw - (cols - 1) * gap) / cols / A);
  const shapes: Array<[number, number]> = [[5, 2], [2, 5]];
  let best = shapes[0]!, bh = 0;
  for (const [c, r] of shapes) if (c * r >= n) { const v = fit(c, r); if (v > bh) { bh = v; best = [c, r]; } }
  const [cols, rows] = best;
  bh = Math.min(bh, 360);
  const bw = bh * A;
  const gx = cols === 2 ? Math.min(gap * 2.5, aw - 2 * bw) : gap;
  const totalW = cols * bw + (cols - 1) * gx, totalH = rows * bh + (rows - 1) * gap;
  const x0 = (w - totalW) / 2 + bw / 2, y0 = top + (ah - totalH) / 2 + bh / 2;
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    out.push({ x: x0 + c * (bw + gx), y: y0 + r * (bh + gap), s: bh / CARD_H });
  }
  return out;
}

const hex = (c: string) => parseInt(c.replace('#', ''), 16);

/**
 * Gắn canvas vào host (phủ kín host), chạy hoạt cảnh cho một lần quay. Mỗi lần mở màn Chiêu Mộ tạo một CardReveal,
 * gọi play mỗi lần có kết quả, destroy khi rời màn.
 */
export class CardReveal {
  private app: Application | null = null;
  private kit: SummonKit | null = null;
  private dead = false;
  private phase: Phase = 'idle';
  private anims: gsap.core.Animation[] = [];
  private resolve: (() => void) | null = null;
  private playId = 0;

  // Hình (tạo khi play lần đầu).
  private root = new Container();
  private bg = new Sprite();
  private dim = new Sprite(Texture.WHITE);
  private glowLayer = new Container();
  private cardLayer = new Container();
  private fxLayer = new Container();
  private flash = new Sprite(Texture.WHITE);
  private hint: BitmapText | null = null;
  private button: Container | null = null;
  private zoom: ZoomBlurFilter | null = null;
  private filterUntil = 0;
  private hitRect = new Rectangle();
  private now = 0;

  // Cut-in SSR.
  private cut = new Container();
  private cutDim = new Sprite(Texture.WHITE);
  private cutRays = new Sprite();
  private cutBand = new Sprite(Texture.WHITE);
  private cutArt = new Sprite();
  private cutPuppet: Puppet | null = null;
  private cutName: BitmapText | null = null;
  private cutTitle: BitmapText | null = null;
  private cutRar: BitmapText | null = null;
  private cutQuote: BitmapText | null = null;
  private cutStrip = new Sprite(Texture.WHITE);
  private cutActive = false;
  private cutShownAt = 0;
  private cutQueue: CardView[] = [];
  private cutTimer: gsap.core.Tween | null = null;
  /** Đã bấm Lật Hết trong lượt này (giấu nút tới hết lượt). */
  private allRequested = false;

  private cards: CardView[] = [];
  /** Texture tạo riêng cho lượt hiện tại, hủy khi dọn. src: chụp con rối (hủy cả nguồn); cắt tranh thì giữ nguồn. */
  private owned: Array<{ t: Texture; src: boolean }> = [];
  /** Nhãn thẻ nướng thành texture cho lượt hiện tại (theo chữ, màu, cỡ), hủy khi dọn lượt. */
  private pills = new Map<string, { t: Texture; ax: number; ay: number }>();
  /** Resolution nướng nhãn của lượt: theo cỡ thẻ trên màn để nhãn hiện gần đúng 1:1 điểm ảnh như Graphics cũ. */
  private pillRes = 2;
  /** Tranh ngầu đầy đủ đã nạp (theo heroId), dùng lại giữa các lượt, gỡ khi destroy. */
  private splash = new Map<string, Texture>();
  private built = false;

  constructor(private host: HTMLElement, private opts: CardRevealOptions) {}

  /**
   * Nạp trước Application, ảnh thẻ, font chữ thẻ và manifest tranh (lần đầu mất 1 đến 3 giây). Màn Chiêu Mộ gọi khi mở
   * để bấm quay là thẻ bay ra ngay. Gọi nhiều lần không sao.
   */
  static async preload(): Promise<void> {
    await getApp();
    await Promise.all([loadKit(), installCardFont(), splashManifest()]);
  }

  /** Chạy hoạt cảnh cho danh sách thẻ (1 hoặc 10). Resolve khi người chơi đóng. */
  async play(cards: RevealCard[]): Promise<void> {
    if (this.dead) return;
    // Đang có lượt cũ thì bỏ lượt cũ (không gọi onDone cho nó).
    this.finishPrevious();
    const id = ++this.playId;
    const app = await getApp();
    if (this.dead || id !== this.playId) return;
    this.app = app;
    const [kit] = await Promise.all([loadKit(), installCardFont()]);
    if (this.dead || id !== this.playId) return;
    this.kit = kit;
    const portraits = await this.preparePortraits(cards);
    if (this.dead || id !== this.playId) return;
    this.attach();
    this.build(cards, portraits);
    return new Promise<void>(res => { this.resolve = res; });
  }

  /** Lật hết các thẻ còn úp. */
  revealAll() {
    if (this.dead || this.phase === 'idle' || this.phase === 'closing') return;
    let k = 0;
    for (const c of this.cards) {
      if (c.revealed || c.busy) continue;
      if (!c.landed) { c.pendingFlip = true; continue; }
      const card = c;
      this.track(gsap.delayedCall(k++ * 0.09, () => this.flip(card)));
    }
    this.allRequested = true;
    this.syncButton();
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.killAll();
    const app = this.app;
    if (app) {
      app.ticker.remove(this.tick);
      app.renderer.off('resize', this.layout);
      this.root.filters = null;
      this.clearRound();
      app.stage.removeChild(this.root);
      if (app.canvas.parentElement === this.host) app.canvas.remove();
      app.canvas.style.display = '';
      // Không giữ tham chiếu tới host đã rời màn (màn trận đặt lại resizeTo khi mở).
      if (app.resizeTo === this.host) app.resizeTo = window;
    }
    this.root.destroy({ children: true });
    this.zoom?.destroy();
    this.zoom = null;
    for (const id of this.splash.keys()) void Assets.unload(splashUrl(id)).catch(() => undefined);
    this.splash.clear();
    this.host.classList.remove('card-reveal-host');
    const r = this.resolve;
    this.resolve = null;
    r?.();
  }

  // Dựng

  private attach() {
    const app = this.app!;
    this.host.classList.add('card-reveal-host');
    if (app.canvas.parentElement !== this.host) this.host.appendChild(app.canvas);
    app.canvas.style.display = '';
    app.resizeTo = this.host;
    app.resize();
    if (!this.built) {
      this.built = true;
      this.buildStatic();
      app.ticker.add(this.tick);
      app.renderer.on('resize', this.layout);
    }
    if (!this.root.parent) app.stage.addChild(this.root);
    this.root.alpha = 1;
    this.root.visible = true;
  }

  /** Phần dùng lại mọi lượt: nền, lớp, chữ nhắc, nút, khung cut-in. */
  private buildStatic() {
    const kit = this.kit!;
    this.bg.texture = kit.bg;
    this.bg.anchor.set(0.5);
    this.dim.tint = 0x0b1110; this.dim.alpha = 0.3;
    this.flash.blendMode = 'add'; this.flash.alpha = 0; this.flash.visible = false;

    this.hint = new BitmapText({ text: ' ', style: { fontFamily: FONT_CARD, fontSize: 22 } });
    this.hint.anchor.set(0.5); this.hint.tint = 0xeef3ec;

    if (this.opts.revealButton !== false) {
      const b = new Container();
      const w = 176, h = 52;
      const g = new Graphics()
        .roundRect(-w / 2, -h / 2 + 4, w, h, 14).fill(0x0b1110)
        .roundRect(-w / 2, -h / 2, w, h, 14).fill(0xd8bb72).stroke({ color: 0x0b1110, width: 3 })
        .roundRect(-w / 2 + 8, -h / 2 + 4, w - 16, 3, 2).fill({ color: 0xffffff, alpha: 0.6 });
      const t = new BitmapText({ text: 'Lật Hết', style: { fontFamily: FONT_CARD, fontSize: 26 } });
      t.anchor.set(0.5); t.y = -1;
      b.addChild(g, t);
      b.eventMode = 'static'; b.cursor = 'pointer';
      b.on('pointerdown', () => { b.y += 3; });
      b.on('pointerupoutside', () => this.layout());
      b.on('pointertap', (e: FederatedPointerEvent) => { e.stopPropagation(); this.layout(); this.revealAll(); });
      b.visible = false;
      this.button = b;
    }

    // Cut-in.
    this.cutDim.tint = 0x0b1110;
    this.cutRays.texture = kit.rays; this.cutRays.anchor.set(0.5); this.cutRays.blendMode = 'add'; this.cutRays.tint = 0xd8bb72;
    this.cutBand.anchor.set(0.5); this.cutBand.tint = 0xd8bb72; this.cutBand.rotation = -0.12;
    this.cutArt.anchor.set(0.5, 0.5);
    this.cutStrip.tint = 0x0b1110; this.cutStrip.alpha = 0.72; this.cutStrip.anchor.set(0.5);
    this.cutRar = new BitmapText({ text: 'SSR', style: { fontFamily: FONT_CARD, fontSize: 64 } });
    this.cutRar.anchor.set(0.5); this.cutRar.tint = RARITY_TEXT.SSR;
    this.cutName = new BitmapText({ text: ' ', style: { fontFamily: FONT_CARD, fontSize: 56 } });
    this.cutName.anchor.set(0.5);
    this.cutTitle = new BitmapText({ text: ' ', style: { fontFamily: FONT_CARD, fontSize: 26 } });
    this.cutTitle.anchor.set(0.5);
    this.cutQuote = new BitmapText({ text: ' ', style: { fontFamily: FONT_CARD, fontSize: 24, wordWrap: true, wordWrapWidth: 340, align: 'center' } });
    this.cutQuote.anchor.set(0.5); this.cutQuote.tint = 0xeef3ec;
    this.cut.addChild(this.cutDim, this.cutRays, this.cutArt, this.cutBand, this.cutRar, this.cutName, this.cutTitle, this.cutStrip, this.cutQuote);
    this.cut.visible = false;

    this.root.addChild(this.bg, this.dim, this.glowLayer, this.cardLayer, this.fxLayer, this.hint);
    if (this.button) this.root.addChild(this.button);
    this.root.addChild(this.cut, this.flash);
    this.root.eventMode = 'static';
    this.root.hitArea = this.hitRect;
    this.root.on('pointertap', this.onBackgroundTap);
  }

  /** Chân dung cho từng thẻ: tranh ngầu cắt phần trên nếu có, không thì chụp con rối (hoặc hình nộm) thành texture. */
  private async preparePortraits(cards: RevealCard[]): Promise<Texture[]> {
    const ids = await splashManifest();
    const need = [...new Set(cards.map(c => c.heroId).filter(id => ids.has(id) && !this.splash.has(id)))];
    // Thẻ không có tranh thì chụp con rối: nạp rig các tướng đó cùng lúc với tranh (rig nạp lười).
    await Promise.all([ensureRigs(cards.map(c => c.heroId).filter(id => !ids.has(id))), ...need.map(async id => {
      try {
        const t = await Assets.load<Texture>(splashUrl(id));
        if (t && !this.dead) this.splash.set(id, t); else if (t) void Assets.unload(splashUrl(id));
      } catch { /* thiếu ảnh thì dùng con rối */ }
    })]);
    if (this.dead) return [];
    const kit = this.kit!;
    const byHero = new Map<string, Texture>();
    return cards.map(c => {
      const win = kit.window[c.rarity];
      const key = `${c.heroId}:${c.rarity}`;
      let t = byHero.get(key);
      if (!t) {
        const full = this.splash.get(c.heroId);
        t = full ? cropTop(full, win.w / win.h) : this.puppetShot(c.heroId, win.w / win.h, win.h * 1.6);
        this.owned.push({ t, src: !full });
        byHero.set(key, t);
      }
      return t;
    });
  }

  /** Chụp nửa trên con rối (đầu và thân) thành texture theo tỷ lệ ô chân dung. */
  private puppetShot(heroId: string, aspect: number, outH: number): Texture {
    const app = this.app!;
    const { puppet, hasArt } = createPuppet(heroId);
    const def = content.heroes[heroId];
    if (!hasArt && def) puppet.tint = mix(hex(def.tint), 0xffffff, 0.2);
    const H = puppet.rigHeight;
    const head = puppet.boneMatrix('head');
    const cx = head ? head.tx : 0;
    const fh = H * 0.66, fw = fh * aspect;
    const frame = new Rectangle(cx - fw / 2 + H * 0.03, -H * 1.04, fw, fh);
    const tex = app.renderer.generateTexture({ target: puppet, frame, resolution: outH / fh, antialias: true });
    puppet.destroy({ children: true });
    return tex;
  }

  private build(cards: RevealCard[], portraits: Texture[]) {
    const kit = this.kit!;
    this.phase = 'fly';
    this.cutQueue = [];
    this.allRequested = false;
    const app = this.app!;
    // Thẻ phóng tới 1,12 lần lúc lật: nướng dư chừng đó để không nhòe.
    const s0 = gridSlots(cards.length, app.screen.width, app.screen.height)[0]?.s ?? 1;
    this.pillRes = Math.min(4, Math.max(1, app.renderer.resolution * s0 * 1.15));
    this.cards = cards.map((c, i) => {
      const v = new CardView(c, kit, portraits[i]!, this.bakedPill);
      v.root.eventMode = 'static';
      v.root.cursor = 'pointer';
      v.root.on('pointertap', (e: FederatedPointerEvent) => { e.stopPropagation(); this.onCardTap(v); });
      this.glowLayer.addChild(v.under);
      this.cardLayer.addChild(v.root);
      return v;
    });
    this.hint!.text = cards.length > 1 ? 'Chạm thẻ để lật' : 'Chạm để lật';
    this.hint!.alpha = 0;
    this.layout();
    this.flyIn();
  }

  /**
   * Nhãn thẻ dạng Sprite: vẽ pill (Graphics và chữ) một lần vào texture rồi dùng chung cho mọi thẻ cùng nhãn. Sprite gộp chung
   * batch với khung, tranh, chữ của cả lớp thẻ; Graphics bo tròn có viền thì không (mỗi nhãn một draw call).
   */
  private bakedPill = (text: string, fill: number, size: number): Container => {
    const key = `${text}|${fill}|${size}`;
    let p = this.pills.get(key);
    if (!p) {
      const g = pill(text, fill, size);
      const b = g.getLocalBounds();
      const frame = new Rectangle(Math.floor(b.x) - 2, Math.floor(b.y) - 2, Math.ceil(b.width) + 4, Math.ceil(b.height) + 4);
      const t = this.app!.renderer.generateTexture({ target: g, frame, resolution: this.pillRes, antialias: true });
      g.destroy({ children: true });
      p = { t, ax: -frame.x / frame.width, ay: -frame.y / frame.height };
      this.pills.set(key, p);
    }
    const sp = new Sprite(p.t);
    sp.anchor.set(p.ax, p.ay);
    return sp;
  };

  // Bố cục

  private layout = () => {
    const app = this.app;
    if (!app || this.dead) return;
    const w = app.screen.width, h = app.screen.height;
    this.hitRect.width = w; this.hitRect.height = h;
    const kit = this.kit!;
    const bs = Math.max(w / kit.bg.width, h / kit.bg.height);
    this.bg.scale.set(bs); this.bg.position.set(w / 2, h / 2);
    this.dim.width = w; this.dim.height = h;
    this.flash.width = w; this.flash.height = h;
    this.hint?.position.set(w / 2, 28);
    this.button?.position.set(w / 2, h - 50);
    const slots = gridSlots(this.cards.length, w, h);
    this.cards.forEach((c, i) => {
      const s = slots[i]!;
      if (c.landed) { c.root.position.set(s.x, s.y); c.root.scale.set(s.s); }
    });
    this.layoutCut();
  };

  private slotOf(i: number): Slot {
    const app = this.app!;
    return gridSlots(this.cards.length, app.screen.width, app.screen.height)[i]!;
  }

  // Hoạt cảnh

  private flyIn() {
    const app = this.app!;
    const w = app.screen.width, h = app.screen.height;
    const n = this.cards.length;
    const slots = gridSlots(n, w, h);
    const id = this.playId;
    let left = n;
    this.cards.forEach((c, i) => {
      const s = slots[i]!;
      c.root.position.set(w / 2, h + CARD_H * s.s * 0.6);
      c.root.scale.set(s.s * 0.45);
      c.root.rotation = (i % 2 ? 1 : -1) * (0.5 + Math.random() * 0.4);
      c.root.alpha = 0;
      c.update(0);   // quầng nằm lớp riêng: đặt theo thẻ ngay, không đợi khung đầu
      const delay = 0.12 + i * 0.07;
      const tl = gsap.timeline({ delay });
      tl.call(() => gachaSfx.fly(i))
        .to(c.root, { alpha: 1, duration: 0.1 }, 0)
        .to(c.root, { x: s.x, y: s.y, rotation: 0, duration: 0.46, ease: 'power3.out' }, 0)
        .to(c.root.scale, { x: s.s * 1.06, y: s.s * 1.06, duration: 0.34, ease: 'power2.out' }, 0)
        .to(c.root.scale, { x: s.s, y: s.s, duration: 0.18, ease: 'back.out(3)' }, 0.34)
        .call(() => {
          if (id !== this.playId) return;
          c.landed = true;
          if (--left === 0) this.onAllLanded();
          if (c.pendingFlip) { c.pendingFlip = false; this.flip(c); }
        });
      this.track(tl);
    });
  }

  private onAllLanded() {
    if (this.phase !== 'fly') return;
    this.phase = 'pick';
    this.layout();
    this.track(gsap.to(this.hint!, { alpha: 1, duration: 0.25 }));
    this.syncButton(true);
    this.checkDone();
  }

  private flip(c: CardView) {
    if (this.dead || c.revealed || c.busy) return;
    if (!c.landed) { c.pendingFlip = true; return; }
    c.busy = true;
    this.syncButton();
    const r = c.card.rarity;
    const ssr = r === 'SSR' || r === 'UR';
    const s = this.slotOf(this.cards.indexOf(c)).s;
    const tl = gsap.timeline();
    c.root.parent?.addChild(c.root);   // lên trên các thẻ khác khi phóng
    if (ssr) {
      // Lấy đà: thẻ rung, quầng và tia bùng lên.
      gachaSfx.charge();
      tl.to(c.glow, { alpha: 1, duration: 0.3 }, 0)
        .to(c.root.scale, { x: s * 1.12, y: s * 1.12, duration: 0.3, ease: 'power2.out' }, 0)
        .fromTo(c.body, { rotation: -0.035 }, { rotation: 0.035, duration: 0.05, repeat: 5, yoyo: true, ease: 'none' }, 0)
        .set(c.body, { rotation: 0 });
      if (c.rays) tl.to(c.rays, { alpha: 1, duration: 0.3 }, 0);
    } else if (r === 'SR') {
      tl.to(c.root.scale, { x: s * 1.08, y: s * 1.08, duration: 0.1, ease: 'power2.out' });
    }
    tl.to(c.body.scale, { x: 0, y: 1.06, duration: 0.11, ease: 'power2.in' })
      .call(() => {
        c.showFront();
        c.revealed = true;
        gachaSfx.flip(r);
        if (ssr) { gachaSfx.ssr(); this.ssrBurst(c); }
      })
      .to(c.body.scale, { x: 1, y: 1, duration: 0.22, ease: 'back.out(2.2)' })
      .to(c.root.scale, { x: s, y: s, duration: 0.2, ease: 'power2.out' }, '<')
      .call(() => this.burst(c), undefined, '<')
      .call(() => {
        c.badge.visible = true;
        c.badge.scale.set(0.2);
        this.track(gsap.to(c.badge.scale, { x: 1, y: 1, duration: 0.28, ease: 'back.out(3)' }));
      }, undefined, '-=0.05')
      .call(() => {
        c.busy = false;
        if (ssr) { this.cutQueue.push(c); this.nextCut(); }
        this.checkDone();
      });
    this.track(tl);
  }

  /** Nổ nhỏ khi lật: vòng sáng màu bậc, sao bắn ra (SR, SSR). Sprite dùng atlas VFX, hủy khi xong. */
  private burst(c: CardView) {
    const r = c.card.rarity;
    const s = c.root.scale.x;
    const ring = new Sprite(vfx('ring'));
    ring.anchor.set(0.5); ring.tint = c.color; ring.blendMode = 'add';
    ring.position.copyFrom(c.root.position);
    const r0 = CARD_W * s * 0.5 / (ring.texture.width / 2);
    ring.scale.set(r0 * 0.6);
    this.fxLayer.addChild(ring);
    const grow = r === 'R' ? 1.5 : r === 'SR' ? 2.2 : 3;
    this.track(gsap.to(ring.scale, { x: r0 * grow, y: r0 * grow, duration: 0.45, ease: 'power2.out' }));
    this.track(gsap.to(ring, { alpha: 0, duration: 0.45, ease: 'power1.in', onComplete: () => ring.destroy() }));
    const n = r === 'R' ? 0 : r === 'SR' ? 7 : 14;
    for (let i = 0; i < n; i++) {
      const st = new Sprite(vfx(i % 2 ? 'star' : 'spark'));
      st.anchor.set(0.5); st.tint = i % 3 ? c.color : 0xffffff; st.blendMode = 'add';
      st.position.copyFrom(c.root.position);
      const k = (0.25 + Math.random() * 0.3) * (r === 'SSR' || r === 'UR' ? 1.4 : 1);
      st.scale.set(k);
      this.fxLayer.addChild(st);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const d = CARD_H * s * (0.55 + Math.random() * 0.45);
      this.track(gsap.to(st, { x: st.x + Math.cos(a) * d, y: st.y + Math.sin(a) * d, rotation: 2, alpha: 0, duration: 0.55 + Math.random() * 0.2, ease: 'power2.out', onComplete: () => st.destroy() }));
    }
  }

  /** SSR lộ ra: chớp trắng, rung màn, filter zoom blur toàn màn dưới 0,5 giây. */
  private ssrBurst(c: CardView) {
    this.flash.visible = true;
    this.flash.tint = 0xeef3ec;
    this.track(gsap.fromTo(this.flash, { alpha: 0.85 }, { alpha: 0, duration: 0.35, ease: 'power2.out', onComplete: () => { this.flash.visible = false; } }));
    const z = (this.zoom ??= new ZoomBlurFilter({ strength: 0, innerRadius: 60, radius: -1, center: { x: 0, y: 0 } }));
    z.center = { x: c.root.x, y: c.root.y };
    z.strength = 0.22;
    this.root.filterArea = this.app!.screen;
    this.root.filters = [z];
    this.filterUntil = this.now + FILTER_SEC;
    this.track(gsap.to(z, { strength: 0, duration: FILTER_SEC, ease: 'power2.out' }));
    const ox = this.root.x;
    this.track(gsap.fromTo(this.root, { x: ox + 6 }, { x: ox, duration: 0.3, ease: 'elastic.out(1.2, 0.3)' }));
  }

  // Cut-in SSR

  private nextCut() {
    if (this.cutActive || this.dead) return;
    const c = this.cutQueue.shift();
    if (!c) return;
    this.showCut(c);
  }

  private layoutCut() {
    const app = this.app;
    if (!app) return;
    const w = app.screen.width, h = app.screen.height;
    this.cutDim.width = w; this.cutDim.height = h;
    this.cutRays.position.set(w / 2, h * 0.4);
    this.cutRays.width = this.cutRays.height = Math.max(w, h) * 1.3;
    this.cutBand.width = w * 1.6; this.cutBand.height = Math.min(150, h * 0.18);
    this.cutBand.position.set(w / 2, h * 0.73);
    this.cutRar?.position.set(w / 2 - Math.min(w * 0.3, 140), h * 0.73 - this.cutBand.height * 0.62);
    this.cutName?.position.set(w / 2, h * 0.73 - 10);
    this.cutTitle?.position.set(w / 2, h * 0.73 + 34);
    this.cutStrip.width = w; this.cutStrip.height = Math.min(110, h * 0.13);
    this.cutStrip.position.set(w / 2, h - this.cutStrip.height / 2 - 6);
    if (this.cutQuote) {
      this.cutQuote.style.wordWrapWidth = Math.max(200, w - 48);
      this.cutQuote.position.set(w / 2, this.cutStrip.y);
    }
    if (this.cutName) fitText(this.cutName, w - 40);
    if (this.cutArt.texture !== Texture.EMPTY && this.cutArt.visible) {
      const t = this.cutArt.texture;
      const sc = Math.min((h * 0.7) / t.height, (w * 1.05) / t.width);
      this.cutArt.scale.set(sc);
    }
  }

  private showCut(c: CardView) {
    const app = this.app!;
    const w = app.screen.width, h = app.screen.height;
    const def = content.heroes[c.card.heroId];
    this.cutActive = true;
    this.cutShownAt = this.now;
    this.syncButton();
    this.cut.visible = true;
    this.cut.alpha = 1;

    const full = this.splash.get(c.card.heroId);
    this.cutPuppet?.destroy({ children: true });
    this.cutPuppet = null;
    if (full) {
      this.cutArt.texture = full;
      this.cutArt.visible = true;
    } else {
      this.cutArt.visible = false;
      const { puppet, hasArt } = createPuppet(c.card.heroId);
      if (!hasArt && def) puppet.tint = mix(hex(def.tint), 0xffffff, 0.2);
      puppet.play('victory');
      this.cut.addChildAt(puppet, this.cut.getChildIndex(this.cutArt) + 1);
      this.cutPuppet = puppet;
    }
    this.cutName!.text = def?.name ?? c.card.heroId;
    // Cut-in có cả UR thật (chữ bậc theo thẻ, màu chữ bậc riêng).
    this.cutRar!.text = c.card.rarity;
    this.cutRar!.tint = RARITY_TEXT[c.card.rarity];
    this.cutRays.tint = c.card.rarity === 'UR' ? 0xc8402c : 0xd8bb72;
    this.cutTitle!.text = def?.title ?? '';
    this.cutQuote!.text = gachaLine(c.card.heroId) ?? def?.quote ?? ' ';
    this.layoutCut();

    const tl = gsap.timeline();
    const artY = h * 0.4;
    if (full) {
      const sc = this.cutArt.scale.x;
      this.cutArt.position.set(w * 1.4, artY);
      tl.fromTo(this.cutArt, { x: w * 1.4 }, { x: w / 2, duration: 0.38, ease: 'power3.out' }, 0.05)
        .fromTo(this.cutArt.scale, { x: sc * 1.15, y: sc * 1.15 }, { x: sc, y: sc, duration: 0.9, ease: 'power2.out' }, 0.05);
    } else {
      const p = this.cutPuppet!;
      const ps = (h * 0.5) / p.rigHeight;
      p.scale.set(ps);
      p.position.set(w * 1.4, h * 0.66);
      tl.to(p, { x: w / 2, duration: 0.38, ease: 'power3.out' }, 0.05);
    }
    this.cutDim.alpha = 0; this.cutRays.alpha = 0; this.cutRays.scale.set(this.cutRays.scale.x * 0.4);
    const rs = Math.max(w, h) * 1.3 / this.cutRays.texture.width;
    this.cutBand.x = -w; this.cutBand.alpha = 0.95;
    for (const t of [this.cutName!, this.cutTitle!, this.cutRar!, this.cutQuote!]) t.alpha = 0;
    this.cutStrip.alpha = 0;
    const nameScale = this.cutName!.scale.x;
    tl.to(this.cutDim, { alpha: 0.86, duration: 0.15 }, 0)
      .to(this.cutRays, { alpha: 0.85, duration: 0.3 }, 0)
      .to(this.cutRays.scale, { x: rs, y: rs, duration: 0.5, ease: 'power3.out' }, 0)
      .to(this.cutBand, { x: w / 2, duration: 0.24, ease: 'power3.out' }, 0.18)
      .to(this.cutRar!, { alpha: 1, duration: 0.12 }, 0.3)
      .fromTo(this.cutRar!.scale, { x: 2, y: 2 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' }, 0.3)
      .to(this.cutName!, { alpha: 1, duration: 0.1 }, 0.34)
      .fromTo(this.cutName!.scale, { x: nameScale * 1.7, y: nameScale * 1.7 }, { x: nameScale, y: nameScale, duration: 0.28, ease: 'back.out(2.5)' }, 0.34)
      .to(this.cutTitle!, { alpha: 1, duration: 0.2 }, 0.5)
      .to(this.cutStrip, { alpha: 0.72, duration: 0.2 }, 0.55)
      .to(this.cutQuote!, { alpha: 1, duration: 0.25 }, 0.62);
    this.track(tl);
    this.cutTimer = this.track(gsap.delayedCall(CUT_AUTO, () => this.hideCut()));
  }

  private hideCut() {
    if (!this.cutActive) return;
    this.cutTimer?.kill();
    this.cutTimer = null;
    this.cutActive = false;
    const p = this.cutPuppet;
    this.track(gsap.to(this.cut, {
      alpha: 0, duration: 0.2, onComplete: () => {
        if (this.cutActive) return;   // cut-in kế tiếp đã mở lại khung
        this.cut.visible = false;
        if (p && p === this.cutPuppet) { p.destroy({ children: true }); this.cutPuppet = null; }
      }
    }));
    if (this.cutQueue.length) this.track(gsap.delayedCall(0.22, () => this.nextCut()));
    else this.checkDone();
    this.syncButton(true);
  }

  /** Nút Lật Hết chỉ hiện khi đang chọn thẻ, không có cut-in, chưa bấm Lật Hết và còn thẻ úp. */
  private syncButton(fade = false) {
    const b = this.button;
    if (!b) return;
    const show = this.phase === 'pick' && !this.cutActive && !this.allRequested && this.cards.length > 1 &&
      this.cards.some(c => !c.revealed && !c.busy && !c.pendingFlip);
    if (show && !b.visible && fade) {
      b.alpha = 0;
      this.track(gsap.to(b, { alpha: 1, duration: 0.2 }));
    }
    b.visible = show;
  }

  // Chạm

  private onCardTap(c: CardView) {
    if (this.cutActive) { this.tapCut(); return; }
    if (this.phase === 'done') { this.close(); return; }
    if (this.phase === 'fly' && !c.landed) { c.pendingFlip = true; return; }
    if (!c.revealed) this.flip(c);
  }

  private onBackgroundTap = () => {
    if (this.cutActive) { this.tapCut(); return; }
    if (this.phase === 'done') this.close();
  };

  /** Chạm khi cut-in đang hiện: đợi chữ hiện đủ (0,7 giây) rồi mới cho tắt, tránh chạm nhầm bỏ qua. */
  private tapCut() {
    if (this.now - this.cutShownAt >= 0.7) this.hideCut();
  }

  private checkDone() {
    if (this.phase !== 'pick') return;
    if (this.cutActive || this.cutQueue.length) return;
    if (!this.cards.every(c => c.revealed && !c.busy)) return;
    this.phase = 'done';
    this.syncButton();
    this.hint!.text = 'Chạm để đóng';
    this.hint!.alpha = 1;
  }

  private close() {
    if (this.phase !== 'done') return;
    this.phase = 'closing';
    gachaSfx.done();
    const id = this.playId;
    this.track(gsap.to(this.root, {
      alpha: 0, duration: 0.25, onComplete: () => {
        if (id !== this.playId || this.dead) return;
        this.endRound();
        this.opts.onDone();
      }
    }));
  }

  /** Kết thúc lượt: dọn thẻ, ẩn canvas (vẫn gắn trong host cho lượt sau), resolve play. */
  private endRound() {
    this.killAll();
    this.clearRound();
    this.phase = 'idle';
    this.root.visible = false;
    if (this.app && this.app.canvas.parentElement === this.host) this.app.canvas.style.display = 'none';
    const r = this.resolve;
    this.resolve = null;
    r?.();
  }

  private finishPrevious() {
    if (this.phase === 'idle' && !this.resolve) return;
    this.killAll();
    this.clearRound();
    this.phase = 'idle';
    const r = this.resolve;
    this.resolve = null;
    r?.();
  }

  // Khung hình, dọn

  private tick = (t: Ticker) => {
    const dt = Math.min(0.1, t.deltaMS / 1000);
    this.now += dt;
    for (const c of this.cards) c.update(dt);
    if (this.cut.visible) {
      this.cutRays.rotation += dt * 0.35;
      this.cutPuppet?.update(dt);
    }
    if (this.phase === 'done' && this.hint) this.hint.alpha = 0.55 + Math.sin(this.now * 4) * 0.45;
    if (this.root.filters && this.now >= this.filterUntil) this.root.filters = null;
  };

  private track<T extends gsap.core.Animation>(a: T): T {
    if (this.anims.length > 300) this.anims = this.anims.filter(x => x.progress() < 1);
    this.anims.push(a);
    return a;
  }

  private killAll() {
    for (const a of this.anims) a.kill();
    this.anims = [];
    this.cutTimer = null;
  }

  private clearRound() {
    for (const c of this.cards) c.destroy();
    this.cards = [];
    for (const ch of this.fxLayer.removeChildren()) ch.destroy();
    this.cutPuppet?.destroy({ children: true });
    this.cutPuppet = null;
    this.cutActive = false;
    this.cutQueue = [];
    this.cut.visible = false;
    this.cutArt.texture = Texture.EMPTY;
    this.flash.visible = false;
    this.root.filters = null;
    this.root.x = 0;
    for (const o of this.owned) o.t.destroy(o.src);
    this.owned = [];
    for (const p of this.pills.values()) p.t.destroy(true);
    this.pills.clear();
  }
}
