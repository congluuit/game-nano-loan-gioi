// Đi Công Tác: số liệu ở expeditions.json, chữ ở text/expedition.vi.json.
// Bảng đơn của một ngày game sinh tất định từ hạt giống (expeditionBoard), nên server dựng lại được. Mỗi đơn là một mẫu công tác
// (missions) với một thời lượng (durations). Thưởng chốt lúc gửi: expeditionReward(mẫu, giờ, ải đã qua, đủ yêu cầu).
// Logic gửi, nhận, đổi đơn ở @nxt/core reducers/expedition.ts. Số đã dò (core-expedition) theo scripts/expedition-lib.ts: một ngày
// chơi đều 3 ô x 8 giờ cho khoảng 3 giờ treo máy vàng và kinh nghiệm khi không đủ yêu cầu, 4,5 giờ khi đủ, cộng vật liệu; in bảng bằng
// pnpm --filter @nxt/data expedition.
import type { Role } from '@nxt/sim';
import { Rng } from '@nxt/sim';
import { heroes } from './content';
import { idleRate } from './idle';
import type { ItemId, Reward } from './items';
import { mergeReward } from './items';
import { MAX_STAGE, stageChapterId, STAGES_PER_CHAPTER } from './stages';
import type { FeatureId } from './unlocks';
import expeditionsJson from './expeditions.json';
import expeditionTextJson from './text/expedition.vi.json';

/** Yêu cầu của đơn: count tướng thuộc phe faction, hoặc có vai role (ghi đúng một trong hai). */
export interface ExpeditionNeed { faction?: string; role?: Role; count: number }

export interface ExpeditionMissionDef {
  id: string;
  /** Số tướng phải gửi (1 đến heroesMax). */
  heroes: number;
  need: ExpeditionNeed;
  /** Thưởng mỗi giờ: idleMinutes phút vàng và kinh nghiệm treo máy theo ải đã qua, cộng items cố định. */
  perHour: { idleMinutes: number; items: Reward };
}

export interface ExpeditionDurationDef {
  hours: number;
  /** Trọng số khi sinh bảng đơn. */
  weight: number;
  /** Hệ số thưởng mỗi giờ của thời lượng (đơn ngắn nhỉnh hơn một chút, thưởng người mở app thường). */
  mult: number;
}

export interface ExpeditionData {
  feature: FeatureId;
  /** Số công tác chạy cùng lúc; có thẻ tháng thì slotsMonthly (entitlements.monthlyCardUntil > now). */
  slots: number;
  slotsMonthly: number;
  /** Số đơn trên bảng mỗi ngày. */
  board: number;
  heroesMax: number;
  durations: ExpeditionDurationDef[];
  /** Đủ yêu cầu thì thưởng nhân metMult. */
  metMult: number;
  /** Đổi bảng đơn: free lần đầu mỗi ngày miễn phí, sau đó gem[lần trả] kim cương, hết bảng thì hết lượt. */
  refresh: { free: number; gem: number[] };
  /** Vé Công Tác: dùng item (qty 1) cho một lượt đang đi thì tướng về ngay và nhận thưởng luôn (lệnh expedition_rush). */
  rush: { item: string };
  missions: ExpeditionMissionDef[];
}

export const expeditionData = expeditionsJson as unknown as ExpeditionData;

/** Một đơn trên bảng của ngày: chỉ số trên bảng, mẫu, thời lượng. */
export interface ExpeditionOffer { index: number; mission: string; hours: number }

export function expeditionMission(id: string, d: ExpeditionData = expeditionData): ExpeditionMissionDef | undefined {
  return d.missions.find(m => m.id === id);
}

/**
 * Bảng đơn tất định từ seed (core lấy hashSeed của save, ngày game, số lần đổi đơn): d.board đơn, mẫu không trùng nhau trong
 * một bảng khi đủ mẫu, thời lượng theo trọng số.
 */
export function expeditionBoard(seed: number, d: ExpeditionData = expeditionData): ExpeditionOffer[] {
  const rng = new Rng(seed >>> 0);
  const pool = [...d.missions];
  const total = d.durations.reduce((s, x) => s + x.weight, 0);
  const out: ExpeditionOffer[] = [];
  for (let i = 0; i < d.board; i++) {
    if (pool.length === 0) pool.push(...d.missions);
    const m = pool.splice(rng.int(pool.length), 1)[0]!;
    let roll = rng.range(0, total);
    let dur = d.durations[0]!;
    for (const x of d.durations) { if (roll < x.weight) { dur = x; break; } roll -= x.weight; }
    out.push({ index: i, mission: m.id, hours: dur.hours });
  }
  return out;
}

/** Số tướng trong heroIds khớp yêu cầu need (phe hoặc vai theo heroes của @nxt/data). */
export function expeditionMatches(need: ExpeditionNeed, heroIds: readonly string[]): number {
  let n = 0;
  for (const id of heroIds) {
    const h = heroes[id];
    if (!h) continue;
    if (need.faction ? h.faction === need.faction : need.role ? h.role === need.role : false) n++;
  }
  return n;
}

const clampStage = (stage: number) => Math.min(MAX_STAGE, Math.max(1, Math.floor(stage) || 1));

/** Thưởng của một đơn khi gửi ở ải đã qua stage; met là đủ yêu cầu (nhân metMult). Làm tròn từng dòng, bỏ dòng 0. */
export function expeditionReward(mission: ExpeditionMissionDef, hours: number, stage: number, met: boolean, d: ExpeditionData = expeditionData): Reward {
  const s = clampStage(stage);
  const rate = idleRate(s, stageChapterId(s), STAGES_PER_CHAPTER);
  const dur = d.durations.find(x => x.hours === hours);
  const k = hours * (dur?.mult ?? 1) * (met ? d.metMult : 1);
  const minutes = mission.perHour.idleMinutes * k;
  const out: Reward = [
    { item: 'vang' as ItemId, qty: Math.round(rate.gold * minutes) },
    { item: 'kinhnghiem' as ItemId, qty: Math.round(rate.exp * minutes) },
    ...mission.perHour.items.map(r => ({ item: r.item, qty: Math.round(r.qty * k) }))
  ];
  return mergeReward(out.filter(r => r.qty > 0));
}

export interface ExpeditionText {
  title: string;
  intro: string;
  send: string;
  claim: string;
  claimAll: string;
  refresh: string;
  empty: string;
  busy: string;
  away: string;
  met: string;
  missions: Record<string, { name: string; desc: string }>;
}

const expeditionText = expeditionTextJson as unknown as ExpeditionText;

export function expeditionTextOf(): ExpeditionText {
  return expeditionText;
}

/** Lỗi dữ liệu Đi Công Tác (rỗng là hợp lệ). itemIds để soát vật phẩm trong thưởng; factions, roles để soát yêu cầu. */
export function validateExpeditions(d: ExpeditionData, itemIds: readonly string[], factions: readonly string[], roles: readonly string[]): string[] {
  const errs: string[] = [];
  if (!(d.slots >= 1 && d.slotsMonthly >= d.slots)) errs.push('slots, slotsMonthly không hợp lệ');
  if (!(d.board >= 1)) errs.push('board phải từ 1');
  if (!(d.heroesMax >= 1)) errs.push('heroesMax phải từ 1');
  if (d.durations.length === 0) errs.push('thiếu durations');
  for (const x of d.durations) if (!(x.hours > 0 && x.weight > 0 && x.mult > 0)) errs.push(`durations ${x.hours} giờ không hợp lệ`);
  if (!(d.metMult >= 1)) errs.push('metMult phải từ 1');
  const seen = new Set<string>();
  for (const m of d.missions) {
    if (seen.has(m.id)) errs.push(`trùng mẫu ${m.id}`);
    seen.add(m.id);
    if (!(Number.isInteger(m.heroes) && m.heroes >= 1 && m.heroes <= d.heroesMax)) errs.push(`${m.id}: heroes ngoài 1 đến ${d.heroesMax}`);
    const n = m.need;
    if (!!n.faction === !!n.role) errs.push(`${m.id}: yêu cầu ghi đúng một trong faction, role`);
    if (n.faction && !factions.includes(n.faction)) errs.push(`${m.id}: không có phe ${n.faction}`);
    if (n.role && !roles.includes(n.role)) errs.push(`${m.id}: không có vai ${n.role}`);
    if (!(Number.isInteger(n.count) && n.count >= 1 && n.count <= m.heroes)) errs.push(`${m.id}: count ngoài 1 đến ${m.heroes}`);
    if (!(m.perHour.idleMinutes >= 0)) errs.push(`${m.id}: idleMinutes âm`);
    for (const r of m.perHour.items) if (!itemIds.includes(r.item) || !(r.qty > 0)) errs.push(`${m.id}: vật phẩm ${r.item} không hợp lệ`);
    if (!expeditionText.missions[m.id]) errs.push(`${m.id}: thiếu chữ trong text/expedition.vi.json`);
  }
  return errs;
}
