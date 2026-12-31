// Cut-in Hợp Kích: khi sim phát attack có combo (id cặp), thay dải chân dung tuyệt kỹ thường
// (UltStrip) bằng một băng mực ngang giữa màn: hai chân dung (lát cắt từ tranh ngầu public/ui/splash như UltStrip) trượt vào từ
// hai mép, gặp nhau ở giữa, tên cặp thư pháp to trên dải màu của cặp (combo.color), câu sub nhỏ bên dưới. Cả cut-in chừng 0,9
// giây; hai tuyệt kỹ vẫn diễn bằng timeline sẵn của từng tướng. Hai người cùng phát attack mang cùng id cặp nên cut-in chỉ hiện
// một lần (attack thứ hai bị nuốt). Giảm chuyển động: không trượt, không dập chữ, chỉ hiện và tan.
// Phần extra của cặp (impact có skill là id cặp) diễn bằng timeline combo_<id> ở vfx/skills/combo.json (comboVfxKey).
// Như UltStrip: chạy theo giây thật do BattleView đưa vào (update), không dùng GSAP; dim cho BattleView tô tối nền, lit(uid)
// cho biết ai giữ sáng; onStart báo lúc cut-in bắt đầu (tiếng cut-in, slow-mo). Không tự đụng sim.
import { Container, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { comboList } from '@nxt/data';
import type { ComboDef } from '@nxt/sim';
import { CROP } from './UltStrip';
import { assetUrl } from '../assets/url';

/** Nhịp (giây thật nhân tốc độ trận, kẹp ở x2). Tổng in + hold + out = 0,9 giây. */
export const COMBO_CUT = {
  /** Nền tối dần. */
  dim: 0.08,
  /** Hai chân dung trượt vào (bắt đầu cùng lúc nền tối). */
  slide: 0.22,
  /** Tên cặp dập vào sau khi hai chân dung gần chạm nhau. */
  nameAt: 0.2, stamp: 0.18,
  /** Tan bắt đầu ở mốc này, kéo dài out giây. */
  outAt: 0.74, out: 0.16,
  /** Đứng ít nhất chừng này trước khi tan vì chạm. */
  minShow: 0.6,
  /** Attack của người kia tới trong chừng này sau khi cut-in tan vẫn bị nuốt (không bật dải ult riêng). */
  late: 1.2,
  /** Mức tối khi dim = 1 (như ULT của UltStrip). */
  bgDim: 0.55
} as const;

export const COMBO_CUT_SECONDS = COMBO_CUT.outAt + COMBO_CUT.out;

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;

export interface ComboLook {
  dim: number;
  alpha: number;
  /** Tiến độ trượt của hai chân dung (0 ở ngoài mép, 1 đã vào chỗ). */
  slide: number;
  nameA: number;
  /** Cỡ chữ dập (1 là đúng cỡ). */
  nameS: number;
  /** Dải màu sau tên mở ra (0 tới 1). */
  sash: number;
  done: boolean;
}

/** Hình của cut-in ở t giây, tan từ outAt trong outDur giây. Thuần, có test. */
export function comboLook(t: number, reduced = false, outAt: number = COMBO_CUT.outAt, outDur: number = COMBO_CUT.out): ComboLook {
  let dim = easeOut(t / COMBO_CUT.dim);
  let alpha = reduced ? clamp(t / COMBO_CUT.dim, 0, 1) : clamp(t / 0.06, 0, 1);
  const slide = reduced ? 1 : easeOut(t / COMBO_CUT.slide);
  const nt = t - (reduced ? 0.04 : COMBO_CUT.nameAt);
  let nameA = clamp(nt / 0.06, 0, 1);
  const nameS = reduced ? 1 : 1 + 0.35 * (1 - easeOut(nt / COMBO_CUT.stamp));
  const sash = reduced ? (nt > 0 ? 1 : 0) : easeOut(nt / 0.12);
  let done = false;
  if (t >= outAt) {
    const u = clamp((t - outAt) / Math.max(0.01, outDur), 0, 1);
    dim *= 1 - u; alpha *= 1 - u; nameA *= 1 - u;
    done = u >= 1 - 1e-6;
  }
  return { dim, alpha, slide, nameA, nameS, sash, done };
}

export interface ComboBox {
  /** Mép trên, bề cao băng mực. */
  top: number; h: number;
  /** Bề ngang mỗi ô chân dung. */
  panelW: number;
  /** Tâm y của tên cặp, cỡ chữ tên, cỡ chữ sub. */
  nameY: number; nameSize: number; subSize: number;
}

/** Bố cục theo màn (px): băng cao chừng 30% màn, tâm hơi trên giữa (tránh hàng nút dưới), mỗi ô chân dung rộng nửa màn cộng chút. */
export function comboBox(sw: number, sh: number): ComboBox {
  const h = Math.round(clamp(sh * 0.3, 190, 380));
  const top = Math.round(clamp(sh * 0.4 - h / 2, sh * 0.13, sh - h - 8));
  const panelW = Math.round(sw * 0.54);
  const nameSize = Math.round(clamp(sw / 9, 30, 64));
  const subSize = Math.round(clamp(sw / 27, 13, 20));
  return { top, h, panelW, nameY: top + h * 0.74, nameSize, subSize };
}

/**
 * Khung lấy trên ảnh tranh (texW x texH) cho ô boxW x boxH: đủ cao theo tỉ lệ ô, mặt (fx, fy theo phần bề rộng, bề cao) nằm
 * chừng 34% từ đỉnh ô và giữa ô theo ngang; slide 0 tới 1 là ảnh trôi nhẹ 4% bề rộng khung về phía giữa màn (dir).
 */
export function comboFrame(texW: number, texH: number, boxW: number, boxH: number, fx: number, fy: number, slide: number, dir: 1 | -1) {
  // Ô ngang hơn ảnh: lấy đủ bề ngang ảnh rồi cắt cao theo tỉ lệ; ô dọc hơn: lấy đủ bề cao.
  let fw = Math.min(texW, texH * boxW / Math.max(1, boxH) * 1.0), fh = fw * boxH / Math.max(1, boxW);
  // Phóng vào mặt: không lấy rộng hơn 70% bề ngang tranh (tranh ngầu có nhiều nền hai bên).
  if (fw > texW * 0.7) { fw = texW * 0.7; fh = fw * boxH / Math.max(1, boxW); }
  if (fh > texH) { fh = texH; fw = fh * boxW / Math.max(1, boxH); }
  const drift = 0.04 * fw * (1 - slide) * dir;
  const x = clamp(fx * texW - fw / 2 - drift, 0, texW - fw);
  const y = clamp(fy * texH - 0.34 * fh, 0, texH - fh);
  return { x, y, w: fw, h: fh };
}

// Tra cặp

const byId = new Map(comboList.map(c => [c.id, c]));

/** Cặp theo id (sự kiện attack, impact mang combo). */
export function comboOf(id: string | undefined): ComboDef | undefined { return id ? byId.get(id) : undefined; }

/** Khóa timeline phần extra ở vfx/skills/combo.json: trường vfx của cặp, mặc định combo_<id>. */
export function comboVfxKey(id: string): string { return byId.get(id)?.vfx ?? `combo_${id}`; }

const hexNum = (c: string) => parseInt(c.replace('#', ''), 16) || 0xa8402f;

// Chân dung

const PORTRAIT_W = 360;
interface Portrait { tex: Texture; fx: number; fy: number }
const portraits = new Map<string, Promise<Portrait | null>>();
const ready = new Map<string, Portrait>();
let manifest: Promise<Set<string>> | null = null;

function splashIds() {
  manifest ??= fetch(assetUrl('/ui/splash/manifest.json'))
    .then(r => (r.ok ? r.json() as Promise<string[]> : []))
    .then(ids => new Set(ids), () => new Set<string>());
  return manifest;
}

/** Thu tranh ngầu về canvas rộng PORTRAIT_W (cả tranh, hạ bão hòa nhẹ); ảnh gốc bỏ ngay sau khi vẽ. */
function loadPortrait(heroId: string): Promise<Portrait | null> {
  let p = portraits.get(heroId);
  if (p) return p;
  p = splashIds().then(async ids => {
    if (!ids.has(heroId)) return null;
    const img = new Image();
    img.decoding = 'async';
    img.src = assetUrl(`/ui/splash/${heroId}.webp`);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = PORTRAIT_W; c.height = Math.round(PORTRAIT_W * img.naturalHeight / img.naturalWidth);
    const g = c.getContext('2d')!;
    g.filter = 'saturate(0.8)';
    g.drawImage(img, 0, 0, c.width, c.height);
    const base = Texture.from(c);
    const [fx, fy] = CROP[heroId] ?? [0.5, 0.14];
    const out = { tex: new Texture({ source: base.source, frame: new Rectangle(0, 0, c.width, c.height) }), fx, fy };
    ready.set(heroId, out);
    return out;
  }).catch(() => null);
  portraits.set(heroId, p);
  return p;
}

/** Nạp sẵn chân dung (lab, trận). Trả promise để lab chờ. */
export function preloadComboPortrait(heroId: string) { return loadPortrait(heroId); }

/** Chân dung đã nạp xong (cut-in Siêu Việt TcCutin dùng chung), null khi chưa có. */
export function comboPortrait(heroId: string) { return ready.get(heroId) ?? null; }

// Mép rách nét mực (vẽ bằng code, trắng để tô)

let edgeTex: Texture | null = null;
/** Mép rách dọc: phần trái đặc, mép phải lởm chởm có lông bút; dùng cho mép trong ô chân dung và hai mép băng (xoay). */
const EDGE_SOLID = 0.5;
function edge(): Texture {
  if (edgeTex) return edgeTex;
  const W = 48, H = 256, base = W * EDGE_SOLID;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let s = 4211;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, 0);
  for (let y = 0; y <= H; y += 3) g.lineTo(base + Math.sin(y * 0.07) * 4 + Math.sin(y * 0.19 + 0.7) * 2 + (rnd() - 0.5) * 5, y);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  for (let i = 0; i < 10; i++) {
    const y = 6 + rnd() * (H - 12), l = 5 + rnd() * 14, w = 1.2 + rnd() * 3;
    g.beginPath();
    g.moveTo(base - 4, y - w); g.lineTo(base - 4, y + w); g.lineTo(base + l, y + (rnd() - 0.5) * 6);
    g.closePath(); g.fill();
  }
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(base + 6 + rnd() * 14, rnd() * H, 0.8 + rnd() * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 12; i++) {
    g.globalAlpha = 0.4 + rnd() * 0.5;
    g.beginPath();
    g.ellipse(base - 3 - rnd() * 10, rnd() * H, 0.6 + rnd(), 5 + rnd() * 14, 0, 0, Math.PI * 2);
    g.fill();
  }
  edgeTex = Texture.from(c);
  return edgeTex;
}

// Chữ

const NAME_FAMILY = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';
const SUB_FAMILY = '"Baloo 2", system-ui, sans-serif';
let fontLoad: Promise<void> | null = null;
function loadFonts() {
  if (fontLoad) return fontLoad;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  const sample = comboList.map(c => c.name).join('');
  const all = fonts?.load
    ? Promise.all([fonts.load(`400 64px "Protest Revolution"`, sample), fonts.load(`600 20px "Baloo 2"`, 'Hợp Kích')]).then(() => undefined, () => undefined)
    : Promise.resolve();
  fontLoad = Promise.race([all, new Promise<void>(r => setTimeout(r, 2500))]);
  return fontLoad;
}

/** Đổi cỡ chữ chỉ khi khác (gán style làm Text vẽ lại texture). */
function setSize(t: Text, size: number) { if (t.style.fontSize !== size) t.style.fontSize = size; }

// Cut-in

/** Mực, ngà Sơn Thủy. */
const INK = 0x0e1413, IVORY = 0xf1ead6;
const BORDER = 3;

export interface ComboReq {
  /** id cặp (attack.combo). */
  combo: string;
  /** uid người phát attack này và người kia (attack.partner). */
  uid: string; partner?: string;
  /** heroId của người phát attack này (để dựng lại thứ tự khi cặp bị đảo). */
  heroId: string;
  side: 0 | 1;
}

/** Báo lúc cut-in bắt đầu: cùng dạng UltReq của UltStrip để BattleView dùng chung ultStart. */
export interface ComboStart { uid: string; heroId: string; side: 0 | 1; name: string; full: boolean; ur?: boolean; combo: string }

interface Run { def: ComboDef; uids: Set<string>; side: 0 | 1; opener: string; openerHero: string; t: number; outAt: number; outDur: number; flashed: boolean }

class Panel {
  readonly view = new Container();
  readonly ink = new Sprite(Texture.WHITE);
  readonly face = new Sprite(Texture.EMPTY);
  readonly rim = new Sprite(Texture.EMPTY);
  readonly line = new Sprite(Texture.WHITE);
  tex: Texture | null = null;
  hero = '';
  constructor(readonly dir: 1 | -1) {
    this.ink.tint = INK;
    this.rim.tint = INK;
    this.view.addChild(this.ink, this.face, this.line, this.rim);
  }
}

export class ComboCutin {
  readonly view = new Container();
  private shade = new Sprite(Texture.WHITE);
  private band = new Sprite(Texture.WHITE);
  private bandTop = new Sprite(Texture.EMPTY);
  private bandBot = new Sprite(Texture.EMPTY);
  private left = new Panel(1);
  private right = new Panel(-1);
  private sash = new Sprite(Texture.WHITE);
  private sashL = new Sprite(Texture.EMPTY);
  private sashR = new Sprite(Texture.EMPTY);
  private name = new Text({ text: ' ', style: { fontFamily: NAME_FAMILY, fontSize: 64, fill: IVORY, stroke: { color: INK, width: 9, join: 'round' }, padding: 8 } });
  private sub = new Text({ text: ' ', style: { fontFamily: SUB_FAMILY, fontSize: 18, fontWeight: '600', wordWrap: true, wordWrapWidth: 350, align: 'center', fill: 0xe6dcc4, stroke: { color: INK, width: 4, join: 'round' }, padding: 4 } });
  private tag = new Text({ text: 'Hợp Kích', style: { fontFamily: SUB_FAMILY, fontSize: 16, fontWeight: '700', fill: IVORY, letterSpacing: 2, padding: 4 } });
  private cur: Run | null = null;
  private queue: ComboReq[] = [];
  private last: { combo: string; uids: Set<string>; since: number } | null = null;
  private lookDim = 0;
  /** Khóa art của một tướng trong cặp theo phe (skinArtId); BattleView gắn theo trang phục của đội. */
  artOf: (heroId: string, side: 0 | 1) => string = h => h;
  /** Mép trên vùng đặt băng (phần chiều cao màn), như UltStrip.minTop. */
  minTop = 0.13;

  constructor(
    private screen: () => { width: number; height: number },
    private reduced: boolean,
    /** Cut-in thật sự bắt đầu: BattleView phát tiếng cut-in, làm chậm trận (dùng chung ultStart). */
    private onStart: (r: ComboStart) => void = () => {}
  ) {
    void loadFonts().then(() => { if (this.cur) this.setText(this.cur.def); });
    this.shade.tint = 0x000000;
    this.band.tint = INK;
    this.bandTop.tint = INK; this.bandBot.tint = INK;
    this.bandTop.anchor.set(EDGE_SOLID, 0.5); this.bandBot.anchor.set(EDGE_SOLID, 0.5);
    this.bandTop.rotation = -Math.PI / 2; this.bandBot.rotation = Math.PI / 2;
    for (const s of [this.sashL, this.sashR]) s.anchor.set(EDGE_SOLID, 0.5);
    this.sashL.rotation = Math.PI;
    this.name.anchor.set(0.5);
    this.sub.anchor.set(0.5, 0);
    this.tag.anchor.set(0.5);
    this.view.addChild(this.shade, this.band, this.bandTop, this.bandBot, this.left.view, this.right.view, this.sash, this.sashL, this.sashR, this.name, this.sub, this.tag);
    this.view.visible = false;
  }

  /** Nạp trước chân dung của mọi tướng có cặp trong trận; arts: khóa art của trang phục, nạp thêm khi có cặp. */
  preload(heroIds: Iterable<string>, arts: Iterable<string> = []) {
    const ids = [...heroIds], set = new Set(ids);
    for (const c of comboList) if (c.heroes.some(h => set.has(h))) for (const h of c.heroes) void loadPortrait(h);
    const a = [...arts];
    ids.forEach((h, i) => { const art = a[i]; if (art && art !== h && comboList.some(c => c.heroes.includes(h))) void loadPortrait(art); });
  }

  get busy() { return !!this.cur || this.queue.length > 0; }
  get dim() { return this.lookDim; }
  get alpha() { return this.view.visible ? this.band.alpha : 0; }
  /** uid người mở của cut-in đang hiện (giữ sáng), null khi không có. */
  get caster() { return this.cur?.opener ?? null; }
  /** uid có thuộc cặp đang hiện (giữ sáng cả hai người). */
  lit(uid: string) { return !!this.cur?.uids.has(uid); }
  /** Thông số đang hiện (lab, test e2e). */
  get current() { return this.cur ? { combo: this.cur.def.id, t: this.cur.t, side: this.cur.side } : null; }

  /**
   * Attack tuyệt kỹ có combo. Trả true khi sự kiện đã được cut-in nhận (BattleView bỏ dải UltStrip của chiêu này): cut-in mới,
   * hoặc attack của người kia trong cùng lần Hợp Kích (nuốt, không hiện thêm). Trả false khi id cặp lạ.
   */
  push(r: ComboReq): boolean {
    const def = byId.get(r.combo);
    if (!def) return false;
    const c = this.cur;
    if (c && c.def.id === r.combo && c.uids.has(r.uid)) return true;
    if (this.queue.some(q => q.combo === r.combo && (q.uid === r.uid || q.partner === r.uid))) return true;
    const l = this.last;
    if (l && l.combo === r.combo && l.uids.has(r.uid) && l.since <= COMBO_CUT.late) return true;
    if (!c) { this.start(r, def); return true; }
    this.queue.push(r);
    if (this.queue.length > 1) this.queue.shift();
    return true;
  }

  /** Tuyệt kỹ của uid (thuộc cặp đang hiện) vừa chạm: lần chạm đầu trả true (BattleView chớp sáng), cut-in tan sau minShow. */
  impact(uid: string): boolean {
    const c = this.cur;
    if (!c || !c.uids.has(uid) || c.flashed) return false;
    c.flashed = true;
    if (c.t < c.outAt) c.outAt = Math.max(c.t, COMBO_CUT.minShow);
    return true;
  }

  /** dt: giây thật (đã nhân tốc độ trận). */
  update(dt: number) {
    if (this.last) this.last.since += dt;
    const c = this.cur;
    if (!c) { this.lookDim = 0; return; }
    c.t += dt;
    if (this.queue.length && c.t < c.outAt) c.outAt = Math.max(c.t, COMBO_CUT.minShow * 0.7);
    const look = comboLook(c.t, this.reduced, c.outAt, c.outDur);
    if (look.done) {
      this.last = { combo: c.def.id, uids: c.uids, since: 0 };
      this.cur = null;
      this.view.visible = false;
      this.lookDim = 0;
      const next = this.queue.shift();
      if (next) { const d = byId.get(next.combo); if (d) { this.start(next, d); this.update(0); } }
      return;
    }
    this.lookDim = look.dim;
    this.draw(c, look);
  }

  /** Cắt ngay (Bỏ qua, bật Bỏ hoạt ảnh, hủy trận). */
  drop() {
    this.cur = null;
    this.queue.length = 0;
    this.last = null;
    this.lookDim = 0;
    this.view.visible = false;
  }

  destroy() {
    this.drop();
    // Chân dung và mép rách là cache dùng chung giữa các trận: chỉ hủy sprite, chữ.
    this.view.destroy({ children: true });
  }

  private start(r: ComboReq, def: ComboDef) {
    const uids = new Set([r.uid]);
    if (r.partner) uids.add(r.partner);
    this.cur = { def, uids, side: r.side, opener: r.uid, openerHero: r.heroId, t: 0, outAt: COMBO_CUT.outAt, outDur: COMBO_CUT.out, flashed: false };
    // Trái là tướng thứ nhất của cặp, phải là tướng thứ hai (đúng thứ tự tên trong dữ liệu); phe địch đảo để người mở ở phía họ.
    const [a, b] = r.side === 0 ? def.heroes : [def.heroes[1], def.heroes[0]];
    this.setPanel(this.left, this.artKey(a!, r.side));
    this.setPanel(this.right, this.artKey(b!, r.side));
    const color = hexNum(def.color);
    this.sash.tint = color; this.sashL.tint = color; this.sashR.tint = color;
    this.left.line.tint = color; this.right.line.tint = color;
    this.sashL.texture = edge(); this.sashR.texture = edge();
    this.bandTop.texture = edge(); this.bandBot.texture = edge();
    this.left.rim.texture = edge(); this.right.rim.texture = edge();
    this.setText(def);
    this.view.visible = true;
    this.onStart({ uid: r.uid, heroId: r.heroId, side: r.side, name: def.name, full: false, combo: def.id });
  }

  /** Trang phục: tranh skin của tướng nếu đã nạp, không thì tranh gốc. */
  private artKey(heroId: string, side: 0 | 1) {
    const art = this.artOf(heroId, side);
    return art !== heroId && ready.has(art) ? art : heroId;
  }

  private setPanel(p: Panel, heroId: string) {
    p.hero = heroId;
    const pr = ready.get(heroId);
    if (!pr) { void loadPortrait(heroId); p.face.texture = Texture.EMPTY; p.tex = null; return; }
    // Mỗi ô một Texture riêng trên cùng nguồn để cắt khung độc lập (cùng tướng ở hai ô không xảy ra, vẫn an toàn).
    p.tex?.destroy(false);
    p.tex = new Texture({ source: pr.tex.source, frame: pr.tex.frame.clone() });
    p.face.texture = p.tex;
  }

  private setText(def: ComboDef) {
    this.name.text = def.name;
    this.sub.text = def.sub;
    // Font thư pháp nạp xong sau lúc dựng chữ: đổi họ chữ (cùng giá trị) để Text đo và vẽ lại.
    this.name.style.fontFamily = NAME_FAMILY;
    this.sub.style.fontFamily = SUB_FAMILY;
  }

  private draw(c: Run, look: ComboLook) {
    const s = this.screen();
    const sw = s.width, sh = s.height;
    const b = comboBox(sw, sh);
    if (b.top < sh * this.minTop) b.top = Math.round(sh * this.minTop);
    this.shade.width = sw; this.shade.height = sh;
    this.shade.alpha = look.dim * COMBO_CUT.bgDim * 0.6;
    // Băng mực ngang, hai mép rách.
    this.band.position.set(0, b.top); this.band.width = sw; this.band.height = b.h;
    this.band.alpha = look.alpha * 0.94;
    const capW = 30;
    for (const [sp, y] of [[this.bandTop, b.top], [this.bandBot, b.top + b.h]] as const) {
      sp.position.set(sw / 2, y);
      sp.width = capW; sp.height = sw * 1.1;
      sp.alpha = look.alpha * 0.94;
    }
    // Hai ô chân dung: trái trượt từ mép trái, phải từ mép phải, chồng nhau một chút ở giữa.
    for (const p of [this.left, this.right]) {
      const pr = ready.get(p.hero);
      if (pr && !p.tex) this.setPanel(p, p.hero);
      const w = b.panelW, h = b.h - BORDER * 2;
      const home = p.dir > 0 ? 0 : sw - w;
      const out = p.dir > 0 ? -w - 24 : sw + 24;
      const x = out + (home - out) * look.slide;
      p.view.position.set(x, b.top + BORDER);
      p.view.alpha = look.alpha;
      p.ink.position.set(0, 0); p.ink.width = w; p.ink.height = h;
      if (p.tex && pr) {
        const src = pr.tex.source;
        const f = comboFrame(src.width, src.height, w, h, pr.fx, pr.fy, look.slide, p.dir);
        const fr = p.tex.frame;
        if (fr.x !== f.x || fr.y !== f.y || fr.width !== f.w || fr.height !== f.h) {
          fr.x = f.x; fr.y = f.y; fr.width = f.w; fr.height = f.h;
          p.tex.update();
        }
        p.face.position.set(0, 0); p.face.width = w; p.face.height = h;
        p.face.visible = true;
      } else p.face.visible = false;
      // Mép trong (phía giữa màn) rách nét mực, chỉ màu của cặp chạy dọc ngay trong mép.
      const inner = p.dir > 0 ? w : 0;
      p.rim.anchor.set(EDGE_SOLID, 0);
      p.rim.position.set(inner, 0);
      p.rim.scale.set(1, 1);
      p.rim.width = 36; p.rim.height = h;
      if (p.dir < 0) p.rim.scale.x *= -1;
      p.line.position.set(inner - (p.dir > 0 ? 7 : -5), h * 0.06);
      p.line.width = 2; p.line.height = h * 0.88; p.line.alpha = 0.9;
    }
    // Chữ "Hợp Kích" nhỏ ở mép trên băng, tên cặp to trên dải màu, sub nhỏ bên dưới.
    setSize(this.tag, Math.max(12, Math.round(b.subSize * 0.9)));
    this.tag.position.set(sw / 2, b.top + b.h * 0.1);
    this.tag.alpha = look.nameA * 0.9;
    const n = this.name;
    setSize(n, b.nameSize);
    n.scale.set(1);
    const fit = Math.min(1, (sw - 32) / Math.max(1, n.width));
    n.scale.set(fit * look.nameS);
    n.position.set(sw / 2, b.nameY);
    n.alpha = look.nameA;
    const nw = n.width / Math.max(0.01, look.nameS);
    const sashW = Math.min(sw - 16, nw + b.nameSize * 0.9) * Math.max(0.02, look.sash);
    const sashH = b.nameSize * 0.82;
    this.sash.anchor.set(0.5);
    this.sash.position.set(sw / 2, b.nameY + b.nameSize * 0.04);
    this.sash.width = sashW; this.sash.height = sashH;
    this.sash.alpha = look.nameA * 0.92;
    for (const [sp, dir] of [[this.sashL, -1], [this.sashR, 1]] as const) {
      sp.position.set(sw / 2 + dir * sashW / 2, this.sash.y);
      sp.width = sashH * 0.5; sp.height = sashH;
      sp.alpha = this.sash.alpha;
    }
    const u = this.sub;
    setSize(u, b.subSize);
    if (u.style.wordWrapWidth !== sw - 40) u.style.wordWrapWidth = sw - 40;
    u.position.set(sw / 2, b.nameY + sashH * 0.62);
    u.alpha = look.nameA;
  }
}
