// Camera đạo diễn: nhích về cụm đông, phóng vào người tung tuyệt kỹ lúc cut-in, lùi ra khi
// nhiều tướng cùng tung (hợp kích), chậm và phóng ở đòn kết liễu; kẹp biên để không lộ mép nền; mượt bằng lerp theo thời
// gian thật. Chỉ đổi cách nhìn, không chạm sim.
// Camera giữ "tiêu điểm": điểm world nằm ở tâm ngắm (pivot) của khung nhìn, cùng tỉ lệ. Khung nhìn là khung 9:16 ở Rạp,
// cả màn ngoài Rạp (cờ dev ?director=1). Trận thường tự dựng khung theo cụm; Giữ Cổng, Săn Boss lấy camera của BattleView
// (đã bám cụm, bám boss, tránh HUD) làm mốc và chỉ nhích quanh nó. Các "cảnh" (phóng, lùi, kết liễu) đè lên khung mặc định
// trong một khoảng thời gian thật, cảnh ưu tiên cao thắng. Phần tính toán là hàm thuần ở đầu file (camera.test.ts).
import type { CamPose, DirectorCue, DirectorFrame, DirectorHost, DirectorUnit, Rect } from './types';

type Mode = DirectorFrame['mode'];

/** Vùng có nền (world): trận thường 720x1280; Giữ Cổng thêm bản soi gương dưới; Săn Boss soi gương trên và dưới. */
export interface Bounds { x0: number; x1: number; y0: number; y1: number }
/** Tiêu điểm camera: điểm world (x, y) đặt ở pivot, tỉ lệ s. */
export interface Focus { x: number; y: number; s: number }
export interface Pt { x: number; y: number }

/** Một cảnh đè lên khung mặc định. */
export interface Shot {
  kind: 'tc' | 'punch' | 'wide' | 'finish';
  /** Điểm world muốn kéo về, và mức kéo (0 giữ khung mặc định, 1 đặt điểm đúng tâm). */
  x: number; y: number; pull: number;
  /** Nhân tỉ lệ khung mặc định. */
  zoom: number;
  /** Tốc độ đuổi (1/giây) trong lúc cảnh chạy. */
  rate: number;
  /** Hết cảnh (giây theo đồng hồ camera). */
  until: number;
}

// Hằng số
/** Tốc độ đuổi khung mặc định (1/giây): chậm để cả màn không đung đưa theo từng bước chân. */
const FOLLOW = 1.8;
/** Tốc độ trả về khung mặc định sau một cảnh, và lúc tắt camera (trả về camera của BattleView). */
const RETURN = 3.2;
const RELEASE = 6;
/** Trận thường: phóng tối đa so với tỉ lệ nhỏ nhất (vừa khít nền). */
const MAX_ZOOM = 1.45;
/** Trận thường: nửa bề khung quanh cụm tối thiểu (world), để cụm hai ba người không bị phóng sát mặt. */
const MIN_HALF_W = 190;
const MIN_HALF_H = 250;
/** Bán kính đếm hàng xóm (world): đơn vị đứng giữa đám đông nặng hơn, tâm khung trôi về chỗ đánh nhau. */
const CROWD_R = 210;
/** Giữ Cổng, Săn Boss: nhích tối đa quanh mốc (world), phần nhích theo cụm, khoảng tỉ lệ so với mốc. */
const NUDGE = 60;
const NUDGE_PULL = 0.35;
const ANCHOR_ZOOM: [number, number] = [0.9, 1.4];
/** Hợp kích: số tuyệt kỹ trong cửa sổ (giây thật) thì lùi ra. */
const COMBO_N = 2;
const COMBO_WINDOW = 1.5;
/** Cảnh: [nhân tỉ lệ, mức kéo, tốc độ đuổi, giây]. */
const SHOT_PUNCH = { zoom: 1.35, pull: 0.8, rate: 7, sec: 1.15 };
const SHOT_TC = { zoom: 1.1, pull: 0.35, rate: 3.5, sec: 0.7 };
const SHOT_WIDE = { zoom: 0.8, pull: 0.4, rate: 4, sec: 1.7 };
const SHOT_FINISH = { zoom: 1.3, pull: 0.85, rate: 5, sec: 1.9 };
/** Đòn kết liễu: làm chậm trận (như BattleView.slowMo). */
const FINISH_SLOW = 0.3;
const FINISH_SLOW_MS = 1200;
/** Trần tỉ lệ của cảnh so với trần khung mặc định. */
const SHOT_HEADROOM = 1.25;
const PRIO: Record<Shot['kind'], number> = { tc: 1, punch: 2, wide: 3, finish: 4 };
/** Mốc dọc của vùng không bị HUD che (phần chiều cao màn) ở Giữ Cổng, Săn Boss, như BattleView (VIEW_TOP..VIEW_BOTTOM,
 *  BOSS_VIEW_TOP): camera của BattleView căn cụm vào giữa vùng này. Ở Rạp không có HUD nên dùng giữa khung. */
const HUD_MID: Record<Mode, number> = { normal: 0.5, defense: (0.13 + 0.82) / 2, boss: (0.18 + 0.82) / 2 };

// Hàm thuần

export function bgBounds(mode: Mode): Bounds {
  if (mode === 'defense') return { x0: 0, x1: 720, y0: 0, y1: 2560 };
  if (mode === 'boss') return { x0: 0, x1: 720, y0: -1280, y1: 2560 };
  return { x0: 0, x1: 720, y0: 0, y1: 1280 };
}

/** Khung nhìn: khung Rạp, không thì cả màn. */
export function viewRect(screen: { w: number; h: number }, frame: Rect | null): Rect {
  return frame ?? { x: 0, y: 0, w: screen.w, h: screen.h };
}

/** Tâm ngắm trong khung nhìn (px màn). Ngoài Rạp ở Giữ Cổng, Săn Boss là giữa vùng không bị HUD che. */
export function pivotOf(view: Rect, mode: Mode, theater: boolean): Pt {
  return { x: view.x + view.w / 2, y: view.y + view.h * (theater ? 0.5 : HUD_MID[mode]) };
}

export function poseOf(f: Focus, pivot: Pt): CamPose {
  return { scale: f.s, ox: pivot.x - f.x * f.s, oy: pivot.y - f.y * f.s };
}

export function focusOf(p: CamPose, pivot: Pt): Focus {
  return { x: (pivot.x - p.ox) / p.scale, y: (pivot.y - p.oy) / p.scale, s: p.scale };
}

/** Tỉ lệ nhỏ nhất để nền phủ kín khung nhìn. */
export function coverScale(view: Rect, b: Bounds): number {
  return Math.max(view.w / (b.x1 - b.x0), view.h / (b.y1 - b.y0));
}

/** Kẹp một trục: phần nhìn thấy [c - lo/s, c + hi/s] nằm trong [a, b]; nền hẹp hơn khung thì đặt giữa. */
function clampAxis(c: number, s: number, lo: number, hi: number, a: number, b: number): number {
  const min = a + lo / s, max = b - hi / s;
  if (min > max) return (a + b) / 2 + (lo - hi) / (2 * s);
  return Math.min(max, Math.max(min, c));
}

/** Kẹp tiêu điểm để không lộ mép nền trong khung nhìn (tỉ lệ giữ nguyên; nền nhỏ hơn khung thì căn giữa). */
export function clampFocus(f: Focus, view: Rect, pivot: Pt, b: Bounds): Focus {
  return {
    s: f.s,
    x: clampAxis(f.x, f.s, pivot.x - view.x, view.x + view.w - pivot.x, b.x0, b.x1),
    y: clampAxis(f.y, f.s, pivot.y - view.y, view.y + view.h - pivot.y, b.y0, b.y1)
  };
}

export interface Cluster { x: number; y: number; halfW: number; halfH: number }

/**
 * Cụm đông: trọng tâm có trọng số các đơn vị còn sống (điểm giữa thân), trọng số theo loại (tướng 1, triệu hồi và quái
 * 0,5, boss to 1,5) nhân (1 + số hàng xóm trong CROWD_R), nên tâm trôi về chỗ đông người đánh nhau. Độ bè là hai lần độ
 * lệch chuẩn có trọng số cộng nửa thân. null khi không còn ai.
 */
export function clusterOf(units: readonly DirectorUnit[]): Cluster | null {
  const alive = units.filter(u => u.alive);
  if (!alive.length) return null;
  let sw = 0, sx = 0, sy = 0, sh = 0;
  const ws: number[] = [];
  for (const u of alive) {
    let n = 0;
    for (const o of alive) if (o !== u && Math.hypot(o.x - u.x, o.y - u.y) < CROWD_R) n++;
    const w = (u.big ? 1.5 : u.hero ? 1 : 0.5) * (1 + n);
    ws.push(w);
    sw += w; sx += u.x * w; sy += (u.y - u.h / 2) * w; sh += u.h * w;
  }
  const cx = sx / sw, cy = sy / sw;
  let vx = 0, vy = 0;
  alive.forEach((u, i) => { vx += ws[i]! * (u.x - cx) ** 2; vy += ws[i]! * (u.y - u.h / 2 - cy) ** 2; });
  const halfBody = sh / sw / 2;
  return { x: cx, y: cy, halfW: 2 * Math.sqrt(vx / sw) + 60, halfH: 2 * Math.sqrt(vy / sw) + halfBody + 40 };
}

export interface TargetInput {
  mode: Mode;
  view: Rect;
  pivot: Pt;
  /** Camera BattleView đặt khung này, và tâm ngắm nó dùng (để đổi ra tiêu điểm mốc). */
  base: CamPose;
  basePivot: Pt;
  units: readonly DirectorUnit[];
  shot: Shot | null;
}

/** Đích camera khung này (đã kẹp biên). */
export function cameraTarget(i: TargetInput): Focus {
  const b = bgBounds(i.mode);
  const cover = coverScale(i.view, b);
  const c = clusterOf(i.units);
  let x: number, y: number, s: number, lo: number, hi: number;
  if (i.mode === 'normal') {
    // Trận thường: khung ôm cụm. Nhỏ nhất là vừa khít nền, nhưng không lớn hơn camera BattleView (ngoài Rạp ở màn dọc,
    // BattleView chừa sân 600 px nên có thể hở vài px mép trên dưới; giữ y như thế, kẹp sẽ căn giữa).
    lo = Math.min(cover, i.base.scale);
    hi = lo * MAX_ZOOM;
    if (c) {
      x = c.x; y = c.y;
      const fit = Math.min(i.view.w / (2 * Math.max(MIN_HALF_W, c.halfW)), i.view.h / (2 * Math.max(MIN_HALF_H, c.halfH)));
      s = Math.min(hi, Math.max(lo, fit));
    } else {
      x = (b.x0 + b.x1) / 2; y = (b.y0 + b.y1) / 2; s = lo;
    }
  } else {
    // Giữ Cổng, Săn Boss: mốc là camera BattleView; nhích một phần về cụm, không quá NUDGE.
    const a = focusOf(i.base, i.basePivot);
    x = a.x; y = a.y; s = a.s;
    if (c) {
      x += Math.max(-NUDGE, Math.min(NUDGE, (c.x - a.x) * NUDGE_PULL));
      y += Math.max(-NUDGE, Math.min(NUDGE, (c.y - a.y) * NUDGE_PULL));
    }
    lo = Math.max(cover, a.s * ANCHOR_ZOOM[0]);
    hi = Math.max(lo, a.s * ANCHOR_ZOOM[1]);
  }
  const sh = i.shot;
  if (sh) {
    x += (sh.x - x) * sh.pull;
    y += (sh.y - y) * sh.pull;
    // Cảnh phóng được vượt trần khung mặc định một chút: cụm đã sát thì cut-in vẫn thấy phóng.
    s = Math.min(hi * SHOT_HEADROOM, Math.max(lo, s * sh.zoom));
  }
  return clampFocus({ x, y, s }, i.view, i.pivot, b);
}

/** Đuổi theo đích: hệ số k = 1 - e^(-dt * rate) không phụ thuộc tốc độ khung; tỉ lệ nội suy theo log cho đều. */
export function approach(cur: Focus, t: Focus, dt: number, rate: number): Focus {
  const k = 1 - Math.exp(-Math.max(0, dt) * rate);
  return { x: cur.x + (t.x - cur.x) * k, y: cur.y + (t.y - cur.y) * k, s: cur.s * Math.exp(Math.log(t.s / cur.s) * k) };
}

/** Cảnh mới có thay cảnh đang chạy không: cảnh cũ hết giờ, hoặc cảnh mới ưu tiên bằng hoặc cao hơn. */
export function shotWins(next: Shot['kind'], cur: Shot | null, now: number): boolean {
  return !cur || cur.until <= now || PRIO[next] >= PRIO[cur.kind];
}

// Camera

export class DirectorCamera {
  private want = false;
  /** Đang trả về camera BattleView sau khi tắt (vẫn trả pose tới khi khớp, rồi null). */
  private releasing = false;
  private host: DirectorHost | null = null;
  private now = 0;
  private cur: Focus | null = null;
  private lastPose: CamPose | null = null;
  private lastPivot: Pt | null = null;
  private shot: Shot | null = null;
  private ults: { t: number; x: number; y: number }[] = [];
  /** Lúc cảnh gần nhất hết (giây camera): vừa hết thì trả về nhanh hơn tốc độ đuổi thường. */
  private lastShotEnd = -Infinity;
  private finished = false;
  /** Chiều cao từng đơn vị (để phóng vào giữa thân người tung, cue chỉ có chân). */
  private heights = new Map<string, number>();

  /**
   * Bật tắt bằng cờ: tắt thì update trả null (BattleView giữ camera của nó). Tắt giữa trận thì camera còn trôi về camera
   * BattleView trong chừng nửa giây (enabled vẫn đọc ra true trong lúc đó) rồi mới nhả, để không giật.
   */
  get enabled() { return this.want || this.releasing; }
  set enabled(on: boolean) {
    if (on === this.want) return;
    this.want = on;
    this.releasing = !on && this.cur !== null;
    if (on) { this.releasing = false; this.shot = null; this.ults.length = 0; }
  }

  attach(host: DirectorHost) { this.host = host; }
  detach() {
    this.host = null;
    this.cur = null; this.lastPose = null; this.lastPivot = null; this.shot = null; this.ults.length = 0;
    this.releasing = false; this.finished = false; this.lastShotEnd = -Infinity; this.heights.clear();
  }

  /** frame: khung Rạp đang dùng (px màn hình), null khi không ở Rạp (bố cục cả màn). */
  update(f: DirectorFrame, frame: Rect | null): CamPose | null {
    if (!this.want && !this.releasing) return null;
    const dt = Math.min(Math.max(0, f.realDt), 0.1);
    this.now += dt;
    for (const u of f.units) this.heights.set(u.uid, u.h);
    const view = viewRect(f.screen, frame);
    const pivot = pivotOf(view, f.mode, !!frame);
    // Bật giữa trận: bắt đầu từ camera BattleView. Đổi khung (vào, ra Rạp): giữ nguyên hình đang thấy, tính lại tiêu điểm.
    if (!this.cur) this.cur = focusOf(f.base, pivot);
    else if (this.lastPose && this.lastPivot && (this.lastPivot.x !== pivot.x || this.lastPivot.y !== pivot.y)) {
      this.cur = focusOf(this.lastPose, pivot);
    }
    if (this.shot && this.shot.until <= this.now) this.shot = null;

    let pose: CamPose;
    if (this.releasing) {
      const t = focusOf(f.base, pivot);
      this.cur = approach(this.cur, t, dt, RELEASE);
      pose = poseOf(this.cur, pivot);
      if (Math.abs(pose.scale - f.base.scale) < 0.002 && Math.abs(pose.ox - f.base.ox) < 0.75 && Math.abs(pose.oy - f.base.oy) < 0.75) {
        this.releasing = false;
        this.cur = null; this.lastPose = null; this.lastPivot = null;
        return null;
      }
    } else {
      const basePivot = pivotOf({ x: 0, y: 0, w: f.screen.w, h: f.screen.h }, f.mode, false);
      const t = cameraTarget({ mode: f.mode, view, pivot, base: f.base, basePivot, units: f.units, shot: this.shot });
      this.cur = clampFocus(approach(this.cur, t, dt, this.shot?.rate ?? (this.recent() ? RETURN : FOLLOW)), view, pivot, bgBounds(f.mode));
      pose = poseOf(this.cur, pivot);
    }
    this.lastPose = pose; this.lastPivot = pivot;
    return pose;
  }

  cue(c: DirectorCue) {
    if (!this.want) return;
    switch (c.t) {
      case 'start':
        this.shot = null; this.ults.length = 0; this.finished = false;
        return;
      case 'ult': {
        const y = c.y - (this.heights.get(c.uid) ?? 136) / 2;
        this.ults = this.ults.filter(u => this.now - u.t < COMBO_WINDOW);
        this.ults.push({ t: this.now, x: c.x, y });
        if (this.ults.length >= COMBO_N) {
          // Hợp kích: lùi ra, kéo nhẹ về giữa những người vừa tung.
          const mx = this.ults.reduce((a, u) => a + u.x, 0) / this.ults.length;
          const my = this.ults.reduce((a, u) => a + u.y, 0) / this.ults.length;
          this.play('wide', mx, my, SHOT_WIDE);
        } else if (c.full) this.play('punch', c.x, y, SHOT_PUNCH);
        return;
      }
      case 'tc':
        this.play('tc', c.x, c.y - (this.heights.get(c.uid) ?? 136) / 2, SHOT_TC);
        return;
      case 'down':
        if (!c.last || this.finished) return;
        // Đòn kết liễu: phóng nhẹ vào chỗ gục, trận chậm lại.
        this.finished = true;
        this.play('finish', c.x, c.y - (this.heights.get(c.uid) ?? 136) / 2, SHOT_FINISH);
        this.host?.slowMo(FINISH_SLOW, FINISH_SLOW_MS);
        return;
      case 'end':
        // Bỏ qua: không còn gì để diễn, trả về khung mặc định (cụm bên thắng).
        if (c.skipped) this.shot = null;
        return;
      default:
        return;
    }
  }

  private recent() { return this.now - this.lastShotEnd < 1.5; }

  private play(kind: Shot['kind'], x: number, y: number, p: { zoom: number; pull: number; rate: number; sec: number }) {
    if (!shotWins(kind, this.shot, this.now)) return;
    this.shot = { kind, x, y, pull: p.pull, zoom: p.zoom, rate: p.rate, until: this.now + p.sec };
    this.lastShotEnd = this.shot.until;
  }
}
