// Nối sự kiện sim với âm thanh. BattleView chỉ cần: event(e) cho mỗi sự kiện, update() mỗi khung,
// cutIn khi hiện cut-in, result lúc ăn mừng, stop khi bỏ qua, dispose khi hủy. Xem
// Tùy chọn hooks cho biết kiểu trúng đòn và loại đạn của chiêu theo dữ liệu VFX; shot(kind) cho đạn trong timeline.
// Tiếng riêng theo id chiêu (SKILL_SOUND), tiếng đổi pha theo id quái (PHASE_SOUND) của season2.ts tự phát chồng lên
// họ âm; hooks.music chọn nhạc trận theo trường music của chương ("tatnien" cho chương 11 tới 15).
// hooks.skinOf(uid) cho biết trang phục đang mặc; hai skin Mùa 2 có lớp tiếng riêng (skinS2.ts) chồng lên tiếng chiêu.
import { FIELD } from '@nxt/sim';
import type { Content, Hit, SimEvent, SkillDef, StatusKind } from '@nxt/sim';
import { petSoundId } from './pet';
import { battleTrack, phaseVoice, skillVoice } from './season2';
import { isSkinS2, preloadSkinS2Sfx, skinSkillSfx } from './skinS2';
import type { PetPhase } from './pet';
import type { HitType, ProjectileKind } from '../battle/vfx/types';
import { audio } from './engine';
import type { AudioEngine, PlayOpts } from './engine';
import type { SoundId } from './sounds';

export type Family =
  | 'slash' | 'pierce' | 'blunt' | 'heavy' | 'wood' | 'magic' | 'dark' | 'fire' | 'rock' | 'sonic' | 'wind' | 'support'
  | 'ice' | 'shock' | 'poison' | 'water' | 'holy';

/** hit: âm trúng đòn. ult: lớp thêm khi là tuyệt kỹ. swing: vụt gió trước khi chạm (đánh gần). cast: lúc niệm. launch: lúc nhả đạn. */
export interface FamilySound { hit: SoundId; ult?: SoundId; swing?: SoundId; cast?: SoundId; launch?: SoundId }

export const FAMILIES: Record<Family, FamilySound> = {
  slash: { hit: 'hit_slash', ult: 'hit_heavy', swing: 'swing' },
  pierce: { hit: 'hit_pierce', ult: 'hit_heavy', swing: 'swing' },
  blunt: { hit: 'hit_blunt', ult: 'hit_heavy', swing: 'swing_heavy' },
  heavy: { hit: 'hit_heavy', swing: 'swing_heavy' },
  wood: { hit: 'hit_wood', ult: 'hit_heavy', swing: 'swing_heavy' },
  magic: { hit: 'hit_magic', cast: 'cast_magic' },
  dark: { hit: 'hit_dark', swing: 'swing', cast: 'cast_magic' },
  fire: { hit: 'hit_fire', launch: 'cast_fire' },
  rock: { hit: 'hit_rock', launch: 'throw' },
  sonic: { hit: 'talk', cast: 'cast_magic' },
  wind: { hit: 'hit_wind', ult: 'wind_gust', cast: 'cast_magic' },
  support: { hit: 'hit_magic', cast: 'cast_magic' },
  ice: { hit: 'hit_ice', ult: 'hit_heavy', cast: 'cast_magic' },
  shock: { hit: 'hit_shock', cast: 'cast_magic' },
  poison: { hit: 'hit_poison', cast: 'cast_magic' },
  water: { hit: 'hit_water', cast: 'cast_magic' },
  holy: { hit: 'hit_holy', cast: 'cast_magic' }
};

/** Kiểu trúng đòn của VFX (battle/vfx/types.ts) sang họ âm, để tiếng khớp hình. Mỗi HitType có âm trúng riêng. */
export const HIT_FAMILY: Record<HitType, Family> = {
  cut: 'slash', pierce: 'pierce', blunt: 'blunt', magic: 'magic',
  fire: 'fire', ice: 'ice', shock: 'shock', poison: 'poison', water: 'water', wind: 'wind', holy: 'holy', dark: 'dark'
};

/** Tiếng bắn theo loại đạn. rate, gain: chỉnh thêm khi một loại dùng chung âm với loại khác. */
export interface ShotSound { id: SoundId; rate?: number; gain?: number }
export const SHOT_SOUND: Record<ProjectileKind, ShotSound> = {
  orb: { id: 'shot_orb' },
  fireball: { id: 'cast_fire' },
  arrow: { id: 'shot_bow' },
  dart: { id: 'shot_dart' },
  talisman: { id: 'shot_talisman' },
  feather: { id: 'shot_dart', rate: 0.8, gain: 0.8 },
  note: { id: 'shot_note' },
  petal: { id: 'shot_star', rate: 0.85, gain: 0.7 },
  rock: { id: 'throw' },
  bottle: { id: 'throw', rate: 0.85 },
  coin: { id: 'shot_coin' },
  bolt: { id: 'shot_bolt' },
  wave: { id: 'shot_wave' },
  blade: { id: 'shot_blade' },
  water: { id: 'shot_water' },
  leaf: { id: 'shot_talisman', rate: 1.2, gain: 0.8 },
  skull: { id: 'shot_skull' },
  star: { id: 'shot_star' }
};

/** Phát tiếng bắn của một loại đạn (dùng được ngoài trận, ví dụ trang thử). */
export function playShot(kind: ProjectileKind, o: PlayOpts = {}, engine: AudioEngine = audio) {
  const s = SHOT_SOUND[kind] ?? SHOT_SOUND.orb;
  return engine.play(s.id, { ...o, rate: (o.rate ?? 1) * (s.rate ?? 1), gain: (o.gain ?? 1) * (s.gain ?? 1) });
}

/** Phát tiếng trúng của một kiểu trúng đòn (một đòn, không chuỗi), ult thêm lớp tuyệt kỹ. */
export function playHitType(type: HitType, o: PlayOpts & { ult?: boolean } = {}, engine: AudioEngine = audio) {
  const f = FAMILIES[HIT_FAMILY[type] ?? 'magic'];
  if (o.ult) {
    engine.play('ult_impact', o);
    if (f.ult) engine.play(f.ult, o);
  }
  return engine.play(f.hit, o);
}

/** Trạng thái mới gắn lên tướng sang âm. Trạng thái không có ở đây thì im (khiên đã kêu ở hit 'shield'). */
const STATUS_SOUND: Partial<Record<StatusKind, { id: SoundId; gain?: number }>> = {
  taunt: { id: 'st_taunt' }, charm: { id: 'st_charm' }, slow: { id: 'st_debuff' }, mark: { id: 'st_debuff', gain: 0.8 },
  burn: { id: 'cast_fire', gain: 0.6 }, poison: { id: 'hit_poison', gain: 0.45 }, stealth: { id: 'st_stealth' },
  immune: { id: 'shield', gain: 0.7 }, ccImmune: { id: 'buff', gain: 0.7 }, reflect: { id: 'resist' },
  reduce: { id: 'buff', gain: 0.6 }, lifesteal: { id: 'buff', gain: 0.6 }, empower: { id: 'buff', gain: 0.8 }
};

/**
 * Tùy chọn của BattleSfx. BattleView truyền từ dữ liệu VFX:
 *   hitType(skillId): kiểu trúng đòn ghi rõ của chiêu (SkillVfx.hit). Có thì thắng VFX_FAMILY và anim, thua trường "sfx" ép tay.
 *   projectile(skillId): loại đạn của chiêu (SkillVfx.projectile.kind). Có thì sự kiện shoot phát tiếng bắn theo loại đạn.
 */
export interface SfxHooks {
  hitType?: (skillId: string) => HitType | null | undefined;
  projectile?: (skillId: string) => ProjectileKind | null | undefined;
  /** Khóa nhạc trận (trường music của chương trong chapters.json). Không có, hay khóa lạ thì "battle". */
  music?: string | null;
  /** Trang phục đang mặc của đơn vị (BattleView biết theo phe, ô). Skin có tiếng riêng (skinS2.ts) thì phát thêm lớp đó. */
  skinOf?: (uid: string) => string | null | undefined;
}

/**
 * Khóa vfx của chiêu (heroes.json) sang họ âm. vfx lạ thì đoán theo anim, rồi theo đánh gần hay xa.
 * Muốn ép riêng một chiêu: thêm trường "sfx": "<họ âm>" vào chiêu trong heroes.json, trường này được ưu tiên.
 */
export const VFX_FAMILY: Record<string, Family> = {
  slash: 'slash', slashwide: 'slash', multi: 'slash',
  punch: 'blunt', slam: 'heavy', bamboo: 'wood',
  magic: 'magic', illusion: 'magic', dark: 'dark', sonic: 'sonic', wind: 'wind',
  fireball: 'fire', firestorm: 'fire', rock: 'rock',
  heal: 'support', healwave: 'support', shield: 'support'
};
const ANIM_FAMILY: Record<string, Family> = {
  slash: 'slash', chop: 'slash', thrust: 'pierce', smash: 'blunt', cast: 'magic', shoot: 'rock', bless: 'support'
};

/** Đỉnh tiếng vụt nằm cách đầu âm chừng này (giây thật), để vụt trước rồi mới "bốp". */
const SWING_PEAK: Partial<Record<SoundId, number>> = { swing: 0.11, swing_heavy: 0.19 };

/** def.id: id tướng hay quái (SimUnit có sẵn), để tìm tiếng đổi pha riêng của boss Mùa 2. */
interface UnitLike { readonly uid: string; readonly x: number; readonly melee: boolean; readonly def?: { readonly id: string } }
interface LooseEvent { t: string; actor?: unknown; unit?: unknown; duration?: unknown; side?: unknown }
/** Chỉ cần danh sách tướng của sim (để lấy vị trí cho âm trái phải). Truyền chính đối tượng Battle là được. */
export interface BattleLike {
  readonly units: readonly UnitLike[];
  /** Chế độ trận của sim. 'defense' (Giữ Cổng) thì sự kiện wave im, còi sóng do BattleView gọi gateSfx.horn (biết sóng boss); 'boss' thì sự kiện phase im, BattleView gọi bossSfx.phase. */
  readonly mode?: string;
}
type ImpactLike = { actor: string; skill: string; ult: boolean; hits: readonly Hit[] };

export class BattleSfx {
  private skills = new Map<string, SkillDef>();
  private families = new Map<string, FamilySound>();
  private units = new Map<string, UnitLike>();
  private pending: { id: SoundId; t: number; o: PlayOpts; tag?: string }[] = [];
  private ults = 0;
  private ts = 1;

  constructor(content: Content, private battle: BattleLike, private engine: AudioEngine = audio, private hooks: SfxHooks = {}) {
    for (const h of Object.values(content.heroes)) {
      this.skills.set(h.basic.id, h.basic);
      if (h.ultimate) this.skills.set(h.ultimate.id, h.ultimate);
    }
    for (const u of battle.units) this.units.set(u.uid, u);
    engine.setMusicIntensity(0);
    engine.music(battleTrack(hooks.music), true);
    if (hooks.skinOf && battle.units.some(u => isSkinS2(hooks.skinOf!(u.uid)))) void preloadSkinS2Sfx();
  }

  /** Linh Thú xuất hiện đầu trận (BattleView gọi ở màn mở, không gọi khi bỏ qua trận). */
  petEnter(petId: string, side: 0 | 1) { this.petPlay(petId, 'enter', side); }
  private petPlay(petId: string, phase: PetPhase, side: 0 | 1) {
    const id = petSoundId(petId, phase);
    if (id) this.engine.play(id as SoundId, { pan: side === 0 ? -0.45 : 0.45 });
  }

  /** Gọi cho mọi sự kiện sim, đúng thứ tự sim trả về. Sự kiện lạ (sim thêm loại mới) được bỏ qua. */
  event(e: SimEvent) {
    if (this.extra(e as unknown as LooseEvent)) return;
    switch (e.t) {
      case 'attack': return this.onAttack(e);
      case 'shoot': {
        const kind = this.hooks.projectile?.(e.skill);
        if (kind) { this.shot(kind, e.actor); return; }
        const f = this.family(e.skill, e.actor);
        if (f.launch) this.engine.play(f.launch, { pan: this.pan(e.actor) });
        return;
      }
      case 'impact': return this.onImpact(e);
      case 'pulse': return this.onPulse(e.hits);
      case 'status': {
        // until <= time là bị xóa trước hạn: tiếng xóa đã phát ở hit 'dispel'.
        const s = e.until > e.time ? STATUS_SOUND[e.status] : undefined;
        if (s) this.engine.play(s.id, { pan: this.pan(e.unit), gain: s.gain });
        return;
      }
      case 'spawn': {
        const u = this.battle.units.find(x => x.uid === e.unit.uid);
        if (u) this.units.set(u.uid, u);
        if (e.unit.spawn === 'summon' || e.unit.spawn === 'decoy') this.engine.play('spawn', { pan: toPan(e.x) });
        return;
      }
      case 'despawn': this.engine.play('spawn', { pan: this.pan(e.unit), rate: 1.35, gain: 0.5 }); return;
      case 'swap': this.engine.play('dash', { pan: this.pan(e.actor) }); return;
      case 'phase': {
        // Săn Boss: BattleView gọi bossSfx.phase (biết pha nào là pha cuối), tiếng pha chung im để không kêu chồng.
        if (this.battle.mode === 'boss') return;
        const pan = this.pan(e.unit) * 0.5;
        // Boss Mùa 2 có tiếng pha riêng (Bản Cập Nhật 2 mỗi pha một tiếng), base thì giữ boss_phase nhỏ bên dưới.
        const v = phaseVoice(this.units.get(e.unit)?.def?.id, e.phase);
        if (v) {
          this.engine.play(v.id, { pan, rate: v.rate });
          if (v.base) this.engine.play('boss_phase', { pan, gain: 0.45 });
        } else {
          this.engine.play('boss_phase', { pan });
        }
        this.engine.duckMusic(-8, 1.6);
        return;
      }
      case 'wave': if (this.battle.mode !== 'defense') this.engine.play('wave_start'); return;
      case 'skip': this.engine.play('eat', { pan: this.pan(e.actor) }); return;
      case 'petCast': this.petPlay(e.pet, 'cast', e.side); return;
      case 'petImpact': this.petPlay(e.pet, 'impact', e.side); return;
      case 'regen': this.engine.play('regen', { pan: this.pan(e.unit) }); return;
      case 'end':
        // Đòn chót: tắt nhạc để tiếng nổ ngân trong im lặng, rồi result() phát nhạc thắng thua.
        this.engine.play('finisher');
        this.engine.music(null);
        return;
    }
  }

  /**
   * Gọi mỗi khung. simDt: thời gian sim vừa trôi (đã nhân tốc độ, slow-mo, bằng 0 lúc hit-stop).
   * speed: x1 x2 x3. slow: hệ số slow-mo hiện tại (1 là bình thường).
   */
  update(simDt: number, speed: number, slow = 1) {
    this.ts = Math.max(0.05, speed * slow);
    this.engine.setTime(speed, slow);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]!;
      p.t -= simDt;
      if (p.t <= 0) {
        this.pending.splice(i, 1);
        this.engine.play(p.id, p.o);
      }
    }
  }

  /**
   * Tiếng bắn một viên đạn. Sự kiện shoot đã tự gọi khi hooks.projectile cho biết loại đạn; gọi tay cho đạn bắn trong
   * timeline tuyệt kỹ (fx 'projectile', mưa tên). actor: uid người bắn để đặt trái phải.
   */
  shot(kind: ProjectileKind, actor?: string, gain = 1) {
    playShot(kind, { pan: actor ? this.pan(actor) : 0, gain }, this.engine);
  }

  /**
   * Gọi khi BattleView quyết định hiện cut-in: 'full' là cut-in lớn có con rối, 'banner' là băng tên chiêu. ur: tướng UR thật
   * (dải son), mọi lần đều dùng cutin_ur (trống đôi, chiêng trầm) thay cho cutin_full hay cutin_banner.
   */
  cutIn(kind: 'full' | 'banner', ur = false) {
    if (kind === 'full' || ur) {
      // Cut-in lớn đã có tiếng vụt và trống riêng, bỏ tiếng gồng cho đỡ chồng.
      this.pending = this.pending.filter(p => p.tag !== 'charge');
      this.engine.play(ur ? 'cutin_ur' : 'cutin_full');
      this.engine.duckMusic(ur ? -10 : -9, ur ? 1.3 : 1.1);
    } else {
      this.engine.play('cutin_banner');
    }
  }

  /** Lúc tướng thắng ăn mừng (hoặc khi bảng kết quả hiện ra). null: người xem trung lập, chỉ tắt nhạc, không kêu thắng thua. */
  result(win: boolean | null) {
    this.engine.music(null);
    if (win !== null) this.engine.play(win ? 'win' : 'lose');
  }

  /** Bỏ qua trận: dừng âm trận đang kêu và hàng chờ. */
  stop() {
    this.pending = [];
    this.engine.stopAll('sim');
  }

  /** Hủy trận: như stop() và trả tốc độ, bộ lọc nhạc về bình thường. */
  dispose() {
    this.stop();
    this.engine.setTime(1, 1);
  }

  // Chi tiết

  private onAttack(e: Extract<SimEvent, { t: 'attack' }>) {
    // Tiếng riêng của chiêu lúc ra đòn (đèn lồng trăng, phất trần, bàn tính..), thay tiếng niệm chung.
    const sig = skillVoice(e.skill);
    if (sig?.cast) this.engine.play(sig.cast, { pan: this.pan(e.actor), gain: sig.castGain, rate: sig.castRate });
    // Pháo hoa của Chu Du Pháo Hoa, trống lân của Nhị Lang Múa Lân (không phát ở Hợp Kích).
    if (!e.combo && this.hooks.skinOf) skinSkillSfx(this.hooks.skinOf(e.actor), e.tc ? 'tc' : e.ult ? 'ult' : 'basic', { pan: this.pan(e.actor) }, this.engine);
    if (e.ult) {
      if (++this.ults === 1) this.engine.setMusicIntensity(1);
      this.schedule('ult_charge', 0, { pan: this.pan(e.actor) * 0.5 }, 'charge');
      return;
    }
    const f = this.family(e.skill, e.actor);
    const melee = this.units.get(e.actor)?.melee ?? true;
    if (f.swing && melee) {
      // Đổi độ trễ thật sang thời gian sim để đỉnh tiếng vụt rơi đúng lúc chạm, ở mọi tốc độ.
      this.schedule(f.swing, Math.max(0, e.windup - (SWING_PEAK[f.swing] ?? 0.1) * this.ts), { pan: this.pan(e.actor) });
    } else if (f.cast && !sig?.cast) {
      this.engine.play(f.cast, { pan: this.pan(e.actor) });
    }
  }

  private onImpact(e: ImpactLike) {
    // Sát thương theo thời gian (impact có skill 'dot_burn', 'dot_poison'): chỉ một tiếng xèo nhỏ.
    if (e.skill.startsWith('dot_') || e.hits.some(h => h.kind === 'damage' && h.dot)) {
      const t = e.hits[0]?.target;
      if (t) this.engine.play('dot', { pan: this.pan(t), rate: e.skill === 'dot_poison' ? 0.8 : 1 });
      for (const h of e.hits) if (h.kind === 'damage' && h.died) this.engine.play('ko', { pan: this.pan(h.target), delay: 0.03 });
      return;
    }
    const f = this.family(e.skill, e.actor);
    const skill = this.skills.get(e.skill);
    let dmg = 0, crit = false, sumX = 0, heal = 0, healX = 0, buff = 0, revived = false, shield = 0;
    let dodge: string | null = null, stun: string | null = null, silence: string | null = null, resist: string | null = null;
    let dispel: string | null = null, drain: string | null = null;
    const kos: string[] = [];
    const perTarget = new Map<string, number>();
    for (const h of e.hits) {
      switch (h.kind) {
        case 'damage':
          dmg++;
          sumX += this.x(h.target);
          perTarget.set(h.target, (perTarget.get(h.target) ?? 0) + 1);
          if (h.crit) crit = true;
          if (h.died) kos.push(h.target);
          if (h.revived) revived = true;
          break;
        case 'dodge': dodge ??= h.target; break;
        case 'heal': if (h.amount > 0) { heal++; healX += this.x(h.target); } break;
        case 'buff': buff++; break;
        case 'control': if (h.status === 'stun') stun ??= h.target; else silence ??= h.target; break;
        case 'resist': resist ??= h.target; break;
        case 'immune': resist ??= h.target; break;
        case 'rage': break;
        case 'shield': shield++; break;
        case 'revive': revived = true; break;
        case 'dispel': if (h.removed.length) dispel ??= h.target; break;
        case 'drain': drain ??= h.target; break;
      }
    }

    // Tiếng riêng lúc chạm (nồi đồng, cá chép quật nước, gõ cửa, đóng mộc), một lần cho cả chiêu.
    const sig = skillVoice(e.skill);
    if (sig?.hit) {
      const at = dmg ? toPan(sumX / dmg) : heal ? toPan(healX / heal) : this.pan(e.actor);
      this.engine.play(sig.hit, { pan: at, gain: sig.hitGain });
    }
    if (dmg > 0) {
      const pan = toPan(sumX / dmg);
      const combo = Math.min(4, Math.max(...perTarget.values()));
      const wide = perTarget.size;
      const loud = Math.min(1.4, 1 + 0.1 * (wide - 1));
      if (e.ult) {
        this.engine.play('ult_impact', { pan: pan * 0.5 });
        if (f.ult) this.engine.play(f.ult, { pan });
      }
      // Một chiêu nhiều đòn lên cùng mục tiêu: "bốp bốp bốp" liên tiếp thay vì một tiếng to.
      for (let k = 0; k < combo; k++) this.engine.play(f.hit, { pan, gain: loud * (1 - k * 0.12), delay: k * 0.07 });
      // Chém lan trúng nhiều người: thêm một lớp lệch nhẹ cho dày.
      if (combo === 1 && wide >= 3) this.engine.play(f.hit, { pan: -pan, gain: 0.55, delay: 0.05 });
      if (crit) this.engine.play('crit', { pan });
    }
    for (const id of kos.slice(0, 2)) this.engine.play('ko', { pan: this.pan(id), delay: 0.03 });
    if (revived || (heal > 0 && e.ult)) this.engine.play('heal_big', { pan: heal ? toPan(healX / heal) : 0 });
    else if (heal > 0) this.engine.play('heal', { pan: toPan(healX / heal) });
    if (shield > 0 || (buff > 0 && skill?.vfx === 'shield')) this.engine.play('shield');
    else if (buff > 0) this.engine.play('buff');
    if (dispel) this.engine.play('st_dispel', { pan: this.pan(dispel) });
    if (drain) this.engine.play('st_drain', { pan: this.pan(drain) });
    if (dodge) this.engine.play('dodge', { pan: this.pan(dodge) });
    if (stun) this.engine.play('stun', { pan: this.pan(stun) });
    if (silence) this.engine.play('silence', { pan: this.pan(silence) });
    if (resist) this.engine.play('resist', { pan: this.pan(resist) });
  }

  /** Kết quả không đến từ một đơn vị (luật biến đổi, Cổng): phát như một phép trúng nhẹ. */
  private onPulse(hits: readonly Hit[]) {
    const dmg = hits.filter(h => h.kind === 'damage');
    if (dmg.length) this.engine.play('hit_magic', { pan: toPan(dmg.reduce((n, h) => n + this.x(h.target), 0) / dmg.length), gain: 0.7 });
    const heal = hits.find(h => h.kind === 'heal');
    if (heal) this.engine.play('heal', { pan: this.pan(heal.target) });
    for (const h of hits) if (h.kind === 'damage' && h.died) this.engine.play('ko', { pan: this.pan(h.target), delay: 0.03 });
  }

  /**
   * Sự kiện sim mới của luồng xếp trận (lướt tới, hất văng, trận pháp, duyên). Đọc theo tên trường thay vì theo kiểu
   * để module này vẫn biên dịch được khi kiểu SimEvent đổi. Trả true nếu đã xử lý.
   */
  private extra(e: LooseEvent): boolean {
    switch (e.t) {
      case 'dash':
        if (typeof e.actor === 'string') this.engine.play('dash', { pan: this.pan(e.actor) });
        return true;
      case 'knockback': {
        const who = typeof e.unit === 'string' ? e.unit : '';
        this.engine.play('swing', { pan: this.pan(who), rate: 0.8 });
        this.schedule('land', typeof e.duration === 'number' ? e.duration : 0.3, { pan: this.pan(who) });
        return true;
      }
      case 'formation':
      case 'bond':
        // Phe địch kích hoạt thì trầm và nhỏ hơn.
        this.engine.play('formation', e.side === 1 ? { gain: 0.6, rate: 0.84 } : e.t === 'bond' ? { rate: 1.12 } : {});
        return true;
    }
    return false;
  }

  private schedule(id: SoundId, simDelay: number, o: PlayOpts = {}, tag?: string) {
    this.pending.push({ id, t: simDelay, o, tag });
  }

  private family(skillId: string, actor: string): FamilySound {
    let f = this.families.get(skillId);
    if (f) return f;
    const s = this.skills.get(skillId);
    const forced = (s as { sfx?: string } | undefined)?.sfx as Family | undefined;
    const ht = this.hooks.hitType?.(skillId);
    const key: Family = (forced && FAMILIES[forced] ? forced : undefined)
      ?? (ht ? HIT_FAMILY[ht] : undefined)
      ?? (s && VFX_FAMILY[s.vfx])
      ?? (s?.anim ? ANIM_FAMILY[s.anim] : undefined)
      ?? (this.units.get(actor)?.melee === false ? 'magic' : 'blunt');
    f = FAMILIES[key];
    this.families.set(skillId, f);
    return f;
  }

  private x(uid: string) { return this.units.get(uid)?.x ?? FIELD.w / 2; }
  private pan(uid: string) { return toPan(this.x(uid)); }
}

/** Màn dọc hẹp nên chỉ đánh trái phải vừa phải. */
const toPan = (x: number) => Math.max(-1, Math.min(1, (x / FIELD.w) * 2 - 1)) * 0.55;
