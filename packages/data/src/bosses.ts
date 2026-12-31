// Săn Boss bản offline ("Boss Nhà"): mỗi ngày game một boss trong 7 con xoay theo thứ, trận 60 giây,
// điểm là sát thương lên boss (BattleLog.score.bossDamage của sim, chế độ boss). Số liệu ở bosses.json, chữ ở text/boss.vi.json;
// logic (vé, lượt, máu theo ngày, cộng dồn, mốc, kỷ lục, xem) ở @nxt/core reducers/boss.ts.
// Quy ước:
//   - Boss của ngày: rotation[số ngày từ epoch % 7]. epoch là thứ Hai nên rotation[0] là boss thứ Hai (bossWeekday).
//   - Máu boss chốt ở lượt đầu mỗi ngày: bossMaxHpAt(lực chiến, ải gốc), lực chiến là tổng powerOf của powerTop tướng mạnh
//     nhất (core tính, không phụ thuộc đội đang xếp), ải gốc là max(1, campaign.cleared). Lực chiến được pha với lực chiến tham
//     chiếu của ải (refPower) theo stageWeight rồi qua hpExp, nhân hpPerPower, sàn minHp; đội mạnh hơn mức của ải gặp boss ít máu
//     hơn. bossMaxHp(lực chiến) là bản không pha (stageWeight 0), giữ cho chỗ gọi cũ. Máu giữ qua các lượt trong ngày: lượt sau
//     vào trận với máu còn lại (UnitInput.hp của sim), nên sát thương cộng dồn tới khi boss gục.
//   - Cấp boss là cấp địch của ải gốc (stageDef.enemyLevel, ải gốc là ải chiến dịch cao nhất đã qua lúc đánh) cộng levelAdd chung
//     cộng level riêng; sao là sao địch của ải gốc cộng starAdd (kẹp trần bảng sao). bonus riêng (Bonus của sim) chỉnh công,
//     thủ, tốc; máu không theo bonus mà theo maxHp. modifiers riêng (tùy chọn) là luật trận của boss đó.
//   - Thưởng mỗi lượt (bossFightReward): fight.reward, cộng perPct nhân số phần trăm máu tối đa đã bào trong lượt (làm tròn
//     xuống, tối đa 100), cộng vàng bằng goldMinutes phút treo máy ở ải gốc.
//   - Mốc (milestones): sát thương cộng dồn trong ngày vượt pct x máu tối đa (làm tròn lên) thì nhận reward của mốc cộng vàng
//     goldMinutes phút, mỗi mốc một lần mỗi ngày. Mốc pct 1 là boss gục.
//   - Đội: khóa đội 'boss' (lineups.boss của core); đội rỗng thì client dùng đội chiến dịch.
import type { Bonus, HeroDef, Modifier, UnitInput } from '@nxt/sim';
import { heroes } from './content';
import { idleRate } from './idle';
import type { ItemId, Reward } from './items';
import { mergeReward } from './items';
import { progression } from './progression';
import { MAX_STAGE, stageChapterId, stageDef, STAGES_PER_CHAPTER } from './stages';
import type { FeatureId } from './unlocks';
import bossesJson from './bosses.json';
import bossTextJson from './text/boss.vi.json';

export interface BossDef {
  /** Id tướng trong heroes/monsters.json (HeroDef có phases). */
  id: string;
  /** Nền trận (đường dẫn trong public). */
  bg: string;
  /** Cấp cộng thêm riêng của boss này. */
  level: number;
  /** Bonus chỉ số riêng (không tính hp: máu theo maxHp). */
  bonus: Bonus[];
  /** Luật trận riêng (tùy chọn). */
  modifiers?: Modifier[];
}

export interface BossFightDef {
  /** Thưởng cố định mỗi lượt nộp. */
  reward: Reward;
  /** Nhân với số phần trăm máu tối đa bào được trong lượt (0 đến 100). */
  perPct: Reward;
  /** Vàng bằng chừng này phút treo máy ở ải gốc. */
  goldMinutes: number;
}

export interface BossMilestoneDef {
  /** Phần máu tối đa (0..1] mà sát thương cộng dồn trong ngày phải đạt. */
  pct: number;
  reward: Reward;
  goldMinutes: number;
}

export interface BossData {
  feature: FeatureId;
  ticket: ItemId;
  currency: ItemId;
  /** Ngày đầu đếm (thứ Hai). */
  epoch: string;
  /** Giây mỗi trận (BattleInput.maxTime). */
  maxTime: number;
  hpPerPower: number;
  /**
   * Số mũ lực chiến (tùy chọn, mặc định 1): máu = hpPerPower x hpRef x (lực chiến / hpRef)^hpExp. Dưới 1 thì máu tăng chậm hơn
   * lực chiến, bù cho sát thương của đội tăng chậm hơn lực chiến (lực chiến tính cả máu, thủ) để phần trăm bào phẳng theo chương.
   */
  hpExp?: number;
  /** Lực chiến mốc của hpExp (tùy chọn, mặc định 100.000): ở đúng mức này máu bằng lực chiến x hpPerPower. */
  hpRef?: number;
  /**
   * Phần máu theo ải gốc (tùy chọn, mặc định 0) của bossMaxHpAt: lực chiến đem nhân là lực chiến^(1 - stageWeight) x
   * refPower(ải gốc)^stageWeight. 0 là thuần theo lực chiến (như bossMaxHp), 1 là thuần theo ải. Trên 1 thì đội càng mạnh hơn
   * mức tham chiếu của ải, máu boss càng thấp đi (đội mạnh hơn đường cong gục được boss).
   */
  stageWeight?: number;
  /** Lực chiến của đội tham chiếu (đúng đường cong) theo ải gốc: các điểm [ải, lực chiến] tăng dần, nội suy theo log. */
  refPower?: [number, number][];
  /** Máu tối đa thấp nhất. */
  minHp: number;
  /** Số tướng mạnh nhất tính lực chiến. */
  powerTop: number;
  levelAdd: number;
  starAdd: number;
  /** 7 id boss theo thứ Hai tới Chủ Nhật. */
  rotation: string[];
  bosses: BossDef[];
  fight: BossFightDef;
  /** Tăng dần theo pct. */
  milestones: BossMilestoneDef[];
}

export const bossData = bossesJson as unknown as BossData;

export function bossDef(id: string, d: BossData = bossData): BossDef | undefined {
  return d.bosses.find(b => b.id === id);
}

/** Số ngày từ epoch tới ngày day (YYYY-MM-DD); ngày hỏng thì 0. */
export function bossDayIndex(day: string, d: BossData = bossData): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  if (Number.isNaN(t) || Number.isNaN(e)) return 0;
  return Math.max(0, Math.round((t - e) / 86400000));
}

/** Thứ trong tuần game của ngày day: 0 là thứ Hai, 6 là Chủ Nhật. */
export function bossWeekday(day: string, d: BossData = bossData): number {
  return bossDayIndex(day, d) % 7;
}

/** Id boss của ngày day. */
export function bossOfDay(day: string, d: BossData = bossData): string {
  return d.rotation[bossDayIndex(day, d) % d.rotation.length]!;
}

/** Máu tối đa của boss khi lực chiến là power. */
export function bossMaxHp(power: number, d: BossData = bossData): number {
  return Math.max(d.minHp, Math.round(bossHpPower(power, d) * d.hpPerPower));
}

/**
 * Máu tối đa của boss khi lực chiến là power và ải gốc (ải cao nhất đã qua, max(1, campaign.cleared)) là stage: như bossMaxHp
 * nhưng lực chiến được pha với lực chiến tham chiếu của ải theo stageWeight. Hàm thuần, tất định theo (power, stage).
 */
export function bossMaxHpAt(power: number, stage: number, d: BossData = bossData): number {
  const w = d.stageWeight ?? 0;
  const p = Math.max(1, power);
  if (w === 0 || !d.refPower?.length) return bossMaxHp(power, d);
  const mix = Math.exp((1 - w) * Math.log(p) + w * Math.log(bossRefPower(stage, d)));
  return bossMaxHp(mix, d);
}

/** Lực chiến tham chiếu của ải gốc stage (refPower nội suy theo log, kẹp hai đầu); không có bảng thì 0. */
export function bossRefPower(stage: number, d: BossData = bossData): number {
  const t = d.refPower;
  if (!t?.length) return 0;
  const s = Math.max(1, stage);
  if (s <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) {
    const [s1, p1] = t[i]!;
    if (s <= s1) {
      const [s0, p0] = t[i - 1]!;
      const k = (s - s0) / (s1 - s0);
      return Math.round(Math.exp(Math.log(p0) + k * (Math.log(p1) - Math.log(p0))));
    }
  }
  return t[t.length - 1]![1];
}

/** Lực chiến quy đổi để nhân hpPerPower (hpExp, hpRef; mặc định là chính lực chiến). */
export function bossHpPower(power: number, d: BossData = bossData): number {
  const p = Math.max(0, power);
  const e = d.hpExp ?? 1;
  if (e === 1 || p === 0) return p;
  const ref = d.hpRef ?? 100_000;
  return ref * Math.pow(p / ref, e);
}

const clampStage = (stage: number) => Math.min(MAX_STAGE, Math.max(1, Math.floor(stage) || 1));

/** Cấp, sao của boss ở ải gốc stage. */
export function bossGrowth(def: BossDef, stage: number, d: BossData = bossData): { level: number; star: number } {
  const sd = stageDef(clampStage(stage));
  const star = Math.min(progression.starMult.length - 1, Math.max(1, sd.enemyStar + d.starAdd));
  return { level: Math.max(1, sd.enemyLevel + d.levelAdd + def.level), star };
}

/** Đơn vị boss cho BattleInput.right: ô giữa, cờ boss, máu tối đa maxHp, vào trận với hp máu (không ghi là đầy). */
export function bossUnit(def: BossDef, stage: number, maxHp: number, hp?: number, d: BossData = bossData): UnitInput {
  const g = bossGrowth(def, stage, d);
  return {
    heroId: def.id, cell: 4, level: g.level, star: g.star, boss: true, maxHp,
    ...(hp !== undefined && hp < maxHp ? { hp } : {}),
    ...(def.bonus.length ? { bonus: def.bonus } : {})
  };
}

/** Một trận Săn Boss đầy đủ để dựng BattleInput (thiếu phe ta và seed). */
export interface BossBattleDef {
  boss: BossDef;
  hero: HeroDef;
  stage: number;
  maxHp: number;
  /** Máu lúc vào trận. */
  hp: number;
  unit: UnitInput;
  maxTime: number;
  bg: string;
  modifiers: Modifier[];
}

export function bossBattle(id: string, stage: number, maxHp: number, hp: number = maxHp, d: BossData = bossData): BossBattleDef | null {
  const def = bossDef(id, d);
  const hero = heroes[id];
  if (!def || !hero) return null;
  const start = Math.min(maxHp, Math.max(1, Math.round(hp)));
  return {
    boss: def, hero, stage: clampStage(stage), maxHp, hp: start, unit: bossUnit(def, stage, maxHp, start, d),
    maxTime: d.maxTime, bg: def.bg, modifiers: def.modifiers ?? []
  };
}

/** Vàng bằng minutes phút treo máy ở ải gốc stage (làm tròn). */
export function bossGold(stage: number, minutes: number): number {
  if (!(minutes > 0)) return 0;
  const s = clampStage(stage);
  return Math.round(idleRate(s, stageChapterId(s), STAGES_PER_CHAPTER).gold * minutes);
}

const times = (r: Reward, k: number): Reward => r.map(x => ({ item: x.item, qty: x.qty * k }));

/** Số phần trăm máu tối đa của dealt (làm tròn xuống, 0 đến 100). */
export function bossPct(dealt: number, maxHp: number): number {
  if (!(maxHp > 0)) return 0;
  return Math.min(100, Math.max(0, Math.floor((100 * dealt) / maxHp)));
}

/** Thưởng một lượt bào được dealt máu (boss có maxHp) ở ải gốc stage. */
export function bossFightReward(dealt: number, maxHp: number, stage: number, d: BossData = bossData): Reward {
  const f = d.fight;
  const gold = bossGold(stage, f.goldMinutes);
  return mergeReward([...f.reward, ...times(f.perPct, bossPct(dealt, maxHp)), ...(gold > 0 ? [{ item: 'vang', qty: gold }] : [])]);
}

/** Sát thương cộng dồn cần để đạt mốc m (làm tròn lên, tối đa maxHp). */
export function bossMilestoneHp(m: BossMilestoneDef, maxHp: number): number {
  return Math.min(maxHp, Math.ceil(m.pct * maxHp));
}

/** Thưởng của mốc thứ index ở ải gốc stage. */
export function bossMilestoneReward(index: number, stage: number, d: BossData = bossData): Reward {
  const m = d.milestones[index];
  if (!m) return [];
  const gold = bossGold(stage, m.goldMinutes);
  return mergeReward([...m.reward, ...(gold > 0 ? [{ item: 'vang', qty: gold }] : [])]);
}

/** Chỉ số mốc mà sát thương cộng dồn damage đã đạt (boss có maxHp). */
export function bossMilestonesReached(damage: number, maxHp: number, d: BossData = bossData): number[] {
  const out: number[] = [];
  d.milestones.forEach((m, i) => { if (damage >= bossMilestoneHp(m, maxHp)) out.push(i); });
  return out;
}

// Chữ

export interface BossText {
  name: string;
  tagline: string;
  noTicket: string;
  /** Boss hôm nay đã gục, không đánh tiếp được. */
  defeated: string;
  tips: string[];
  /** Theo id boss: câu giới thiệu, tên thứ trong tuần. */
  bosses: Record<string, { intro: string; weekday: string }>;
  /** Tên mốc theo chỉ số của milestones. */
  milestones: string[];
  /** Câu hết trận: boss gục, hết giờ, cả đội ngã. */
  result: { kill: string[]; timeUp: string[]; lose: string[] };
  record: string[];
}

const bossText = bossTextJson as unknown as BossText;

export function bossTextOf(): BossText {
  return bossText;
}

// Kiểm dữ liệu

export function validateBosses(d: BossData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.ticket)) errs.push(`vé ${d.ticket} không có`);
  if (!itemIds.has(d.currency)) errs.push(`tiền ${d.currency} không có`);
  if (Number.isNaN(Date.parse(`${d.epoch}T00:00:00Z`))) errs.push('epoch hỏng');
  else if (new Date(`${d.epoch}T00:00:00Z`).getUTCDay() !== 1) errs.push('epoch phải là thứ Hai');
  if (!(d.maxTime > 0)) errs.push('maxTime phải dương');
  if (!(d.hpPerPower > 0)) errs.push('hpPerPower phải dương');
  if (d.hpExp !== undefined && !(d.hpExp > 0 && d.hpExp <= 1)) errs.push('hpExp phải trong (0, 1]');
  if (d.hpRef !== undefined && !(d.hpRef > 0)) errs.push('hpRef phải dương');
  if (d.stageWeight !== undefined && !(d.stageWeight >= 0 && d.stageWeight <= 5)) errs.push('stageWeight phải trong [0, 5]');
  if ((d.stageWeight ?? 0) > 0 && !d.refPower?.length) errs.push('stageWeight cần refPower');
  d.refPower?.forEach(([s, p], i) => {
    if (!(Number.isInteger(s) && s >= 1 && p > 0)) errs.push(`refPower ${i}: ải hoặc lực chiến không hợp lệ`);
    if (i > 0 && !(s > d.refPower![i - 1]![0] && p >= d.refPower![i - 1]![1])) errs.push(`refPower ${i}: không tăng dần`);
  });
  if (!(d.minHp > 0)) errs.push('minHp phải dương');
  if (!(Number.isInteger(d.powerTop) && d.powerTop >= 1)) errs.push('powerTop phải là số nguyên từ 1');
  if (d.rotation.length !== 7) errs.push('rotation phải có 7 boss');
  const ids = new Set<string>();
  for (const b of d.bosses) {
    if (ids.has(b.id)) errs.push(`boss ${b.id} trùng`);
    ids.add(b.id);
    const h = heroes[b.id];
    if (!h) errs.push(`boss ${b.id} không có trong heroes`);
    else if (!h.monster) errs.push(`boss ${b.id} không phải quái`);
    if (!b.bg) errs.push(`boss ${b.id}: thiếu nền`);
    if (!Number.isInteger(b.level)) errs.push(`boss ${b.id}: level phải nguyên`);
    if (b.bonus.some(x => x.stat === 'hp')) errs.push(`boss ${b.id}: không dùng bonus hp (máu theo maxHp)`);
  }
  for (const id of d.rotation) if (!ids.has(id)) errs.push(`rotation: boss ${id} không có trong bosses`);
  const reward = (where: string, r: Reward) => {
    for (const x of r) {
      if (!itemIds.has(x.item)) errs.push(`${where}: ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errs.push(`${where}: số lượng ${x.item} không hợp lệ`);
    }
  };
  reward('fight.reward', d.fight.reward);
  reward('fight.perPct', d.fight.perPct);
  if (!(d.fight.goldMinutes >= 0)) errs.push('fight.goldMinutes không hợp lệ');
  if (d.milestones.length === 0) errs.push('phải có ít nhất một mốc');
  d.milestones.forEach((m, i) => {
    if (!(m.pct > 0 && m.pct <= 1)) errs.push(`mốc ${i}: pct phải trong (0, 1]`);
    if (i > 0 && !(m.pct > d.milestones[i - 1]!.pct)) errs.push(`mốc ${i}: pct không tăng`);
    if (!(m.goldMinutes >= 0)) errs.push(`mốc ${i}: goldMinutes không hợp lệ`);
    reward(`mốc ${i}`, m.reward);
  });
  return errs;
}
