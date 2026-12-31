// Luật biến đổi trên sân: người chơi phải nhìn ra luật đang áp mà không rối trận.
//   - Lớp tĩnh đọc thẳng từ BattleInput.modifiers: slowZone là vòng mờ trên sân, rowSlow và người đứng trong vùng chậm có
//     dấu dưới chân kèm vệt khi di chuyển, ultLock là ổ khóa cạnh thanh máu của phe bị khóa (rung khi nộ đầy, vỡ ra lúc tới
//     giây until), ultPower là nhãn nhỏ và mũi tên đi kèm lúc phe đó tung tuyệt kỹ.
//   - Sự kiện có nhịp (pulse thorns, escalate, hazard): BattleView gọi pulse() trước khi áp kết quả, hàm vẽ phần riêng của
//     luật và trả cách BattleView áp các hit còn lại.
//   - Bảng luật đầu trận (RulesBoard): tên và câu luật từ modifierText, hiện khoảng 1,5 giây rồi thu về góc, chạm để bỏ qua.
//   -: luật boss đổi giữa trận (sự kiện rules: startModifiers, pha boss, hết hạn). rules thêm, gỡ đúng các lớp trên như
//     luật đầu trận (vùng chậm hiện dần, mờ dần; dấu hàng chậm; ổ khóa; nhãn tuyệt kỹ), nhãn "Luật mới", "Gỡ luật", "Hết luật"
//     giữa sân; LiveRulesChip là thẻ HUD liệt kê luật boss đang chạy (đếm ngược khi có hạn), nằm dưới thẻ bảng luật đầu trận.
// Mọi thứ dùng atlas VFX và pool của FxStage (hạt có priority 0, nhường hiệu ứng đòn đánh khi chạm trần), lớp riêng chỉ có
// vài sprite dưới chân và ổ khóa, nên không thêm draw call đáng kể (đo).
import { BitmapFont, BitmapText, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { FederatedPointerEvent } from 'pixi.js';
import type { Modifier, RuleEntry, SimEvent, SimUnit, StatKey } from '@nxt/sim';
import { eliteTextOf, modifierText } from '@nxt/data';
import type { UnitView } from '../UnitView';
import type { FxStage } from './FxStage';
import { vfx } from './atlas';
import { PAL, TEXT, css } from '../palette';

/**
 * Màu theo luật, tông Sơn Thủy (palette.ts, cùng họ với icon trạng thái): chậm lam xám, phản đòn son cam, lạm phát mận hồng,
 * sân độc lục rêu, khóa tuyệt kỹ sương xám lam, tăng kim nhũ, giảm mận. Pulse dùng chung bảng này (BattleView.PULSE_COLOR).
 */
export const MOD_COLOR = {
  slow: 0x86a3cf,
  thorns: 0xe58a5c,
  escalate: 0xc995c0,
  hazard: TEXT.moss,
  lock: TEXT.mist,
  buff: TEXT.gold,
  nerf: TEXT.man
} as const;

/** Font riêng cho chữ luật (tên, câu mô tả, nhãn trên sân): ký tự lấy từ text/elite.vi.json nên không đụng font chung. */
export const FONT_RULES = 'nxt-rules';
/** Tiêu đề bảng luật: bút lông Protest Riot (như title-brush), host.ts đã nạp font trước khi vào trận. */
const FONT_RULES_TITLE = 'nxt-rules-title';
const RULES_TITLE = 'Luật trận';
const LABELS = 'Luật trận Chạm để bỏ qua Hết bảo trì Tuyệt kỹ Bảo Trì Luật mới Gỡ luật Hết luật Luật boss giây x0123456789 +-%.,:!?()';
let fontReady = false;

function ensureFont() {
  if (fontReady) return;
  fontReady = true;
  const t = eliteTextOf();
  const parts: string[] = [LABELS, t.name, t.both, ...t.sides, ...t.rows, ...Object.values(t.stats)];
  for (const m of Object.values(t.modifiers)) parts.push(m.name, m.nameDown ?? '', m.desc, m.quip ?? '');
  const set = new Set<string>();
  for (const p of parts) for (const ch of p) { set.add(ch); set.add(ch.toUpperCase()); set.add(ch.toLowerCase()); }
  BitmapFont.install({
    name: FONT_RULES,
    style: { fontFamily: '"Baloo 2", system-ui, sans-serif', fontSize: 34, fontWeight: '800', fill: '#ffffff', stroke: { color: css(PAL.outline), width: 6, join: 'round' } },
    chars: [...set].join(''), resolution: 2, padding: 4
  });
  const title = new Set<string>();
  for (const ch of RULES_TITLE) { title.add(ch); title.add(ch.toUpperCase()); title.add(ch.toLowerCase()); }
  BitmapFont.install({
    name: FONT_RULES_TITLE,
    style: { fontFamily: '"Protest Riot", "Baloo 2", system-ui, sans-serif', fontSize: 40, fill: '#ffffff', stroke: { color: css(PAL.outline), width: 7, join: 'round' }, letterSpacing: 1 },
    chars: [...title].join(''), resolution: 2, padding: 4
  });
}

let lockTex: Texture | null = null;
/** Ổ khóa vẽ bằng canvas một lần: thân trắng (tô màu bằng tint), viền đen dày, lỗ khóa tối. */
function lockTexture(): Texture {
  if (lockTex) return lockTex;
  const c = document.createElement('canvas');
  c.width = 48; c.height = 56;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  g.strokeStyle = '#0b1110'; g.lineWidth = 11;
  g.beginPath(); g.arc(24, 22, 11, Math.PI, 0); g.lineTo(35, 28); g.moveTo(13, 22); g.lineTo(13, 28); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 5;
  g.beginPath(); g.arc(24, 22, 11, Math.PI, 0); g.lineTo(35, 28); g.moveTo(13, 22); g.lineTo(13, 28); g.stroke();
  g.fillStyle = '#0b1110';
  g.beginPath(); g.roundRect(4, 25, 40, 28, 7); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.roundRect(8, 29, 32, 20, 4); g.fill();
  g.fillStyle = '#0e1413';
  g.beginPath(); g.arc(24, 36, 4, 0, Math.PI * 2); g.fill();
  g.fillRect(22, 37, 4, 8);
  lockTex = Texture.from(c);
  return lockTex;
}

let arrowTex: Texture | null = null;
/** Mũi tên chỉ lên, thân trắng (tô màu bằng tint), viền đen dày: tăng chỉ số đi lên, Nerf lật xuống. */
function arrowTexture(): Texture {
  if (arrowTex) return arrowTex;
  const c = document.createElement('canvas');
  c.width = 36; c.height = 44;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(18, 4); g.lineTo(33, 21); g.lineTo(24, 21); g.lineTo(24, 40); g.lineTo(12, 40); g.lineTo(12, 21); g.lineTo(3, 21); g.closePath();
  g.strokeStyle = '#0b1110'; g.lineWidth = 6; g.stroke();
  g.fillStyle = '#ffffff'; g.fill();
  arrowTex = Texture.from(c);
  return arrowTex;
}

/** Đơn vị trên sân như BattleView giữ (Slot có đủ hai trường này). */
export interface ModUnit { view: UnitView; sim: SimUnit }

export interface ModWorld {
  unit(uid: string): ModUnit | undefined;
  units(): readonly ModUnit[];
}

/** Cách BattleView áp các hit của một pulse sau khi ModifierFx đã vẽ phần riêng. */
export type PulseStyle =
  /** Như cũ: applyHit từng hit với màu của luật. */
  | 'default'
  /** Sát thương kiểu độc (chớp nhẹ, số nhỏ màu độc): Sân Độc. */
  | 'poison'
  /** Hit buff đã vẽ đủ ở đây (mũi tên, nhãn chung), chỉ áp các hit khác. */
  | 'skipBuff';

/** Giảm chuyển động: hệ điều hành bật, hoặc một tổ tiên của canvas có data-reduced-motion (trang thử, cài đặt game). */
export function reducedMotion(el?: Element | null) {
  if (el?.closest('[data-reduced-motion]')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface Mark { u: ModUnit; ring: Sprite; row: boolean; acc: number; on: boolean }
/** id: id luật boss đã thêm ổ khóa (0 là luật gốc). */
interface Lock { u: ModUnit; s: Sprite; until: number; broken: boolean; t: number; id: number }
/** fade: hệ số hiện (luật boss hiện dần, gỡ thì mờ dần rồi hủy); out: đang gỡ. */
interface Zone { m: Extract<Modifier, { kind: 'slowZone' }>; disk: Sprite; ring: Sprite; acc: number; fade: number; out: boolean }
interface Label { txt: BitmapText; t: number; dur: number; vy: number; live: boolean }
interface Arrow { s: Sprite; t: number; delay: number; dur: number; vy: number; live: boolean }

const STAT_PCT = new Set<StatKey>(['hp', 'atk', 'def', 'spd', 'crit', 'dodge']);
const fmtStat = (stat: StatKey, v: number) => {
  const sign = v < 0 ? '-' : '+';
  return STAT_PCT.has(stat) ? `${sign}${Math.round(Math.abs(v) * 100)}%` : `${sign}${Math.round(Math.abs(v))}`;
};

export class ModifierFx {
  /** Dưới con rối (sau lớp ground của FxStage): vùng chậm, dấu chậm dưới chân. Blend add. */
  readonly under = new Container();
  /** Trên thanh máu: ổ khóa tuyệt kỹ, nhãn luật. */
  readonly over = new Container();
  readonly mods: readonly Modifier[];
  private zones: Zone[] = [];
  private rowSlow: Array<Extract<Modifier, { kind: 'rowSlow' }>> = [];
  private ultPower: Array<Extract<Modifier, { kind: 'ultPower' }>> = [];
  private ultLock: Array<Extract<Modifier, { kind: 'ultLock' }>> = [];
  private marks: Mark[] = [];
  private locks: Lock[] = [];
  private labels: Label[] = [];
  private arrowPool: Arrow[] = [];
  private escCount = new Map<string, number>();
  private lastThorns = new Map<string, number>();
  private lockSaid = new Set<number>();
  /** Luật boss đang chạy theo id (sự kiện rules), và id của từng luật (luật gốc không có). */
  private live = new Map<number, Modifier>();
  private idOf = new Map<Modifier, number>();
  private now = 0;
  private clock = 0;
  private opened = false;
  private ended = false;

  constructor(mods: readonly Modifier[], private fx: FxStage, private world: ModWorld, private reduced = false) {
    this.mods = mods;
    if (mods.length) ensureFont();
    for (const m of mods) {
      if (m.kind === 'slowZone') this.addZone(m, 1);
      if (m.kind === 'rowSlow') this.rowSlow.push(m);
      if (m.kind === 'ultPower') this.ultPower.push(m);
      if (m.kind === 'ultLock') this.ultLock.push(m);
    }
    for (let i = 0; i < 8; i++) {
      const txt = new BitmapText({ text: ' ', style: { fontFamily: FONT_RULES, fontSize: 34 } });
      txt.anchor.set(0.5, 1); txt.visible = false;
      this.over.addChild(txt);
      this.labels.push({ txt, t: 0, dur: 1, vy: 0, live: false });
    }
    if (mods.some(m => m.kind === 'escalate' || m.kind === 'ultPower')) this.ensureArrows();
  }

  private ensureArrows() {
    if (this.arrowPool.length) return;
    for (let i = 0; i < 24; i++) {
      const s = new Sprite(arrowTexture());
      s.anchor.set(0.5); s.visible = false;
      this.over.addChild(s);
      this.arrowPool.push({ s, t: 0, delay: 0, dur: 1, vy: 0, live: false });
    }
  }

  private addZone(m: Extract<Modifier, { kind: 'slowZone' }>, fade: number) {
    const disk = new Sprite(vfx('glow'));
    disk.anchor.set(0.5); disk.blendMode = 'add'; disk.tint = MOD_COLOR.slow;
    disk.position.set(m.x, m.y); disk.scale.set(m.r / 30); disk.alpha = 0.22 * fade;
    const ring = new Sprite(vfx('ring'));
    ring.anchor.set(0.5); ring.blendMode = 'add'; ring.tint = MOD_COLOR.slow;
    ring.position.set(m.x, m.y); ring.scale.set(m.r / 52); ring.alpha = 0.55 * fade;
    this.under.addChild(disk, ring);
    this.zones.push({ m, disk, ring, acc: 0, fade, out: false });
  }

  /** Có luật (gốc hoặc boss đang chạy) cần lớp trên sân. */
  get active() { return this.mods.length > 0 || this.live.size > 0; }

  /** Gọi khi BattleView tạo hình cho một đơn vị (đầu trận hoặc spawn). */
  attach(u: ModUnit) {
    if (!this.active || u.sim.gate) return;
    const real = !u.sim.temp && !u.sim.wave;
    const row = real && this.rowSlow.some(m => m.side === u.sim.side && m.row === Math.floor(u.sim.cell / 3));
    if (row || this.zones.length) {
      const ring = new Sprite(vfx('ringSoft'));
      ring.anchor.set(0.5); ring.blendMode = 'add'; ring.tint = MOD_COLOR.slow; ring.visible = false;
      this.under.addChild(ring);
      this.marks.push({ u, ring, row, acc: 0, on: false });
    }
    // Đơn vị sinh giữa trận (triệu hồi) cũng bị khóa như phe mình, nhưng chỉ tướng có tuyệt kỹ mới cần dấu.
    const lock = this.ultLock.find(m => m.side === u.sim.side && m.until > this.now);
    if (lock) this.addLock(u, lock);
  }

  private addLock(u: ModUnit, m: Extract<Modifier, { kind: 'ultLock' }>) {
    if (!u.view.def.ultimate || !u.view.acts || u.sim.gate) return;
    const s = new Sprite(lockTexture());
    s.anchor.set(0.5); s.tint = MOD_COLOR.lock; s.scale.set(0.62);
    this.over.addChild(s);
    this.locks.push({ u, s, until: m.until, broken: false, t: 0, id: this.idOf.get(m) ?? 0 });
  }

  /** Dấu dưới chân: cập nhật cờ hàng chậm, thêm dấu cho người chưa có khi giờ đã có vùng chậm hay hàng chậm (luật boss). */
  private refreshMarks() {
    for (const u of this.world.units()) {
      if (u.sim.gate) continue;
      const real = !u.sim.temp && !u.sim.wave;
      const row = real && this.rowSlow.some(m => m.side === u.sim.side && m.row === Math.floor(u.sim.cell / 3));
      const mk = this.marks.find(x => x.u === u);
      if (mk) { mk.row = row; continue; }
      if (!row && !this.zones.length) continue;
      const ring = new Sprite(vfx('ringSoft'));
      ring.anchor.set(0.5); ring.blendMode = 'add'; ring.tint = MOD_COLOR.slow; ring.visible = false;
      this.under.addChild(ring);
      this.marks.push({ u, ring, row, acc: 0, on: false });
    }
  }

  /** Sự kiện rules: gỡ rồi thêm luật boss, vẽ như luật đầu trận, nhãn giữa sân. */
  rules(e: Extract<SimEvent, { t: 'rules' }>) {
    ensureFont();
    // Mỗi luật một dòng nhãn giữa sân (gỡ trước, thêm sau), xếp từ trên xuống.
    const lines: Array<[string, number]> = [];
    const gone = e.reason === 'expire' ? 'Hết luật' : 'Gỡ luật';
    for (const id of e.remove ?? []) {
      const m = this.live.get(id);
      if (!m) continue;
      this.live.delete(id);
      this.drop(m, id);
      // Ổ khóa vỡ đã có nhãn "Hết bảo trì" riêng.
      if (m.kind !== 'ultLock') lines.push([`${gone}: ${modifierText(m).name}`, PAL.muted]);
    }
    for (const r of e.add ?? []) {
      this.live.set(r.id, r.mod);
      this.idOf.set(r.mod, r.id);
      this.take(r);
      lines.push([`Luật mới: ${modifierText(r.mod).name}`, PAL.gold]);
    }
    // Luật vào, ra theo pha đã có băng pha và thẻ HUD (dòng mới nhấp nháy); nhãn giữa sân chỉ cho luật hết hạn (không có băng).
    if (this.ended || e.reason !== 'expire') return;
    lines.slice(0, 5).forEach(([text, color], i) => this.label(360, 560 + i * 34, text, color, 0.62, 2));
  }

  /** Một luật boss vào sân. */
  private take(r: RuleEntry) {
    const m = r.mod;
    if (m.kind === 'slowZone') { this.addZone(m, 0); this.refreshMarks(); }
    if (m.kind === 'rowSlow') {
      this.rowSlow.push(m);
      this.refreshMarks();
      this.rowLabel(m);
    }
    if (m.kind === 'ultPower') { this.ultPower.push(m); this.ensureArrows(); }
    if (m.kind === 'escalate') this.ensureArrows();
    if (m.kind === 'ultLock') {
      this.ultLock.push(m);
      this.lockSaid.delete(m.side);
      if (m.until > this.now) for (const u of this.world.units()) if (u.sim.side === m.side && u.view.alive) this.addLock(u, m);
    }
  }

  /** Gỡ phần vẽ của một luật boss. */
  private drop(m: Modifier, id: number) {
    const cut = <T>(list: T[], x: T) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
    if (m.kind === 'slowZone') { const z = this.zones.find(q => q.m === m); if (z) z.out = true; }
    if (m.kind === 'rowSlow') { cut(this.rowSlow, m); this.refreshMarks(); }
    if (m.kind === 'ultPower') cut(this.ultPower, m);
    if (m.kind === 'ultLock') {
      cut(this.ultLock, m);
      for (const l of this.locks) if (l.id === id && !l.broken) this.breakLock(l);
    }
    if (m.kind === 'escalate') this.escCount.delete(`${m.side}:${m.stat}`);
    this.idOf.delete(m);
  }

  /** Tên Vùng Quảng Cáo một lần trên hàng bị chậm. */
  private rowLabel(m: Extract<Modifier, { kind: 'rowSlow' }>) {
    const hit = this.marks.filter(mk => mk.row && mk.u.sim.side === m.side && mk.u.view.alive && Math.floor(mk.u.sim.cell / 3) === m.row);
    if (!hit.length) return;
    const x = hit.reduce((a, mk) => a + mk.u.view.root.x, 0) / hit.length;
    const y = Math.min(...hit.map(mk => mk.u.view.root.y - mk.u.view.height));
    this.label(x, y - 36, modifierText(m).name, MOD_COLOR.slow, 0.6, 1.6);
  }

  /** Mỗi khung. dt, now là thời gian sim (đứng yên khi trận dừng). */
  update(dt: number, now: number) {
    if (this.ended) return;
    this.now = now;
    this.clock += dt;
    const k = this.reduced ? 0 : Math.sin(this.clock * 3);
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]!;
      // Luật boss: hiện dần khoảng 0,5 giây, gỡ thì mờ dần rồi hủy.
      if (z.out) {
        z.fade -= dt * 2;
        if (z.fade <= 0) {
          z.disk.destroy(); z.ring.destroy();
          this.zones.splice(i, 1);
          continue;
        }
      } else if (z.fade < 1) z.fade = Math.min(1, z.fade + dt * 2);
      z.ring.alpha = (0.5 + 0.12 * k) * z.fade;
      z.disk.alpha = (0.2 + 0.04 * k) * z.fade;
      if (z.out) continue;
      // Vài đốm xanh trôi chậm trong vùng: thấy là vùng "đặc" lại, không phải vòng trang trí.
      z.acc += dt * 2.5;
      if (z.acc >= 1 && !this.reduced) {
        z.acc -= 1;
        this.fx.sparks.burst(z.m.x, z.m.y, { count: 1, frame: 'glow', color: MOD_COLOR.slow, radius: z.m.r * 0.85, speed: [6, 20], life: [1.2, 1.8], gravity: -10, size: 0.35, size2: 0.6, fadeIn: 0.3, alpha: 0.5, priority: 0 });
      }
    }
    // Trận vừa chạy: tên Vùng Quảng Cáo hiện một lần trên hàng bị chậm, để biết dấu xanh dưới chân là gì.
    if (!this.opened && now > 0) {
      this.opened = true;
      for (const m of this.rowSlow) this.rowLabel(m);
    }
    for (const mk of this.marks) this.updateMark(mk, dt);
    for (const l of this.locks) this.updateLock(l, dt);
    for (const a of this.arrowPool) {
      if (!a.live) continue;
      if (a.delay > 0) { a.delay -= dt; if (a.delay > 0) continue; a.s.visible = true; }
      a.t += dt;
      const u = a.t / a.dur;
      a.s.y += a.vy * dt;
      a.s.alpha = u < 0.15 ? u / 0.15 : u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1;
      if (u >= 1) { a.live = false; a.s.visible = false; }
    }
    for (const lb of this.labels) {
      if (!lb.live) continue;
      lb.t += dt;
      const u = lb.t / lb.dur;
      lb.txt.y += lb.vy * dt;
      lb.txt.alpha = u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3);
      if (u >= 1) { lb.live = false; lb.txt.visible = false; }
    }
  }

  private inZone(s: SimUnit) {
    for (const z of this.zones) if (!z.out && Math.hypot(s.x - z.m.x, s.y - z.m.y) <= z.m.r) return true;
    return false;
  }

  private updateMark(mk: Mark, dt: number) {
    const v = mk.u.view, s = mk.u.sim;
    const on = v.alive && !v.gone && (mk.row || this.inZone(s));
    if (on !== mk.on) { mk.on = on; mk.ring.visible = on; }
    if (!on) return;
    const x = v.root.x, y = v.root.y;
    const p = this.reduced ? 0 : Math.sin(this.clock * 5 + x * 0.01) * 0.06;
    mk.ring.position.set(x, y + 2);
    mk.ring.scale.set(0.62 + p, (0.62 + p) * 0.36);
    mk.ring.alpha = 0.75;
    // Vệt khi di chuyển: đốm xanh rơi lại sau chân, như bị bùn kéo.
    if (s.state === 'move' || s.state === 'dash') {
      mk.acc += dt * 6;
      if (mk.acc >= 1) {
        mk.acc -= 1;
        this.fx.sparks.burst(x, y, { count: 1, frame: 'glow', color: MOD_COLOR.slow, speed: [0, 8], life: [0.45, 0.6], gravity: 0, size: 0.42, size2: 0.2, alpha: 0.7, flat: 0.3, priority: 0 });
      }
    } else mk.acc = 0;
  }

  private updateLock(l: Lock, dt: number) {
    const v = l.u.view;
    if (l.broken) return;
    if (!v.alive || v.gone) { l.s.visible = false; return; }
    l.s.visible = true;
    if (this.now >= l.until) { this.breakLock(l); return; }
    l.t += dt;
    // Nộ đầy mà bị khóa: ổ khóa rung, để người chơi hiểu vì sao tuyệt kỹ chưa ra.
    const full = l.u.sim.rage >= 100;
    const shake = full && !this.reduced ? Math.sin(l.t * 40) * 2.5 : 0;
    const pop = full && !this.reduced ? 0.06 * (1 + Math.sin(l.t * 8)) : 0;
    l.s.position.set(v.root.x + 56 + shake, v.root.y - v.height - 16);
    l.s.scale.set(0.62 + pop);
    l.s.tint = full ? 0xffffff : MOD_COLOR.lock;
  }

  private breakLock(l: Lock) {
    l.broken = true;
    l.s.visible = false;
    const v = l.u.view;
    if (!v.alive || v.gone) return;
    const x = v.root.x + 56, y = v.root.y - v.height - 16;
    this.fx.sprites.play('ring', x, y, { tint: MOD_COLOR.lock, dur: 0.35, sx0: 0.15, sx1: 0.6, sy0: 0.15, sy1: 0.6, a0: 0.9 });
    if (!this.reduced) this.fx.sparks.burst(x, y, { count: 6, frame: 'shard', color: 0xffffff, color2: MOD_COLOR.lock, speed: [120, 300], life: [0.3, 0.55], gravity: 700, size: 0.42, size2: 0.3, randomRotation: true, spin: [4, 10], priority: 0 });
    // Một nhãn cho cả phe (người đầu tiên được mở khóa).
    if (!this.lockSaid.has(l.u.sim.side)) {
      this.lockSaid.add(l.u.sim.side);
      this.label(v.root.x, v.root.y - v.height - 40, 'Hết bảo trì', MOD_COLOR.lock, 0.8, 1.6);
    }
  }

  /**
   * Mũi tên bay lên (dir -1) hay xuống (dir 1) quanh một người: pool sprite riêng, không tính vào trần hạt, nên vẫn hiện khi
   * trận đông hạt (hạt priority 0 của luật bị cắt trước).
   */
  private arrows(v: UnitView, n: number, dir: 1 | -1, color: number) {
    if (this.reduced) return;
    for (let i = 0; i < n; i++) {
      const x = v.root.x + (i - (n - 1) / 2) * 26;
      const y = v.root.y - v.height * (dir < 0 ? 0.35 : 0.95) + (i % 2) * 14;
      const a = this.arrowPool.find(q => !q.live);
      if (!a) return;
      a.live = true; a.t = 0; a.delay = i * 0.07; a.dur = 0.7; a.vy = dir * 110;
      a.s.tint = color; a.s.rotation = dir > 0 ? Math.PI : 0; a.s.scale.set(0.8);
      a.s.position.set(x, y); a.s.alpha = 0; a.s.visible = a.delay <= 0;
    }
  }

  /** Nhãn chữ bay lên, font luật. */
  label(x: number, y: number, text: string, color: number, scale = 0.6, dur = 1.1) {
    const lb = this.labels.find(q => !q.live) ?? this.labels[0]!;
    lb.live = true; lb.t = 0; lb.dur = dur; lb.vy = this.reduced ? 0 : -40;
    lb.txt.text = text; lb.txt.tint = color; lb.txt.scale.set(scale);
    lb.txt.position.set(x, y); lb.txt.alpha = 1; lb.txt.visible = true;
  }

  /** Sự kiện attack có ult: nhãn và mũi tên nếu phe đó chịu ultPower. */
  onUlt(actor: ModUnit) {
    for (const m of this.ultPower) {
      if (m.side !== actor.sim.side) continue;
      const v = actor.view;
      const up = m.pct >= 0;
      const color = up ? MOD_COLOR.buff : MOD_COLOR.nerf;
      const name = modifierText(m).name;
      this.label(v.root.x, v.root.y - v.height - 34, `${name} ${up ? '+' : '-'}${Math.round(Math.abs(m.pct) * 100)}%`, color, 0.56, 1.2);
      this.arrows(v, 3, up ? -1 : 1, color);
      this.fx.ring(v.root.x, v.root.y, color, 0.3, 1.3, 0.4);
    }
  }

  /** Vẽ phần riêng của pulse luật, trả cách áp các hit còn lại. Luật khác (ragePulse, nguồn lạ) giữ như cũ. */
  pulse(e: Extract<SimEvent, { t: 'pulse' }>): PulseStyle {
    switch (e.source) {
      case 'thorns': this.thorns(e); return 'default';
      case 'escalate': this.escalate(e); return 'skipBuff';
      case 'hazard': this.hazard(e); return 'poison';
      default: return 'default';
    }
  }

  /** Tia phản từ người bị đánh (phe có Phản Đòn) về kẻ đánh. Sim phát pulse trước impact gây ra nó nên tìm người bị đánh qua mục tiêu. */
  private thorns(e: Extract<SimEvent, { t: 'pulse' }>) {
    for (const h of e.hits) {
      if (h.kind !== 'damage') continue;
      const atk = this.world.unit(h.target);
      if (!atk) continue;
      // Đòn đánh lan trúng nhiều người phát nhiều pulse cùng lúc: mỗi kẻ đánh một tia mỗi 0,2 giây là đủ đọc.
      const last = this.lastThorns.get(h.target) ?? -1;
      if (this.now - last < 0.2) continue;
      this.lastThorns.set(h.target, this.now);
      const victim = this.victimOf(atk);
      const a = atk.view.center();
      if (victim) {
        const b = victim.view.center();
        this.fx.lightning.strike(b.x, b.y, a.x, a.y, { color: MOD_COLOR.thorns, core: PAL.paper2, dur: 0.32, width: 11, jag: 0.16, rate: 20 });
      }
      this.label(a.x, a.y - 50, eliteTextOf().modifiers.thorns.name, MOD_COLOR.thorns, 0.5, 0.7);
      this.fx.sparks.burst(a.x, a.y, { count: 4, frame: 'shard', color: 0xffffff, color2: MOD_COLOR.thorns, speed: [120, 260], life: [0.2, 0.35], gravity: 200, size: 0.38, size2: 0.3, randomRotation: true, priority: 0 });
    }
  }

  private victimOf(atk: ModUnit): ModUnit | null {
    const t = atk.sim.target;
    if (t && t.side !== atk.sim.side) {
      const u = this.world.unit(t.uid);
      if (u) return u;
    }
    let best: ModUnit | null = null, bd = Infinity;
    for (const u of this.world.units()) {
      if (u.sim.side === atk.sim.side || !u.view.alive) continue;
      const d = Math.hypot(u.sim.x - atk.sim.x, u.sim.y - atk.sim.y);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  /** Lạm Phát: mũi tên đi lên trên từng người được cộng, một nhãn chung có số lần đã cộng dồn. */
  private escalate(e: Extract<SimEvent, { t: 'pulse' }>) {
    let sx = 0, sy = 0, n = 0, stat: StatKey | null = null, value = 0, side = 0;
    for (const h of e.hits) {
      if (h.kind !== 'buff') continue;
      const u = this.world.unit(h.target);
      if (!u) continue;
      const v = u.view;
      stat = h.stat; value = h.value; side = u.sim.side;
      this.fx.ring(v.root.x, v.root.y, MOD_COLOR.escalate, 0.3, 1.2, 0.45);
      this.arrows(v, 2, value < 0 ? 1 : -1, MOD_COLOR.escalate);
      sx += v.root.x; sy += v.root.y - v.height; n++;
    }
    if (!n || !stat) return;
    const key = `${side}:${stat}`;
    const count = (this.escCount.get(key) ?? 0) + 1;
    this.escCount.set(key, count);
    const name = eliteTextOf().modifiers.escalate.name;
    const statName = eliteTextOf().stats[stat] ?? stat;
    this.label(sx / n, sy / n - 30, `${name} x${count}: ${statName} ${fmtStat(stat, value * count)}`, MOD_COLOR.escalate, 0.6, 1.4);
  }

  /** Sân Độc: chớp độc trên nửa sân của phe chịu (cả sân khi áp hai phe), bọt bốc lên dưới chân từng người. */
  private hazard(e: Extract<SimEvent, { t: 'pulse' }>) {
    const sides = new Set<number>();
    for (const h of e.hits) {
      const u = this.world.unit(h.target);
      if (!u) continue;
      sides.add(u.sim.side);
      this.fx.ring(u.view.root.x, u.view.root.y, MOD_COLOR.hazard, 0.3, 1.25, 0.5);
      if (!this.reduced) this.fx.sparks.burst(u.view.root.x, u.view.root.y - 8, { count: 2, frame: 'bub', color: MOD_COLOR.hazard, angle: -Math.PI / 2, spread: 0.5, speed: [40, 90], life: [0.5, 0.8], gravity: -40, size: 0.6, size2: 0.9, radius: 26, priority: 0 });
    }
    if (!sides.size) return;
    // Nửa sân phe ta ở dưới (y lớn), phe địch ở trên; cả hai thì giữa sân.
    const y = sides.size === 2 ? 680 : sides.has(0) ? 920 : 430;
    const sy = sides.size === 2 ? 14 : 8;
    this.fx.groundGlow.play('glow', 360, y, { tint: MOD_COLOR.hazard, dur: 0.6, sx0: 11, sy0: sy * 0.8, sx1: 12, sy1: sy, a0: this.reduced ? 0.25 : 0.55, hold: 0.25, ease: 1 });
    this.label(360, y - 40, eliteTextOf().modifiers.hazard.name, MOD_COLOR.hazard, 0.78, 1.1);
  }

  /** Hết trận (hoặc bỏ qua): ẩn dấu dưới chân, ổ khóa, nhãn, mũi tên; vùng chậm mờ đi nhưng vẫn nằm trên sân. */
  clear() {
    this.ended = true;
    for (const lb of this.labels) { lb.live = false; lb.txt.visible = false; }
    for (const a of this.arrowPool) { a.live = false; a.s.visible = false; }
    for (const mk of this.marks) { mk.on = false; mk.ring.visible = false; }
    for (const l of this.locks) l.s.visible = false;
    for (const z of this.zones) { z.ring.alpha = 0.3; z.disk.alpha = 0.12; }
  }

  /** Số sprite đang hiện (trang thử). */
  stats() {
    let marks = 0, locks = 0;
    for (const m of this.marks) if (m.on) marks++;
    for (const l of this.locks) if (!l.broken && l.s.visible) locks++;
    return { zones: this.zones.length, marks, locks, labels: this.labels.filter(l => l.live).length };
  }
}

// Bảng luật đầu trận

const BOARD_IN = 0.25;
const BOARD_HOLD = 1.5;
const BOARD_OUT = 0.35;
const PANEL_W = 600;

/**
 * Bảng luật trong lớp cut-in (không rung, không blur): giữa màn hiện khoảng 1,5 giây (thời gian thật) rồi thu về góc trên
 * bên trái thành thẻ nhỏ chỉ ghi tên luật. Chạm bảng thì thu ngay; chạm thẻ nhỏ thì mở lại bảng (không dừng trận).
 * ready xong lúc bảng bắt đầu thu (BattleView chờ để trận chạy sau khi người chơi đã kịp đọc).
 */
export class RulesBoard {
  readonly view = new Container();
  readonly ready: Promise<void>;
  private resolveReady!: () => void;
  private board = new Container();
  private chip = new Container();
  private phase: 'in' | 'hold' | 'out' | 'chip' = 'in';
  private t = 0;
  private hold = BOARD_HOLD;
  private chipX = 0; private chipY = 0;
  private chipW = 0; private chipH = 0;
  private fit = 1;

  constructor(mods: readonly Modifier[], private reduced = false) {
    ensureFont();
    this.ready = new Promise(r => { this.resolveReady = r; });
    const texts = mods.map(m => modifierText(m));
    // Bảng lớn kiểu băng đá mực: tiêu đề bút lông ngà, mỗi luật một tên (kim nhũ) và một câu (giấy sương), dòng gợi ý chạm.
    const rows = new Container();
    let y = 0;
    const title = new BitmapText({ text: RULES_TITLE, style: { fontFamily: FONT_RULES_TITLE, fontSize: 38 } });
    title.tint = PAL.cream;
    title.anchor.set(0.5, 0); title.position.set(0, y); rows.addChild(title);
    y += 52;
    for (const t of texts) {
      const name = this.text(t.name, 40, PAL.gold);
      name.anchor.set(0.5, 0); name.position.set(0, y); rows.addChild(name);
      y += 46;
      const desc = this.text(t.desc, 27, PAL.paper2);
      desc.anchor.set(0.5, 0); desc.position.set(0, y);
      const fit = Math.min(1, (PANEL_W - 60) / Math.max(1, desc.width));
      desc.scale.set(fit);
      rows.addChild(desc);
      y += 44;
    }
    const tip = this.text('Chạm để bỏ qua', 22, PAL.muted);
    tip.anchor.set(0.5, 0); tip.position.set(0, y + 6); rows.addChild(tip);
    y += 40;
    const h = y + 40;
    this.board.addChild(panel(PANEL_W, h, PAL.son), rows);
    rows.position.set(0, -h / 2 + 22);
    this.board.eventMode = 'static';
    this.board.cursor = 'pointer';
    this.board.on('pointertap', (ev: FederatedPointerEvent) => { ev.stopPropagation(); this.collapse(); });

    // Thẻ nhỏ ở góc: chỉ tên luật, căn trái.
    const names = new Container();
    let cy = 0, cw = 0;
    for (const t of texts) {
      const n = this.text(t.name, 24, PAL.gold);
      n.anchor.set(0, 0); n.position.set(0, cy); names.addChild(n);
      cw = Math.max(cw, n.width); cy += 30;
    }
    const pw = cw + 28, ph = cy + 14;
    this.chipW = pw; this.chipH = ph;
    const bg = panel(pw, ph, PAL.son, 0.82);
    bg.position.set(pw / 2, ph / 2);
    names.position.set(14, 8);
    this.chip.addChild(bg, names);
    this.chip.eventMode = 'static';
    this.chip.cursor = 'pointer';
    this.chip.on('pointertap', (ev: FederatedPointerEvent) => { ev.stopPropagation(); this.reopen(); });
    this.chip.visible = false;

    this.view.addChild(this.chip, this.board);
    this.board.alpha = 0;
    this.board.scale.set(reduced ? 1 : 0.85);
  }

  private text(s: string, size: number, tint: number) {
    const t = new BitmapText({ text: s, style: { fontFamily: FONT_RULES, fontSize: size } });
    t.tint = tint;
    return t;
  }

  /** visW: bề rộng nhìn thấy theo đơn vị lớp cut-in; topY: mép trên màn so với tâm lớp cut-in. */
  layout(visW: number, topY: number) {
    // Dưới thanh HUD trên cùng (đồng hồ, nút tốc độ) của màn trận.
    this.chipX = -visW / 2 + 14;
    this.chipY = topY + 128;
    this.chip.position.set(this.chipX, this.chipY);
    this.fit = Math.min(1, (visW - 30) / PANEL_W);
  }

  /** Thu bảng về góc ngay (chạm, bỏ qua trận). */
  collapse() {
    if (this.phase === 'out' || this.phase === 'chip') return;
    this.phase = 'out'; this.t = 0;
    this.resolveReady();
  }

  private reopen() {
    if (this.phase !== 'chip') return;
    this.phase = 'in'; this.t = 0; this.hold = 2.2;
  }

  get state() { return this.phase; }

  /** Cao của thẻ nhỏ ở góc (thẻ luật boss đứng ngay dưới). */
  get chipHeight() { return this.chipH; }

  /** Mỗi khung, thời gian thật (giây). */
  update(dt: number) {
    this.t += dt;
    const b = this.board, f = this.fit;
    if (this.phase === 'in') {
      const u = Math.min(1, this.t / BOARD_IN);
      b.visible = true;
      b.alpha = u;
      b.position.set(0, -40);
      b.scale.set(f * (this.reduced ? 1 : 0.85 + 0.15 * easeBack(u)));
      if (u >= 1) { this.phase = 'hold'; this.t = 0; }
    } else if (this.phase === 'hold') {
      b.alpha = 1; b.scale.set(f);
      if (this.t >= this.hold) this.collapse();
    } else if (this.phase === 'out') {
      const u = Math.min(1, this.t / (this.reduced ? 0.15 : BOARD_OUT));
      const e = u * u;
      if (this.reduced) {
        b.alpha = 1 - u;
      } else {
        // Bay về góc thẻ nhỏ và co lại.
        const tx = this.chipX + this.chipW / 2, ty = this.chipY + this.chipH / 2;
        b.position.set(tx * e, -40 + (ty + 40) * e);
        b.scale.set(f * (1 - 0.8 * e));
        b.alpha = 1 - u * 0.9;
      }
      this.chip.visible = true;
      this.chip.alpha = u;
      if (u >= 1) { this.phase = 'chip'; b.visible = false; this.hold = BOARD_HOLD; }
    }
  }
}

// Thẻ luật boss đang chạy

/** born: giây sim lúc thêm (dòng mới nhấp nháy NEW_BLINK giây). */
interface LiveRow { id: number; until?: number; name: BitmapText; left: BitmapText | null; shown: number; born: number }
const NEW_BLINK = 1.6;

/**
 * Thẻ HUD luật boss đang chạy (sự kiện rules): góc trên bên trái, ngay dưới thẻ bảng luật đầu trận nếu có. Dòng đầu "Luật boss",
 * mỗi luật một dòng tên (kim nhũ), luật có hạn thêm số giây còn lại. Hết luật boss thì ẩn. Không nhận chạm, không dừng trận.
 */
export class LiveRulesChip {
  readonly view = new Container();
  private rows: LiveRow[] = [];
  private bg: Graphics | null = null;
  private body = new Container();
  private title: BitmapText;

  constructor() {
    ensureFont();
    this.title = new BitmapText({ text: 'Luật boss', style: { fontFamily: FONT_RULES, fontSize: 20 } });
    this.title.tint = PAL.muted;
    this.body.addChild(this.title);
    this.view.addChild(this.body);
    this.view.visible = false;
  }

  private text(s: string, size: number, tint: number) {
    const t = new BitmapText({ text: s, style: { fontFamily: FONT_RULES, fontSize: size } });
    t.tint = tint;
    this.body.addChild(t);
    return t;
  }

  apply(e: Extract<SimEvent, { t: 'rules' }>, now: number) {
    for (const id of e.remove ?? []) {
      const i = this.rows.findIndex(r => r.id === id);
      if (i < 0) continue;
      const r = this.rows[i]!;
      r.name.destroy(); r.left?.destroy();
      this.rows.splice(i, 1);
    }
    for (const a of e.add ?? []) {
      const name = this.text(modifierText(a.mod).name, 24, PAL.gold);
      const left = a.until !== undefined ? this.text(' ', 20, PAL.paper2) : null;
      this.rows.push({ id: a.id, until: a.until, name, left, shown: -1, born: now });
    }
    this.update(now, true);
  }

  /** Mỗi khung (giây sim): dòng mới nhấp nháy, đếm ngược, vẽ lại khung khi số đổi. */
  update(now: number, force = false) {
    let changed = force;
    for (const r of this.rows) {
      const age = now - r.born;
      r.name.tint = age < NEW_BLINK && Math.floor(age * 6) % 2 === 0 ? 0xffffff : PAL.gold;
      if (!r.left || r.until === undefined) continue;
      const s = Math.max(0, Math.ceil(r.until - now - 1e-6));
      if (s === r.shown) continue;
      r.shown = s;
      r.left.text = `${s} giây`;
      changed = true;
    }
    if (changed) this.relayout();
  }

  private relayout() {
    this.view.visible = this.rows.length > 0;
    if (!this.rows.length) return;
    let y = 28, w = this.title.width;
    for (const r of this.rows) {
      r.name.position.set(0, y);
      let rw = r.name.width;
      if (r.left) { r.left.position.set(rw + 10, y + 3); rw += 10 + r.left.width; }
      w = Math.max(w, rw);
      y += 30;
    }
    const pw = w + 28, ph = y + 12;
    this.bg?.destroy();
    this.bg = panel(pw, ph, PAL.son, 0.82);
    this.bg.position.set(pw / 2, ph / 2);
    this.view.addChildAt(this.bg, 0);
    this.body.position.set(14, 8);
  }

  /** visW, topY như RulesBoard.layout; below: phần đã chiếm phía trên (thẻ bảng luật đầu trận). */
  layout(visW: number, topY: number, below = 0) {
    this.view.position.set(-visW / 2 + 14, topY + 128 + below);
  }

  /** Hết trận: ẩn. */
  clear() { this.view.visible = false; }

  /** Số dòng đang hiện (trang thử). */
  get count() { return this.rows.length; }
}

function easeBack(u: number) {
  const c = 2.2;
  return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2);
}

/** Khung bảng kiểu băng đá mực: nền mực, viền outline, viền trong mảnh màu nhấn (son). Tâm ở (0, 0). */
function panel(w: number, h: number, accent: number, alpha = 0.9) {
  const g = new Graphics();
  g.roundRect(-w / 2, -h / 2, w, h, 14).fill({ color: PAL.ink, alpha }).stroke({ color: PAL.outline, width: 3 });
  g.roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 10).stroke({ color: accent, width: 1.5, alpha: 0.9 });
  return g;
}
