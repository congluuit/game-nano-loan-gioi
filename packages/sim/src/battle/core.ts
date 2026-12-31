// Mô phỏng trận hỗn chiến thời gian thực, tất định. Tướng lao vào nhau, đánh theo nhịp tốc độ của mình, đầy nộ thì tung
// tuyệt kỹ. Bước thời gian cố định TICK; client chạy chính lớp Battle từng bước để trình diễn (đọc vị trí, nhận sự kiện),
// server chạy một mạch tới cuối để xác thực. Không dùng Math.random, Date, hay thứ tự Object không ổn định.
// File này giữ vòng lặp và vòng đời đơn vị. Phần việc tách ra:
//   targeting.ts chọn mục tiêu, movement.ts di chuyển, effects.ts áp hiệu ứng và sát thương, status.ts trạng thái theo thời gian,
//   passives.ts nội tại kích hoạt, waves.ts chế độ defense, phases.ts pha boss, modifiers.ts luật biến đổi, rules.ts luật đội hình.
// Các hàm móc (hook) dưới đây là hợp đồng giữa các module; stub trả giá trị trung tính để kết quả trận cũ không đổi.
import { Rng } from '../rng';
import { activePassives, activeSynergies, applyBonuses, colOf, hasTcSkill, heroStats, rowOf, tcCooldownOf, teamBonuses, unitStats } from '../formation';
import type {
  BattleCommand, BattleInput, BattleLog, Bonus, Content, Effect, HeroDef, PassiveEffect, SimEvent, SkillDef, StatKey, Stats, TickCommand,
  UnitInput, UnitSnap
} from '../types';
import { PERCENT_STATS } from '../types';
import {
  ATTACK_INTERVAL, ATTACK_RANGE, BODY_RADIUS, DASH_COOLDOWN, DASH_SPEED, DEFAULT_BOSS_TIME, DEFAULT_CAST, DEFAULT_MAX_TIME, HP_SCALE,
  LEAP_DELAY, MELEE_REACH, MOVE_MULT, PROJECTILE_SPEED, RAGE_PER_ATTACK, RAMP_SKIP_SEC, RANGED_REACH, RECOVER, RETARGET, ROUND_SEC,
  SELF_DEFENSE, START_RAGE, SURGE_DMG, SURGE_EVERY, SURGE_HEAL, SURGE_LEVEL, SURGE_START, TC_STAGGER, TICK, ULT_DASH_RANGE, ULT_GAP, ULT_RAGE,
  BOND_RAGE, clamp, dist, isMelee, startPos
} from './constants';
import type { Action, ComboRun, Projectile, SimUnit, TempInfo } from './state';
import { pas } from './state';
import { foesOf, highestHp, nearest, pickTarget } from './targeting';
import { advanceMotion, hold, leap, moveToward, separate, slotFor, startMotion, tickMovement } from './movement';
import { resolve } from './effects';
import { statusBlocksAction, statusBlocksUlt, statusStat, tickStatus } from './status';
import { onBattleStart, passiveStat, tickPassives } from './passives';
import { modeEnd, modeScore, modeTarget, setupMode, tickWaves } from './waves';
import { expireModifiers, healAllowed, modifierStat, setupModifiers, tickModifiers, ultLocked } from './modifiers';
import type { LiveMod } from './modifiers';
import { COMBO_KEY, comboLanded, findCombo, startCombo } from './combo';
import { petSnaps, setupPets, tickPets, withPetAura } from './pet';
import { healMult, tickKit2 } from './kit2';
import type { PetRun } from './pet';

/** Tham số sinh một đơn vị giữa trận (Battle.spawn). */
export interface SpawnSpec {
  kind: 'summon' | 'decoy' | 'wave' | 'gate';
  side: 0 | 1;
  /** Tướng gốc lấy chiêu, chỉ số, hình (client). Bỏ trống thì phải có def. */
  heroId?: string;
  /** HeroDef riêng (Cổng, bù nhìn) khi không lấy từ content. */
  def?: HeroDef;
  x: number;
  y: number;
  level: number;
  star?: number;
  boss?: boolean;
  name?: string;
  /** Ô dùng cho luật hàng, cột (mặc định ô của owner, không có thì 1). */
  cell?: number;
  owner?: SimUnit;
  /** Hết giờ (đơn vị tạm). */
  until?: number;
  /** Nhân Máu, Công, Thủ (mặc định 1). */
  statPct?: number;
  /** Máu cố định (Cổng, bù nhìn), đã là máu trong trận (không nhân HP_SCALE). */
  hp?: number;
  // Nhóm kit: tiến trình của đơn vị sinh giữa trận (trước đây luôn chưa thức tỉnh, không Siêu Việt, không bonus).
  /** Thức tỉnh: nhân chỉ số như tướng thật (awakenStatRate). Nội tại thức tỉnh chỉ bật khi def còn nội tại. */
  awakened?: boolean;
  /** Bậc Siêu Việt: nhân chỉ số (transcendMult). Đơn vị tạm không tung chiêu Siêu Việt. */
  transcend?: number;
  /** Bonus ngoài (trang bị, Thiên Thư Lục), cộng trước statPct. */
  bonus?: readonly Bonus[];
  /** Nội tại ngoài, nối sau nội tại của def như UnitInput.passives. */
  passives?: readonly PassiveEffect[];
  /** Đơn vị tạm được tự tung tuyệt kỹ (TempInfo.ult). */
  ult?: boolean;
  /** Nộ lúc hiện ra (không ghi là START_RAGE; def không có tuyệt kỹ thì luôn 0). */
  rage?: number;
}

export class Battle {
  readonly units: SimUnit[] = [];
  readonly events: SimEvent[] = [];
  readonly sides: BattleLog['sides'];
  readonly snaps: UnitSnap[];
  time = 0;
  /** Số bước đã chạy. Lệnh gửi vào lúc tick = n được áp ở đầu bước n + 1. */
  tick = 0;
  done = false;
  winner: 0 | 1 | null = null;

  // Bên trong, các module battle/ dùng chung (client không đụng)
  readonly rng: Rng;
  maxTime: number;
  projectiles: Projectile[] = [];
  nextRegen = ROUND_SEC;
  lastUltAt = -Infinity;
  out: SimEvent[] = [];
  /** Sự kiện trận pháp, duyên chờ phát ở bước đầu tiên (client chỉ nhận sự kiện qua step()). */
  opening: SimEvent[] = [];
  /** Nhóm tướng chia nộ khi một người tung tuyệt kỹ: duyên, trận pháp kiểu echo. */
  groups: Array<{ reason: 'bond' | 'formation'; members: SimUnit[]; rage: number }> = [];
  autoOn = true;
  /** Lệnh chờ áp, xếp theo tick rồi theo thứ tự gửi. */
  queue: TickCommand[] = [];
  applied: TickCommand[] = [];
  /** Đếm đơn vị sinh giữa trận để đặt uid. */
  spawnCount = 0;
  /** Bộ nhớ tự do cho chế độ, luật biến đổi (khóa do module tự đặt). */
  mem: Record<string, number> = {};
  /**
   * Luật biến đổi đang chạy (modifiers.ts): luật gốc BattleInput.modifiers rồi luật boss thêm. Thay cả mảng khi thêm, gỡ
   * (không sửa tại chỗ) để vòng duyệt đang chạy giữ bản chụp.
   */
  mods: LiveMod[] = [];
  /** Số luật boss có hạn đang chạy (0 thì expireModifiers bỏ qua ngay). */
  timedMods = 0;
  /** Phe nào được Hợp Kích (combo.ts): TeamInput.combo và nội dung có cặp. */
  readonly comboOn: readonly [boolean, boolean];
  /**
   * Linh Thú hai phe [trái, phải] (pet.ts); null khi không phe nào mang, trận chạy y như trước đây. Người tung ẩn
   * (PetRun.unit) không nằm trong units.
   */
  readonly pets: readonly [PetRun | null, PetRun | null] | null;
  /**
   * Hăng máu (constants SURGE_*): nấc hiện tại, hệ số sát thương (effects.dealDamage, thiêu độc) và hệ số hồi máu,
   * khiên (kit2.healMult, khiên ở status.ts). Trận chưa tới SURGE_START, không ai trên cấp SURGE_LEVEL, chế độ boss, defense: 0, 1, 1.
   */
  surgeLevel = 0;
  surgeDmg = 1;
  surgeHeal = 1;
  private nextSurge: number;

  constructor(readonly spec: BattleInput, readonly content: Content) {
    this.rng = new Rng(spec.seed);
    this.maxTime = spec.maxTime ?? (spec.mode === 'boss' ? DEFAULT_BOSS_TIME : DEFAULT_MAX_TIME);
    // Hăng máu chỉ ở trận đánh tới hết người (chiến dịch, đấu trường); boss tính điểm theo 60 giây, Giữ Cổng theo sóng. Chỉ khi
    // có tướng (đầu trận, hai phe) trên cấp SURGE_LEVEL.
    const m = spec.mode ?? 'campaign';
    const top = Math.max(0, ...spec.left.units.map(u => u.level), ...spec.right.units.map(u => u.level));
    this.nextSurge = (m === 'campaign' || m === 'arena') && top > SURGE_LEVEL ? SURGE_START : Infinity;
    this.sides = [summarize(spec.left.units, content, !!spec.left.synergy), summarize(spec.right.units, content, !!spec.right.synergy)];
    const anyCombo = !!content.combos?.list.length;
    this.comboOn = [anyCombo && !!spec.left.combo, anyCombo && !!spec.right.combo];
    // Hào quang Linh Thú cộng vào bonus của mọi tướng thật đầu trận (đội gốc giữ nguyên khi không có).
    this.build(withPetAura(spec.left.units, this, 0), 0, !!spec.left.synergy);
    this.build(withPetAura(spec.right.units, this, 1), 1, !!spec.right.synergy);
    this.link(spec.left.units, 0);
    this.link(spec.right.units, 1);
    this.snaps = this.units.map(u => this.snapOf(u));
    // sort ổn định nên lệnh cùng tick giữ thứ tự đã ghi.
    this.queue = (spec.inputs ?? []).map(c => ({ ...c, tick: Math.max(1, Math.floor(c.tick)) })).sort((a, b) => a.tick - b.tick);
    setupMode(this);
    setupModifiers(this);
    this.pets = setupPets(this);
  }

  get mode() { return this.spec.mode ?? 'campaign'; }

  /** Phe ta đang tự tung tuyệt kỹ hay chờ lệnh. */
  get auto() { return this.autoOn; }

  /** Nhận lệnh người chơi trong lúc trận chạy. Sim đóng dấu tick kế tiếp, áp ở đầu bước đó và ghi vào BattleLog.inputs. */
  input(cmd: BattleCommand) {
    if (this.done) return;
    const tick = this.tick + 1;
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1]!.tick > tick) i--;
    this.queue.splice(i, 0, { ...cmd, tick } as TickCommand);
  }

  private apply(c: TickCommand) {
    this.applied.push(c);
    if (c.kind === 'auto') { this.autoOn = c.on; return; }
    const u = this.units.find(x => x.uid === c.uid);
    const now = this.time;
    // Chưa đầy nộ, đã ngã, đang choáng hoặc câm lặng, hay không phải tướng phe ta: bỏ qua.
    // Luật ultLock đang khóa phe ta: lệnh bị bỏ như khi chưa đầy nộ.
    if (!u || u.side !== 0 || !u.alive || !u.skills.ultimate || u.rage < ULT_RAGE || u.stunUntil > now || u.silenceUntil > now
      || ultLocked(this, u, now)) return;
    u.ultRequested = true;
    u.holding = false;
  }

  private snapOf(u: SimUnit): UnitSnap {
    const s: UnitSnap = {
      uid: u.uid, heroId: u.def.id, name: u.name, side: u.side, cell: u.cell, level: u.level, boss: u.boss,
      maxHp: u.maxHp, hp: u.hp, rage: u.rage, stats: { ...u.base }
    };
    if (u.gate) s.spawn = 'gate';
    else if (u.wave) s.spawn = 'wave';
    else if (u.temp) { s.spawn = u.temp.kind; s.owner = u.temp.owner.uid; }
    return s;
  }

  /**
   * Chiêu theo sao: từ 4 sao tuyệt kỹ dùng bản nâng cấp nếu dữ liệu có. Tướng R không có tuyệt kỹ.
   * Chiêu Siêu Việt mở khi bậc Siêu Việt đạt progression.transcendSkill.unlock và tướng có chiêu trong dữ liệu.
   * Tướng UR có chiêu này (Chiêu Thiên Mệnh) từ 1 sao, không cần Siêu Việt.
   */
  private skillsOf(def: HeroDef, star: number, transcend = 0, ascended = false): SimUnit['skills'] {
    const tc = def.transcend && hasTcSkill(def, transcend, this.content.progression, ascended) ? def.transcend : null;
    if (!def.ultimate) return { basic: def.basic, ultimate: null, transcend: tc };
    const up = def.ultimate.upgrade;
    if (star < 4 || !up) return { basic: def.basic, ultimate: def.ultimate, transcend: tc };
    const effects: Effect[] = up.effects ?? def.ultimate.effects.map(e => (e.kind === 'damage' && up.mult ? { ...e, mult: e.mult * up.mult } : e));
    return { basic: def.basic, ultimate: { ...def.ultimate, effects }, transcend: tc };
  }

  private makeUnit(def: HeroDef, base: Stats, hp: number, o: {
    uid: string; side: 0 | 1; cell: number; level: number; star: number; awakened: boolean; boss: boolean; name: string;
    /** Bonus ngoài lúc vào trận (UnitInput.bonus, SpawnSpec.bonus), chỉ ghi lại cho bản sao chép theo. */
    bonus?: readonly Bonus[];
    x: number; y: number; temp: TempInfo | null; gate: boolean; wave: boolean;
    /** Nội tại ngoài tướng (UnitInput.passives: bộ trang bị 4 món), nối sau nội tại của tướng. */
    extra?: readonly PassiveEffect[];
    /** Bậc Siêu Việt (UnitInput.transcend), mở chiêu Siêu Việt. */
    transcend?: number;
    /** SSR đã Thăng UR (UnitInput.ascended): chiêu thứ 4 như UR. */
    ascended?: boolean;
    /** Giây hồi chiêu thứ 4 thay dữ liệu (UnitInput.tcCooldown). */
    tcCooldown?: number;
  }): SimUnit {
    const skills = this.skillsOf(def, o.star, o.transcend, !!o.ascended);
    const ts = this.content.progression.transcendSkill;
    const tc = skills.transcend;
    // Lệch lần tung đầu theo thứ tự UR cùng phe (đơn vị dựng theo ô), để đội nhiều UR không tung cùng một khung.
    const stagger = tc ? TC_STAGGER * this.units.filter(x => x.side === o.side && x.skills.transcend).length : 0;
    const u: SimUnit = {
      uid: o.uid, index: this.units.length,
      side: o.side, cell: o.cell, level: o.level, star: o.star, boss: o.boss, name: o.name, def,
      awakened: o.awakened, transcend: o.transcend ?? 0, extraBonus: o.bonus ?? [],
      melee: isMelee(def), radius: o.boss ? BODY_RADIUS * 1.4 : BODY_RADIUS,
      moveSpeed: (150 + base.spd * 0.6) * (MOVE_MULT[def.role] ?? 1),
      skills,
      // Mùa 2: nội tại đi kèm chiêu Siêu Việt (TranscendSkillDef.passives) chỉ bật khi chiêu đã mở.
      passives: [
        ...activePassives(def, { level: o.level, star: o.star, awakened: o.awakened }, this.content.progression), ...(o.extra ?? []),
        ...(tc?.passives ?? [])
      ],
      base, hp, maxHp: hp, rage: o.gate || !def.ultimate ? 0 : START_RAGE,
      buffs: [], stunUntil: 0, silenceUntil: 0, alive: true, revived: false, actions: 0, dealt: 0,
      x: o.x, y: o.y, facing: o.side === 0 ? 1 : -1, state: 'idle',
      target: null, retargetAt: 0,
      // Lệch nhịp đòn đầu theo ô để cả đội không vung cùng lúc.
      nextAttackAt: this.time + 0.1 + 0.07 * Math.max(0, o.cell),
      busyUntil: 0, action: null, motion: null, leapt: false, holding: false, holdEnd: null, dashReadyAt: 0, guard: null, guardPct: 0,
      ultRequested: false,
      home: { x: o.x, y: o.y }, statuses: [], temp: o.temp, gate: o.gate, wave: o.wave, phase: 0, lastAttacker: null,
      ults: 0, revives: 0, mem: {},
      tcFrom: this.time, tcReadyAt: tc ? this.time + (tc.first ?? ts?.first ?? 0) + stagger : Infinity,
      tcCooldown: tc ? tcCooldownOf(def, tc, o.transcend ?? 0, ts, !!o.ascended, o.tcCooldown) : 0, tcCasts: 0
    };
    this.units.push(u);
    return u;
  }

  /** synergy: đội có TeamInput.synergy thì cộng thưởng phe vào chỉ số. */
  private build(team: UnitInput[], side: 0 | 1, synergy = false) {
    // Sắp theo ô để thứ tự uid ổn định bất kể thứ tự đầu vào.
    const sorted = [...team].sort((a, b) => a.cell - b.cell);
    for (const u of sorted) {
      const def = this.content.heroes[u.heroId];
      if (!def) throw new Error(`Không có tướng ${u.heroId}`);
      const base = unitStats(u, team, this.content, synergy);
      const hp = u.maxHp !== undefined && u.maxHp > 0 ? Math.round(u.maxHp) : Math.round(base.hp * HP_SCALE);
      const p = startPos(side, u.cell);
      const unit = this.makeUnit(def, base, hp, {
        uid: `${side === 0 ? 'L' : 'R'}${u.cell}`, side, cell: u.cell, level: u.level,
        star: u.star ?? this.content.progression.starStart[def.rarity], awakened: !!u.awakened, boss: !!u.boss,
        name: u.name ?? def.name, x: p.x, y: p.y, temp: null, gate: false, wave: false, extra: u.passives, transcend: u.transcend,
        ascended: u.ascended, tcCooldown: u.tcCooldown, bonus: u.bonus
      });
      if (u.hp !== undefined && Number.isFinite(u.hp)) unit.hp = Math.min(unit.maxHp, Math.max(1, Math.round(u.hp)));
      // Nộ giữ qua trận (Mê Cung). Không ghi là START_RAGE như cũ; tướng không có tuyệt kỹ luôn 0.
      if (u.rage !== undefined && Number.isFinite(u.rage) && def.ultimate) unit.rage = clamp(u.rage, 0, ULT_RAGE);
    }
  }

  /**
   * Sinh đơn vị giữa trận: triệu hồi, bù nhìn (movement.ts), quái theo sóng, Cổng (waves.ts). Phát sự kiện spawn, thêm vào snaps.
   * Chỉ số lấy từ heroStats của tướng gốc (theo cấp, sao, thức tỉnh, Siêu Việt của spec; không cộng trận pháp, duyên), cộng bonus
   * ngoài của spec, rồi nhân statPct.
   */
  spawn(s: SpawnSpec): SimUnit {
    const def = s.def ?? (s.heroId ? this.content.heroes[s.heroId] : undefined);
    if (!def) throw new Error(`Không có tướng ${s.heroId ?? '?'} để sinh`);
    const star = s.star ?? this.content.progression.starStart[def.rarity];
    const growth = { level: s.level, star, boss: s.boss, awakened: !!s.awakened, transcend: s.transcend ?? 0 };
    let raw = heroStats(def, growth, this.content.progression);
    if (s.bonus?.length) raw = applyBonuses(raw, s.bonus);
    const k = s.statPct ?? 1;
    const base: Stats = { ...raw, hp: Math.round(raw.hp * k), atk: Math.round(raw.atk * k), def: Math.round(raw.def * k) };
    const hp = s.hp ?? Math.round(base.hp * HP_SCALE);
    const tag = { summon: 's', decoy: 'd', wave: 'w', gate: 'g' }[s.kind];
    const temp: TempInfo | null = (s.kind === 'summon' || s.kind === 'decoy') && s.owner
      ? { kind: s.kind, until: s.until ?? Infinity, owner: s.owner } : null;
    if (temp && s.ult) temp.ult = true;
    const u = this.makeUnit(def, base, hp, {
      uid: `${s.side === 0 ? 'L' : 'R'}${tag}${++this.spawnCount}`, side: s.side, cell: s.cell ?? s.owner?.cell ?? 1,
      level: s.level, star, awakened: !!s.awakened, boss: !!s.boss, name: s.name ?? def.name,
      x: clamp(s.x, 0, 720), y: clamp(s.y, 0, 1280), temp, gate: s.kind === 'gate', wave: s.kind === 'wave',
      transcend: s.transcend, bonus: s.bonus, extra: s.passives
    });
    if (s.rage !== undefined && Number.isFinite(s.rage) && def.ultimate && s.kind !== 'gate') u.rage = clamp(s.rage, 0, ULT_RAGE);
    const snap = this.snapOf(u);
    this.snaps.push(snap);
    this.emit({ t: 'spawn', time: this.time, unit: snap, x: u.x, y: u.y });
    return u;
  }

  /** Đơn vị rời sân không qua sát thương (hết giờ, vỡ). Máu về 0 để log khớp. */
  despawn(u: SimUnit, reason: 'expire' | 'broken') {
    if (!u.alive) return;
    u.alive = false;
    u.hp = 0;
    u.state = 'dead';
    u.action = null;
    u.motion = null;
    this.emit({ t: 'despawn', time: this.time, unit: u.uid, reason });
  }

  /** Nối các tướng đứng đúng hình trận pháp, đủ duyên: hiệu ứng trong trận và sự kiện mở màn cho client. */
  private link(team: UnitInput[], side: 0 | 1) {
    const mine = this.units.filter(u => u.side === side);
    const byCell = new Map(mine.map(u => [u.cell, u]));
    for (const u of mine) {
      u.holding = u.melee && u.def.role !== 'assassin' && rowOf(u.cell) === 2 && mine.some(a => rowOf(a.cell) < 2);
    }
    const { formations, bonds } = teamBonuses(team, this.content);
    for (const f of formations) {
      const shapes = f.shapes.filter(s => s.every(c => byCell.has(c))).map(s => [...s].sort((a, b) => a - b).map(c => byCell.get(c)!));
      const members = mine.filter(u => shapes.some(s => s.includes(u)));
      this.opening.push({ t: 'formation', time: 0, side, id: f.id, units: members.map(u => u.uid) });
      for (const s of shapes) {
        // Ô xếp tăng dần nên trong một cột người đứng trước luôn đứng trước trong mảng.
        if (f.live?.kind === 'guard') for (let i = 1; i < s.length; i++) { s[i]!.guard = s[i - 1]!; s[i]!.guardPct = f.live.pct; }
        if (f.live?.kind === 'echo') this.groups.push({ reason: 'formation', members: s, rage: f.live.rage });
      }
    }
    // Mùa 2 (duyên Cung Trăng): hồi máu nhận vào của cả phe nhân thêm, kit2.healMult đọc mem.
    const heal = bonds.reduce((s, b) => s + (b.healTaken ?? 0), 0);
    if (heal) this.mem[`k_heal${side}`] = heal;
    for (const b of bonds) {
      const members = mine.filter(u => b.heroes.includes(u.def.id));
      this.opening.push({ t: 'bond', time: 0, side, id: b.id, units: members.map(u => u.uid) });
      this.groups.push({ reason: 'bond', members, rage: BOND_RAGE });
    }
  }

  // Chạy

  /** Tiến một bước TICK. Trả về các sự kiện phát sinh trong bước này. */
  step(): SimEvent[] {
    this.out = [];
    if (this.done) return this.out;
    this.time = Math.round((this.time + TICK) * 1000) / 1000;
    this.tick++;
    const now = this.time;
    while (this.queue.length && this.queue[0]!.tick <= this.tick) this.apply(this.queue.shift()!);
    if (this.opening.length) {
      for (const e of this.opening) this.emit({ ...e, time: now });
      this.opening = [];
    }
    // Luật boss hết hạn gỡ trước mọi việc của bước này.
    expireModifiers(this, now);
    if (now + 1e-9 >= this.nextSurge) this.surge(now);
    if (this.tick === 1) onBattleStart(this);

    // Sóng quái tới giờ thì sinh; trạng thái hết hạn, thiêu và độc trừ máu.
    tickWaves(this, now);
    tickStatus(this, now);
    if (this.checkEnd()) return this.finish();

    // Đạn tới nơi.
    if (this.projectiles.length) {
      const arrived = this.projectiles.filter(p => p.arriveAt <= now);
      this.projectiles = this.projectiles.filter(p => p.arriveAt > now);
      for (const p of arrived) {
        // Đạn đã bắn vẫn bay tới kể cả khi người bắn vừa ngã.
        resolve(this, p.actor, p.skill, false, p.target);
        if (this.checkEnd()) return this.finish();
      }
    }

    for (const u of this.units) {
      if (!u.alive) continue;
      // Hết buff, khống chế.
      if (u.buffs.length) u.buffs = u.buffs.filter(b => b.until > now);
      // Cổng và bù nhìn không làm gì.
      if (u.gate || u.temp?.kind === 'decoy') continue;
      if (u.motion) {
        advanceMotion(u, now);
        if (u.motion) continue;
      }
      if (u.stunUntil > now || statusBlocksAction(this, u, now)) {
        if (u.action && !u.action.ult && !u.action.tc) u.action = null;   // choáng cắt ngang đòn thường đang lấy đà
        if (!u.action) { u.state = 'stunned'; continue; }
      }
      if (u.action) {
        if (now >= u.action.impactAt && u.state === 'windup') {
          this.impact(u, u.action);
          if (this.checkEnd()) return this.finish();
        }
        if (u.action && now >= u.action.endAt) { u.action = null; u.state = 'idle'; }
        else continue;
      }
      if (u.busyUntil > now) continue;
      this.think(u);
    }
    separate(this);
    // Linh Thú: tới giờ thì lấy đà, lấy đà xong thì chạm.
    if (this.pets) {
      tickPets(this, this.pets, now);
      if (this.checkEnd()) return this.finish();
    }

    if (now >= this.nextRegen && healAllowed(this)) {
      this.nextRegen += ROUND_SEC;
      for (const u of this.units) {
        const r = pas(u, 'regenInColumn');
        if (!u.alive || !r || colOf(u.cell) !== r.column || u.hp >= u.maxHp) continue;
        const hm = healMult(this, u, u);
        const amount = Math.min(Math.round(u.maxHp * r.pct * hm), u.maxHp - u.hp);
        u.hp += amount;
        this.emit({ t: 'regen', time: now, unit: u.uid, amount, hp: u.hp });
      }
    }

    // Nội tại theo thời gian, luật biến đổi, đơn vị tạm hết giờ.
    tickPassives(this, now);
    tickModifiers(this, now);
    tickMovement(this, now);
    // Mùa 2 (kit2.ts): nhịp channel, sổ ghi trả đòn.
    tickKit2(this, now);
    if (this.checkEnd()) return this.finish();

    if (now >= this.maxTime) { this.winner = 1; return this.finish(); }
    return this.out;
  }

  /**
   * Chạy tới cuối (nút bỏ qua, server). Trận đang chơi mà phe ta đang chờ lệnh thì bật lại tự động từ bước kế tiếp, lệnh đó
   * cũng được ghi. Trận chạy lại từ lệnh đã ghi (BattleInput.inputs) thì không chèn gì, để ra đúng kết quả cũ.
   */
  runToEnd() {
    if (!this.spec.inputs?.length) {
      let auto = this.autoOn;
      for (const c of this.queue) if (c.kind === 'auto') auto = c.on;
      if (!auto) this.input({ kind: 'auto', on: true });
    }
    while (!this.done) this.step();
  }

  result(): BattleLog {
    const finalHp: Record<string, number> = {};
    const finalRage: Record<string, number> = {};
    const damageDealt: Record<string, number> = {};
    for (const u of this.units) { finalHp[u.uid] = u.hp; finalRage[u.uid] = u.alive ? u.rage : 0; damageDealt[u.uid] = u.dealt; }
    const log: BattleLog = {
      seed: this.spec.seed, units: this.snaps, sides: this.sides, events: this.events,
      winner: this.winner ?? 1, duration: this.time, finalHp, finalRage, damageDealt, inputs: [...this.applied]
    };
    if (this.mode !== 'campaign') log.mode = this.mode;
    const score = modeScore(this);
    if (score) log.score = score;
    if (this.pets) {
      log.pets = petSnaps(this.pets);
      log.petDealt = [this.pets[0]?.unit.dealt ?? 0, this.pets[1]?.unit.dealt ?? 0];
    }
    return log;
  }

  emit(e: SimEvent) { this.events.push(e); this.out.push(e); }

  /** Lên một nấc hăng máu (constants SURGE_*), phát sự kiện surge. Không gọi rng. */
  private surge(now: number) {
    this.nextSurge += SURGE_EVERY;
    const n = ++this.surgeLevel;
    this.surgeDmg = 1 + SURGE_DMG * n;
    this.surgeHeal = 1 / (1 + SURGE_HEAL * n);
    this.emit({ t: 'surge', time: now, level: n, dmg: Math.round(this.surgeDmg * 100) / 100, heal: Math.round(this.surgeHeal * 100) / 100 });
  }

  /** Hết người thật (không tính đơn vị tạm, Cổng) ở một phe là phân thắng bại; chế độ có luật riêng thì modeEnd quyết. */
  checkEnd(): boolean {
    if (this.winner !== null) return true;
    const m = modeEnd(this);
    if (m !== undefined) { this.winner = m; return m !== null; }
    let l = 0, r = 0;
    for (const u of this.units) if (u.alive && !u.temp && !u.gate) { if (u.side === 0) l++; else r++; }
    if (l === 0) this.winner = 1;
    else if (r === 0) this.winner = 0;
    return this.winner !== null;
  }

  private finish(): SimEvent[] {
    this.done = true;
    for (const u of this.units) if (u.alive) { u.action = null; u.motion = null; u.state = 'idle'; }
    this.emit({ t: 'end', time: this.time, winner: this.winner ?? 1 });
    return this.out;
  }

  // Chỉ số động
  /** Chỉ số lúc này: gốc, buff, trạng thái (status.ts), nội tại (passives.ts), luật biến đổi (modifiers.ts). */
  stat(u: SimUnit, k: StatKey): number {
    const v = u.base[k];
    let pct = 0, add = 0;
    for (const b of u.buffs) {
      if (b.stat !== k) continue;
      if (PERCENT_STATS.has(k)) pct += b.value; else add += b.value;
    }
    const extra = statusStat(this, u, k) + passiveStat(this, u, k) + modifierStat(this, u, k);
    if (PERCENT_STATS.has(k)) pct += extra; else add += extra;
    return PERCENT_STATS.has(k) ? v * (1 + pct) : v + add;
  }
  addRage(u: SimUnit, v: number) {
    if (u.gate || !u.skills.ultimate) return;
    u.rage = Math.max(0, Math.min(ULT_RAGE, u.rage + v));
  }

  // Quyết định mỗi bước

  private think(u: SimUnit) {
    const now = this.time;
    if (u.def.role === 'assassin' && !u.leapt && !u.temp && !u.wave && now >= LEAP_DELAY && leap(this, u)) return;
    if (u.holding && hold(this, u)) return;
    const forced = modeTarget(this, u);
    if (forced) u.target = forced;
    else if (!u.target || !u.target.alive || now >= u.retargetAt
      || (!u.melee && dist(u, u.target) > ATTACK_RANGE + 40)) {
      u.target = pickTarget(this, u);
      u.retargetAt = now + RETARGET;
    }
    // Bị áp sát (sát thủ nhảy vào hàng sau) thì đánh trả kẻ đứng sát mình.
    if (u.target && dist(u, u.target) > SELF_DEFENSE) {
      const close = nearest(u, foesOf(this, u));
      if (close && dist(u, close) <= SELF_DEFENSE) u.target = close;
    }
    let t = u.target;
    if (!t) { u.state = 'idle'; return; }

    // Tuyệt kỹ: đủ nộ, không bị câm lặng. Cận chiến phải áp sát mới tung; đánh xa tung ở đâu cũng được.
    // Phe ta tắt tự động thì giữ nộ, chỉ tung khi có lệnh. Đơn vị tạm không tung tuyệt kỹ, trừ bản sao (TempInfo.ult) tự tung.
    const ult = u.skills.ultimate;
    const ultReady = !!ult && (!u.temp || !!u.temp.ult) && u.rage >= ULT_RAGE && u.silenceUntil <= now && now >= this.lastUltAt + ULT_GAP
      && !statusBlocksUlt(this, u, now) && !ultLocked(this, u, now)
      && (u.side === 1 || this.autoOn || u.ultRequested || !!u.temp);
    let inReach = u.melee ? dist(u, t) <= MELEE_REACH * 1.35 : true;
    if (ult && ultReady && inReach) { this.begin(u, ult, true, t); return; }
    // Chiêu Siêu Việt: tới giờ hồi, không câm lặng, không mê hoặc; không cần nộ, không chờ ULT_GAP, không theo lệnh tự động.
    // Áp sát như tuyệt kỹ. Choáng, đang ra đòn thì think không chạy nên tự hoãn.
    const tc = u.skills.transcend;
    const tcReady = !!tc && !u.temp && now >= u.tcReadyAt && u.silenceUntil <= now && !statusBlocksUlt(this, u, now);
    // Chiêu mở đầu bằng luật highestHpEnemy thì nhắm (và áp sát) đúng địch máu cao nhất trước khi tung.
    if (tc && tcReady && !forced && tc.effects[0] && 'target' in tc.effects[0] && tc.effects[0].target === 'highestHpEnemy') {
      const aim = highestHp(foesOf(this, u));
      if (aim && aim !== t) {
        u.target = t = aim;
        inReach = u.melee ? dist(u, t) <= MELEE_REACH * 1.35 : true;
      }
    }
    if (tc && tcReady && inReach) { this.beginTc(u, tc, t); return; }
    if ((ultReady || tcReady) && u.melee && now >= u.dashReadyAt && dist(u, t) <= ULT_DASH_RANGE) {
      // Đủ nộ mà mục tiêu còn hơi xa: lướt tới rồi tung ở bước sau.
      const slot = slotFor(this, u, t);
      const duration = clamp(dist(u, slot) / DASH_SPEED, 0.12, 0.3);
      u.dashReadyAt = now + duration + DASH_COOLDOWN;
      u.facing = t.x >= u.x ? 1 : -1;
      const path = startMotion(this, u, 'dash', slot, duration);
      this.emit({ t: 'dash', time: now, actor: u.uid, target: t.uid, reason: 'ult', ...path, duration });
      return;
    }

    if (u.melee) {
      // Đứng vào một chỗ bên cạnh mục tiêu (trái hoặc phải theo phía mình đang đứng), xếp lệch dọc nếu nhiều người cùng vây.
      const slot = slotFor(this, u, t);
      const d = dist(u, slot);
      if (d > 6 && dist(u, t) > MELEE_REACH * 1.05) { moveToward(this, u, slot, d); return; }
      u.facing = t.x >= u.x ? 1 : -1;
    } else {
      const near = nearest(u, foesOf(this, u))!;
      const d = dist(u, near);
      if (d > RANGED_REACH) { moveToward(this, u, near, d - RANGED_REACH + 4); return; }
      u.facing = t.x >= u.x ? 1 : -1;
    }
    u.state = 'idle';
    if (now >= u.nextAttackAt) this.begin(u, u.skills.basic, false, t);
  }

  // Ra đòn

  private begin(u: SimUnit, skill: SkillDef, ult: boolean, target: SimUnit) {
    const now = this.time;
    const ramp = pas(u, 'rampAtk');
    if (!ult && ramp && ramp.skipFirst && u.actions === 0) {
      // Lượt đầu: ăn cơm lấy sức, không đánh.
      u.actions++;
      this.addRage(u, RAGE_PER_ATTACK * this.stat(u, 'rageGain'));
      u.state = 'skip';
      u.busyUntil = now + RAMP_SKIP_SEC;
      u.nextAttackAt = now + RAMP_SKIP_SEC;
      this.emit({ t: 'skip', time: now, actor: u.uid, reason: 'ramp', duration: RAMP_SKIP_SEC, rage: Math.round(u.rage) });
      return;
    }
    // Hợp Kích (combo.ts): người cùng cặp đủ điều kiện thì cả hai cùng tung, người kia hủy đòn thường đang lấy đà.
    if (ult && this.comboOn[u.side]) {
      const c = findCombo(this, u);
      if (c) {
        const p = c.partner;
        const run = startCombo(this, c.def, u, p, target);
        this.cast(u, skill, true, target, run, p);
        if (p.action) { p.action = null; p.state = 'idle'; }
        this.cast(p, p.skills.ultimate!, true, target, run, u);
        return;
      }
    }
    this.cast(u, skill, ult, target);
  }

  /** Bắt đầu lấy đà một chiêu. combo, partner: phần của Hợp Kích (attack mang id cặp và uid người kia). */
  private cast(u: SimUnit, skill: SkillDef, ult: boolean, target: SimUnit, combo?: ComboRun, partner?: SimUnit) {
    const now = this.time;
    const windup = skill.cast ?? (ult ? DEFAULT_CAST.ult : u.melee ? DEFAULT_CAST.melee : DEFAULT_CAST.ranged);
    if (ult) { u.rage = 0; u.ultRequested = false; this.lastUltAt = now; u.ults++; }
    u.facing = target.x >= u.x ? 1 : -1;
    u.action = { skill, ult, impactAt: now + windup, endAt: now + windup + RECOVER * (ult ? 2 : 1), target };
    u.state = 'windup';
    u.nextAttackAt = now + ATTACK_INTERVAL * 100 / Math.max(20, this.stat(u, 'spd')) + (ult ? windup : 0);
    if (combo && partner) {
      u.action.combo = combo;
      this.emit({ t: 'attack', time: now, actor: u.uid, skill: skill.id, ult, target: target.uid, windup, combo: combo.def.id, partner: partner.uid });
      return;
    }
    this.emit({ t: 'attack', time: now, actor: u.uid, skill: skill.id, ult, target: target.uid, windup });
  }

  /**
   * Bắt đầu chiêu Siêu Việt: lấy đà như tuyệt kỹ (cast của chiêu, không ghi thì DEFAULT_CAST.ult), không đụng nộ, ULT_GAP và nhịp
   * đòn thường. Lượt chờ kế tính từ lúc tung.
   */
  private beginTc(u: SimUnit, skill: SkillDef, target: SimUnit) {
    const now = this.time;
    const windup = skill.cast ?? DEFAULT_CAST.ult;
    u.tcFrom = now;
    u.tcReadyAt = now + u.tcCooldown;
    u.tcCasts++;
    u.facing = target.x >= u.x ? 1 : -1;
    u.action = { skill, ult: false, tc: true, impactAt: now + windup, endAt: now + windup + RECOVER * 2, target };
    u.state = 'windup';
    this.emit({ t: 'attack', time: now, actor: u.uid, skill: skill.id, ult: false, target: target.uid, windup, tc: true });
  }

  private impact(u: SimUnit, a: Action) {
    if (a.tc) {
      // Chiêu Siêu Việt tính ngay (không nhả đạn), không cộng nộ, không tính vào actions, không kích đòn thêm (extra), không
      // dùng cường hóa. impact của chính chiêu này mang tc.
      u.state = 'recover';
      const from = this.events.length;
      resolve(this, u, a.skill, false, a.target, true);
      for (let i = from; i < this.events.length; i++) {
        const e = this.events[i]!;
        if (e.t === 'impact' && e.actor === u.uid && e.skill === a.skill.id) { e.tc = true; break; }
      }
      return;
    }
    if (a.combo) { this.comboImpact(u, a, a.combo); return; }
    u.state = 'recover';
    u.actions++;
    if (!a.ult) this.addRage(u, RAGE_PER_ATTACK * this.stat(u, 'rageGain'));
    // Đòn thường đánh xa nhả đạn; đạn bay tới mới tính. Tuyệt kỹ và đòn cận chiến tính ngay.
    const first = a.skill.effects[0]!;
    const hitsEnemy = first.kind === 'damage' || first.kind === 'control';
    if (!a.ult && !u.melee && hitsEnemy) {
      const t = a.target && a.target.alive ? a.target : pickTarget(this, u);
      if (!t) return;
      const flight = Math.max(TICK, Math.round((dist(u, t) / PROJECTILE_SPEED) / TICK) * TICK);
      this.projectiles.push({ actor: u, target: t, skill: a.skill, arriveAt: this.time + flight });
      this.emit({ t: 'shoot', time: this.time, actor: u.uid, skill: a.skill.id, target: t.uid, flight });
      return;
    }
    resolve(this, u, a.skill, a.ult, a.target);
  }

  /** Một phần tuyệt kỹ của Hợp Kích chạm: sát thương nhân run.mult, impact mang id cặp, rồi xét extra (combo.ts). */
  private comboImpact(u: SimUnit, a: Action, run: ComboRun) {
    u.state = 'recover';
    u.actions++;
    const from = this.events.length;
    u.mem[COMBO_KEY] = run.mult;
    resolve(this, u, a.skill, true, a.target);
    delete u.mem[COMBO_KEY];
    for (let i = from; i < this.events.length; i++) {
      const e = this.events[i]!;
      if (e.t === 'impact' && e.actor === u.uid && e.skill === a.skill.id && e.ult) { e.combo = run.def.id; break; }
    }
    comboLanded(this, run, u);
  }
}

/** Chạy trọn một trận (server xác thực, test, nút bỏ qua). */
export function simulateBattle(input: BattleInput, content: Content): BattleLog {
  const b = new Battle(input, content);
  b.runToEnd();
  return b.result();
}

function summarize(team: UnitInput[], content: Content, synergy: boolean) {
  const tb = teamBonuses(team, content);
  const syn = synergy ? activeSynergies(team, content).map(s => `${s.faction}:${s.n}`) : [];
  return { formations: tb.formations.map(f => f.id), bonds: tb.bonds.map(b => b.id), ...(syn.length ? { synergies: syn } : {}) };
}
