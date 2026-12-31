// Biểu tượng trạng thái trên đầu tướng: choáng, câm lặng (control cũ) và các StatusKind của sim. Vẽ bằng
// Graphics, mỗi loại một GraphicsContext dựng một lần. BattleView gọi bakeStatusIcons lúc dựng trận để
// nướng cả 16 loại vào một atlas texture (độ phân giải 3), mỗi icon là một Sprite. Graphics của icon có trên 400 đỉnh nên
// Pixi không gộp batch: mỗi icon một draw call và cắt đôi batch thanh máu (đỉnh 31 draw call ở). Chưa nướng (trang
// không có renderer) thì vẫn dùng Graphics như cũ.
// Một hàng (trước là 3 cái một hàng, 2 hàng); sắp theo độ quan trọng: khống chế trước, rồi miễn, khiên, sát thương theo thời gian.
// Hạn của từng loại đến từ sự kiện status (until; until <= time là bị xóa) và Hit control; còn dưới 1 giây thì nhấp nháy.
// Tăng giảm chỉ số (buff Công, Thủ, Tốc...) có icon riêng theo chỉ số: hình chỉ số, vòng và mũi tên góc ngọc khi tăng, son
// khi giảm. UnitView đọc thẳng sim.buffs mỗi khung (sync), không qua sự kiện, nên giải trừ hay hết hạn là icon mất ngay.
// Hình lấy từ sheet (statusSheet.ts), đặt trên đĩa mực
// có vòng màu của loại; chỉ số thì hình chỉ số cộng mũi tên xanh lên, đỏ xuống ở góc. Cỡ 16 px, một hàng giữa thanh máu,
// số cái theo bề rộng thanh (4 cái với thanh 64, boss nhiều hơn). Sheet nạp trong getApp (loadStatusSheet); chưa có sheet thì
// về hình vẽ Graphics cũ bên dưới.
import { Assets, Container, Graphics, GraphicsContext, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Renderer } from 'pixi.js';
import type { StatKey, StatusKind } from '@nxt/sim';
import { assetUrl } from '../assets/url';
import { PAL } from './palette';
import { SHEET_IDS, STATUS_SHEET, STATUS_SHEET_CELL, STATUS_SHEET_COLS } from './statusSheet';
import type { SheetId } from './statusSheet';

export type StatIconKind = `up_${StatKey}` | `dn_${StatKey}`;
export type IconKind = StatusKind | 'stun' | 'silence' | StatIconKind;
/** Loại có màu riêng trong STATUS_COLOR (không tính icon chỉ số). */
export type StatusIconKind = Exclude<IconKind, StatIconKind>;

/** Chỉ số có icon tăng giảm, theo thứ tự hiện. */
export const STAT_ICON_KEYS: StatKey[] = ['atk', 'def', 'spd', 'crit', 'dodge', 'hp', 'rageGain'];

/** Cỡ hiện (px logic): một hàng 4 cái vừa thanh máu 64 của tướng. Hình vẽ theo khung 28 rồi co lại. */
export const ICON_SIZE = 16;
const DRAW = 28;
const GAP = 1;
/** Hàng icon được phép rộng hơn thanh máu một chút mỗi bên. */
const OVERHANG = 4;
const STAT_UP = 0x9fd6a4;
const STAT_DOWN = 0xe0664e;
const INK = PAL.outline;

/** Thứ tự hiện: cái đứng trước được chỗ trước khi hàng đầy. */
const ORDER: IconKind[] = [
  'stun', 'silence', 'charm', 'taunt', 'immune', 'stealth', 'shield', 'burn', 'poison', 'slow', 'mark',
  'ccImmune', 'reduce', 'reflect', 'lifesteal', 'empower',
  ...STAT_ICON_KEYS.flatMap(k => [`dn_${k}`, `up_${k}`] as StatIconKind[])
];
const KNOWN = new Set<IconKind>(ORDER);

/**
 * Màu viền và hình của từng loại, dùng chung cho chữ bay khi trạng thái mới vào (tông Sơn Thủy, palette.ts): hiệu ứng tốt
 * họ ngọc, xấu họ son, khống chế họ mận, khiên sương xám lam, độc lục rêu, choáng kim nhũ. Bản sáng của token để chữ đọc
 * được trên nền tối (tương phản với night từ 4,5), viền mực lo nền sáng; hai loại gần nhau nhất vẫn lệch ΔE trên 10
 * (palette.test.ts).
 */
export const STATUS_COLOR: Record<StatusIconKind, number> = {
  stun: 0xe6cb84, silence: 0xa597d4, charm: 0xc995c0, taunt: 0xc4708a, immune: 0x7fd0b4, stealth: PAL.muted,
  shield: 0xbfd2d8, burn: 0xe58a5c, poison: 0x9fae5c, slow: 0x86a3cf, mark: 0xe0664e, ccImmune: PAL.ngoc,
  reduce: 0xa6cdb8, reflect: 0xcfe6da, lifesteal: 0xd9707a, empower: 0x9ccf86
};

export const STATUS_LABEL: Record<StatusIconKind, string> = {
  stun: 'Choáng', silence: 'Câm lặng', charm: 'Mê hoặc', taunt: 'Khiêu khích', immune: 'Miễn thương', stealth: 'Ẩn thân',
  shield: 'Khiên', burn: 'Thiêu', poison: 'Trúng độc', slow: 'Chậm', mark: 'Ghi tên', ccImmune: 'Miễn khống chế',
  reduce: 'Giảm thương', reflect: 'Phản đòn', lifesteal: 'Hút máu', empower: 'Cường hóa'
};

let contexts: Map<IconKind, GraphicsContext> | null = null;

function line(g: GraphicsContext, pts: number[], color: number, width: number) {
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.stroke({ color, width, cap: 'round', join: 'round' });
}

/** Nét có viền tối: vẽ nét đen dày trước rồi nét màu, giống viền dày của art. */
function inked(g: GraphicsContext, pts: number[], color: number, width: number) {
  line(g, pts, INK, width + 2.5);
  line(g, pts, color, width);
}

function drop(g: GraphicsContext, color: number) {
  g.moveTo(0, -10).bezierCurveTo(4, -4, 8, 0, 8, 4).bezierCurveTo(8, 10, -8, 10, -8, 4).bezierCurveTo(-8, 0, -4, -4, 0, -10)
    .fill(color).stroke({ color: INK, width: 1.5 });
  g.ellipse(-3, 3, 1.6, 2.6).fill({ color: 0xffffff, alpha: 0.75 });
}

function shieldShape(g: GraphicsContext, color: number) {
  g.poly([0, -10, 8.5, -6.5, 7.5, 3, 0, 10, -7.5, 3, -8.5, -6.5]).fill(color).stroke({ color: INK, width: 1.5 });
}

const GLYPH: Record<StatusIconKind, (g: GraphicsContext, c: number) => void> = {
  stun: (g, c) => {
    // Sao quay quanh đầu: quỹ đạo elip và ba ngôi sao.
    g.ellipse(0, 1, 10, 4.5).stroke({ color: c, width: 1.5, alpha: 0.7 });
    for (const [x, y, r] of [[-7, 2, 4], [0, -4, 5.5], [7, 2, 4]] as const) {
      g.star(x, y, 5, r, r * 0.45).fill(c).stroke({ color: INK, width: 1.2 });
    }
  },
  silence: (g, c) => {
    g.roundRect(-9, -8, 18, 13, 5).fill(c).stroke({ color: INK, width: 1.5 });
    g.poly([-4, 4.5, -7, 10, 1, 4.5]).fill(c);
    inked(g, [-8, 8, 8, -8], PAL.son, 2.6);
  },
  charm: (g, c) => {
    g.moveTo(0, 9).bezierCurveTo(-13, 0, -8, -11, 0, -4).bezierCurveTo(8, -11, 13, 0, 0, 9)
      .fill(c).stroke({ color: INK, width: 1.5 });
    g.ellipse(-4, -3, 1.6, 2.4).fill({ color: 0xffffff, alpha: 0.8 });
  },
  taunt: (g, c) => {
    // Gân nổi kiểu truyện tranh: bốn nét cong quay lưng vào tâm.
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      g.moveTo(sx * 2.5, sy * 9).quadraticCurveTo(sx * 2.5, sy * 2.5, sx * 9, sy * 2.5).stroke({ color: INK, width: 5.5, cap: 'round' });
      g.moveTo(sx * 2.5, sy * 9).quadraticCurveTo(sx * 2.5, sy * 2.5, sx * 9, sy * 2.5).stroke({ color: c, width: 3, cap: 'round' });
    }
  },
  burn: (g, c) => {
    g.moveTo(0, -11).bezierCurveTo(4, -5, 9, -1, 7, 5).bezierCurveTo(5, 10, -5, 10, -7, 5).bezierCurveTo(-9, 0, -4, -3, 0, -11)
      .fill(c).stroke({ color: INK, width: 1.5 });
    g.moveTo(0, -2).bezierCurveTo(3, 1, 4, 4, 3, 6).bezierCurveTo(2, 8, -2, 8, -3, 6).bezierCurveTo(-4, 3, -2, 1, 0, -2).fill(PAL.paper2);
  },
  poison: (g, c) => {
    drop(g, c);
    g.circle(6, -7, 2).fill(c).stroke({ color: INK, width: 1 });
  },
  slow: (g, c) => {
    g.poly([-7, -8, 7, -8, 0, 0]).fill(c).stroke({ color: INK, width: 1.3 });
    g.poly([0, 0, 7, 8, -7, 8]).fill(c).stroke({ color: INK, width: 1.3 });
    inked(g, [-9, -9.5, 9, -9.5], c, 2);
    inked(g, [-9, 9.5, 9, 9.5], c, 2);
  },
  mark: (g, c) => {
    g.circle(0, 0, 7).stroke({ color: INK, width: 4.5 });
    g.circle(0, 0, 7).stroke({ color: c, width: 2.2 });
    for (const p of [[0, -11, 0, -4], [0, 4, 0, 11], [-11, 0, -4, 0], [4, 0, 11, 0]]) inked(g, p, c, 2.2);
    g.circle(0, 0, 2).fill(c);
  },
  immune: (g, c) => {
    g.circle(0, 0, 9.5).fill({ color: c, alpha: 0.18 }).stroke({ color: c, width: 2 });
    g.star(0, 0, 4, 7, 2.4).fill(0xffffff).stroke({ color: INK, width: 1 });
  },
  stealth: (g, c) => {
    // Mắt nhắm.
    inked(g, [-9, -1, -5, 3, 0, 4.5, 5, 3, 9, -1], c, 2.4);
    for (const p of [[-6, 3, -8, 7], [0, 4.5, 0, 9], [6, 3, 8, 7]]) inked(g, p, c, 2);
  },
  shield: (g, c) => {
    shieldShape(g, c);
    line(g, [-3.5, -5, -3.5, 3], 0xffffff, 1.8);
  },
  lifesteal: (g, c) => {
    drop(g, c);
    g.poly([-4, -2, -2, -2, -3, 2]).fill(0xffffff);
    g.poly([2, -2, 4, -2, 3, 2]).fill(0xffffff);
  },
  reflect: (g, c) => {
    inked(g, [-8, -4, 7, -4], c, 2.2);
    g.poly([9, -4, 4, -8, 4, 0]).fill(c).stroke({ color: INK, width: 1 });
    inked(g, [8, 4, -7, 4], c, 2.2);
    g.poly([-9, 4, -4, 0, -4, 8]).fill(c).stroke({ color: INK, width: 1 });
  },
  reduce: (g, c) => {
    shieldShape(g, c);
    inked(g, [-4, -2, 0, 2, 4, -2], 0xffffff, 1.8);
  },
  ccImmune: (g, c) => {
    // Ổ khóa: không ai khống chế được.
    g.arc(0, -2, 5, Math.PI, 0).stroke({ color: INK, width: 5 });
    g.arc(0, -2, 5, Math.PI, 0).stroke({ color: c, width: 2.6 });
    g.roundRect(-7, -2, 14, 11, 2.5).fill(c).stroke({ color: INK, width: 1.4 });
    g.circle(0, 3, 1.6).fill(INK);
  },
  empower: (g, c) => {
    g.poly([0, -10, 8.5, -1, 3, -1, 3, 9, -3, 9, -3, -1, -8.5, -1]).fill(c).stroke({ color: INK, width: 1.4 });
  }
};

/** Hình của từng chỉ số, vẽ màu ngà trong khung ±9 (chừa góc dưới phải cho mũi tên). */
const STAT_GLYPH: Record<StatKey, (g: GraphicsContext, c: number) => void> = {
  // Kiếm chéo.
  atk: (g, c) => { inked(g, [-6, 6, 7, -7], c, 2.6); inked(g, [-8, 1, -1, 8], c, 2.2); inked(g, [-6, 6, -9, 9], c, 2.4); },
  def: (g, c) => { shieldShape(g, c); line(g, [-3, -5, -3, 3], INK, 1.6); },
  // Vệt gió và mũi lao.
  spd: (g, c) => {
    for (const [x0, y, x1] of [[-10, -5, -3], [-8, 0, -1], [-10, 5, -3]] as const) inked(g, [x0, y, x1, y], c, 2);
    inked(g, [1, -6, 7, 0, 1, 6], c, 2.4);
  },
  crit: (g, c) => { g.star(-1, -1, 8, 9.5, 3.8).fill(c).stroke({ color: INK, width: 1.3 }); },
  // Lông vũ: né nhẹ như lông.
  dodge: (g, c) => {
    g.moveTo(-7, 8).bezierCurveTo(-8, -2, 0, -9, 7, -10).bezierCurveTo(6, -2, 0, 5, -7, 8).fill(c).stroke({ color: INK, width: 1.4 });
    line(g, [-7, 8, 4, -6], INK, 1.2);
  },
  // Chữ thập máu.
  hp: (g, c) => {
    g.poly([-2.5, -9, 2.5, -9, 2.5, -2.5, 9, -2.5, 9, 2.5, 2.5, 2.5, 2.5, 7, -2.5, 7, -2.5, 2.5, -9, 2.5, -9, -2.5, -2.5, -2.5])
      .fill(c).stroke({ color: INK, width: 1.4 });
  },
  // Tia sét: nộ.
  rageGain: (g, c) => { g.poly([2, -10, -6, 1, -1, 1, -3, 9, 6, -3, 1, -3]).fill(c).stroke({ color: INK, width: 1.3 }); }
};

function isStat(kind: IconKind): kind is StatIconKind { return kind.startsWith('up_') || kind.startsWith('dn_'); }

/** Màu vòng của icon: trạng thái theo STATUS_COLOR, chỉ số tăng ngọc, giảm son. */
export function iconColor(kind: IconKind): number {
  if (isStat(kind)) return kind.startsWith('up_') ? STAT_UP : STAT_DOWN;
  return STATUS_COLOR[kind];
}

/** Mọi loại icon (để nướng atlas). */
export const ALL_ICON_KINDS: IconKind[] = [...(Object.keys(STATUS_COLOR) as StatusIconKind[]), ...ORDER.filter(isStat)];

function contextFor(kind: IconKind): GraphicsContext {
  if (!contexts) contexts = new Map();
  let ctx = contexts.get(kind);
  if (!ctx) {
    ctx = new GraphicsContext();
    const c = iconColor(kind);
    // Nền tròn mực viền màu: đọc được trên cả nền sân sáng lẫn tối.
    ctx.circle(0, 0, DRAW / 2).fill({ color: INK, alpha: 0.88 }).stroke({ color: c, width: 2.4 });
    if (isStat(kind)) {
      const up = kind.startsWith('up_');
      STAT_GLYPH[kind.slice(3) as StatKey](ctx, PAL.paper2);
      // Mũi tên góc dưới phải: lên khi tăng, xuống khi giảm.
      ctx.poly(up ? [8, 2, 13, 10, 3, 10] : [8, 11, 13, 3, 3, 3]).fill(c).stroke({ color: INK, width: 1.4 });
    } else {
      GLYPH[kind](ctx, c);
    }
    contexts.set(kind, ctx);
  }
  return ctx;
}

// Hình (sheet)

/** Từng ô của sheet icon, null khi chưa nạp (hoặc nạp lỗi: dùng hình vẽ Graphics). */
let sheet: Map<SheetId, Texture> | null = null;
let sheetLoading: Promise<void> | null = null;

/** Nạp sheet icon một lần (getApp chờ trước khi dựng trận). Lỗi thì giữ hình vẽ Graphics, không ném. */
export function loadStatusSheet(): Promise<void> {
  if (sheetLoading) return sheetLoading;
  sheetLoading = Assets.load<Texture>(assetUrl(`/${STATUS_SHEET}`)).then(tex => {
    const c = STATUS_SHEET_CELL;
    sheet = new Map(SHEET_IDS.map((id, i) => [id, new Texture({
      source: tex.source, frame: new Rectangle((i % STATUS_SHEET_COLS) * c, Math.floor(i / STATUS_SHEET_COLS) * c, c, c)
    })]));
  }).catch(() => { sheet = null; });
  return sheetLoading;
}

function sheetSprite(id: SheetId, size: number, x = 0, y = 0): Sprite {
  const s = new Sprite(sheet!.get(id)!);
  s.anchor.set(0.5);
  s.width = s.height = size;
  s.position.set(x, y);
  return s;
}

/**
 * Icon dựng từ sheet: đĩa mực có vòng màu của loại, hình ở giữa. Chỉ số thì hình chỉ số lệch lên trái và mũi tên
 * (xanh lên, đỏ xuống) ở góc dưới phải. Khung DRAW như hình vẽ cũ để dùng chung chỗ nướng và cỡ hiện.
 */
function sheetIcon(kind: IconKind): Container {
  const c = new Container();
  const disc = new Graphics().circle(0, 0, DRAW / 2 - 0.5).fill({ color: INK, alpha: 0.82 }).stroke({ color: iconColor(kind), width: 2.2 });
  c.addChild(disc);
  if (isStat(kind)) {
    c.addChild(sheetSprite(kind.slice(3) as SheetId, 19, -2, -2));
    c.addChild(sheetSprite(kind.startsWith('up_') ? 'arrow_up' : 'arrow_down', 13, 7.5, 7.5));
  } else {
    c.addChild(sheetSprite(kind as SheetId, 23));
  }
  return c;
}

/** Atlas icon đã nướng (bakeStatusIcons), theo loại. */
let baked: Map<IconKind, Texture> | null = null;
/** Lần nướng trước có dùng sheet không (sheet nạp sau thì nướng lại). */
let bakedFromSheet = false;
const BAKE_PAD = 4;
const BAKE_COLS = 6;
const BAKE_RES = 3;

/**
 * Nướng mọi loại icon vào một texture (một nguồn, cùng batch với thanh máu và chữ). Gọi một lần cho renderer của trận;
 * gọi lại không làm gì (trừ khi sheet vừa có). Độ phân giải 3: icon phồng lúc vào (1,45 lần) trên màn dpr 2 vẫn nét.
 */
export function bakeStatusIcons(renderer: Renderer) {
  if (baked && (bakedFromSheet || !sheet)) return;
  const kinds = ALL_ICON_KINDS;
  const cell = DRAW + BAKE_PAD * 2;
  const root = new Container();
  kinds.forEach((k, i) => {
    const g = sheet ? sheetIcon(k) : new Graphics(contextFor(k));
    g.position.set((i % BAKE_COLS) * cell + cell / 2, Math.floor(i / BAKE_COLS) * cell + cell / 2);
    root.addChild(g);
  });
  const rows = Math.ceil(kinds.length / BAKE_COLS);
  const tex = renderer.generateTexture({ target: root, resolution: BAKE_RES, frame: new Rectangle(0, 0, BAKE_COLS * cell, rows * cell) });
  // Graphics vẽ cũ dùng context dùng chung (contextFor) nên destroy không hủy context; sprite sheet không hủy texture.
  root.destroy({ children: true });
  bakedFromSheet = !!sheet;
  baked = new Map(kinds.map((k, i) => [k, new Texture({
    source: tex.source, frame: new Rectangle((i % BAKE_COLS) * cell, Math.floor(i / BAKE_COLS) * cell, cell, cell)
  })]));
}

/**
 * Mất context WebGL (host.ts watchContext): atlas nướng về thành rỗng. Bỏ cache để BattleView sau nướng lại; icon đang hiện ở
 * trận dở dang còn trống tới trận sau. Không hủy texture cũ vì sprite đang hiện còn trỏ tới.
 */
export function resetBakedStatusIcons() {
  baked = null;
  bakedFromSheet = false;
}

function iconView(kind: IconKind): Container {
  const t = baked?.get(kind);
  if (!t) return sheet ? sheetIcon(kind) : new Graphics(contextFor(kind));
  const s = new Sprite(t);
  s.anchor.set(0.5);
  return s;
}

interface Icon { g: Container; until: number; born: number }

export class StatusIcons {
  readonly view = new Container();
  private icons = new Map<IconKind, Icon>();
  private realT = 0;
  /** Số icon tối đa một hàng, theo bề rộng thanh máu (setWidth). */
  private max = 4;

  /** Bề rộng thanh máu bên dưới: hàng icon chứa được bao nhiêu cái (ít nhất 3). */
  setWidth(barW: number) {
    this.max = Math.max(3, Math.floor((barW + OVERHANG * 2 + GAP) / (ICON_SIZE + GAP)));
  }

  /**
   * Đặt hạn cho một loại. until <= now là xóa. Trả về true khi loại này vừa xuất hiện (để hiện chữ, vòng sáng một lần).
   * Nhiều nguồn cùng loại thì giữ hạn xa nhất.
   */
  set(kind: IconKind, until: number, now: number): boolean {
    if (!KNOWN.has(kind)) return false;
    const cur = this.icons.get(kind);
    if (until <= now) { if (cur) this.drop(kind, cur); return false; }
    if (cur && cur.until > now) { cur.until = Math.max(cur.until, until); return false; }
    if (cur) { cur.until = until; cur.born = this.realT; return true; }
    const g = iconView(kind);
    this.view.addChild(g);
    this.icons.set(kind, { g, until, born: this.realT });
    return true;
  }

  /**
   * Đặt đúng hạn (không giữ hạn xa nhất như set): cho nguồn đọc thẳng từ sim mỗi khung, như tăng giảm chỉ số. until <= now
   * là xóa. Trả về true khi vừa xuất hiện.
   */
  sync(kind: IconKind, until: number, now: number): boolean {
    const cur = this.icons.get(kind);
    if (until <= now) { if (cur) this.drop(kind, cur); return false; }
    if (cur) { cur.until = until; return false; }
    return this.set(kind, until, now);
  }

  remove(kind: IconKind) {
    const cur = this.icons.get(kind);
    if (cur) this.drop(kind, cur);
  }

  has(kind: IconKind, now: number) {
    const cur = this.icons.get(kind);
    return !!cur && cur.until > now;
  }

  /** Loại này đang hiện (update mỗi khung đã bỏ cái hết hạn). Cho StatusAuras, không cần thời gian sim. */
  active(kind: IconKind) { return this.icons.has(kind); }

  clear() {
    for (const [k, i] of this.icons) this.drop(k, i);
  }

  private drop(kind: IconKind, i: Icon) {
    i.g.destroy({ children: true });
    this.icons.delete(kind);
  }

  /** Mỗi khung: bỏ cái hết hạn, xếp hàng, nhấp nháy cái sắp hết. now là thời gian sim, realDt là thời gian thật. */
  update(now: number, realDt: number) {
    this.realT += realDt;
    if (!this.icons.size) return;
    const shown: Array<[IconKind, Icon]> = [];
    for (const k of ORDER) {
      const i = this.icons.get(k);
      if (!i) continue;
      if (i.until <= now) { this.drop(k, i); continue; }
      if (shown.length < this.max) shown.push([k, i]);
      else i.g.visible = false;
    }
    const step = ICON_SIZE + GAP;
    // Một hàng, canh giữa trên thanh máu.
    shown.forEach(([, i], n) => {
      i.g.visible = true;
      i.g.position.set((n - (shown.length - 1) / 2) * step, 0);
      // Vào thì phồng nhẹ rồi về cỡ thường; còn dưới 1 giây thì nhấp nháy.
      const age = this.realT - i.born;
      const s = age < 0.18 ? 1.45 - (age / 0.18) * 0.45 : 1;
      i.g.scale.set(s * ICON_SIZE / DRAW);
      const left = i.until - now;
      i.g.alpha = left < 1 && Number.isFinite(left) ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.realT * 16)) : 1;
    });
  }
}
