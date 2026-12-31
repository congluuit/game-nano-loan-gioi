// Khu Tập Thể: giao tướng vào ba trạm theo ca, thu Cơm Hộp, Giỏ Rau, kinh nghiệm; mang Cơm Hộp vào trận PvE.
// Lương chốt lúc vào ca (pct, stage ghi trong job): tặng quà lên bậc hay qua ải giữa ca không làm ca đang chạy ra nhiều hơn.
// Mọi lệnh đều tất định nên offline chạy như online.
// Nâng cấp trạm (cộng vào pct lúc vào ca), nội thất đặt vào ô có sẵn. Tiện Nghi cộng Vàng treo máy theo số điểm bày ở từng
// lúc: mỗi lần đổi đồ thì chốt phần đã treo vào cozy, nên bày đồ ngay trước khi thu không ăn được cả đợt treo.
// Thăm nhà bạn: khách gọi dorm_water, dorm_stick; hook của apps/api hỏi PlayerActor của chủ khu bằng dorm_watered,
// dorm_stuck (lệnh hệ thống) trước rồi mới đưa kết quả vào ctx.ext.dorm. Chủ khu nhớ ai đã tưới, đã dán trong ngày nên gửi lại
// không cộng đôi. Bảng tin chỉ giữ id người dán, tên do server tra lúc đọc.
import {
  dormData, dormDecor, dormExp, dormItemWork, dormMaxLevel, dormPct, dormSlots, dormStation, dormWork, idleRate, intimacyLevel, mergeReward
} from '@nxt/data';
import type { DormDecor, DormStation, DormStationId, DormZone, ItemId, Reward } from '@nxt/data';
import { HP_SCALE, unitStats } from '@nxt/sim';
import type { BattleInput, Effect } from '@nxt/sim';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { unreleasedHeroes } from '../release';
import type { BattleSession, HeroId, PlayerState } from '../state';
import type { FeatureModule } from './types';
import { dayKey } from '../reducers/daily';
import { heroAway } from '../reducers/expedition';
import { gainHearts } from '../reducers/friends';
import { idleCapMs, idlePreview } from '../reducers/idle';
import { heroIntimacy } from '../reducers/intimacy';
import { grant, spend } from '../reducers/items';
import { skinOf } from '../reducers/skin';
import { fail, isInt, ok } from '../reducers/util';
import { isUnlocked, unlockLabel } from '../unlocks';
import { canUseSticker, cosmeticOwned, grantCosmetic } from './meme';

const HOUR = 3_600_000;
/** Khiên của Cơm Hộp giữ tới hết trận (dài hơn mọi hạn giờ). */
const MEAL_SHIELD_SECONDS = 600;
const MINUTE = 60_000;
/** Độ dài tối đa của một playerId và số người nhớ trong ngày khi dọn save. */
const ID_MAX = 64, LOG_MAX = 200;
const OFFLINE = 'Sang nhà bạn cần có mạng';

/** Ai đã tưới, đã dán sticker trong ngày day. */
export interface DormLog { day: string; water: string[]; stick: string[] }
/** Một sticker trên bảng tin. */
export interface DormNote { by: string; s: string; at: number }

/** Kết quả hỏi chủ khu; có mặt nghĩa là lệnh chạy ở server. */
export interface DormExt {
  water?: { station: DormStationId } | { error: string };
  stick?: { ok: true } | { error: string };
}

/** Ca của một tướng. tưới hộ chỉ cần kéo end về sớm. */
export interface DormJob {
  st: DormStationId;
  h: HeroId;
  hours: number;
  at: number;
  end: number;
  /** Phần trăm thêm và ải đã qua, chốt lúc vào ca. */
  pct: number;
  stage: number;
}
export interface DormState {
  jobs: DormJob[];
  /** Công còn dư của từng trạm ra vật phẩm, chưa đủ một món. */
  rest: Partial<Record<DormStationId, number>>;
  /** Ngày game của used: số Cơm Hộp đã ăn. */
  day: string;
  used: number;
  /** Cấp trạm, thiếu là cấp 1. */
  lv?: Partial<Record<DormStationId, number>>;
  /** Số ô đã mở thêm. */
  open?: Partial<Record<DormZone, number>>;
  /** Ô nào đang bày món gì. */
  put?: Record<string, ItemId>;
  /** Lần đổi đồ gần nhất và tổng điểm x mili giây từ lần thu rương trước tới lúc đó. */
  cozy?: { at: number; sum: number };
  /** Tướng chủ khu chọn ra sân, thiếu là tự xếp. */
  show?: HeroId[];
  /** Mình đã sang nhà ai hôm nay. */
  visit?: DormLog;
  /** Ai đã sang nhà mình hôm nay. */
  guests?: DormLog;
  /** Bảng tin, cũ trước. */
  board?: DormNote[];
  /** Lần cuối chủ khu mở bảng tin. */
  seen?: number;
}

export type DormCommand =
  | { kind: 'dorm_assign'; station: DormStationId; heroes: HeroId[]; hours: number }
  /** Thu mọi ca đã xong của trạm, thiếu station là cả khu. */
  | { kind: 'dorm_collect'; station?: DormStationId }
  | { kind: 'dorm_upgrade'; station: DormStationId }
  | { kind: 'dorm_buy'; item: ItemId }
  /** Bày món vào ô; item rỗng là cất. Món đang ở ô khác thì chuyển sang, hai ô đều có đồ thì đổi chỗ. */
  | { kind: 'dorm_place'; slot: string; item: ItemId }
  /** Mở ô kế tiếp của khu vực. */
  | { kind: 'dorm_slot'; zone: DormZone }
  /** Chọn tướng ra sân, rỗng là để tự xếp. */
  | { kind: 'dorm_show'; heroes: HeroId[] }
  | { kind: 'dorm_water'; friend: string }
  | { kind: 'dorm_stick'; friend: string; sticker: string }
  /** Hai lệnh hệ thống, chạy ở chủ khu. */
  | { kind: 'dorm_watered'; by: string }
  | { kind: 'dorm_stuck'; by: string; sticker: string }
  /** Chủ khu gỡ một sticker, đánh dấu đã xem bảng tin. */
  | { kind: 'dorm_unstick'; by: string; at: number }
  | { kind: 'dorm_board_seen' }
  /** Mọi ca xong ngay, trả lượt ăn và lượt thăm nhà hôm nay. */
  | { kind: 'dev_dorm' };

const EMPTY: DormState = { jobs: [], rest: {}, day: '', used: 0 };
const lockText = (content: GameContent) => `Khu Tập Thể chưa mở. ${unlockLabel('dorm', content)}`;
const of = (s: PlayerState): DormState => s.dorm ?? EMPTY;

export const dormHeroPct = (state: PlayerState, station: DormStationId, heroId: HeroId, content: GameContent): number =>
  dormPct(station, content.sim.heroes[heroId]?.hobby, intimacyLevel(heroIntimacy(state, heroId).exp)) + (dormLevel(state, station) - 1) * dormData.upgrade.pct;

export const dormLevel = (state: PlayerState, station: DormStationId): number => of(state).lv?.[station] ?? 1;

const zoneOf = (slot: unknown): DormZone | undefined => (['san', 'tuong'] as const).find(z => dormSlots(z).includes(slot as string));
const openSlots = (d: DormState, zone: DormZone): string[] => dormSlots(zone).slice(0, dormData.decor.slots[zone].open + (d.open?.[zone] ?? 0));

/** Đồ bày hợp lệ: ô đã mở, đúng khu vực, đang sở hữu, mỗi món một chỗ. */
function placed(d: DormState, owner: Pick<PlayerState, 'items'>): Record<string, ItemId> {
  const out: Record<string, ItemId> = {}, seen = new Set<string>();
  for (const zone of ['san', 'tuong'] as const) {
    for (const slot of openSlots(d, zone)) {
      const item = d.put?.[slot];
      if (!item || seen.has(item) || dormDecor(item)?.zone !== zone || !cosmeticOwned(owner, item)) continue;
      seen.add(item);
      out[slot] = item;
    }
  }
  return out;
}

const pointsOf = (put: Record<string, ItemId>): number => Object.values(put).reduce((a, i) => a + (dormDecor(i)?.points ?? 0), 0);

/** Tiện Nghi được tính thưởng, đã chặn ở mức tối đa. */
export const dormPoints = (state: PlayerState): number => Math.min(dormData.decor.maxPoints, pointsOf(placed(of(state), state)));

/** Tổng điểm x mili giây của đợt treo đang chạy, và độ dài đợt đó (đã cắt theo giờ chứa tối đa của rương). */
function cozySpan(state: PlayerState, now: number, capMs: number): { sum: number; ms: number } {
  const from = state.idle.lastClaimAt, end = Math.min(now, from + capMs), ms = Math.max(0, end - from);
  const c = of(state).cozy, kept = c && c.at > from ? c : undefined;
  const sum = (kept?.sum ?? 0) + dormPoints(state) * Math.max(0, end - (kept?.at ?? from));
  return { sum: Math.min(sum, dormData.decor.maxPoints * ms), ms };
}

/** Vàng Tiện Nghi của rương đang treo, base là vàng treo máy gốc của cả đợt. 100 điểm là 1%. */
export function dormIdleGold(state: PlayerState, base: number, now: number, capMs: number): number {
  const { sum, ms } = cozySpan(state, now, capMs);
  return ms > 0 ? Math.floor((base * (sum / ms)) / 10_000) : 0;
}
/** Nhận nhanh trả ngay nên tính theo đồ đang bày. */
export const dormQuickGold = (state: PlayerState, base: number): number => Math.floor((base * dormPoints(state)) / 10_000);

const priceText = (price: { item: ItemId; qty: number }, content: GameContent) =>
  `Không đủ ${price.item === 'vang' ? 'Đồng Xu Vàng' : content.items[price.item]?.name ?? price.item} (cần ${price.qty.toLocaleString('vi-VN')})`;

/** Trừ price rồi ghi next vào nhánh dorm. */
function pay(state: PlayerState, price: { item: ItemId; qty: number }, next: Partial<DormState>, ctx: Ctx, meta: Record<string, string | number>): ApplyResult {
  const paid = spend(state, [price], ctx);
  if (!paid) return fail(priceText(price, ctx.content));
  return ok({ ...paid, dorm: { ...of(state), ...next } }, { reward: [], cost: [price], meta });
}
const gold = (qty: number) => ({ item: 'vang', qty });

function upgrade(state: PlayerState, station: DormStationId, ctx: Ctx): ApplyResult {
  if (!dormStation(station)) return fail('Không có trạm này');
  const lv = dormLevel(state, station), price = dormData.upgrade.price[lv - 1];
  if (price === undefined) return fail('Trạm đã hết cấp');
  return pay(state, gold(price), { lv: { ...of(state).lv, [station]: lv + 1 } }, ctx, { station, level: lv + 1 });
}

function openSlot(state: PlayerState, zone: DormZone, ctx: Ctx): ApplyResult {
  const def = zone === 'san' || zone === 'tuong' ? dormData.decor.slots[zone] : undefined;
  if (!def) return fail('Không có chỗ này');
  const n = of(state).open?.[zone] ?? 0, price = def.price[n];
  if (price === undefined) return fail('Đã mở hết ô');
  return pay(state, gold(price), { open: { ...of(state).open, [zone]: n + 1 } }, ctx, { zone, open: n + 1 });
}

function buyDecor(state: PlayerState, item: ItemId, ctx: Ctx): ApplyResult {
  const def = dormDecor(item);
  if (!def) return fail('Không có món này');
  if (cosmeticOwned(state, item)) return fail('Đã có món này rồi');
  if (!def.price) return fail('Món này không bán, chỉ được tặng');
  const paid = spend(state, [def.price], ctx);
  if (!paid) return fail(priceText(def.price, ctx.content));
  const reward: Reward = [{ item, qty: 1 }], got = grant(paid, reward, ctx);
  return got.ok ? ok(got.state, { reward, cost: [def.price], meta: { item } }) : fail(got.error);
}

function place(state: PlayerState, slot: string, item: ItemId, ctx: Ctx): ApplyResult {
  const zone = zoneOf(slot), d = of(state);
  if (!zone) return fail('Không có ô này');
  if (!openSlots(d, zone).includes(slot)) return fail('Ô này chưa mở');
  const put = placed(d, state), old = put[slot];
  if (item === '') {
    if (!old) return fail('Ô này đang trống');
    delete put[slot];
  } else {
    const def = dormDecor(item);
    if (!def) return fail('Không có món này');
    if (def.zone !== zone) return fail(zone === 'san' ? 'Món này để treo tường' : 'Món này để bày ngoài sân');
    if (!cosmeticOwned(state, item)) return fail('Chưa có món này');
    if (old === item) return fail('Món này đang ở đây rồi');
    const from = Object.keys(put).find(k => put[k] === item);
    if (from) { if (old) put[from] = old; else delete put[from]; }
    put[slot] = item;
  }
  const cozy = { at: ctx.now, sum: cozySpan(state, ctx.now, idleCapMs(state, ctx.now, ctx.content)).sum };
  return ok({ ...state, dorm: { ...d, put, cozy } }, { reward: [], cost: [], meta: { slot } });
}

export interface DormDecorView {
  /** Điểm được tính, điểm tối đa được tính, tổng điểm bày thật. */
  points: number;
  max: number;
  raw: number;
  zones: Record<DormZone, { slots: { id: string; open: boolean; item?: ItemId }[]; nextPrice: number | null }>;
  items: (DormDecor & { owned: boolean; slot?: string })[];
}

export function dormDecorView(state: PlayerState): DormDecorView {
  const d = of(state), put = placed(d, state);
  const zone = (z: DormZone) => {
    const open = openSlots(d, z);
    return { slots: dormSlots(z).map(id => ({ id, open: open.includes(id), item: put[id] })), nextPrice: dormData.decor.slots[z].price[d.open?.[z] ?? 0] ?? null };
  };
  return {
    points: dormPoints(state), max: dormData.decor.maxPoints, raw: pointsOf(put), zones: { san: zone('san'), tuong: zone('tuong') },
    items: dormData.decor.items.map(x => ({ ...x, owned: cosmeticOwned(state, x.item), slot: Object.keys(put).find(k => put[k] === x.item) }))
  };
}

export interface DormCrew { id: HeroId; skin?: string; st?: DormStationId; slot: number; done?: boolean }
/** Bản tóm tắt khu để vẽ, kể cả cho người khác xem: không có tiền, kho đồ, giờ giấc hay lương ca. */
export interface DormCard {
  put: Record<string, ItemId>;
  lv: Record<DormStationId, number>;
  points: number;
  crew: DormCrew[];
  /** Trạm đang có ca chạy (kể cả khi người làm không có chỗ trên sân). */
  busy: DormStationId[];
}

/** Tướng chủ khu chọn ra sân, đã bỏ người không còn dùng được. */
export function dormShow(state: PlayerState, { now, content }: { now: number; content: GameContent }): HeroId[] {
  const off = unreleasedHeroes(content, now);
  return (of(state).show ?? []).filter(id => state.heroes[id] && !off.has(id)).slice(0, dormData.crew);
}

/** Thứ tự lên sân: tướng chủ khu chọn (ai đang có ca thì đứng ở trạm), người có ca, đội chiến dịch, tướng khác. Đủ crew thì dừng. */
export function dormCard(state: PlayerState, { now, content }: { now: number; content: GameContent }): DormCard {
  const off = unreleasedHeroes(content, now), d = of(state);
  const who = (id: HeroId): Pick<DormCrew, 'id' | 'skin'> => { const skin = skinOf(state, id); return skin ? { id, skin } : { id }; };
  const workers: DormCrew[] = dormData.stations.flatMap(s => d.jobs.filter(j => j.st === s.id).map((j, slot) => ({ ...who(j.h), st: s.id, slot, done: j.end <= now })));
  const show = dormShow(state, { now, content });
  const crew = [...workers.filter(m => show.includes(m.id)), ...workers.filter(m => !show.includes(m.id)).slice(0, dormData.crew - show.length)];
  let slot = 0;
  for (const id of [...show, ...state.lineups.campaign.map(s => s.heroId), ...content.heroOrder]) {
    if (crew.length >= dormData.crew) break;
    if (state.heroes[id] && !off.has(id) && !crew.some(m => m.id === id)) crew.push({ ...who(id), slot: slot++ });
  }
  return {
    put: placed(d, state), points: dormPoints(state), crew,
    busy: dormData.stations.map(s => s.id).filter(id => d.jobs.some(j => j.st === id && j.end > now)),
    lv: Object.fromEntries(dormData.stations.map(s => [s.id, dormLevel(state, s.id)])) as Record<DormStationId, number>
  };
}

function after(start: PlayerState, cmd: Command, routed: ApplyResult & { ok: true }, ctx: Ctx): ApplyResult {
  const { state, result } = routed, meta = result.meta ?? {};
  if (cmd.kind === 'claim_idle' || cmd.kind === 'quick_idle') {
    if (!start.dorm?.put) return routed;
    // Cùng hàm với màn Nhà nên số cộng đúng bằng số đang hiện; quảng cáo nhân đôi thì nhân cả phần này.
    const view = idlePreview(start, ctx.now, ctx.content);
    const extra = cmd.kind === 'quick_idle' ? view.quick.cozyGold : view.cozyGold * (meta['auto'] ? 1 : Number(meta['mult']) || 1);
    if (extra <= 0) return routed;
    const reward: Reward = [gold(extra)], got = grant(state, reward, ctx);
    if (!got.ok) return routed;
    return ok(got.state, { ...result, reward: mergeReward([...result.reward, ...reward]), meta: { ...meta, idleBase: meta['idleBase'] ?? (result.reward as unknown as string), dormGold: extra } });
  }
  if (cmd.kind === 'loto_call' && meta['full'] === true) {
    const def = dormData.decor.items.find(x => x.from === 'loto');
    const got = def && grantCosmetic(state, def.item, ctx);
    if (got?.ok && got.reward.length) return ok(got.state, { ...result, reward: mergeReward([...result.reward, ...got.reward]) });
  }
  // Tua giờ lùi mốc thu rương, nên mốc đổi đồ phải lùi theo.
  if (cmd.kind === 'dev_skip_time' && state.dorm?.cozy) {
    return { ...routed, state: { ...state, dorm: { ...state.dorm, cozy: { ...state.dorm.cozy, at: state.dorm.cozy.at - cmd.ms } } } };
  }
  return routed;
}

const expPerMinute = (stage: number, content: GameContent): number => {
  const s = Math.max(1, stage);
  return idleRate(s, content.stageChapter(s), content.campaign.stagesPerChapter, content.idle).exp;
};

/** Sản lượng của các ca ở một trạm, cộng phần dư rest. */
export function dormYield(station: DormStation, jobs: readonly Pick<DormJob, 'hours' | 'pct' | 'stage'>[], rest: number, content: GameContent): { reward: Reward; rest: number } {
  if (station.item) {
    const total = rest + jobs.reduce((a, j) => a + dormWork(j.hours, j.pct), 0);
    const need = dormItemWork(station);
    const qty = Math.floor(total / need);
    return { reward: qty ? [{ item: station.item, qty }] : [], rest: total - qty * need };
  }
  const exp = jobs.reduce((a, j) => a + dormExp(station, dormWork(j.hours, j.pct), expPerMinute(j.stage, content)), 0);
  return { reward: exp ? [{ item: 'kinhnghiem', qty: exp }] : [], rest: 0 };
}

export interface DormStationView {
  id: DormStationId;
  jobs: (DormJob & { left: number; done: boolean })[];
  free: number;
  ready: number;
  /** Thu lúc này được gì. */
  reward: Reward;
  /** Phần trăm món kế đã làm xong, 0 ở trạm ra kinh nghiệm. */
  progress: number;
  level: number;
  /** Giá lên cấp kế, null là hết cấp. */
  nextPrice: number | null;
}
export interface DormView {
  unlocked: boolean;
  lock: string;
  stations: DormStationView[];
  /** Số ca xong chờ thu. */
  ready: number;
  meal: { have: number; left: number };
}

export function dormView(state: PlayerState, { now, content }: { now: number; content: GameContent }): DormView {
  const d = of(state);
  const unlocked = isUnlocked('dorm', state, content);
  const stations = dormData.stations.map(st => {
    const jobs = d.jobs.filter(j => j.st === st.id).map(j => ({ ...j, left: Math.max(0, j.end - now), done: j.end <= now }));
    const done = jobs.filter(j => j.done);
    const y = dormYield(st, done, d.rest[st.id] ?? 0, content);
    return {
      id: st.id, jobs, free: Math.max(0, dormData.perStation - jobs.length), ready: done.length, reward: y.reward,
      progress: st.item ? Math.floor((y.rest * 100) / dormItemWork(st)) : 0,
      level: dormLevel(state, st.id), nextPrice: dormData.upgrade.price[dormLevel(state, st.id) - 1] ?? null
    };
  });
  return {
    unlocked, lock: unlocked ? '' : unlockLabel('dorm', content), stations, ready: stations.reduce((a, s) => a + s.ready, 0),
    meal: { have: state.items[dormData.meal.item] ?? 0, left: Math.max(0, dormData.meal.perDay - eaten(state, now, content)) }
  };
}

const eaten = (state: PlayerState, now: number, content: GameContent): number => {
  const d = of(state);
  return d.day === dayKey(now, content.economy.daily) ? d.used : 0;
};

/** Vì sao tướng chưa vào ca được; rỗng là được. */
export function dormHeroError(state: PlayerState, heroId: HeroId): string {
  if (!state.heroes[heroId]) return 'Chưa có tướng này';
  if (of(state).jobs.some(j => j.h === heroId)) return 'Tướng này đang có ca ở khu tập thể';
  return heroAway(state, heroId) ? 'Tướng này đang đi công tác' : '';
}

function assign(state: PlayerState, cmd: Extract<DormCommand, { kind: 'dorm_assign' }>, ctx: Ctx): ApplyResult {
  const st = dormStation(cmd.station);
  if (!st) return fail('Không có trạm này');
  if (!dormData.hours.includes(cmd.hours)) return fail('Ca làm không hợp lệ');
  if (!Array.isArray(cmd.heroes) || cmd.heroes.length === 0) return fail('Chưa chọn tướng vào ca');
  if (new Set(cmd.heroes).size !== cmd.heroes.length) return fail('Mỗi tướng chỉ làm một chỗ');
  const d = of(state);
  if (d.jobs.filter(j => j.st === st.id).length + cmd.heroes.length > dormData.perStation) return fail('Trạm đủ người rồi');
  for (const h of cmd.heroes) {
    const err = typeof h === 'string' ? dormHeroError(state, h) : 'Tướng không hợp lệ';
    if (err) return fail(err);
  }
  const jobs = cmd.heroes.map((h): DormJob => ({
    st: st.id, h, hours: cmd.hours, at: ctx.now, end: ctx.now + cmd.hours * HOUR, pct: dormHeroPct(state, st.id, h, ctx.content), stage: state.campaign.cleared
  }));
  return ok({ ...state, dorm: { ...d, jobs: [...d.jobs, ...jobs] } }, { reward: [], cost: [], meta: { station: st.id, hours: cmd.hours } });
}

function collect(state: PlayerState, cmd: Extract<DormCommand, { kind: 'dorm_collect' }>, ctx: Ctx): ApplyResult {
  if (cmd.station !== undefined && !dormStation(cmd.station)) return fail('Không có trạm này');
  const d = of(state);
  const done = d.jobs.filter(j => j.end <= ctx.now && (cmd.station === undefined || j.st === cmd.station));
  if (!done.length) return fail('Chưa có ca nào xong');
  const rest = { ...d.rest };
  let reward: Reward = [];
  for (const st of dormData.stations) {
    const jobs = done.filter(j => j.st === st.id);
    if (!jobs.length) continue;
    const y = dormYield(st, jobs, rest[st.id] ?? 0, ctx.content);
    reward = mergeReward([...reward, ...y.reward]);
    if (st.item) rest[st.id] = y.rest;
  }
  const got = grant({ ...state, dorm: { ...d, rest, jobs: d.jobs.filter(j => !done.includes(j)) } }, reward, ctx);
  return got.ok ? ok(got.state, { reward, cost: [], meta: { jobs: done.length } }) : fail(got.error);
}

// Thăm nhà bạn

const logOf = (l: DormLog | undefined, ctx: { now: number; content: GameContent }): DormLog => {
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  return l?.day === day ? l : { day, water: [], stick: [] };
};
const setDorm = (state: PlayerState, next: Partial<DormState>): PlayerState => ({ ...state, dorm: { ...of(state), ...next } });
const cleanId = (x: unknown): string => (typeof x === 'string' && x.length <= ID_MAX ? x : '');

export interface DormVisitView {
  /** Số bạn còn tưới giúp được hôm nay. */
  left: number;
  watered: string[];
  stuck: string[];
}
export function dormVisitView(state: PlayerState, o: { now: number; content: GameContent }): DormVisitView {
  const l = logOf(of(state).visit, o);
  return { left: Math.max(0, dormData.visit.waterFriends - l.water.length), watered: l.water, stuck: l.stick };
}

/** Bảng tin của chính mình: mới trước, fresh là số sticker chưa xem. */
export function dormBoard(state: PlayerState, o: { now: number; content: GameContent }): { notes: DormNote[]; fresh: number; watered: string[] } {
  const d = of(state), notes = d.board ?? [];
  return { notes: [...notes].reverse(), fresh: notes.filter(n => n.at > (d.seen ?? 0)).length, watered: logOf(d.guests, o).water };
}

/** Khu này còn nhận tưới không, nhìn từ phía chủ. Rỗng là được. */
export function dormWaterBlock(owner: PlayerState, o: { now: number; content: GameContent }): string {
  if (logOf(of(owner).guests, o).water.length >= dormData.visit.waterPerDorm) return 'Hôm nay khu này được tưới đủ rồi, mai sang tiếp';
  return of(owner).jobs.some(j => j.end > o.now) ? '' : 'Bạn này đang không có ca nào chạy';
}

interface DormPerson { id: string; name: string; avatar?: string; frame?: string }
/** Khu của bạn gửi về máy khách (GET /v1/dorm/visit/:id). open false là chủ chưa mở khu. */
export type DormVisit = DormPerson & { friend: boolean } & ({ open: false } | {
  open: true;
  card: DormCard;
  board: { s: string; at: number; mine?: true }[];
  /** Số nhà mình còn tưới giúp được, vì sao nhà này chưa tưới được (rỗng là được), hôm nay dán sticker ở đây chưa. */
  left: number;
  waterWhy: string;
  stuck: boolean;
});
export interface DormBoardInfo { notes: (DormPerson & { s: string; at: number })[]; watered: string[] }
export interface DormRankRow extends DormPerson { points: number; mine?: true }

/** Vì sao mình chưa tưới giúp friend được, chỉ xét phía mình; rỗng là được. Hook hỏi trước khi gọi chủ khu. */
export function dormWaterError(state: PlayerState, friend: unknown, o: { now: number; content: GameContent }): string {
  if (!isUnlocked('dorm', state, o.content)) return lockText(o.content);
  if (!cleanId(friend)) return 'Chọn một người bạn';
  const v = dormVisitView(state, o);
  if (v.watered.includes(friend as string)) return 'Hôm nay bạn tưới giúp nhà này rồi';
  return v.left > 0 ? '' : `Mỗi ngày tưới giúp tối đa ${dormData.visit.waterFriends} nhà`;
}
export function dormStickError(state: PlayerState, friend: unknown, sticker: unknown, o: { now: number; content: GameContent }): string {
  if (!isUnlocked('dorm', state, o.content)) return lockText(o.content);
  if (!cleanId(friend)) return 'Chọn một người bạn';
  if (typeof sticker !== 'string' || !canUseSticker(state, sticker)) return 'Bạn chưa có sticker này';
  return dormVisitView(state, o).stuck.includes(friend as string) ? 'Hôm nay bạn dán sticker ở nhà này rồi' : '';
}

function water(state: PlayerState, friend: string, ctx: Ctx): ApplyResult {
  const err = dormWaterError(state, friend, ctx);
  if (err) return fail(err);
  const w = ctx.ext?.dorm?.water;
  if (!w) return fail(OFFLINE);
  if ('error' in w) return fail(w.error);
  const l = logOf(of(state).visit, ctx);
  const got = gainHearts(setDorm(state, { visit: { ...l, water: [...l.water, friend] } }), dormData.visit.tim, ctx);
  return ok(got.state, { reward: got.tim ? [{ item: 'tim', qty: got.tim }] : [], cost: [], meta: { friend, station: w.station, tim: got.tim } });
}

function stick(state: PlayerState, cmd: Extract<DormCommand, { kind: 'dorm_stick' }>, ctx: Ctx): ApplyResult {
  const err = dormStickError(state, cmd.friend, cmd.sticker, ctx);
  if (err) return fail(err);
  const s = ctx.ext?.dorm?.stick;
  if (!s) return fail(OFFLINE);
  if ('error' in s) return fail(s.error);
  const l = logOf(of(state).visit, ctx);
  return ok(setDorm(state, { visit: { ...l, stick: [...l.stick, cmd.friend] } }), { reward: [], cost: [], meta: { friend: cmd.friend, sticker: cmd.sticker } });
}

/** Chủ khu nhận một lượt tưới: ca còn lâu nhất về sớm hơn, để mỗi lượt đều đỡ được nhiều nhất. */
function watered(state: PlayerState, by: string, ctx: Ctx): ApplyResult {
  if (!ctx.system || !cleanId(by)) return fail('Lệnh này chỉ dành cho hệ thống');
  const l = logOf(of(state).guests, ctx);
  if (l.water.includes(by)) return ok(state, { reward: [], cost: [], meta: { dup: true, station: of(state).jobs[0]?.st ?? 'vuon' } });
  const err = dormWaterBlock(state, ctx);
  if (err) return fail(err);
  const { jobs } = of(state), pick = jobs.reduce((a, j) => (j.end > a.end ? j : a));
  const end = Math.max(ctx.now, pick.end - dormData.visit.waterMinutes * MINUTE);
  return ok(setDorm(state, { jobs: jobs.map(j => (j === pick ? { ...j, end } : j)), guests: { ...l, water: [...l.water, by] } }),
    { reward: [], cost: [], meta: { station: pick.st } });
}

function stuck(state: PlayerState, cmd: Extract<DormCommand, { kind: 'dorm_stuck' }>, ctx: Ctx): ApplyResult {
  if (!ctx.system || !cleanId(cmd.by) || !cleanId(cmd.sticker)) return fail('Lệnh này chỉ dành cho hệ thống');
  const l = logOf(of(state).guests, ctx);
  if (l.stick.includes(cmd.by)) return ok(state, { reward: [], cost: [], meta: { dup: true } });
  const board = [...(of(state).board ?? []), { by: cmd.by, s: cmd.sticker, at: ctx.now }].slice(-dormData.visit.board);
  return ok(setDorm(state, { board, guests: { ...l, stick: [...l.stick, cmd.by] } }), { reward: [], cost: [] });
}

function show(state: PlayerState, heroes: HeroId[], ctx: Ctx): ApplyResult {
  if (!Array.isArray(heroes) || heroes.length > dormData.crew) return fail(`Chọn tối đa ${dormData.crew} tướng`);
  if (new Set(heroes).size !== heroes.length) return fail('Mỗi tướng chỉ chọn một lần');
  const off = unreleasedHeroes(ctx.content, ctx.now);
  if (heroes.some(h => typeof h !== 'string' || !state.heroes[h] || off.has(h))) return fail('Chưa có tướng này');
  const { show: _old, ...rest } = of(state);
  return ok({ ...state, dorm: heroes.length ? { ...rest, show: [...heroes] } : rest }, { reward: [], cost: [], meta: { heroes: heroes.length } });
}

// Cơm Hộp

export const mealAllowed = (mode: string): boolean => dormData.meal.modes.includes(mode);

/** Vì sao trận chế độ mode chưa mang Cơm Hộp được; rỗng là được. Kiểm trước khi trừ vé hay lượt. */
export function mealError(state: PlayerState, mode: string, ctx: Pick<Ctx, 'now' | 'content'>): string {
  if (!mealAllowed(mode)) return 'Chế độ này không cho mang Cơm Hộp';
  if (!isUnlocked('dorm', state, ctx.content)) return lockText(ctx.content);
  if (eaten(state, ctx.now, ctx.content) >= dormData.meal.perDay) return `Mỗi ngày chỉ ăn ${dormData.meal.perDay} Cơm Hộp`;
  return (state.items[dormData.meal.item] ?? 0) > 0 ? '' : 'Hết Cơm Hộp rồi';
}

/** Trừ hộp khi trận thắng đã xác nhận. Một phiên một lúc nên hộp luôn còn; lỡ thiếu thì vẫn trả thưởng trận. */
export function mealEat(state: PlayerState, ctx: Ctx): PlayerState {
  const paid = spend(state, [{ item: dormData.meal.item, qty: 1 }], ctx);
  if (!paid) return state;
  return { ...paid, dorm: { ...of(paid), day: dayKey(ctx.now, ctx.content.economy.daily), used: eaten(state, ctx.now, ctx.content) + 1 } };
}

/** Phiên có Cơm Hộp: mỗi tướng phe ta được bù pct máu tối đa đầu trận, hồi phần đang thiếu trước, còn lại thành khiên. */
export function withMeal(input: BattleInput, session: BattleSession, content: GameContent): BattleInput {
  if (!session.meal || !mealAllowed(session.spec.mode)) return input;
  const units = input.left.units;
  return {
    ...input,
    left: {
      ...input.left,
      units: units.map(u => {
        const max = Math.round(unitStats(u, units, content.sim).hp * HP_SCALE);
        const heal = u.hp === undefined ? 0 : Math.min(dormData.meal.pct, Math.max(0, 1 - u.hp / max));
        const shield = dormData.meal.pct - heal;
        const effects: Effect[] = [
          ...(heal > 0 ? [{ kind: 'heal', target: 'self', mult: 0, pctMaxHp: heal } as const] : []),
          ...(shield > 0 ? [{ kind: 'shield', target: 'self', pctMaxHp: shield, seconds: MEAL_SHIELD_SECONDS } as const] : [])
        ];
        return { ...u, passives: [...(u.passives ?? []), { kind: 'battleStart' as const, effects }] };
      })
    }
  };
}

export const dormFeature: FeatureModule<DormCommand> = {
  kinds: ['dorm_assign', 'dorm_collect', 'dorm_upgrade', 'dorm_buy', 'dorm_place', 'dorm_slot', 'dorm_show', 'dorm_water', 'dorm_stick', 'dorm_watered', 'dorm_stuck',
    'dorm_unstick', 'dorm_board_seen', 'dev_dorm'],
  after,

  apply(state, cmd, ctx) {
    if (cmd.kind !== 'dev_dorm' && cmd.kind !== 'dorm_collect' && !isUnlocked('dorm', state, ctx.content)) {
      return fail(ctx.system ? 'Bạn này chưa mở Khu Tập Thể' : lockText(ctx.content));
    }
    switch (cmd.kind) {
      case 'dorm_show': return show(state, cmd.heroes, ctx);
      case 'dorm_water': return water(state, cmd.friend, ctx);
      case 'dorm_stick': return stick(state, cmd, ctx);
      case 'dorm_watered': return watered(state, cmd.by, ctx);
      case 'dorm_stuck': return stuck(state, cmd, ctx);
      case 'dorm_unstick': {
        const old = of(state).board ?? [], board = old.filter(n => n.by !== cmd.by || n.at !== cmd.at);
        return board.length === old.length ? fail('Sticker này gỡ rồi') : ok(setDorm(state, { board }), { reward: [], cost: [] });
      }
      case 'dorm_board_seen': return ok(setDorm(state, { seen: ctx.now }), { reward: [], cost: [] });
      case 'dorm_upgrade': return upgrade(state, cmd.station, ctx);
      case 'dorm_buy': return buyDecor(state, cmd.item, ctx);
      case 'dorm_place': return place(state, cmd.slot, cmd.item, ctx);
      case 'dorm_slot': return openSlot(state, cmd.zone, ctx);
      case 'dorm_assign': return assign(state, cmd, ctx);
      case 'dorm_collect': return collect(state, cmd, ctx);
      case 'dev_dorm': {
        if (!ctx.dev) return fail('Chỉ dùng ở bản dev');
        const { visit: _v, guests: _g, ...d } = of(state);
        return ok({ ...state, dorm: { ...d, used: 0, jobs: d.jobs.map(j => ({ ...j, end: Math.min(j.end, ctx.now) })) } }, { reward: [], cost: [] });
      }
    }
  },

  clean(s, raw) {
    const r = raw['dorm'];
    if (!r || typeof r !== 'object') return;
    const d = r as Record<string, unknown>;
    const count = (v: unknown, max: number) => (isInt(v) && v > 0 ? Math.min(v, max) : 0);
    const jobs: DormJob[] = [];
    for (const x of Array.isArray(d['jobs']) ? d['jobs'] : []) {
      const j = (x ?? {}) as Record<string, unknown>;
      const st = dormStation(j['st']);
      if (!st || typeof j['h'] !== 'string' || !s.heroes[j['h']] || !dormData.hours.includes(j['hours'] as number) || !isInt(j['at']) || !isInt(j['end'])) continue;
      if (jobs.some(o => o.h === j['h']) || jobs.filter(o => o.st === st.id).length >= dormData.perStation) continue;
      jobs.push({ st: st.id, h: j['h'], hours: j['hours'] as number, at: j['at'], end: j['end'], pct: count(j['pct'], 1000), stage: count(j['stage'], s.campaign.cleared) });
    }
    const rest: DormState['rest'] = {};
    const old = (d['rest'] ?? {}) as Record<string, unknown>;
    for (const st of dormData.stations) {
      const n = st.item ? count(old[st.id], dormItemWork(st) - 1) : 0;
      if (n) rest[st.id] = n;
    }
    s.dorm = { jobs, rest, day: typeof d['day'] === 'string' ? d['day'] : '', used: count(d['used'], dormData.meal.perDay) };
    const obj = (k: string) => (d[k] && typeof d[k] === 'object' ? d[k] : {}) as Record<string, unknown>;
    const lv: DormState['lv'] = {}, open: DormState['open'] = {};
    for (const st of dormData.stations) { const n = count(obj('lv')[st.id], dormMaxLevel()); if (n > 1) lv[st.id] = n; }
    for (const z of ['san', 'tuong'] as const) { const n = count(obj('open')[z], dormData.decor.slots[z].price.length); if (n) open[z] = n; }
    if (Object.keys(lv).length) s.dorm.lv = lv;
    if (Object.keys(open).length) s.dorm.open = open;
    if (d['put'] && typeof d['put'] === 'object') s.dorm.put = placed({ ...s.dorm, put: obj('put') as Record<string, ItemId> }, s);
    const { at, sum } = obj('cozy');
    if (isInt(at) && isInt(sum) && at > 0 && sum >= 0) s.dorm.cozy = { at, sum };
    const texts = (v: unknown, max: number) => [...new Set((Array.isArray(v) ? v : []).filter(x => cleanId(x)) as string[])].slice(0, max);
    const picked = texts(d['show'], dormData.crew).filter(id => s.heroes[id]);
    if (picked.length) s.dorm.show = picked;
    for (const k of ['visit', 'guests'] as const) {
      const l = obj(k), day = cleanId(l['day']);
      if (day) s.dorm[k] = { day, water: texts(l['water'], LOG_MAX), stick: texts(l['stick'], LOG_MAX) };
    }
    const board = (Array.isArray(d['board']) ? d['board'] : []).filter((n): n is DormNote => !!n && !!cleanId(n.by) && !!cleanId(n.s) && isInt(n.at));
    if (board.length) s.dorm.board = board.slice(-dormData.visit.board).map(n => ({ by: n.by, s: n.s, at: n.at }));
    if (isInt(d['seen']) && d['seen'] > 0) s.dorm.seen = d['seen'];
  }
};
