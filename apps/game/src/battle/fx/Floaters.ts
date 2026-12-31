// Số sát thương và chữ trạng thái bay lên. Chữ bút lông viền mực (FONT_FLOAT), màu theo loại,
// số lớn rút gọn với đơn vị nhỏ hơn số. Mỗi mục tiêu một cột: số mới hiện ở chân cột, số cũ trượt lên một bậc, không
// lệch ngẫu nhiên. Pool cố định cả chữ lẫn cột; chạy bằng một hàm trên gsap.ticker (theo tốc độ trận qua timeScale của
// globalTimeline), không tạo tween mỗi lần hiện.
import { BitmapText, Container } from 'pixi.js';
import gsap from 'gsap';
import { FONT_FLOAT } from '../host';
import { splitBattleNumber } from './numfmt';
import { TEXT } from '../palette';

export type FloatKind = 'dmg' | 'big' | 'crit' | 'heal' | 'info' | 'dodge' | 'bad' | 'rage' | 'total';

/**
 * tint (font trắng, viền mực giữ tối), cỡ, thời gian đọng (giây), độ bay lên (px), cỡ lúc bật ra so với cỡ cuối.
 * Màu theo tông Sơn Thủy (palette.ts TEXT): chí mạng kim nhũ, đòn lớn son, tổng tuyệt kỹ kim nhũ nhạt, xấu mận.
 */
const STYLE: Record<FloatKind, { tint: number; scale: number; life: number; rise: number; pop: number }> = {
  dmg: { tint: 0xf4ecd8, scale: 0.7, life: 0.9, rise: 34, pop: 1.35 },
  big: { tint: TEXT.son, scale: 0.84, life: 0.95, rise: 36, pop: 1.45 },
  crit: { tint: TEXT.gold, scale: 1.05, life: 1, rise: 38, pop: 1.6 },
  heal: { tint: 0x8fd772, scale: 0.72, life: 0.9, rise: 34, pop: 1.3 },
  info: { tint: 0xcfe2df, scale: 0.52, life: 0.85, rise: 30, pop: 1.2 },
  dodge: { tint: 0xffffff, scale: 0.78, life: 0.85, rise: 30, pop: 1.35 },
  bad: { tint: TEXT.man, scale: 0.56, life: 0.9, rise: 30, pop: 1.25 },
  rage: { tint: 0xf2d68c, scale: 0.48, life: 0.8, rise: 30, pop: 1.2 },
  total: { tint: TEXT.goldPale, scale: 1.4, life: 1.3, rise: 18, pop: 1.8 }
};

/** Đơn vị (Nghìn, Triệu) bằng 60% cỡ số, như mẫu video. */
const UNIT_SCALE = 0.6;
/** Chiều cao một bậc trong cột, tính ở cỡ 1 (font 48). */
const LINE = 46;
/** Số dòng tối đa mỗi cột: dòng thứ 5 trở lên đẩy dòng cũ nhất mờ đi sớm. */
const MAX_PER_COL = 4;
/** Hai lần hiện cách nhau ít hơn chừng này (px) coi là cùng một mục tiêu. Ô lưới cách 170 ngang, 130 dọc. */
const COL_DX = 60;
const COL_DY = 55;
/** Thời gian bật cỡ, phần đời giữ rõ trước khi mờ. */
const POP_T = 0.16;
const HOLD = 0.72;
/** Tổng tuyệt kỹ tự hiện khi chừng này giây (theo tốc độ trận) không có lần trúng mới. */
const TOTAL_IDLE = 0.45;
/** Đòn lớn: gấp chừng này lần mức sát thương thường gần đây. */
const BIG_RATIO = 1.9;

interface Col { x: number; y: number; items: Entry[] }

interface Entry {
  box: Container; num: BitmapText; unit: BitmapText;
  t: number; life: number; base: number; pop: number; rise: number;
  x: number; y: number; stack: number; stackTo: number; h: number;
  col: Col | null;
}

const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const backOut = (u: number) => { const c = 2.2, v = u - 1; return 1 + (c + 1) * v * v * v + c * v * v; };

export class Floaters {
  readonly view = new Container();
  private free: Entry[] = [];
  private live: Entry[] = [];
  private freeCols: Col[] = [];
  private cols: Col[] = [];
  private split = { num: '', unit: '' };
  /** Trung bình trượt của số sát thương thường, để nhận ra đòn lớn. */
  private avg = 0;
  private seen = 0;
  private total = { on: false, sum: 0, x: 0, y: 0, n: 0, idle: 0 };
  private ticking = false;

  constructor(capacity = 40) {
    for (let i = 0; i < capacity; i++) {
      const box = new Container();
      const num = new BitmapText({ text: '0', style: { fontFamily: FONT_FLOAT, fontSize: 48 } });
      const unit = new BitmapText({ text: '', style: { fontFamily: FONT_FLOAT, fontSize: 48 } });
      num.anchor.set(0, 1);
      unit.anchor.set(0, 1);
      unit.scale.set(UNIT_SCALE);
      box.addChild(num, unit);
      box.visible = false;
      this.view.addChild(box);
      this.free.push({ box, num, unit, t: 0, life: 1, base: 1, pop: 1, rise: 0, x: 0, y: 0, stack: 0, stackTo: 0, h: 0, col: null });
    }
    for (let i = 0; i < 16; i++) this.freeCols.push({ x: 0, y: 0, items: [] });
  }

  /**
   * Hiện một số hoặc chữ trên đầu mục tiêu. Chữ toàn số ("1931", "+684", "1931!") được rút gọn và tách đơn vị;
   * số sát thương thường gấp BIG_RATIO mức gần đây tự đổi sang màu đòn lớn.
   */
  show(x: number, y: number, text: string, kind: FloatKind) {
    const m = /^([+-]?)(\d+)!?$/.exec(text);
    let num = text, unit = '';
    if (m) {
      const n = Number(m[2]);
      if (kind === 'dmg' && n > 0) {
        if (this.seen >= 5 && n >= this.avg * BIG_RATIO) kind = 'big';
        else { this.avg = this.seen ? this.avg * 0.9 + n * 0.1 : n; this.seen++; }
      }
      splitBattleNumber(n, this.split);
      num = m[1] + this.split.num; unit = this.split.unit;
    }
    const e = this.spawn(num, unit, kind);
    if (!e) return;
    this.place(e, x, y);
  }

  /**
   * Tổng sát thương của một tuyệt kỹ: một số to gấp đôi số thường, vàng nhạt, ở giữa vùng nổ (x, y). Không vào cột,
   * các số nhỏ của từng lần trúng vẫn hiện quanh nó.
   */
  showTotal(x: number, y: number, amount: number) {
    if (amount <= 0) return;
    splitBattleNumber(amount, this.split);
    const e = this.spawn(this.split.num, this.split.unit, 'total');
    if (!e) return;
    e.x = x; e.y = y; e.col = null; e.stack = e.stackTo = 0;
    e.box.position.set(x, y);
  }

  /** Bắt đầu cộng dồn một tuyệt kỹ (gọi khi tuyệt kỹ bắt đầu ra đòn). */
  beginTotal() {
    const t = this.total;
    t.on = true; t.sum = 0; t.x = 0; t.y = 0; t.n = 0; t.idle = 0;
  }

  /**
   * Cộng một lần trúng của tuyệt kỹ đang dồn: (x, y) là tâm mục tiêu, để lấy tâm vùng nổ. Sau TOTAL_IDLE giây không có
   * lần trúng mới thì tổng tự hiện (endTotal), nên tuyệt kỹ nhiều nhịp trúng không cần biết lúc nào là nhịp cuối.
   */
  addTotal(x: number, y: number, amount: number) {
    const t = this.total;
    if (!t.on || amount <= 0) return;
    t.sum += amount; t.x += x; t.y += y; t.n++; t.idle = 0;
    if (!this.ticking) { gsap.ticker.add(this.tick); this.ticking = true; }
  }

  /**
   * Kết thúc tuyệt kỹ: hiện tổng ở tâm các lần trúng (cao hơn chút cho khỏi đè thân). Gọi tay hoặc để tự hiện. Chỉ trúng
   * một lần thì không hiện tổng: số của lần trúng đó đã là tổng, hiện thêm thành hai số giống nhau.
   */
  endTotal(lift = 40) {
    const t = this.total;
    if (!t.on) return;
    t.on = false;
    if (t.n > 1) this.showTotal(t.x / t.n, t.y / t.n - lift, t.sum);
  }

  private spawn(num: string, unit: string, kind: FloatKind): Entry | null {
    const e = this.free.pop();
    if (!e) return null;
    const s = STYLE[kind];
    e.num.text = num;
    e.unit.text = unit;
    e.unit.visible = unit !== '';
    e.num.tint = e.unit.tint = s.tint;
    // Căn giữa cả cụm số và đơn vị; đơn vị sát đáy như chữ "Vạn" trong mẫu.
    const gap = unit ? 3 : 0;
    const w = e.num.width + (unit ? gap + e.unit.width : 0);
    e.num.x = -w / 2;
    e.unit.x = e.num.x + e.num.width + gap;
    e.unit.y = -4;
    e.t = 0; e.life = s.life; e.base = s.scale; e.rise = reduced ? 0 : s.rise; e.pop = reduced ? 1 : s.pop;
    e.h = LINE * s.scale;
    e.box.alpha = 1;
    e.box.scale.set(e.base * e.pop);
    e.box.visible = true;
    // Chữ mới vẽ trên chữ cũ.
    this.view.addChild(e.box);
    this.live.push(e);
    if (!this.ticking) { gsap.ticker.add(this.tick); this.ticking = true; }
    return e;
  }

  /** Đưa chữ vào cột của mục tiêu gần (x, y): chèn ở chân, các dòng cũ lên một bậc bằng chiều cao dòng mới. */
  private place(e: Entry, x: number, y: number) {
    let col: Col | null = null;
    for (const c of this.cols) if (Math.abs(c.x - x) < COL_DX && Math.abs(c.y - y) < COL_DY) { col = c; break; }
    if (!col) {
      col = this.freeCols.pop() ?? null;
      if (col) { col.x = x; col.y = y; this.cols.push(col); }
    }
    e.stack = e.stackTo = 0;
    if (!col) { e.x = x; e.y = y; e.col = null; e.box.position.set(x, y); return; }
    for (const o of col.items) o.stackTo -= e.h;
    // Cột đầy: dòng cũ nhất (ở đầu mảng) bắt đầu mờ ngay.
    if (col.items.length >= MAX_PER_COL) {
      const old = col.items[0]!;
      old.t = Math.max(old.t, old.life * HOLD);
    }
    col.items.push(e);
    e.col = col; e.x = col.x; e.y = col.y;
    e.box.position.set(e.x, e.y);
  }

  private tick = (_time: number, deltaMs: number) => {
    const dt = Math.min(0.1, (deltaMs / 1000) * gsap.globalTimeline.timeScale());
    if (dt <= 0) return;
    const tot = this.total;
    // Tuyệt kỹ không trúng ai (hồi máu, buff) thì sau 3 giây thôi dồn.
    if (tot.on && (tot.idle += dt) >= (tot.n > 0 ? TOTAL_IDLE : 3)) this.endTotal();
    for (let i = this.live.length - 1; i >= 0; i--) {
      const e = this.live[i]!;
      e.t += dt;
      if (e.t >= e.life) { this.retire(e); this.live[i] = this.live[this.live.length - 1]!; this.live.pop(); continue; }
      const k = e.pop === 1 ? 1 : e.t >= POP_T ? 1 : e.pop + (1 - e.pop) * backOut(e.t / POP_T);
      e.box.scale.set(e.base * k);
      const r = Math.min(1, e.t / (e.life * 0.6));
      e.stack = reduced ? e.stackTo : e.stack + (e.stackTo - e.stack) * Math.min(1, dt * 16);
      e.box.position.set(e.x, e.y + e.stack - e.rise * (1 - (1 - r) * (1 - r)));
      const f = e.t / e.life;
      e.box.alpha = f <= HOLD ? 1 : 1 - (f - HOLD) / (1 - HOLD);
    }
    if (!this.live.length && !tot.on) { gsap.ticker.remove(this.tick); this.ticking = false; }
  };

  private retire(e: Entry) {
    e.box.visible = false;
    const col = e.col;
    if (col) {
      const i = col.items.indexOf(e);
      if (i >= 0) col.items.splice(i, 1);
      if (!col.items.length) {
        const j = this.cols.indexOf(col);
        if (j >= 0) { this.cols[j] = this.cols[this.cols.length - 1]!; this.cols.pop(); }
        this.freeCols.push(col);
      }
      e.col = null;
    }
    this.free.push(e);
  }

  /** Ngừng chạy (gọi trước khi hủy). */
  stop() {
    gsap.ticker.remove(this.tick);
    this.ticking = false;
  }

  clear() {
    for (const e of this.live) this.retire(e);
    this.live.length = 0;
    this.avg = 0; this.seen = 0; this.total.on = false;
  }
}
