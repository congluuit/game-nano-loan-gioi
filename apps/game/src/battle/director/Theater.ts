// Chế độ Rạp: viền phim quanh khung 9:16, phụ đề câu thoại tướng kiểu phim, banner tên
// chiêu to, caption cuối trận chọn từ captions.json (Caption.ts). Vẽ bằng Pixi vào lớp DirectorHost.layer để clip quay
// được y như trên màn (Recorder cắt khung 9:16 của canvas). HUD là DOM nên BattleScreen tự ẩn.
// Thứ tự lớp trong root: hạt phim (trong khung), hiệu ứng "Tuyệt đối điện ảnh" (battle/vfx/cinema.ts), chữ (phụ đề, banner,
// caption), viền mực ngoài khung, dải phim art ở mép khung. Viền nằm trên cùng nên cut-in rộng của BattleView bị cắt gọn
// theo khung. Mọi chuyển động chạy theo realDt của frame (không GSAP: Bỏ qua giết mọi tween, slow-mo không chạm Rạp).
// Banner tên chiêu nối tiếp chữ của BattleView chứ không chồng lên: cut-in lớn rút đi sau chừng 0,85 giây thì banner hai dòng
// hiện ở phần trên khung (tên thư pháp, dòng nhại); dải mực chiêu Siêu Việt mờ sau 1,25 giây thì banner nhỏ thay chỗ. Câu
// thoại tuyệt kỹ cũng đợi cut-in rút rồi mới thành phụ đề.
import { Container, Graphics, Sprite, Text, TilingSprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { CaptionContext } from '@nxt/data';
import { cinemaSfx } from '../../audio/cinema';
import { cinemaArt, clearCinemaFx, loadCinemaArt, playFlawless } from '../vfx/cinema';
import { tcArt } from '../UnitView';
import {
  CaptionCard, clamp, clamp01, closeWin, CREAM, easeBack, easeInOut, easeOut, endCaption, FONT_BODY, FONT_BRUSH, FONT_BRUSH_XL,
  GOLD_DEEP, heroName, INK, loadTheaterFonts, OUTLINE, PAPER2, SON, SON_DEEP, PAPER, Subtitles
} from './Caption';
import type { DirectorCue, DirectorFrame, DirectorHost, DirectorUnit, Rect } from './types';
import { clipFrame } from './types';
import { viewerOutcome } from '../viewer';
import type { ViewerSide } from '../viewer';

export interface TheaterOptions {
  /** Ngữ cảnh chọn caption cuối trận (chế độ, tên ải); win, flawless, close điền lúc cue end. */
  caption: Omit<CaptionContext, 'win' | 'flawless' | 'close'>;
  /** Hạt giống chọn caption (seed trận), để cùng trận cùng caption. */
  seed: number;
  /**
   * Người xem (viewer.ts): bên chấm thắng thua cho caption và "Tuyệt đối điện ảnh" (0 trái, 1 phải), null trung lập (chỉ câu any,
   * không chiếu). Mặc định 0.
   */
  viewer?: ViewerSide;
  /**
   * Tấm tiêu đề đầu trận vẽ bằng Pixi để clip quay được (xem lại Giải Đỉnh Cao: head "Chung kết", sub tên hai bên và số trận,
   * note câu chú thích). Hiện khi Rạp đang bật lúc dựng hay lúc bật lần đầu trước khi trận chạy được TITLE_LATE giây.
   */
  title?: TheaterTitle;
}

/** Chữ của tấm tiêu đề đầu trận. */
export interface TheaterTitle {
  head: string;
  sub?: string;
  note?: string;
}

/** Giây viền phim kéo vào hoặc rút ra. */
const REVEAL_SEC = 0.45;
/** Cut-in lớn của BattleView rút đi sau chừng này giây (timeline 0,85): banner và câu thoại tuyệt kỹ hiện lúc đó. */
const ULT_HANDOFF = 0.8;
/** Dải mực chiêu Siêu Việt của BattleView bắt đầu mờ ở TC_HOLD 1,25 giây. */
const TC_HANDOFF = 1.2;
/** Đá mực của dải banner (cùng màu dải chiêu Siêu Việt). */
const BAND_INK = 0x1b2625;
/** Dải phim art cuộn ngang chậm (px màn hình mỗi giây) khi trận đang chạy. */
const FILM_SPEED = 26;

/** Banner tên chiêu: dải mực quệt ngang, tên chiêu thư pháp, dòng nhại nhỏ, dấu son đóng ở đầu dải. */
class TitleBanner {
  readonly view = new Container();
  private band: Sprite;
  private seal = new Graphics();
  private name: Text;
  private sub: Text;
  private t = 0;
  private delay = 0;
  private life = 0;
  private on = false;
  private compact = false;
  private f: Rect = { x: 0, y: 0, w: 390, h: 693 };
  private bandK = 1;
  private nameK = 1;

  constructor() {
    this.band = new Sprite(tcArt().band);
    this.band.anchor.set(0, 0.5); this.band.tint = BAND_INK; this.band.alpha = 0.9;
    this.name = new Text({ text: ' ', style: { fontFamily: FONT_BRUSH_XL, fontSize: 40, fill: CREAM, letterSpacing: 1,
      stroke: { color: OUTLINE, width: 5, join: 'round' }, dropShadow: { color: 0x000000, alpha: 0.4, blur: 0, distance: 3, angle: Math.PI / 2 } } });
    this.name.anchor.set(0.5);
    this.sub = new Text({ text: ' ', style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 15, fill: PAPER2,
      stroke: { color: OUTLINE, width: 3.5, join: 'round' } } });
    this.sub.anchor.set(0.5);
    this.view.addChild(this.band, this.seal, this.name, this.sub);
    this.view.visible = false;
  }

  /** Cut-in lớn đang đứng (banner nhỏ của chiêu Siêu Việt không đè lên). */
  get bigShowing() { return this.on && !this.compact && this.t < this.life - 0.6; }

  show(name: string, sub: string, compact: boolean, delay: number) {
    if (compact && this.bigShowing) return;
    this.name.text = name || ' ';
    this.sub.text = sub || ' ';
    this.sub.visible = !!sub;
    this.compact = compact;
    this.delay = delay;
    this.t = 0;
    this.life = compact ? 1.6 : 2.2;
    this.on = true;
    this.view.visible = false;
    this.layout(this.f);
  }

  clear() { this.on = false; this.view.visible = false; }

  layout(f: Rect) {
    this.f = f;
    const full = !this.compact;
    const fs = full ? clamp(f.w * 0.1, 26, 64) : clamp(f.w * 0.064, 18, 40);
    const ss = full ? clamp(f.w * 0.04, 12, 24) : clamp(f.w * 0.033, 11, 20);
    const n = this.name.style, s = this.sub.style;
    n.fontFamily = full ? FONT_BRUSH_XL : FONT_BRUSH;
    n.fontSize = Math.round(fs); n.stroke = { color: OUTLINE, width: Math.max(3, fs * 0.13), join: 'round' };
    s.fontSize = Math.round(ss); s.stroke = { color: OUTLINE, width: Math.max(2.5, ss * 0.24), join: 'round' };
    const maxW = f.w * 0.84;
    this.name.scale.set(1);
    this.nameK = Math.min(1, maxW / Math.max(1, this.name.width));
    this.sub.scale.set(Math.min(1, maxW / Math.max(1, this.sub.width)));
    const nh = this.name.height * this.nameK, sh = this.sub.visible ? this.sub.height * this.sub.scale.y : 0;
    const cx = f.x + f.w / 2, cy = f.y + f.h * (full ? 0.235 : 0.21);
    this.name.position.set(cx, cy - sh * 0.45);
    this.sub.position.set(cx, this.name.y + nh * 0.5 + sh * 0.55);
    const textW = Math.max(this.name.width * this.nameK, this.sub.visible ? this.sub.width * this.sub.scale.x : 0);
    const bw = Math.min(f.w * 0.98, Math.max(textW + f.w * 0.22, f.w * (full ? 0.66 : 0.5)));
    const bh = (nh + sh) * 1.2;
    this.band.position.set(cx - bw / 2, cy + nh * 0.04);
    this.band.scale.y = bh / 60;   // thân nét trong ảnh dải cao chừng 60 px
    this.bandK = bw / 512;
    const q = Math.max(14, nh * 0.42);
    const g = this.seal;
    g.clear();
    g.roundRect(-q / 2, -q / 2, q, q, q * 0.12).fill({ color: SON, alpha: 0.95 }).stroke({ width: 1, color: SON_DEEP });
    g.roundRect(-q / 2 + q * 0.15, -q / 2 + q * 0.15, q * 0.7, q * 0.7, q * 0.06).stroke({ width: Math.max(1, q * 0.07), color: PAPER, alpha: 0.85 });
    g.position.set(Math.max(cx - bw / 2 + q * 0.9, cx - textW / 2 - q * 0.95), cy - nh * 0.18);
    g.rotation = -0.1;
    if (this.on) this.apply();
  }

  update(dt: number) {
    if (!this.on) return;
    if (this.delay > 0) { this.delay -= dt; if (this.delay > 0) return; }
    this.view.visible = true;
    this.t += dt;
    if (this.t >= this.life) { this.on = false; this.view.visible = false; return; }
    this.apply();
  }

  private apply() {
    const t = this.t;
    this.view.alpha = clamp01((this.life - t) / 0.35);
    this.band.scale.x = this.bandK * easeOut(t / 0.24);
    this.name.alpha = clamp01((t - 0.08) / 0.16);
    this.name.scale.set(this.nameK * (1 + 0.2 * (1 - easeBack((t - 0.08) / 0.3))));
    this.sub.alpha = clamp01((t - 0.26) / 0.2);
    const k = clamp01((t - 0.3) / 0.14);
    this.seal.alpha = k;
    this.seal.scale.set(1 + 0.7 * (1 - easeOut(k)));
  }
}

/** Tấm tiêu đề đứng chừng này giây (kể cả vào, ra). */
const TITLE_LIFE = 3.4;
/** Rạp bật muộn hơn chừng này giây thời gian thật kể từ lúc dựng thì không hiện tấm tiêu đề nữa (trận đã chạy). */
const TITLE_LATE = 1.5;

/**
 * Tấm tiêu đề đầu trận (xem lại Giải Đỉnh Cao): dải mực ngang giữa khung, chữ lớn thư pháp (Chung kết), dòng tên hai bên và số
 * trận, câu chú thích nhỏ trên giấy sương, dấu son ở đầu dải. Thay cho cut-in DOM của màn Giải khi xem ở Rạp để clip có chữ.
 */
export class TitleCard {
  readonly view = new Container();
  /** Nền mực mờ sau dòng tên và câu chú thích cho dễ đọc trên sân. */
  private veil = new Graphics();
  private band: Sprite;
  private seal = new Graphics();
  private head: Text;
  private sub: Text;
  private note: Text;
  private t = 0;
  private on = false;
  private f: Rect = { x: 0, y: 0, w: 390, h: 693 };
  private bandK = 1;
  private headK = 1;

  constructor() {
    this.band = new Sprite(tcArt().band);
    this.band.anchor.set(0, 0.5); this.band.tint = BAND_INK; this.band.alpha = 0.92;
    this.head = new Text({ text: ' ', style: { fontFamily: FONT_BRUSH_XL, fontSize: 56, fill: CREAM, letterSpacing: 2,
      stroke: { color: OUTLINE, width: 6, join: 'round' }, dropShadow: { color: 0x000000, alpha: 0.4, blur: 0, distance: 3, angle: Math.PI / 2 } } });
    this.head.anchor.set(0.5);
    this.sub = new Text({ text: ' ', style: { fontFamily: FONT_BRUSH, fontSize: 20, fill: PAPER, align: 'center', wordWrap: true,
      breakWords: true, wordWrapWidth: 320, stroke: { color: OUTLINE, width: 4, join: 'round' } } });
    this.sub.anchor.set(0.5, 0);
    this.note = new Text({ text: ' ', style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 14, fill: PAPER2, align: 'center',
      wordWrap: true, wordWrapWidth: 300, lineHeight: 18, stroke: { color: OUTLINE, width: 3.5, join: 'round' } } });
    this.note.anchor.set(0.5, 0);
    this.view.addChild(this.veil, this.band, this.seal, this.head, this.sub, this.note);
    this.view.visible = false;
  }

  get showing() { return this.on; }

  show(title: TheaterTitle) {
    this.head.text = title.head || ' ';
    this.sub.text = title.sub || ' ';
    this.sub.visible = !!title.sub;
    this.note.text = title.note || ' ';
    this.note.visible = !!title.note;
    this.t = 0;
    this.on = true;
    this.view.visible = true;
    this.layout(this.f);
    this.apply();
  }

  clear() { this.on = false; this.view.visible = false; }

  layout(f: Rect) {
    this.f = f;
    const hs = clamp(f.w * 0.15, 36, 96);
    const ss = clamp(f.w * 0.052, 15, 32);
    const ns = clamp(f.w * 0.036, 12, 22);
    const h = this.head.style, s = this.sub.style, n = this.note.style;
    h.fontSize = Math.round(hs); h.stroke = { color: OUTLINE, width: Math.max(4, hs * 0.11), join: 'round' };
    s.fontSize = Math.round(ss); s.lineHeight = Math.round(ss * 1.2); s.wordWrapWidth = f.w * 0.86;
    s.stroke = { color: OUTLINE, width: Math.max(3, ss * 0.2), join: 'round' };
    n.fontSize = Math.round(ns); n.lineHeight = Math.round(ns * 1.3); n.wordWrapWidth = f.w * 0.78;
    n.stroke = { color: OUTLINE, width: Math.max(2.5, ns * 0.24), join: 'round' };
    const maxW = f.w * 0.86;
    // Đo ở tỉ lệ 1 rồi mới co (đo khi đang co thì lần layout sau ra tỉ lệ sai).
    this.head.scale.set(1);
    this.headK = Math.min(1, maxW / Math.max(1, this.head.width));
    this.sub.scale.set(1);
    this.sub.scale.set(Math.min(1, maxW / Math.max(1, this.sub.width)));
    const cx = f.x + f.w / 2, cy = f.y + f.h * 0.34;
    const nh = this.head.height * this.headK;
    this.head.position.set(cx, cy);
    this.sub.position.set(cx, cy + nh * 0.55);
    const sh = this.sub.visible ? this.sub.height * this.sub.scale.y : 0;
    this.note.position.set(cx, this.sub.y + sh + ns * 0.5);
    const top = cy + nh * 0.45, bottom = (this.note.visible ? this.note.y + this.note.height : this.sub.y + sh) + ns * 0.6;
    this.veil.clear();
    this.veil.roundRect(f.x + f.w * 0.04, top, f.w * 0.92, Math.max(0, bottom - top), ns * 0.8).fill({ color: INK, alpha: 0.5 });
    const bw = Math.min(f.w * 1.02, Math.max(this.head.width * this.headK + f.w * 0.3, f.w * 0.8));
    this.band.position.set(cx - bw / 2, cy + nh * 0.08);
    this.band.scale.y = (nh * 1.35) / 60;   // thân nét trong ảnh dải cao chừng 60 px
    this.bandK = bw / 512;
    const q = Math.max(18, nh * 0.36);
    const g = this.seal;
    g.clear();
    g.roundRect(-q / 2, -q / 2, q, q, q * 0.12).fill({ color: SON, alpha: 0.95 }).stroke({ width: 1, color: SON_DEEP });
    g.roundRect(-q / 2 + q * 0.15, -q / 2 + q * 0.15, q * 0.7, q * 0.7, q * 0.06).stroke({ width: Math.max(1, q * 0.07), color: PAPER, alpha: 0.85 });
    g.position.set(cx - this.head.width * this.headK / 2 - q * 0.9, cy - nh * 0.12);
    g.rotation = -0.1;
    if (this.on) this.apply();
  }

  update(dt: number) {
    if (!this.on) return;
    this.t += dt;
    if (this.t >= TITLE_LIFE) { this.on = false; this.view.visible = false; return; }
    this.apply();
  }

  private apply() {
    const t = this.t;
    this.view.alpha = clamp01((TITLE_LIFE - t) / 0.4);
    this.band.scale.x = this.bandK * easeOut(t / 0.3);
    this.head.alpha = clamp01((t - 0.1) / 0.18);
    this.head.scale.set(this.headK * (1 + 0.25 * (1 - easeBack((t - 0.1) / 0.34))));
    this.sub.alpha = clamp01((t - 0.36) / 0.22);
    this.veil.alpha = this.sub.alpha;
    this.note.alpha = clamp01((t - 0.6) / 0.3);
    const k = clamp01((t - 0.42) / 0.14);
    this.seal.alpha = k;
    this.seal.scale.set(1 + 0.7 * (1 - easeOut(k)));
  }
}

export class Theater {
  private on = false;
  private host: DirectorHost | null = null;
  /** Caption cuối trận đã chọn (null: chưa hết trận hoặc không có). ShareSheet dùng làm chữ chia sẻ. */
  caption: string | null = null;

  private root: Container | null = null;
  private grainLayer = new Container();
  private fxLayer = new Container();
  private textLayer = new Container();
  private bars = new Graphics();
  private stripLayer = new Container();
  private strips: TilingSprite[] = [];
  private grain: TilingSprite | null = null;
  private stripTex: Texture | null = null;
  private grainTex: Texture | null = null;
  private subs: Subtitles | null = null;
  private banner: TitleBanner | null = null;
  private card: CaptionCard | null = null;
  private titleCard: TitleCard | null = null;
  /** Giây thật từ lúc dựng; tấm tiêu đề đã hiện chưa. */
  private age = 0;
  private titled = false;
  /** Viền phim kéo vào: 0 tắt hẳn, 1 phủ đủ. */
  private reveal = 0;
  private drawnReveal = -1;
  private sw = 0;
  private sh = 0;
  private units: readonly DirectorUnit[] = [];
  private grainT = 0;
  private filmX = 0;

  constructor(readonly opts: TheaterOptions) {}

  get active() { return this.on; }

  /** Bật tắt Rạp giữa trận (nút Rạp ở HUD, nút thoát ở TheaterBar). */
  setActive(on: boolean) { this.on = on; }

  /** Khung 9:16 đang dùng khi Rạp bật (px màn hình), null khi tắt. */
  frameRect(): Rect | null {
    if (!this.on || !this.host) return null;
    const s = this.host.app.screen;
    return clipFrame(s.width, s.height);
  }

  attach(host: DirectorHost) {
    this.host = host;
    const root = new Container();
    root.label = 'theater';
    root.visible = false;
    this.subs = new Subtitles();
    this.banner = new TitleBanner();
    this.card = new CaptionCard();
    this.titleCard = new TitleCard();
    this.textLayer.addChild(this.subs.view, this.banner.view, this.card.view, this.titleCard.view);
    root.addChild(this.grainLayer, this.fxLayer, this.textLayer, this.bars, this.stripLayer);
    host.layer.addChild(root);
    this.root = root;
    void loadTheaterFonts();
    void loadCinemaArt();
  }

  detach() {
    clearCinemaFx();
    if (this.root) {
      this.root.parent?.removeChild(this.root);
      this.root.destroy({ children: true });
    }
    this.root = null;
    this.host = null;
    this.subs = null; this.banner = null; this.card = null; this.titleCard = null;
    this.strips = []; this.grain = null; this.stripTex = null; this.grainTex = null;
  }

  update(f: DirectorFrame) {
    const root = this.root;
    if (!root) return;
    this.units = f.units;
    const dt = clamp(f.realDt, 0, 0.1);
    this.age += dt;
    if (this.on && !this.titled && this.opts.title && this.titleCard) {
      this.titled = true;
      if (this.age <= TITLE_LATE) this.titleCard.show(this.opts.title);
    }
    const target = this.on ? 1 : 0;
    if (this.reveal !== target) {
      const step = dt / REVEAL_SEC;
      this.reveal = target > this.reveal ? Math.min(1, this.reveal + step) : Math.max(0, this.reveal - step);
      if (this.reveal === 0) this.reset();
    }
    root.visible = this.reveal > 0;
    if (!root.visible) return;
    if (f.screen.w !== this.sw || f.screen.h !== this.sh) this.layout(f.screen.w, f.screen.h);
    const art = cinemaArt();
    if (art.strip !== this.stripTex || art.grain !== this.grainTex) this.buildArt(art.strip, art.grain);
    if (this.drawnReveal !== this.reveal) this.drawBars();
    this.tickFilm(dt, f.live);
    this.subs!.update(dt);
    this.banner!.update(dt);
    this.card!.update(dt);
    this.titleCard!.update(dt);
    this.textLayer.alpha = easeInOut(this.reveal);
  }

  cue(c: DirectorCue) {
    if (!this.root) return;
    switch (c.t) {
      case 'bark':
        if (this.on) this.subs!.push({ name: heroName(c.heroId), text: c.text, side: c.side, delay: c.kind === 'ult' ? ULT_HANDOFF : 0, force: c.kind === 'win' });
        break;
      case 'ult':
        if (this.on && c.full) this.banner!.show(c.name, c.sub, false, ULT_HANDOFF);
        break;
      case 'tc':
        if (this.on) this.banner!.show(c.name, c.sub, true, TC_HANDOFF);
        break;
      case 'end':
        this.end(c);
        break;
    }
  }

  /** Hết trận (cả khi Bỏ qua): chọn caption, "Tuyệt đối điện ảnh" nếu thắng không mất ai, caption hiện sau đó và đứng lại. */
  private end(c: Extract<DirectorCue, { t: 'end' }>) {
    // Người xem (viewer.ts): mặc định bên trái; bên phải thì xét tuyệt đối theo tướng bên phải; trung lập thì không thắng thua.
    const viewer = this.opts.viewer === undefined ? 0 : this.opts.viewer;
    const units = this.units;
    const o = viewerOutcome(c.winner, viewer, side => (side === 0 ? c.flawless : units.filter(u => u.side === side && u.hero).every(u => u.alive)));
    const win = o.win;
    const close = win && !o.flawless && closeWin(this.units, c.winner);
    this.caption = endCaption({ ...this.opts.caption, win, flawless: o.flawless, close, neutral: o.neutral }, this.opts.seed);
    this.titleCard?.clear();
    let delay = 0.25;
    if (this.on && win && o.flawless && this.host) {
      const s = this.host.app.screen;
      const secs = playFlawless(this.fxLayer, clipFrame(s.width, s.height));
      cinemaSfx.flawless();
      // Caption vào lúc dấu son chạm giấy (chừng 0,84 giây); hiệu ứng ở 40% khung, caption ở 70% nên không chồng, đứng tới hết.
      delay = Math.max(delay, Math.min(secs * 0.36, 0.85));
    }
    if (this.caption) this.card!.show(this.caption, delay, () => { if (this.on) cinemaSfx.caption(); });
  }

  /** Rạp đã rút hẳn: dọn chữ đang chờ, hiệu ứng đang chạy (caption cuối trận giữ, bật lại thì còn). */
  private reset() {
    this.subs?.clear();
    this.banner?.clear();
    this.titleCard?.clear();
    clearCinemaFx();
  }

  private layout(w: number, h: number) {
    this.sw = w; this.sh = h;
    const f = clipFrame(w, h);
    this.subs!.layout(f);
    this.banner!.layout(f);
    this.card!.layout(f);
    this.titleCard!.layout(f);
    this.placeArt();
    this.drawnReveal = -1;
  }

  /** Bề dày bốn viền ngoài khung (px màn hình): trên, dưới, trái, phải. */
  private thick() {
    const f = clipFrame(this.sw, this.sh);
    return { f, top: f.y, bottom: this.sh - f.y - f.h, left: f.x, right: this.sw - f.x - f.w };
  }

  /** Viền mực kéo vào từ mép màn theo reveal; không có art dải phim thì thêm nét đồng mảnh ở mép khung. */
  private drawBars() {
    this.drawnReveal = this.reveal;
    const e = easeInOut(this.reveal);
    const { f, top, bottom, left, right } = this.thick();
    const w = this.sw, h = this.sh;
    const g = this.bars;
    g.clear();
    if (top > 0) g.rect(0, 0, w, top * e).fill(INK);
    if (bottom > 0) g.rect(0, h - bottom * e, w, bottom * e).fill(INK);
    if (left > 0) g.rect(0, 0, left * e, h).fill(INK);
    if (right > 0) g.rect(w - right * e, 0, right * e, h).fill(INK);
    if (!this.stripTex) {
      const lw = 1.5, a = 0.65 * e;
      if (top > 1) g.rect(0, top * e - lw, w, lw).fill({ color: GOLD_DEEP, alpha: a });
      if (bottom > 1) g.rect(0, h - bottom * e, w, lw).fill({ color: GOLD_DEEP, alpha: a });
      if (left > 1) g.rect(left * e - lw, 0, lw, h).fill({ color: GOLD_DEEP, alpha: a });
      if (right > 1) g.rect(w - right * e, 0, lw, h).fill({ color: GOLD_DEEP, alpha: a });
    }
    this.placeStrips(e, f);
  }

  /** Dựng lại dải phim và hạt phim khi nạp xong art (hoặc chưa có art). */
  private buildArt(strip: Texture | null, grain: Texture | null) {
    this.stripTex = strip; this.grainTex = grain;
    for (const s of this.strips) s.destroy();
    this.strips = [];
    if (strip) for (let i = 0; i < 4; i++) {
      const s = new TilingSprite({ texture: strip, width: 1, height: 1 });
      s.visible = false;
      this.strips.push(s);
      this.stripLayer.addChild(s);
    }
    this.grain?.destroy();
    this.grain = null;
    if (grain) {
      this.grain = new TilingSprite({ texture: grain, width: 1, height: 1 });
      this.grain.alpha = 0.1;
      this.grainLayer.addChild(this.grain);
    }
    this.placeArt();
    this.drawnReveal = -1;
  }

  private placeArt() {
    if (this.grain) {
      const f = clipFrame(this.sw, this.sh);
      this.grain.position.set(f.x, f.y);
      this.grain.setSize(f.w, f.h);
    }
  }

  /**
   * Dải phim art ở mép trong của mỗi viền (mép rách quay vào khung): trên giữ nguyên, dưới xoay nửa vòng, trái phải xoay một
   * phần tư (màn ngang). Cao tối đa bằng viền; theo reveal dải trượt vào cùng viền mực.
   */
  private placeStrips(e: number, f: Rect) {
    const tex = this.stripTex;
    if (!tex || !this.strips.length) return;
    const { top, bottom, left, right } = this.thick();
    const w = this.sw, h = this.sh;
    const hsOf = (t: number) => Math.min(t, Math.max(20, f.w * 0.09));
    // Mép bút lông rách ở đáy dải (stripEdge, phần cao 0 đến 1) lấn vào khung một chút.
    const edge = clamp((cinemaArt() as { stripEdge?: number }).stripEdge ?? 0, 0, 0.6);
    const sides = [
      { t: top, len: w, rot: 0, x: () => 0, y: (hs: number) => top * e - hs + hs * edge },
      { t: bottom, len: w, rot: Math.PI, x: () => w, y: (hs: number) => h - bottom * e + hs - hs * edge },
      { t: left, len: h, rot: -Math.PI / 2, x: (hs: number) => left * e - hs + hs * edge, y: () => h },
      { t: right, len: h, rot: Math.PI / 2, x: (hs: number) => w - right * e + hs - hs * edge, y: () => 0 }
    ];
    sides.forEach((sd, i) => {
      const s = this.strips[i]!;
      s.visible = sd.t > 4;
      if (!s.visible) return;
      const hs = hsOf(sd.t);
      s.setSize(sd.len, hs);
      s.tileScale.set(hs / tex.height);
      s.rotation = sd.rot;
      s.position.set(sd.x(hs), sd.y(hs));
    });
  }

  /** Dải phim trôi chậm khi trận chạy, hạt phim nhảy 12 lần mỗi giây. */
  private tickFilm(dt: number, live: boolean) {
    if (this.strips.length && live) {
      this.filmX = (this.filmX + FILM_SPEED * dt) % 100000;
      for (const s of this.strips) s.tilePosition.x = -this.filmX;
    }
    if (this.grain) {
      this.grainT += dt;
      if (this.grainT >= 1 / 12) {
        this.grainT = 0;
        this.grain.tilePosition.set(Math.random() * 512, Math.random() * 512);
      }
    }
  }
}
