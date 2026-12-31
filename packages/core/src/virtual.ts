// Dựng state người chơi ảo. Hợp đồng kiểu ở net-virtual.ts, số liệu @nxt/data virtual.ts.
// virtualState(spec, now, content): PlayerState hợp lệ như người thật chơi tới mức spec.day (hay spec.stage):
//   - tutorial xong, legal đã chấp nhận (năm sinh người lớn), profile.name = spec.name, chân dung là một tướng trong đội, createdAt lùi
//     spec.day ngày;
//   - campaign.cleared = stage của mức (spec.stage đè), rương chương tới ải đó đã nhận, mọi tính năng mở theo ải như người thật
//     (isUnlocked đọc campaign.cleared); Tháp chính theo mức khi tháp đã mở;
//   - đội: một mẫu trận pháp của Đấu trường (arena.json bot.templates, chọn theo weight), mỗi ô một tướng gacha đúng vai, ưu tiên
//     bậc cao trong ngân sách owned (UR, SSR) và ưu tiên duyên như bot Đấu trường. Đội chiến dịch và đội phòng thủ (lineups.defense)
//     là đội này;
//   - roster: hai tướng khởi đầu, 5 tướng đội, rồi SSR, UR còn thiếu theo owned, phần còn lại R và SR ngẫu nhiên. Tướng trong đội: sao
//     theo bậc của mức, cấp kẹp trần sao, thức tỉnh theo mức; tướng ngoài đội: sao, cấp thấp hơn ngẫu nhiên, không thức tỉnh;
//   - trang bị (khi kho đã mở): 4 món cùng bậc (kẹp theo chương đang đánh), phẩm, cường hóa, cùng một bộ cho mỗi tướng trong đội,
//     sinh bằng rollEquip (dòng phụ thật) và mặc đúng ô; id e1, e2, ... như kho thật;
//   - tiền tệ theo khoảng items của mức; VIP qua vật phẩm vip_exp đúng ngưỡng cấp (như dev_set_vip) và số tiền đã nạp tương ứng;
//   - Linh Thú: khi đã qua ải mở petData.feature và mức có pet, một con (chọn tất định theo seed trong các con có ở
//     content.sim.pets) ở sao, cấp của mức (cấp kẹp trần sao và cấp đội), đang mang, đã nhận con đầu, ổ tính từ now; ảnh chụp đội
//     (bậc thang, Bang chiến, Giải Đỉnh Cao, Giao Hữu) mang theo như người thật;
//   - phó bản, Tinh Anh, Thăng UR, Siêu Việt: bậc phó bản đã thắng theo mức (lvl.dungeons), kẹp bằng
//     tierLock của reducers/dungeons.ts (ải của bậc, tính năng, thắng bậc trước); ải Tinh Anh đã thắng theo thứ tự ELITE_IDS
//     (lvl.elite.won, three ải đầu 3 sao, còn lại 1 hay 2 sao theo seed), kẹp bằng eliteLock (qua trọn chương, chương đã mở, thắng
//     ải trước), rương sao đủ sao đã nhận; lvl.ascend tướng SSR trong đội có ở ascend.json đã Thăng UR (đội thiếu thì thay một SSR
//     không thăng được bằng SSR thăng được đã ra mắt, ưu tiên cùng vai), chỉ khi tướng đủ sao, thức tỉnh như ascendStatus đòi;
//     Siêu Việt lvl.transcend cho tướng SSR, UR trong đội đủ progression.transcend.star sao (chưa mức nào đủ);
//   - account.virtual = { batch, day, createdAt: now }; tất định theo spec.seed (Rng của @nxt/sim, không Math.random);
//   - qua migrate không đổi gì, lực chiến đội gần đường cong ngày đó (±25%), test ở test/virtual.test.ts.
// isVirtual(state): có cờ account.virtual.
import { ascendData, ascendOf, eliteIdsOf, EQUIP_SLOTS, equipSlotIndex, petData, petLevelCap, virtualLevelOf } from '@nxt/data';
import type { ArenaTemplateDef, EquipRarity, VirtualLevel, VirtualRarity } from '@nxt/data';
import { hashSeed, Rng } from '@nxt/sim';
import type { Rarity } from '@nxt/sim';
import type { GameContent } from './ctx';
import { rollEquip } from './equipment/generate';
import { tierLock } from './reducers/dungeons';
import { eliteLock } from './reducers/elite';
import { freshState } from './migrate';
import type { VirtualSpec } from './net-virtual';
import { firstTopupMinPrice } from './net-experiments';
import type { DungeonState, EquipState, HeroState, PetsState, PlayerState, Slot } from './state';
import { unlockStage } from './unlocks';
import { releasedHeroOrder } from './release';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const VIP_ITEM = 'vip_exp';
/** Thứ tự ưu tiên bậc khi chọn tướng vào đội. */
const PREFER: readonly VirtualRarity[] = ['UR', 'SSR', 'SR', 'R'];

export function isVirtual(state: Pick<PlayerState, 'account'>): boolean {
  return !!state.account?.virtual;
}

/** Mẫu đội theo weight (như pickTemplate của arena_bots.ts). */
function pickTemplate(rng: Rng, ts: readonly ArenaTemplateDef[]): ArenaTemplateDef {
  const total = ts.reduce((a, t) => a + (t.weight ?? 1), 0);
  let r = rng.next() * total;
  for (const t of ts) if ((r -= t.weight ?? 1) < 0) return t;
  return ts[ts.length - 1]!;
}

/** Xáo trộn tất định (Fisher-Yates). */
function shuffle<T>(rng: Rng, xs: readonly T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Đội 5 tướng theo một mẫu trận pháp Đấu trường. Ô xử lý theo thứ tự xáo trộn để tướng bậc cao không luôn đứng hàng đầu; mỗi ô chọn
 * bậc cao nhất còn ngân sách (UR, SSR theo owned; SR, R không giới hạn) có tướng đúng vai, rồi ưu tiên duyên với người đã chọn.
 */
function buildTeam(rng: Rng, budget: Record<'UR' | 'SSR', number>, content: GameContent, heroIds: readonly string[]): Slot[] {
  const bot = content.arena.bot;
  const heroes = content.sim.heroes;
  const tpl = pickTemplate(rng, bot.templates);
  const slots = tpl.slots.slice(0, bot.teamSize);
  const order = shuffle(rng, slots.map((_, i) => i));
  const chosen: string[] = [];
  const picked: (string | undefined)[] = [];
  const bondsWith = (id: string) => content.sim.bonds.some(b => b.heroes.includes(id) && b.heroes.some(h => h !== id && chosen.includes(h)));
  for (const i of order) {
    const slot = slots[i]!;
    const free = heroIds.filter(id => !chosen.includes(id) && heroes[id] && !heroes[id]!.monster);
    let byRole = free.filter(id => slot.roles.includes(heroes[id]!.role));
    if (!byRole.length) byRole = free;
    let pool: string[] = [];
    for (const r of PREFER) {
      if ((r === 'UR' || r === 'SSR') && budget[r] <= 0) continue;
      pool = byRole.filter(id => heroes[id]!.rarity === r);
      if (pool.length) break;
    }
    if (!pool.length) pool = byRole;
    if (chosen.length && bot.bondChance > 0 && rng.chance(bot.bondChance)) {
      const linked = pool.filter(bondsWith);
      if (linked.length) pool = linked;
    }
    const id = rng.pick(pool);
    const r = heroes[id]!.rarity;
    if (r === 'UR' || r === 'SSR') budget[r]--;
    chosen.push(id);
    picked[i] = id;
  }
  return slots.map((s, i) => ({ heroId: picked[i]!, cell: s.cell }));
}

/** Sao của tướng trong đội theo bậc (thiếu là sao khởi điểm), kẹp trong khoảng của bậc. */
function teamStar(lvl: VirtualLevel, rarity: Rarity, content: GameContent): number {
  const p = content.progression;
  const r = rarity as VirtualRarity;
  return Math.min(p.starMax[rarity], Math.max(p.starStart[rarity], lvl.star[r] ?? p.starStart[rarity]));
}

const levelCapOf = (star: number, content: GameContent): number => {
  const caps = content.progression.levelCapByStar;
  return caps[Math.min(star, caps.length - 1)]!;
};

const emptyEquip = (): (string | null)[] => [null, null, null, null, null];

/** Bậc đồ cao nhất đã rơi tới chương đang đánh (tiers.json chapter). */
function maxTierAt(stage: number, content: GameContent): number {
  const chapter = content.stageChapter(Math.min(content.maxStage, stage + 1));
  let best = 1;
  for (const t of content.equipment.tiers) if (t.chapter <= chapter) best = Math.max(best, t.tier);
  return best;
}

export function virtualState(spec: VirtualSpec, now: number, content: GameContent): PlayerState {
  const lvl = virtualLevelOf(spec.day);
  const day = Math.max(1, Math.floor(spec.day));
  const stage = Math.max(0, Math.min(content.maxStage, Math.floor(spec.stage ?? lvl.stage)));
  const p = content.progression;
  const heroes = content.sim.heroes;
  const seed = spec.seed >>> 0;
  const rngOf = (...tag: (string | number)[]) => new Rng(hashSeed('virtual', seed, ...tag));
  const base = freshState(now);
  const createdAt = now - day * DAY_MS;

  // Đội.
  const budget = { SSR: lvl.owned?.SSR ?? 1, UR: lvl.owned?.UR ?? 0 };
  // Chỉ tướng đã ra mắt lúc now (release.ts).
  const order = releasedHeroOrder(content, now);
  const team = buildTeam(rngOf('team'), { ...budget }, content, order);
  const ascendIds = ascendTeam(lvl.ascend ?? 0, team, order, content, rngOf('ascend'));
  const teamIds = team.map(s => s.heroId);

  // Roster: khởi đầu, đội, SSR và UR còn thiếu, rồi R và SR.
  const owned = new Set<string>([...content.economy.starter.heroes.filter(id => heroes[id]), ...teamIds]);
  const rarityOf = (id: string) => heroes[id]!.rarity as VirtualRarity;
  const countOf = (r: VirtualRarity) => [...owned].filter(id => rarityOf(id) === r).length;
  const rosterRng = rngOf('roster');
  const gachaIds = order.filter(id => heroes[id] && !heroes[id]!.monster);
  const add = (ids: readonly string[], n: number) => {
    for (const id of shuffle(rosterRng, ids.filter(x => !owned.has(x))).slice(0, Math.max(0, n))) owned.add(id);
  };
  add(gachaIds.filter(id => rarityOf(id) === 'UR'), budget.UR - countOf('UR'));
  add(gachaIds.filter(id => rarityOf(id) === 'SSR'), budget.SSR - countOf('SSR'));
  add(gachaIds.filter(id => rarityOf(id) === 'R' || rarityOf(id) === 'SR'), lvl.roster - owned.size);

  // Trạng thái tướng.
  const heroStates: Record<string, HeroState> = {};
  const statRng = rngOf('stats');
  for (const id of gachaIds) {
    if (!owned.has(id)) continue;
    const rarity = heroes[id]!.rarity;
    const full = teamStar(lvl, rarity, content);
    let star: number;
    let level: number;
    let awakened = false;
    if (teamIds.includes(id)) {
      star = full;
      level = Math.min(lvl.level, levelCapOf(star, content));
      awakened = !!lvl.awakened[rarity as VirtualRarity] && star >= p.awaken.star;
    } else {
      // Ngoài đội: sao từ khởi điểm tới sao đội (R có thể hơn khởi điểm một sao), cấp 30 đến 80 phần trăm cấp đội.
      const lo = p.starStart[rarity];
      star = rarity === 'R' ? Math.min(p.starMax.R, lo + statRng.int(2)) : lo + statRng.int(Math.max(1, full - lo + 1));
      level = Math.max(1, Math.min(levelCapOf(star, content), Math.round(lvl.level * (0.3 + 0.5 * statRng.next()))));
    }
    heroStates[id] = { level, star, awakened, transcend: 0, equip: emptyEquip(), artifactLv: 0 };
  }

  // Thăng UR, Siêu Việt cho tướng trong đội, chỉ khi đủ luật như lệnh ascend_hero, transcend.
  for (const id of ascendIds) {
    const h = heroStates[id]!;
    if (h.star >= ascendData.star && (!ascendData.awakened || h.awakened)) h.ascended = true;
  }
  const tr = p.transcend;
  const trLevel = Math.max(0, Math.min(tr.max, Math.floor(lvl.transcend ?? 0)));
  if (trLevel > 0) {
    for (const id of teamIds) {
      const r = heroes[id]!.rarity;
      if ((r === 'SSR' || r === 'UR') && heroStates[id]!.star >= tr.star) heroStates[id]!.transcend = trLevel;
    }
  }

  // Trang bị.
  const equipmentMap: Record<string, EquipState> = {};
  let seq = 0;
  if (lvl.gear && stage >= unlockStage('equipment', content)) {
    const data = content.equipment;
    const tier = Math.max(1, Math.min(lvl.gear.tier, maxTierAt(stage, content), data.tiers.length));
    const rarity: EquipRarity = lvl.gear.rarity;
    const plus = Math.max(0, Math.min(data.enhance.maxPlus, lvl.gear.plus));
    const sets = data.sets.filter(s => !s.event);
    for (const id of teamIds) {
      const rng = rngOf('gear', id);
      const set = rng.pick(sets).id;
      for (const slot of EQUIP_SLOTS) {
        const eq = rollEquip({ tier, source: 'idle', rarity, set, slot }, { rng, content });
        const eid = `e${++seq}`;
        equipmentMap[eid] = { ...eq, plus, owner: id };
        heroStates[id]!.equip[equipSlotIndex(slot)] = eid;
      }
    }
  }

  // Tiền tệ, VIP.
  const itemRng = rngOf('items');
  const items: Record<string, number> = {};
  for (const [id, [lo, hi]] of Object.entries(lvl.items ?? {})) {
    if (content.items[id]) items[id] = lo + itemRng.int(hi - lo + 1);
  }
  const entitlements = { ...base.entitlements };
  const vip = content.vip.levels.find(l => l.level === lvl.vip);
  if (vip && vip.exp > 0) {
    items[VIP_ITEM] = vip.exp;
    const paid = Math.ceil(vip.exp / content.products.vipPerVnd);
    entitlements.paid = paid;
    entitlements.firstTopup = paid >= firstTopupMinPrice(content, undefined) ? 1 : 0;
  }

  // Rương chương đã nhận tới ải đã qua.
  const per = content.campaign.stagesPerChapter;
  const chestsClaimed: number[] = [];
  for (const ch of content.campaign.chapters) {
    for (const c of ch.chests) {
      const n = (ch.id - 1) * per + c.at;
      if (n <= stage) chestsClaimed.push(n);
    }
  }

  const misc = rngOf('misc');
  const avatar = misc.pick(teamIds);
  const birthYear = new Date(now).getUTCFullYear() - 18 - misc.int(23);
  const idleHours = 1 + misc.int(8);
  const towerOpen = stage >= unlockStage(content.tower.feature, content);
  const loginDays = Math.max(0, day - 7);
  const pets = virtualPets(lvl.pet, stage, team, heroStates, rngOf('pet'), now, content);

  const state: PlayerState = {
    ...base,
    profile: { ...base.profile, name: spec.name, avatar, createdAt },
    items,
    heroes: heroStates,
    equipment: equipmentMap,
    equipBag: { seq, cap: Math.max(content.equipment.bag.base, seq) },
    lineups: { ...base.lineups, campaign: team.map(s => ({ ...s })), defense: team.map(s => ({ ...s })) },
    campaign: { ...base.campaign, cleared: stage, chestsClaimed },
    idle: { ...base.idle, lastClaimAt: now - idleHours * HOUR_MS },
    tower: { ...base.tower, floor: towerOpen ? Math.max(0, lvl.tower ?? 0) : 0 },
    login: { day: Math.min(7, day), lastLoginDate: '', monthDay: loginDays % 28, cycles: Math.floor(loginDays / 28) },
    story: { seen: [], tutorialStep: null, tutorialDone: true },
    entitlements,
    legal: { version: content.legal.version, at: createdAt, birthYear },
    account: { ...base.account, virtual: { batch: spec.batch, day, createdAt: now } },
    ...(pets ? { pets } : {})
  };
  state.dungeons = virtualDungeons(lvl.dungeons ?? {}, state, content);
  state.campaign = { ...state.campaign, ...virtualElite(lvl.elite, state, rngOf('elite'), now, content) };
  return state;
}

/**
 * Tướng sẽ Thăng UR: SSR trong đội có ở ascend.json, đội thiếu thì thay SSR không thăng được (ưu tiên cùng vai) bằng SSR thăng được
 * đã ra mắt (released) chưa có trong đội. Sửa team tại chỗ; số SSR trong đội giữ nguyên nên roster theo owned không đổi.
 */
function ascendTeam(n: number, team: Slot[], released: readonly string[], content: GameContent, rng: Rng): string[] {
  if (n <= 0) return [];
  const heroes = content.sim.heroes;
  const can = (id: string) => heroes[id]?.rarity === 'SSR' && !heroes[id]!.monster && !!ascendOf(id);
  const out = team.map(s => s.heroId).filter(can);
  const pool = shuffle(rng, released.filter(id => can(id) && !team.some(s => s.heroId === id)));
  for (const slot of team) {
    if (out.length >= n || !pool.length) break;
    const cur = heroes[slot.heroId]!;
    if (cur.rarity !== 'SSR' || can(slot.heroId)) continue;
    const k = Math.max(0, pool.findIndex(id => heroes[id]!.role === cur.role));
    const id = pool.splice(k, 1)[0]!;
    slot.heroId = id;
    out.push(id);
  }
  return out.slice(0, n);
}

/** Bậc phó bản đã thắng theo mức, từng bậc qua tierLock như người thật (thiếu khóa là chưa thắng bậc nào). */
function virtualDungeons(want: Record<string, number>, state: PlayerState, content: GameContent): Record<string, DungeonState> {
  const out: Record<string, DungeonState> = {};
  for (const def of content.dungeons.dungeons) {
    const goal = Math.min(def.tiers.length, Math.max(0, Math.floor(want[def.id] ?? 0)));
    let top = 0;
    while (top < goal && !tierLock({ ...state, dungeons: { ...out, [def.id]: { topTier: top } } }, def, top + 1, content)) top++;
    if (top > 0) out[def.id] = { topTier: top };
  }
  return out;
}

/** Sao Tinh Anh theo mức: won ải đầu theo thứ tự, mỗi ải qua eliteLock lúc now; rương sao đủ sao của chương đã nhận. */
function virtualElite(
  spec: { won: number; three: number } | undefined, state: PlayerState, rng: Rng, now: number, content: GameContent
): Pick<PlayerState['campaign'], 'eliteStars' | 'eliteChests'> {
  const eliteStars: Record<string, number> = {};
  const eliteChests: string[] = [];
  if (!spec) return { eliteStars, eliteChests };
  const probe: PlayerState = { ...state, campaign: { ...state.campaign, eliteStars } };
  const ids = eliteIdsOf(content.elite);
  for (let i = 0; i < Math.min(spec.won, ids.length); i++) {
    const id = ids[i]!;
    if (eliteLock(probe, id, content, now)) break;
    eliteStars[id] = i < spec.three ? 3 : 1 + rng.int(2);
  }
  for (const c of content.elite.chapters) {
    const total = c.stages.reduce((a, st) => a + (eliteStars[`${c.chapter}-${st.at}`] ?? 0), 0);
    c.chests.forEach((ch, i) => { if (total >= ch.stars) eliteChests.push(`${c.chapter}:${i}`); });
  }
  return { eliteStars, eliteChests };
}

/** Nhánh Linh Thú của người ảo (null khi chưa mở theo ải hay mức không có pet). */
function virtualPets(
  spec: { star: number; level: number } | undefined, stage: number, team: readonly Slot[], heroStates: Record<string, HeroState>, rng: Rng,
  now: number, content: GameContent
): PetsState | null {
  if (!spec || stage < unlockStage(petData.feature, content)) return null;
  const ids = petData.order.filter(id => content.sim.pets?.[id]);
  if (!ids.length) return null;
  const id = rng.pick(ids);
  const star = Math.max(1, Math.min(petData.maxStar, Math.floor(spec.star)));
  // Như bot: Linh Thú không lên quá cấp cao nhất của đội.
  const teamTop = Math.max(1, ...team.map(s => heroStates[s.heroId]?.level ?? 1));
  const level = Math.max(1, Math.min(petLevelCap(star), Math.floor(spec.level), teamTop));
  return { owned: { [id]: { level, star } }, active: id, starter: true, nestAt: now };
}
