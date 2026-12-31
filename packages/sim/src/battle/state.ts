// Kiểu trạng thái bên trong trận, dùng chung giữa các module battle/. Client chỉ đọc SimUnit.
import type { Bonus, ComboDef, HeroDef, PassiveEffect, Point, SkillDef, StatKey, Stats, StatusKind, TranscendSkillDef } from '../types';

/** Nội tại đầu tiên loại kind đang bật của u (không có thì undefined). */
export function pas<K extends PassiveEffect['kind']>(u: SimUnit, kind: K): Extract<PassiveEffect, { kind: K }> | undefined {
  for (const p of u.passives) if (p.kind === kind) return p as Extract<PassiveEffect, { kind: K }>;
  return undefined;
}

export interface Buff { stat: StatKey; value: number; until: number }

export interface Action {
  skill: SkillDef;
  ult: boolean;
  /** Chiêu Siêu Việt: không cắt ngang khi bị choáng như tuyệt kỹ, chạm thì tính ngay, không cộng nộ. */
  tc?: boolean;
  impactAt: number;
  endAt: number;
  target: SimUnit | null;
  /** Tuyệt kỹ này là một phần của Hợp Kích (combo.ts). */
  combo?: ComboRun;
}

/**
 * Một lần Hợp Kích đang chạy (combo.ts): hai tuyệt kỹ bắt đầu cùng lúc, mỗi phần chạm thì ghi vào landed; phần sau cùng chạm (hoặc
 * phần kia đã mất vì người kia ngã, bị hất) thì người mở tung extra một lần.
 */
export interface ComboRun {
  def: ComboDef;
  opener: SimUnit;
  partner: SimUnit;
  /** Hệ số nhân damage của hai tuyệt kỹ (def.mult, không có thì rules.mult). */
  mult: number;
  /** Mục tiêu của người mở lúc mở (mục tiêu chính của extra). */
  target: SimUnit;
  landed: SimUnit[];
  fired: boolean;
}

export interface Projectile { actor: SimUnit; target: SimUnit; skill: SkillDef; arriveAt: number }

/** Di chuyển cưỡng bức theo thời gian: lướt tới (dash) hoặc bị hất văng (knock). Trong lúc này tướng không làm gì khác. */
export interface Motion { kind: 'dash' | 'knock'; from: Point; to: Point; start: number; end: number }

/** Một trạng thái đang có trên tướng (status.ts). value theo từng loại, xem StatusKind. */
export interface StatusInst { kind: StatusKind; until: number; value: number; src: SimUnit | null }

/**
 * Đơn vị tạm (triệu hồi, bù nhìn): hết giờ thì rời sân, không tính thắng thua. ult (nhóm kit, bản sao Lục Nhĩ): được
 * tự tung tuyệt kỹ khi đủ nộ như tướng thật (đơn vị tạm khác không tung).
 */
export interface TempInfo { kind: 'summon' | 'decoy'; until: number; owner: SimUnit; ult?: boolean }

/** Lý do thôi giữ hậu: địch tới gần, người phía trước ngã, không còn ai lao tới, hết HOLD_MAX. */
export type HoldEnd = 'near' | 'fallen' | 'clear' | 'time';

export type UnitState = 'idle' | 'move' | 'windup' | 'recover' | 'skip' | 'stunned' | 'dash' | 'knocked' | 'hold' | 'dead';

/** Trạng thái một tướng trong trận. Client chỉ đọc (vị trí, hướng, máu, nộ, trạng thái). */
export interface SimUnit {
  readonly uid: string;
  readonly index: number;
  readonly side: 0 | 1;
  readonly cell: number;
  readonly level: number;
  /** Sao lúc vào trận (đơn vị sinh giữa trận: sao của SpawnSpec). */
  readonly star: number;
  /** Nhóm kit: thức tỉnh, bậc Siêu Việt, bonus ngoài (UnitInput.bonus) lúc vào trận; bản sao (summon clone) chép theo. */
  readonly awakened: boolean;
  readonly transcend: number;
  readonly extraBonus: readonly Bonus[];
  readonly boss: boolean;
  readonly name: string;
  readonly def: HeroDef;
  readonly melee: boolean;
  readonly radius: number;
  readonly moveSpeed: number;
  /** Chiêu đang dùng: tuyệt kỹ đã nâng cấp ở 4 sao, pha boss đổi chiêu thì thay ở đây. Luôn đọc chiêu qua đây, không qua def. */
  /** ultimate null: không có tuyệt kỹ (tướng R), không tích nộ. */
  /** transcend: chiêu Siêu Việt đang mở; null là chưa Siêu Việt tới bậc mở hoặc tướng không có. */
  skills: { basic: SkillDef; ultimate: SkillDef | null; transcend: TranscendSkillDef | null };
  /** Nội tại đang bật (passive.effect, extra, awakened; tướng R dưới 2 sao thì rỗng). */
  passives: PassiveEffect[];
  base: Stats;
  hp: number;
  maxHp: number;
  rage: number;
  buffs: Buff[];
  stunUntil: number;
  silenceUntil: number;
  alive: boolean;
  revived: boolean;
  actions: number;
  dealt: number;
  x: number;
  y: number;
  facing: 1 | -1;
  state: UnitState;
  target: SimUnit | null;
  retargetAt: number;
  nextAttackAt: number;
  busyUntil: number;
  action: Action | null;
  motion: Motion | null;
  /** Sát thủ đã nhảy vào hàng sau (mỗi trận một lần). */
  leapt: boolean;
  /** Cận chiến xuất phát ở hàng sau, còn đồng đội đứng trước: đứng giữ hậu, chỉ ra tay khi địch tới gần. */
  holding: boolean;
  /** Vì sao thôi giữ hậu (movement.ts hold); null khi chưa từng giữ hoặc thôi giữ vì lệnh tuyệt kỹ, khiêu khích, đổi chỗ. */
  holdEnd: HoldEnd | null;
  dashReadyAt: number;
  /** Tam Tài: người đứng trước trong cùng cột, đỡ một phần sát thương cho tướng này. */
  guard: SimUnit | null;
  guardPct: number;
  /** Người chơi đã ra lệnh tung tuyệt kỹ, chờ tới lúc tung được (khoảng nghỉ ULT_GAP, đang ra đòn, chưa áp sát). */
  ultRequested: boolean;
  /** Ô xuất phát trên sân (dashBack lùi về đây). */
  home: { x: number; y: number };
  /** Trạng thái theo thời gian (status.ts). */
  statuses: StatusInst[];
  /** Khác null: đơn vị tạm. */
  temp: TempInfo | null;
  /** Cổng của chế độ defense: không di chuyển, không ra đòn, không nộ. */
  gate: boolean;
  /** Quái sinh theo sóng (chế độ defense). */
  wave: boolean;
  /** Pha boss hiện tại, 0 là chưa đổi pha. */
  phase: number;
  /** Kẻ vừa đánh trúng mình gần nhất (luật 'lastAttacker'). */
  lastAttacker: SimUnit | null;
  /** Số tuyệt kỹ đã tung (nội tại firstUltBonus). */
  ults: number;
  /** Số lần đã hồi sinh (nội tại multiRevive). */
  revives: number;
  /** Bộ nhớ tự do cho nội tại, luật biến đổi (khóa do module tự đặt). */
  mem: Record<string, number>;
  // Chiêu Siêu Việt (skills.transcend), client đọc để vẽ vòng hồi chiêu
  /**
   * Giây trận sớm nhất được tung chiêu Siêu Việt lần kế; Infinity là không có chiêu. Tới giờ mà đang choáng, câm lặng, mê hoặc,
   * đang ra đòn hay chưa áp sát (cận chiến) thì chờ, không dồn lượt: lần sau tính từ lúc tung thật.
   */
  tcReadyAt: number;
  /** Giây trận bắt đầu đếm lượt chờ hiện tại (0 lúc vào trận, rồi lúc tung gần nhất). Tiến độ = (time - tcFrom) / (tcReadyAt - tcFrom), kẹp 0 tới 1. */
  tcFrom: number;
  /** Giây hồi giữa hai lần tung (chiêu ghi cooldown thì lấy, không thì progression.transcendSkill.cooldown); 0 là không có chiêu. */
  tcCooldown: number;
  /** Số lần đã tung chiêu Siêu Việt. */
  tcCasts: number;
}
