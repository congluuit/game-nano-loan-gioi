// freshState(now): trạng thái người chơi mới. migrate(raw, now): nạp save bất kỳ phiên bản ra PlayerState hiện tại.
// Chuỗi phiên bản: v1 (store zustand cũ) -> v2 (PlayerState) -> v3 (HeroState đủ sao, thức tỉnh; thêm codex, heroReset)
// -> v4 (gacha có pity theo nhóm, wishPulls, pulls; pityThienThu, pityLimited cũ chuyển vào pity, normalize lo)
// -> v5 (trang bị; nhánh equipBag mới, equipment trước đó luôn rỗng; normalize lọc món hỏng, khớp owner qua cleanEquipment)
// -> v6 (thang ải 10 x 30, remapClearedV5) -> v7 (quests, login, mail đổi hình; trước v7 ba nhánh luôn rỗng
// nên save cũ lấy nhánh mới của freshState, cleanQuests, cleanLogin, cleanMail lọc giá trị hỏng) -> v8 (dùng dungeons,
// thêm shops, tickets; cấu trúc cũ không đổi nên normalize điền nhánh mới, cleanDungeons, cleanShops, cleanTickets lọc)
// -> v9 (dùng tower, lineups.tower; thêm tower.factionLineups và nhánh puzzle; normalize điền, cleanTower, cleanPuzzle lọc)
// -> v10 (dùng campaign.eliteStars, campaign.eliteCleared chưa từng dùng thay bằng eliteChests; normalize dựng lại
// nhánh campaign nên khóa cũ rơi mất, cleanEliteStars, cleanEliteChests lọc) -> v11 (dùng gate, thêm bestWaves, runs,
// run; cleanGate dựng lại nhánh từ save thô, lượt đang mở hỏng thì bỏ; lineups.defenseGate lọc như mọi đội) -> v12 (
// nhánh boss đổi hình, bản v11 { todayDamage, bestDamage } chưa từng dùng nên rơi về rỗng; cleanBoss dựng lại từ save thô;
// lineups.boss lọc như mọi đội) -> v13 (nhánh arena đổi hình, bản cũ { points, season, defense.. } chưa từng dùng;
// cleanArena dựng lại từ save thô; lineups.defense lọc như mọi đội) -> v14 (nhánh expeditions đổi từ mảng chưa từng dùng
// sang { day, refreshes, taken, runs, done }, cleanExpeditions dựng lại; resonance lọc bằng cleanResonance; cleanHero kẹp artifactLv
// tới maxLevel, transcend tới progression.transcend.max và chỉ SSR) -> v15 (entitlements và events đổi hình, trước đó chưa từng
// dùng nên save dưới v15 lấy nhánh mới của freshState; cleanEntitlements, cleanEvents lọc giá trị hỏng). (trường thêm, không
// tăng version): Nạp Đầu chia ba mốc, thêm firstTopupDay, firstTopupClaimed; save chưa có hai trường dịch theo cleanFirstTopup.
// v16 (battle), v17 (guild, legal, account), v18 (36B). v19 (Đấu trường bậc thang):
// arena thêm rank, bestRank, seatDay, foes, run.target (cleanArena lọc); save dưới v19 đã vào Đấu trường (season khác 0) đứng sau
// bảng bot (rank seats.size + 1, server xếp lại theo điểm), bestRank 0, seatDay khóa hiện tại, và nhận một thư bù chốt sớm mùa đang
// chạy theo hạng điểm cũ (arenaSeasonEnd); season dời qua mùa đã trả để hết mùa không trả lần hai (seatsFromPoints).
// Trường thêm, không tăng version: nhánh friends mới, save thiếu thì rỗng (cleanFriends); phiên trận giữ tướng mượn (cleanBorrowed).
// Trường thêm, không tăng version: nhánh maze tùy chọn, save thiếu thì vẫn thiếu (chưa vào Mê Cung); đúng dạng thì giữ
// (cleanMaze lọc từng trường), hỏng thì bỏ (lệnh Mê Cung kế mở lượt mới). Phiên trận chế độ maze giữ được, kể cả tướng mượn.
// Trường thêm, không tăng version: HeroState.weapon, talents tùy chọn; save thiếu là chưa mở Binh Khí, chưa chọn nút
// Thiên Phú. cleanHero giữ weapon là số (kẹp 0 tới weaponData.maxLevel, chỉ bậc có Binh Khí), talents là id nút có trong cây của
// vai (bỏ trùng, rỗng thì bỏ trường).
// Thêm phiên bản mới thì viết thêm một bước vN -> vN+1 và gọi nối tiếp trong migrate; bước chuẩn hóa cuối (normalize)
// luôn điền nhánh thiếu từ freshState. v2 -> v3 không đổi cấu trúc, chỉ có nhánh mới nên normalize lo trọn.
// Sở hữu tướng: heroes chỉ chứa tướng đã có. Tướng mới thêm vào heroes.json KHÔNG tự vào save cũ;
// save v1 và v2 có đủ 12 tướng khởi điểm nên giữ nguyên. Save không có tướng nào thì lấy bộ khởi điểm của freshState.
import {
  arenaData, arenaRankName, arenaSeason, arenaSeasonEnd, artifactData, bossData, dungeonData, economy, eliteData, eliteIdsOf, EQUIP_RARITIES, EQUIP_SLOTS, equipment, equipSlotIndex, expeditionData, factionTowerData, gacha,
  gateData, heroes, heroOrder, loginData, MAX_STAGE, newbie, progression, resonanceMaxSlots, SEASON_PINS, shopData, STAGES_PER_CHAPTER,
  talentNode, weaponData, weaponEligible
} from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Bonus, UnitInput } from '@nxt/sim';
import { GRID_CELLS, MAX_ON_FIELD } from '@nxt/sim';
import type {
  ArenaRecord, ArenaRun, ArenaState, BattleSession, BattleSpec, BattleState, BossRun, BossState, DungeonState, EntitlementsState, EquipState, EventProgress, ExpeditionRun, GachaState, GateState, HeroState, Lineups, LoginState, Mail, MailState, PlayerState, PuzzleState,
  QuestsState, Settings, ShopState, Slot, TowerState, GuildState, LegalState, AccountState, BorrowedUnit, FriendsState, MazeState, PetsState, SkinsState
} from './state';
import { FEATURE_BATTLE_MODES, STATE_VERSION } from './state';
import { dayKey } from './reducers/daily';
import { arenaMailText, cleanSeatFoe, fillText } from './reducers/arena';
import { addMail } from './reducers/mail';
import { cleanMultiRun } from './reducers/multi';
import { cleanDot4 } from './migrate-dot4';
import { cleanEventGame, cleanFeatures } from './features';
import { ascendData, ascendOf, mailData, mazeEventById, mazeSeasonData, mergeReward, petData, petLevelCap, seatDayKey, skinDef } from '@nxt/data';
import type { Ctx } from './ctx';

/**
 * Bộ 12 tướng khởi điểm của save v1, v2 (trước luồng người mới). Save v1 không ghi tướng sở hữu nên dịch lên theo bộ
 * này; save mới chỉ có economy.starter.heroes.
 */
export const LEGACY_STARTER: readonly string[] = [
  'gia_cat_luong', 'tao_thao', 'lu_bo', 'luu_bi', 'chu_du', 'duong_tang',
  'tru_bat_gioi', 'ton_ngo_khong', 'vo_tong', 'nguy_quan_tu', 'chu_cuoi', 'thanh_giong'
];

/** Tướng mới sở hữu: cấp 1, sao khởi điểm theo bậc. */
export function freshHero(heroId: string): HeroState {
  const rarity = heroes[heroId]?.rarity ?? 'R';
  return { level: 1, star: progression.starStart[rarity], awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 };
}

export function freshState(now: number): PlayerState {
  const heroStates: Record<string, HeroState> = {};
  // Bộ tướng khởi điểm: economy.starter.heroes (là hai tướng Bát Giới, Võ Tòng; luồng người mới).
  for (const id of economy.starter.heroes) if (heroOrder.includes(id)) heroStates[id] = freshHero(id);
  return {
    v: STATE_VERSION,
    profile: { name: 'Chủ Thiên Thư', avatar: newbie.lineup[0]!.heroId, frame: '', title: '', createdAt: now },
    items: { ...economy.starter.items },
    heroes: heroStates,
    equipment: {},
    equipBag: { seq: 0, cap: equipment.bag.base },
    lineups: {
      campaign: newbie.lineup.filter(u => heroStates[u.heroId]).map(u => ({ heroId: u.heroId, cell: u.cell })),
      defense: [], tower: [], boss: [], defenseGate: [], maze: []
    },
    resonance: [],
    campaign: { cleared: 0, chestsClaimed: [], eliteStars: {}, eliteChests: [] },
    idle: { lastClaimAt: now, quickClaims: 0, adDoubles: 0 },
    tower: { floor: 0, factionFloors: {}, factionLineups: {} },
    puzzle: { day: '', pick: '', attempts: 0, solved: false, total: 0, streak: 0, lastSolved: '' },
    dungeons: {},
    shops: {},
    tickets: {},
    arena: { season: 0, points: 0, best: 0, wins: 0, losses: 0, refreshes: 0, offer: null, history: [], run: null },
    boss: { day: '', boss: '', maxHp: 0, damage: 0, fights: 0, claimed: [], best: {}, runs: 0, total: 0, run: null },
    gate: { bestScore: {}, bestWaves: {}, runs: 0, run: null },
    expeditions: { day: '', refreshes: 0, taken: [], runs: [], done: 0 },
    gacha: { pity: {}, wishPulls: 0, wish: 0, pulls: {}, history: [] },
    quests: {
      day: '', daily: {}, dailyClaimed: [], activity: 0, activityClaimed: [],
      week: '', weeklyActivity: 0, weeklyClaimed: [],
      achievements: {}, achClaimed: {}, titles: [], company: { done: 0, progress: 0 }
    },
    login: { day: 0, lastLoginDate: '', monthDay: 0, cycles: 0 },
    mail: { seq: 0, inbox: [], delivered: [], redeemed: [] },
    story: { seen: [], tutorialStep: null, tutorialDone: false },
    codex: { claimed: [] },
    heroReset: { week: '', used: 0 },
    entitlements: {
      monthlyCardUntil: 0, monthlyDay: '', noAds: false, growthFund: false, fundClaimed: [], firstTopup: 0, firstTopupDay: '', firstTopupClaimed: [], vipClaimed: [], paid: 0, purchases: {},
      pass: { season: 0, premium: false, exp: 0, free: [], paid: [] }
    },
    events: {},
    eventWeek: '',
    daily: { date: '', counters: {} },
    settings: { music: 1, sfx: 1, quality: 'auto', lang: 'vi', speed: 2, auto: true, vibrate: true, notify: true, reduceMotion: false, skipCutin: false, homeSeason: 'auto' },
    battle: { session: null, seq: 0, rejects: 0 },
    guild: { id: '', name: '', role: '', joinedAt: 0, leftAt: 0, day: '', contributed: [], bossFights: 0, requested: false, donated: 0 },
    legal: { version: 0, at: 0, birthYear: 0 },
    account: { importedAt: 0, importFlags: [] },
    friends: { helpers: [], day: '', sent: [], claimed: 0, inbox: [], borrowed: 0, borrowIn: 0, seen: [] }
  };
}

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Khóa của object, bỏ __proto__ để dữ liệu từ JSON.parse không ghi đè prototype. */
const keysOf = (o: Obj): string[] => Object.keys(o).filter(k => k !== '__proto__');
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Save v1 không có `v`, nhận ra qua các trường của store cũ. */
const looksV1 = (o: Obj): boolean => 'gold' in o || 'levels' in o || 'lineup' in o;

/**
 * Save do code mới hơn ghi (v lớn hơn STATE_VERSION, ví dụ server vừa lùi bản): trả v của save, không thì null. migrate vẫn chuẩn
 * hóa được save đó nhưng bỏ mất các nhánh code này không biết, nên chỗ nạp (PlayerCore.load ở server, persist ở client) phải hỏi
 * hàm này trước và không ghi đè. Nhận cả gói bọc { state, version } của zustand persist như migrate.
 */
export function newerSave(raw: unknown): number | null {
  let data: unknown = raw;
  if (isObj(data) && isObj(data['state']) && !('v' in data)) data = data['state'];
  if (!isObj(data)) return null;
  const v = data['v'];
  return typeof v === 'number' && Number.isFinite(v) && v > STATE_VERSION ? v : null;
}

/**
 * Nạp save bất kỳ ra PlayerState phiên bản hiện tại.
 * Save v1 là phần `state` của zustand persist: { gold, levels, lineup, cleared, lastIdleAt, speed, auto }
 * (raw có thể là cả gói { state, version } hoặc chỉ phần state). Save v2 trở đi có trường `v`.
 * Dữ liệu hỏng hoặc không nhận ra thì trả freshState(now). Không bao giờ ném lỗi.
 */
export function migrate(raw: unknown, now: number): PlayerState {
  try {
    let data: unknown = raw;
    // Gói bọc của zustand persist: { state, version }. Chỉ mở khi bản thân gói không phải là save.
    if (isObj(data) && isObj(data['state']) && !('v' in data) && !looksV1(data)) data = data['state'];
    if (!isObj(data)) return freshState(now);
    if (typeof data['v'] === 'number') return normalize(data, now);
    if (looksV1(data)) return normalize(v1ToV2(data, now), now);
    return freshState(now);
  } catch {
    return freshState(now);
  }
}

/** Bước v1 -> v2: chỉ đổi tên và xếp lại chỗ, việc kiểm tra giá trị để normalize lo. */
function v1ToV2(old: Obj, now: number): Obj {
  const out: Obj = { v: 2 };
  const gold = old['gold'];
  if (isNum(gold)) out['items'] = { vang: Math.max(0, Math.round(gold)) };
  // v1 sở hữu cả 12 tướng gốc (LEGACY_STARTER, bộ khởi điểm thời đó); levels có thể thiếu tướng chưa nâng cấp.
  const heroLevels: Obj = {};
  const levels = old['levels'];
  for (const id of LEGACY_STARTER) heroLevels[id] = { level: isObj(levels) ? levels[id] : undefined };
  out['heroes'] = heroLevels;
  out['lineups'] = { campaign: old['lineup'] };
  out['campaign'] = { cleared: old['cleared'] };
  out['idle'] = { lastClaimAt: old['lastIdleAt'] };
  out['settings'] = { speed: old['speed'], auto: old['auto'] };
  out['profile'] = { createdAt: now };
  return out;
}

/**
 * Điền đệ quy theo mẫu: giữ giá trị của raw khi cùng kiểu với mẫu, thiếu hoặc sai kiểu thì lấy mẫu.
 * Khóa chỉ có ở raw được giữ lại (các nhánh dạng bảng tra như items, equipment, events).
 */
function fill(base: unknown, raw: unknown): unknown {
  if (Array.isArray(base)) return Array.isArray(raw) ? raw : base;
  if (isObj(base)) {
    if (!isObj(raw)) return base;
    const out: Obj = {};
    for (const k of keysOf(base)) out[k] = fill(base[k], raw[k]);
    for (const k of keysOf(raw)) if (!(k in base)) out[k] = raw[k];
    return out;
  }
  if (base === null) return raw === null || typeof raw === 'string' ? raw : null;
  if (typeof base === 'number') return isNum(raw) ? raw : base;
  return typeof raw === typeof base ? raw : base;
}

/** Ép một HeroState về miền hợp lệ: cấp nguyên từ 1, sao trong [khởi điểm, tối đa] theo bậc, 5 ô trang bị, cờ thức tỉnh. */
function cleanHero(heroId: string, raw: HeroState): HeroState {
  const rarity = heroes[heroId]?.rarity ?? 'R';
  const lo = progression.starStart[rarity], hi = progression.starMax[rarity];
  const star = isNum(raw.star) ? Math.min(hi, Math.max(lo, Math.floor(raw.star))) : lo;
  const equipRaw = Array.isArray(raw.equip) ? raw.equip : [];
  const equip: (string | null)[] = [];
  for (let i = 0; i < 5; i++) {
    const e = equipRaw[i];
    equip.push(typeof e === 'string' ? e : null);
  }
  return {
    level: toCount(raw.level, 1, 1),
    star,
    awakened: raw.awakened === true,
    transcend: rarity === 'SSR' || rarity === 'UR' ? Math.min(progression.transcend.max, toCount(raw.transcend, 0)) : 0,
    equip,
    artifactLv: Math.min(artifactData.maxLevel, toCount(raw.artifactLv, 0)),
    // Cờ Thăng UR phải giữ qua migrate (trước đây bị bỏ nên tướng đã thăng mất cờ mỗi lần nạp save).
    ...(raw.ascended === true ? { ascended: true } : {}),
    ...cleanWeaponTalent(heroId, raw, raw.ascended === true ? 'UR' : rarity)
  };
}

/** Weapon (số, kẹp trong miền, chỉ bậc có Binh Khí) và talents (id nút có trong cây của vai, không trùng). */
function cleanWeaponTalent(heroId: string, raw: HeroState, rarity: string): Pick<HeroState, 'weapon' | 'talents'> {
  const out: Pick<HeroState, 'weapon' | 'talents'> = {};
  if (isNum(raw.weapon) && weaponEligible(rarity)) out.weapon = Math.min(weaponData.maxLevel, Math.max(0, Math.floor(raw.weapon)));
  const role = heroes[heroId]?.role;
  if (Array.isArray(raw.talents) && role) {
    const picks = [...new Set(raw.talents.filter((t): t is string => typeof t === 'string' && !!talentNode(role, t)))];
    if (picks.length) out.talents = picks;
  }
  return out;
}

/** Gacha: v3 trở về trước có pityThienThu, pityLimited (chưa dùng tới, luôn 0) thì chuyển vào pity theo nhóm. */
function cleanGacha(raw: unknown): GachaState {
  const g = isObj(raw) ? raw : {};
  const pity: GachaState['pity'] = {};
  const rawPity = isObj(g['pity']) ? g['pity'] : {};
  for (const k of keysOf(rawPity)) {
    const p = rawPity[k];
    // ur: lượt kể từ lần cuối ra UR, chỉ có ở nhóm đã quay banner ra UR (GachaPityUr ở reducers/gacha.ts).
    if (!isObj(p)) continue;
    const c: { ssr: number; sr: number; ur?: number; lost?: boolean } = { ssr: toCount(p['ssr'], 0), sr: toCount(p['sr'], 0) };
    if (isNum(p['ur'])) c.ur = toCount(p['ur'], 0);
    // lost: đã trượt tướng nổi bật ở banner giới hạn, SSR kế chắc chắn là tướng nổi bật.
    if (p['lost'] === true) c.lost = true;
    pity[k] = c;
  }
  if (isNum(g['pityThienThu']) && !pity['thienthu']) pity['thienthu'] = { ssr: toCount(g['pityThienThu'], 0), sr: 0 };
  if (isNum(g['pityLimited']) && !pity['limited']) pity['limited'] = { ssr: toCount(g['pityLimited'], 0), sr: 0 };
  const pulls: Record<string, number> = {};
  const rawPulls = isObj(g['pulls']) ? g['pulls'] : {};
  for (const k of keysOf(rawPulls)) if (isNum(rawPulls[k])) pulls[k] = toCount(rawPulls[k], 0);
  const history = (Array.isArray(g['history']) ? g['history'] : [])
    .filter((r): r is Obj => isObj(r) && typeof r['heroId'] === 'string' && typeof r['banner'] === 'string')
    .map(r => ({
      at: isNum(r['at']) ? r['at'] : 0, banner: r['banner'] as string, heroId: r['heroId'] as string,
      rarity: typeof r['rarity'] === 'string' ? r['rarity'] : 'R', isNew: r['isNew'] === true, shards: toCount(r['shards'], 0)
    }))
    .slice(-gacha.historyMax);
  return { pity, wishPulls: toCount(g['wishPulls'], 0), wish: toCount(g['wish'], 0), pulls, history };
}

/** Số đếm nguyên không nhỏ hơn min; không phải số hữu hạn thì lấy fallback. */
const toCount = (x: unknown, fallback: number, min = 0): number => isNum(x) ? Math.max(min, Math.floor(x)) : fallback;

/** Mốc thời gian hợp lệ: hữu hạn và không ở tương lai so với now. */
const toPastTime = (x: unknown, now: number): number => isNum(x) ? Math.min(x, now) : now;

/** Chỉ giữ số hữu hạn, làm tròn xuống (số lượng vật phẩm luôn nguyên); số âm ép về 0; giá trị khác bỏ khóa (không có khóa nghĩa là 0). */
function cleanItems(raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keysOf(raw)) {
    const v = raw[k];
    if (isNum(v)) out[k] = Math.max(0, Math.floor(v));
  }
  return out;
}

/** Nhánh đội của lượt ba đội, save chỉ có khi đã xếp. */
const MULTI_FIELDS = ['attack', 'attack2', 'attack3', 'defense2', 'defense3'] as const satisfies readonly (keyof Lineups)[];

/** Lọc đội hình: tướng phải sở hữu, ô nguyên trong lưới, không trùng ô hay trùng tướng, tối đa MAX_ON_FIELD. */
function cleanLineup(raw: unknown, owned: Readonly<Record<string, HeroState>>): Slot[] {
  if (!Array.isArray(raw)) return [];
  const out: Slot[] = [];
  const usedCells = new Set<number>();
  const usedHeroes = new Set<string>();
  for (const entry of raw) {
    if (out.length >= MAX_ON_FIELD) break;
    if (!isObj(entry)) continue;
    const heroId = entry['heroId'];
    const cell = entry['cell'];
    if (typeof heroId !== 'string' || !(heroId in owned)) continue;
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= GRID_CELLS) continue;
    if (usedCells.has(cell) || usedHeroes.has(heroId)) continue;
    usedCells.add(cell);
    usedHeroes.add(heroId);
    out.push({ heroId, cell });
  }
  return out;
}

const STAT_KEYS: readonly string[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];
const isBonus = (x: unknown): x is Bonus => isObj(x) && STAT_KEYS.includes(x['stat'] as string) && isNum(x['value']);

/**
 * Một món trong save: bỏ món hỏng (mẫu lạ, bậc ngoài bảng, phẩm lạ, chỉ số chính sai stat của ô, Bonus sai), ép plus về
 * 0 đến maxPlus, bộ lấy theo mẫu. owner giữ nguyên để cleanEquipment khớp với HeroState.equip.
 */
function cleanEquip(raw: unknown): EquipState | null {
  if (!isObj(raw)) return null;
  const def = typeof raw['def'] === 'string' && has(equipment.defs, raw['def']) ? equipment.defs[raw['def']]! : null;
  if (!def) return null;
  const tier = raw['tier'];
  if (!isNum(tier) || !Number.isInteger(tier) || tier < 1 || tier > equipment.tiers.length) return null;
  const rarity = EQUIP_RARITIES.find(r => r === raw['rarity']);
  if (!rarity) return null;
  const main = raw['main'];
  const mainStat = equipment.slots.find(x => x.id === def.slot)!.main;
  if (!isBonus(main) || main.stat !== mainStat) return null;
  const subs = raw['subs'];
  if (!Array.isArray(subs) || !subs.every(isBonus)) return null;
  const owner = raw['owner'];
  return {
    def: def.id, tier, rarity, set: def.set,
    main: { stat: main.stat, value: main.value },
    subs: subs.map(b => ({ stat: b.stat, value: b.value })),
    plus: Math.min(equipment.enhance.maxPlus, toCount(raw['plus'], 0)),
    owner: typeof owner === 'string' ? owner : null,
    // Cờ khóa món là trường tùy chọn, không tăng STATE_VERSION.
    ...(raw['locked'] === true ? { locked: true } : {})
  };
}

/**
 * Trang bị (v4 trở về trước luôn rỗng): lọc món hỏng; owner và HeroState.equip phải trỏ về nhau, lệch phía nào thì món về
 * kho và ô về null (ô 4 Bảo Vật chưa có món nào nên về null); seq không nhỏ hơn số lớn nhất trong các id `e<n>`;
 * cap trong [bag.base, bag.max], riêng khi số món vượt cap thì nâng cap tới số món (không xóa món của người chơi).
 */
function cleanEquipment(s: PlayerState): void {
  const raw = isObj(s.equipment) ? (s.equipment as unknown as Obj) : {};
  const items: Record<string, EquipState> = {};
  let maxSeq = 0;
  for (const id of keysOf(raw)) {
    const eq = cleanEquip(raw[id]);
    if (!eq) continue;
    items[id] = eq;
    const m = /^e(\d+)$/.exec(id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }
  // Món có owner chỉ giữ owner khi tướng đó có và ô đúng của món trỏ về món.
  for (const [id, eq] of Object.entries(items)) {
    if (eq.owner === null) continue;
    const hero = has(s.heroes, eq.owner) ? s.heroes[eq.owner]! : null;
    if (!hero || hero.equip[equipSlotIndex(equipment.defs[eq.def]!.slot)] !== id) eq.owner = null;
  }
  for (const [heroId, hero] of Object.entries(s.heroes)) {
    hero.equip = hero.equip.map((id, i) => {
      if (id === null || i >= EQUIP_SLOTS.length || !has(items, id)) return null;
      const eq = items[id]!;
      return eq.owner === heroId && equipSlotIndex(equipment.defs[eq.def]!.slot) === i ? id : null;
    });
  }
  s.equipment = items;
  const count = Object.keys(items).length;
  s.equipBag.seq = Math.max(maxSeq, toCount(s.equipBag.seq, 0));
  s.equipBag.cap = Math.max(count, Math.min(equipment.bag.max, toCount(s.equipBag.cap, equipment.bag.base, equipment.bag.base)));
}

/** Chiến dịch trước v6 có 5 chương x 10 ải (ải boss chương là ải 10). */
const OLD_STAGES_PER_CHAPTER = 10;
const OLD_MAX_STAGE = 50;

/**
 * Quy đổi ải đã qua từ thang cũ (5 x 10) sang thang (10 x 30): ải i của chương c thành ải 3i của chương c,
 * nên qua boss chương cũ (1-10) là qua boss chương mới (1-30), cảnh và vé kết chương giữ nguyên ý nghĩa.
 */
export function remapClearedV5(old: number): number {
  const n = Math.max(0, Math.min(OLD_MAX_STAGE, Math.floor(old)));
  if (n === 0) return 0;
  const chapter = Math.ceil(n / OLD_STAGES_PER_CHAPTER);
  const idx = n - (chapter - 1) * OLD_STAGES_PER_CHAPTER;
  const ratio = STAGES_PER_CHAPTER / OLD_STAGES_PER_CHAPTER;
  return Math.min(MAX_STAGE, (chapter - 1) * STAGES_PER_CHAPTER + idx * ratio);
}

const strList = (x: unknown): string[] => Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string'))] : [];
const intList = (x: unknown, min = 0): number[] =>
  Array.isArray(x) ? [...new Set(x.filter((v): v is number => isNum(v) && Number.isInteger(v) && v >= min))] : [];
/** Bảng số đếm: chỉ giữ số hữu hạn, ép về số nguyên không âm. */
function countMap(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(x)) for (const k of keysOf(x)) if (isNum(x[k])) out[k] = toCount(x[k], 0);
  return out;
}
const isReward = (x: unknown): x is Reward =>
  Array.isArray(x) && x.every(r => isObj(r) && typeof r['item'] === 'string' && isNum(r['qty']) && Number.isInteger(r['qty']) && r['qty'] >= 0);

/** Nhiệm vụ v7: ép số đếm, danh sách; kỳ ngày, tuần sai kiểu thì rỗng (đọc như đã sang kỳ mới). */
function cleanQuests(q: QuestsState): QuestsState {
  const c = isObj(q.company) ? q.company : { done: 0, progress: 0 };
  return {
    day: typeof q.day === 'string' ? q.day : '',
    daily: countMap(q.daily),
    dailyClaimed: strList(q.dailyClaimed),
    activity: toCount(q.activity, 0),
    activityClaimed: intList(q.activityClaimed),
    week: typeof q.week === 'string' ? q.week : '',
    weeklyActivity: toCount(q.weeklyActivity, 0),
    weeklyClaimed: intList(q.weeklyClaimed),
    achievements: countMap(q.achievements),
    achClaimed: countMap(q.achClaimed),
    titles: strList(q.titles),
    company: { done: toCount(c.done, 0), progress: toCount(c.progress, 0) }
  };
}

/** Đăng nhập v7: day trong 0 đến số ngày lịch tuần, monthDay dưới số ngày lịch tháng. */
function cleanLogin(l: LoginState): LoginState {
  return {
    day: Math.min(loginData.week.length, toCount(l.day, 0)),
    lastLoginDate: typeof l.lastLoginDate === 'string' ? l.lastLoginDate : '',
    monthDay: Math.min(loginData.month.length - 1, toCount(l.monthDay, 0)),
    cycles: toCount(l.cycles, 0)
  };
}

/** Hộp thư v7: bỏ thư hỏng hoặc trùng id; seq không nhỏ hơn số lớn nhất trong các id `m<n>`. */
function cleanMail(m: MailState): MailState {
  const inbox: Mail[] = [];
  const ids = new Set<string>();
  let maxSeq = 0;
  for (const raw of Array.isArray(m.inbox) ? (m.inbox as unknown[]) : []) {
    if (!isObj(raw) || typeof raw['id'] !== 'string' || ids.has(raw['id']) || !isReward(raw['reward'])) continue;
    if (!isNum(raw['at']) || !isNum(raw['expiresAt'])) continue;
    const id = raw['id'];
    ids.add(id);
    const seq = /^m(\d+)$/.exec(id);
    if (seq) maxSeq = Math.max(maxSeq, Number(seq[1]));
    inbox.push({
      id, source: typeof raw['source'] === 'string' ? raw['source'] : '',
      title: typeof raw['title'] === 'string' ? raw['title'] : '', body: typeof raw['body'] === 'string' ? raw['body'] : '',
      reward: (raw['reward'] as Reward).map(r => ({ item: r.item, qty: r.qty })),
      at: raw['at'], expiresAt: raw['expiresAt'], claimed: raw['claimed'] === true
    });
  }
  return { seq: Math.max(maxSeq, toCount(m.seq, 0)), inbox, delivered: strList(m.delivered), redeemed: strList(m.redeemed) };
}

/** Phó bản v8: chỉ giữ phó bản có trong dungeons.json, topTier nguyên trong 0 đến số bậc. */
function cleanDungeons(x: unknown): Record<string, DungeonState> {
  const out: Record<string, DungeonState> = {};
  if (!isObj(x)) return out;
  for (const d of dungeonData.dungeons) {
    const raw = x[d.id];
    if (isObj(raw)) out[d.id] = { topTier: Math.min(d.tiers.length, toCount(raw['topTier'], 0)) };
  }
  return out;
}

/** Cửa hàng v8: chỉ giữ cửa hàng có trong shops.json; kỳ sai kiểu thì rỗng (đọc như đã sang kỳ mới). */
function cleanShops(x: unknown): Record<string, ShopState> {
  const out: Record<string, ShopState> = {};
  if (!isObj(x)) return out;
  for (const sh of shopData.shops) {
    const raw = x[sh.id];
    if (!isObj(raw)) continue;
    out[sh.id] = { period: typeof raw['period'] === 'string' ? raw['period'] : '', rolls: toCount(raw['rolls'], 0), bought: countMap(raw['bought']) };
  }
  return out;
}

/** Ngày phát vé v8: chỉ giữ chuỗi. */
function cleanTickets(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (isObj(x)) for (const k of keysOf(x)) if (typeof x[k] === 'string') out[k] = x[k] as string;
  return out;
}

/** Tháp v9: tầng nguyên không âm; Tháp Phe chỉ giữ phe có tháp, tầng tới số tầng; đội Tháp Phe lọc như đội khác. */
function cleanTower(t: TowerState, owned: Readonly<Record<string, HeroState>>): TowerState {
  const factionFloors: Record<string, number> = {};
  const factionLineups: Record<string, Slot[]> = {};
  const floors = isObj(t.factionFloors) ? t.factionFloors : {};
  const lineups = isObj(t.factionLineups) ? t.factionLineups : {};
  for (const tw of factionTowerData.towers) {
    const n = Math.min(factionTowerData.floors, toCount(floors[tw.faction], 0));
    if (n > 0) factionFloors[tw.faction] = n;
    const l = cleanLineup(lineups[tw.faction], owned);
    if (l.length > 0) factionLineups[tw.faction] = l;
  }
  return { floor: toCount(t.floor, 0), factionFloors, factionLineups };
}

/** Câu đố v9: chuỗi phải là chuỗi, đếm nguyên không âm. */
function cleanPuzzle(p: PuzzleState): PuzzleState {
  const str = (x: unknown) => (typeof x === 'string' ? x : '');
  return {
    day: str(p.day), pick: str(p.pick), attempts: toCount(p.attempts, 0), solved: p.solved === true,
    total: toCount(p.total, 0), streak: toCount(p.streak, 0), lastSolved: str(p.lastSolved)
  };
}

/** Sao Tinh Anh v10: chỉ giữ ải có trong elite.json, sao nguyên 1 đến 3. */
function cleanEliteStars(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(x)) return out;
  for (const id of eliteIdsOf(eliteData)) {
    const n = Math.min(3, toCount(x[id], 0));
    if (n > 0) out[id] = n;
  }
  return out;
}

/** Rương sao Tinh Anh v10: chỉ giữ khóa "<chương>:<chỉ số>" có trong elite.json, không trùng. */
function cleanEliteChests(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const valid = new Set(eliteData.chapters.flatMap(c => c.chests.map((_, i) => `${c.chapter}:${i}`)));
  return [...new Set(x.filter((k): k is string => typeof k === 'string' && valid.has(k)))];
}

/** Giữ Cổng v11: kỷ lục chỉ giữ độ khó có trong gate.json (điểm nguyên không âm, sóng tới số sóng); lượt đang mở phải đủ trường hợp lệ. */
function cleanGate(x: unknown): GateState {
  const g = isObj(x) ? x : {};
  const ids = gateData.difficulties.map(d => d.id);
  const bestScore: Record<string, number> = {};
  const bestWaves: Record<string, number> = {};
  const scores = isObj(g['bestScore']) ? g['bestScore'] : {};
  const waves = isObj(g['bestWaves']) ? g['bestWaves'] : {};
  for (const id of ids) {
    const sc = toCount(scores[id], 0);
    if (sc > 0) bestScore[id] = sc;
    const w = Math.min(gateData.waves.count, toCount(waves[id], 0));
    if (w > 0) bestWaves[id] = w;
  }
  const r = g['run'];
  const run = isObj(r) && typeof r['difficulty'] === 'string' && ids.includes(r['difficulty'] as string)
    && isNum(r['stage']) && isNum(r['week']) && isNum(r['seed']) && isNum(r['at'])
    ? {
      difficulty: r['difficulty'] as string, stage: Math.min(MAX_STAGE, toCount(r['stage'], 1, 1)), week: toCount(r['week'], 0),
      seed: toCount(r['seed'], 0), at: r['at'] as number
    }
    : null;
  return { bestScore, bestWaves, runs: toCount(g['runs'], 0), run };
}

/**
 * Săn Boss v12: boss phải có trong bosses.json (không thì nhánh theo ngày về rỗng), sát thương cộng dồn không quá máu tối đa,
 * mốc đã nhận là chỉ số mốc có thật, kỷ lục chỉ giữ boss có thật; lượt đang mở phải đủ trường hợp lệ. Bản v11 không có day nên rơi về rỗng.
 */
function cleanBoss(x: unknown): BossState {
  const g = isObj(x) ? x : {};
  const ids = bossData.bosses.map(b => b.id);
  const knownBoss = (v: unknown): v is string => typeof v === 'string' && ids.includes(v);
  const day = typeof g['day'] === 'string' && knownBoss(g['boss']) ? g['day'] : '';
  const maxHp = day ? toCount(g['maxHp'], 0) : 0;
  const claimed = day && Array.isArray(g['claimed'])
    ? [...new Set(g['claimed'].filter((i): i is number => isNum(i) && Number.isInteger(i) && i >= 0 && i < bossData.milestones.length))]
    : [];
  const best: Record<string, number> = {};
  const rawBest = isObj(g['best']) ? g['best'] : {};
  for (const id of ids) {
    const v = toCount(rawBest[id], 0);
    if (v > 0) best[id] = v;
  }
  const r = g['run'];
  const run: BossRun | null = isObj(r) && knownBoss(r['boss']) && typeof r['day'] === 'string'
    && isNum(r['stage']) && isNum(r['maxHp']) && r['maxHp'] > 0 && isNum(r['hp']) && isNum(r['seed']) && isNum(r['at'])
    ? {
      boss: r['boss'] as string, day: r['day'] as string, stage: Math.min(MAX_STAGE, toCount(r['stage'], 1, 1)),
      maxHp: toCount(r['maxHp'], 1, 1), hp: Math.min(toCount(r['maxHp'], 1, 1), toCount(r['hp'], 1, 1)),
      seed: toCount(r['seed'], 0), at: r['at'] as number
    }
    : null;
  return {
    day, boss: day ? (g['boss'] as string) : '', maxHp, damage: Math.min(maxHp, day ? toCount(g['damage'], 0) : 0),
    fights: day ? toCount(g['fights'], 0) : 0, claimed, best, runs: toCount(g['runs'], 0), total: toCount(g['total'], 0), run
  };
}

/** Bộ đối thủ hợp lệ (ArenaOfferBase): đủ số hữu hạn. */
function cleanOffer(x: unknown): ArenaState['offer'] {
  if (!isObj(x) || !isNum(x['seed']) || !isNum(x['power']) || !isNum(x['points']) || !isNum(x['level']) || !isNum(x['star'])) return null;
  return {
    seed: Math.floor(x['seed']), power: Math.max(0, x['power']), points: toCount(x['points'], 0), level: toCount(x['level'], 1, 1),
    star: toCount(x['star'], 1, 1)
  };
}

/**
 * Đấu trường v13: số về miền hợp lệ, lịch sử chỉ giữ bản ghi đủ trường (tối đa historyMax, giữ phần cuối), lượt đang mở phải có ô
 * 0 đến 2 và bộ đối thủ hợp lệ. Bản trước v13 (points, season, defense chưa từng dùng) có season 0 nên rơi về chưa vào.
 * Trường tùy chọn, không tăng version: người thật (run.rival, rivals) giữ khi đủ trường, đội chỉ kiểm khung (server
 * chụp sẵn); rivals chỉ đi cùng offer và bỏ khi không còn ô nào là người thật; defenses lọc như history.
 */
function cleanArena(x: unknown): ArenaState {
  const g = isObj(x) ? x : {};
  const season = isNum(g['refreshes']) ? toCount(g['season'], 0) : 0;
  const points = season > 0 ? toCount(g['points'], arenaData.startPoints) : 0;
  const history: ArenaRecord[] = (Array.isArray(g['history']) ? g['history'] : [])
    .filter((h): h is Obj => isObj(h) && isNum(h['at']) && typeof h['opponent'] === 'string' && typeof h['win'] === 'boolean'
      && isNum(h['delta']) && isNum(h['points']))
    .map(h => ({
      at: h['at'] as number, opponent: h['opponent'] as string, slot: Math.min(MAX_ARENA_SLOT, toCount(h['slot'], 0)), power: toCount(h['power'], 0),
      win: h['win'] as boolean, delta: Math.round(h['delta'] as number), points: toCount(h['points'], 0),
      ...(isNum(h['targetRank']) && h['targetRank'] >= 1 ? { targetRank: Math.floor(h['targetRank']) } : {}),
      ...(isNum(h['rank']) && h['rank'] >= 1 ? { rank: Math.floor(h['rank']) } : {}),
      ...(Array.isArray(h['rounds']) ? { rounds: h['rounds'].slice(0, 3).map(x => x === true) } : {}), ...(h['left'] === true ? { left: true as const } : {})
    }))
    .slice(-arenaData.historyMax);
  const r = g['run'];
  const offer = isObj(r) ? cleanOffer(r['offer']) : null;
  type Rival = NonNullable<ArenaRun['rival']>;
  const rival = (v: unknown, slot: number): Rival | null => {
    if (!isObj(v) || typeof v['playerId'] !== 'string' || v['playerId'] === '' || typeof v['name'] !== 'string' || !isNum(v['points'])
      || !isNum(v['power']) || !Array.isArray(v['team']) || v['team'].length === 0
      || !v['team'].every(u => isObj(u) && typeof u['heroId'] === 'string' && isNum(u['cell']))) return null;
    return {
      slot, playerId: v['playerId'], name: v['name'], points: toCount(v['points'], 0), power: Math.max(0, Math.round(v['power'])),
      level: toCount(v['level'], 1, 1), team: v['team'] as Rival['team'], line: typeof v['line'] === 'string' ? v['line'] : '',
      ...(typeof v['avatar'] === 'string' && v['avatar'] ? { avatar: v['avatar'] } : {})
    };
  };
  const runRival = isObj(r) && isNum(r['slot']) ? rival(r['rival'], r['slot']) : null;
  // Ô tới seats.picks - 1; mục tiêu bậc thang (run.target) giữ khi hợp lệ, slot theo ô của lượt.
  const runTarget = isObj(r) && isNum(r['slot']) && Number.isInteger(r['slot']) && r['target'] !== undefined ? cleanSeatFoe(r['target'], r['slot']) : null;
  const run: ArenaRun | null = isObj(r) && offer && isNum(r['slot']) && Number.isInteger(r['slot']) && r['slot'] >= 0 && r['slot'] <= MAX_ARENA_SLOT
    && isNum(r['seed']) && isNum(r['season']) && isNum(r['at'])
    ? {
      slot: r['slot'] as number, offer, seed: toCount(r['seed'], 0), season: toCount(r['season'], 1, 1), at: r['at'] as number,
      ...(runRival ? { rival: runRival } : {}), ...(runTarget ? { target: runTarget } : {})
    }
    : null;
  const shown = season > 0 ? cleanOffer(g['offer']) : null;
  const rivals = shown && Array.isArray(g['rivals']) ? [0, 1, 2].map(i => rival((g['rivals'] as unknown[])[i], i)) : [];
  const defenses = (Array.isArray(g['defenses']) ? g['defenses'] : [])
    .filter((h): h is Obj => isObj(h) && isNum(h['at']) && typeof h['attackerId'] === 'string' && typeof h['attacker'] === 'string'
      && typeof h['win'] === 'boolean' && isNum(h['delta']) && isNum(h['points']))
    .map(h => ({
      at: h['at'] as number, attackerId: h['attackerId'] as string, attacker: h['attacker'] as string, power: toCount(h['power'], 0),
      win: h['win'] as boolean, delta: Math.round(h['delta'] as number), points: toCount(h['points'], 0),
      ...(isNum(h['rank']) && h['rank'] >= 1 ? { rank: Math.floor(h['rank']) } : {})
    }))
    .slice(-arenaData.historyMax);
  // Hạng (0 là chưa vào), kỷ lục (0 là chưa có), khóa thưởng ngày đã nhận, bộ đối thủ (bỏ cả bộ nếu một ô hỏng).
  const rank = toCount(g['rank'], 0);
  const bestRank = rank > 0 ? toCount(g['bestRank'], 0) : 0;
  const sd = g['seatDay'];
  const seatDay = rank > 0 && typeof sd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sd) ? sd : '';
  const rawFoes = rank > 0 && Array.isArray(g['foes']) ? g['foes'].slice(0, arenaData.seats.picks).map((f, i) => cleanSeatFoe(f, i)) : [];
  const foes = rawFoes.length > 0 && rawFoes.every(f => f) ? (rawFoes as NonNullable<ArenaState['foes']>) : null;
  return {
    season, points, best: season > 0 ? Math.max(points, toCount(g['best'], 0)) : 0, wins: toCount(g['wins'], 0), losses: toCount(g['losses'], 0),
    refreshes: toCount(g['refreshes'], 0), offer: shown, history, run,
    ...(rivals.some(x => x) ? { rivals } : {}), ...(defenses.length ? { defenses } : {}),
    ...(rank > 0 ? { rank } : {}), ...(bestRank > 0 ? { bestRank } : {}), ...(seatDay ? { seatDay } : {}), ...(foes ? { foes } : {})
  };
}

/** Ô đối thủ lớn nhất của lượt và lịch sử (ba ô cũ seats.picks ô). */
const MAX_ARENA_SLOT = Math.max(2, arenaData.seats.picks - 1);

/**
 * Bước v19: người đã vào Đấu trường điểm (season khác 0) đứng sau bảng bot, kỷ lục trống, thưởng ngày tính từ khóa hiện
 * tại, và nhận một thư bù chốt sớm mùa của nhánh theo hạng điểm cũ (arenaSeasonEnd). season về mùa kế của mùa đã trả khi đó là mùa
 * hiện tại (hết mùa này không trả lần hai), còn mùa cũ chưa chốt thì về mùa hiện tại. offer, rivals, foes (kiểu điểm) bỏ.
 */
export function seatsFromPoints(arena: ArenaState, mail: MailState, now: number): { arena: ArenaState; mail: MailState } {
  if (arena.season === 0) return { arena, mail };
  const current = arenaSeason(dayKey(now, economy.daily), arenaData);
  const end = arenaSeasonEnd(arena.points, arenaData);
  const text = arenaMailText('seatMigrateMail');
  const v = { rank: arenaRankName(end.rank.id), points: String(arena.points).replace(/\B(?=(\d{3})+(?!\d))/g, '.'), season: arena.season };
  const ctx = { now, content: { mail: mailData } } as unknown as Ctx;
  const out = end.reward.length ? addMail(mail, 'arena', fillText(text.title, v), fillText(text.body, v), end.reward, ctx).mail : mail;
  const { rivals: _r, foes: _f, bestRank: _b, ...rest } = arena;
  return {
    arena: { ...rest, offer: null, season: arena.season >= current ? current + 1 : current, rank: arenaData.seats.size + 1, seatDay: seatDayKey(now, arenaData) },
    mail: out
  };
}

/**
 * Đi Công Tác v14: bản trước v14 là mảng rỗng chưa từng dùng nên về nhánh mới. Lượt đang đi chỉ giữ bản ghi đủ trường, tướng còn
 * sở hữu, không trùng tướng giữa các lượt, không trùng id, thưởng lọc dòng hỏng; tối đa slotsMonthly lượt.
 */
function cleanExpeditions(x: unknown, owned: Record<string, HeroState>): PlayerState['expeditions'] {
  const g = isObj(x) ? x : {};
  const used = new Set<string>();
  const ids = new Set<string>();
  const runs: ExpeditionRun[] = [];
  for (const r of Array.isArray(g['runs']) ? g['runs'] : []) {
    if (!isObj(r) || typeof r['id'] !== 'string' || typeof r['mission'] !== 'string' || !Array.isArray(r['heroes'])
      || !isNum(r['startAt']) || !isNum(r['endsAt']) || !isNum(r['hours']) || ids.has(r['id'])) continue;
    const heroIds = (r['heroes'] as unknown[]).filter((h): h is string => typeof h === 'string' && h in owned && !used.has(h));
    if (heroIds.length === 0) continue;
    heroIds.forEach(h => used.add(h));
    ids.add(r['id']);
    const reward = (Array.isArray(r['reward']) ? r['reward'] : [])
      .filter((it): it is { item: string; qty: number } => isObj(it) && typeof it['item'] === 'string' && isNum(it['qty']) && it['qty'] > 0)
      .map(it => ({ item: it.item, qty: Math.floor(it.qty) }));
    runs.push({
      id: r['id'], mission: r['mission'], offer: toCount(r['offer'], 0), heroes: heroIds, hours: Math.max(0, r['hours']),
      startAt: r['startAt'], endsAt: r['endsAt'], reward, met: r['met'] === true
    });
  }
  return {
    day: typeof g['day'] === 'string' ? g['day'] : '',
    refreshes: toCount(g['refreshes'], 0),
    taken: Array.isArray(g['taken']) ? [...new Set(g['taken'].filter((i): i is number => isNum(i) && Number.isInteger(i) && i >= 0))] : [],
    runs: runs.slice(0, expeditionData.slotsMonthly),
    done: toCount(g['done'], 0)
  };
}

/** Ô Cộng Hưởng v14: chuỗi id tướng còn sở hữu, không trùng ('' giữ chỗ ô trống), tối đa resonanceMaxSlots ô. */
const str = (x: unknown): string => (typeof x === 'string' ? x : '');

/**
 * Nạp Đầu ba mốc từ save thô. Save đã có firstTopupClaimed thì lọc: mốc 0 tới 2, mốc 1, 2 chỉ giữ khi mốc 0 đã nhận và có
 * ngày nhận hợp lệ; state suy lại từ mốc (đủ ba là 2, đã mở là 1). Save trước (nhận một lần):
 *   - 0 chưa đủ và 1 chờ nhận giữ nguyên, chưa nhận mốc nào.
 *   - 2 đã nhận: coi như đã nhận mốc 0 vào hôm nay (ngày game lúc nạp save), mốc ngày 2, ngày 3 mở dần từ mai như người vừa nạp.
 *     Lý do: người đó trả đúng 25.000 như người nạp sau này nên đáng được đủ quà ba ngày; cho luôn cả hai mốc ngay thì lợi hơn
 *     người mới, còn đánh dấu đã nhận cả ba thì mất quà mới. Tướng mốc 0 không phát lại.
 */
function cleanFirstTopup(x: Obj, now: number): Pick<EntitlementsState, 'firstTopup' | 'firstTopupDay' | 'firstTopupClaimed'> {
  const ft = x['firstTopup'];
  const open = ft === 1 || ft === 2;
  if (!Array.isArray(x['firstTopupClaimed'])) {
    if (ft === 2) return { firstTopup: 1, firstTopupDay: dayKey(now, economy.daily), firstTopupClaimed: [0] };
    return { firstTopup: open ? 1 : 0, firstTopupDay: '', firstTopupClaimed: [] };
  }
  const day = str(x['firstTopupDay']);
  let claimed = intList(x['firstTopupClaimed']).filter(i => i <= 2);
  if (!open || !claimed.includes(0) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) claimed = [];
  return { firstTopup: !open ? 0 : claimed.length === 3 ? 2 : 1, firstTopupDay: claimed.length ? day : '', firstTopupClaimed: claimed };
}

/** Quyền lợi: dựng lại từ save thô, giá trị hỏng lấy mặc định. */
function cleanEntitlements(x: unknown, base: EntitlementsState, now: number): EntitlementsState {
  if (!isObj(x)) return base;
  const p = isObj(x['pass']) ? x['pass'] : {};
  const purchases: EntitlementsState['purchases'] = {};
  if (isObj(x['purchases'])) {
    for (const k of keysOf(x['purchases'])) {
      const v = x['purchases'][k];
      if (isObj(v) && typeof v['period'] === 'string') purchases[k] = { period: v['period'], n: toCount(v['n'], 0), total: toCount(v['total'], 0) };
    }
  }
  return {
    monthlyCardUntil: isNum(x['monthlyCardUntil']) ? Math.max(0, x['monthlyCardUntil']) : 0,
    monthlyDay: str(x['monthlyDay']),
    noAds: x['noAds'] === true,
    growthFund: x['growthFund'] === true,
    fundClaimed: intList(x['fundClaimed']),
    ...cleanFirstTopup(x, now),
    vipClaimed: intList(x['vipClaimed'], 1),
    paid: toCount(x['paid'], 0),
    purchases,
    pass: {
      season: toCount(p['season'], 0), premium: p['premium'] === true, exp: toCount(p['exp'], 0),
      free: intList(p['free'], 1), paid: intList(p['paid'], 1)
    }
  };
}

/** Tiến độ sự kiện: giữ bản có run là chuỗi, lọc giá trị hỏng. Sự kiện không còn trong dữ liệu vẫn giữ (core-events dọn). */
function cleanEvents(x: unknown): Record<string, EventProgress> {
  const out: Record<string, EventProgress> = {};
  if (!isObj(x)) return out;
  for (const id of keysOf(x)) {
    const e = x[id];
    if (!isObj(e) || typeof e['run'] !== 'string') continue;
    const bought: Record<string, number> = {};
    if (isObj(e['bought'])) for (const g of keysOf(e['bought'])) { const n = toCount(e['bought'][g], 0); if (n > 0) bought[g] = n; }
    const ch = isObj(e['chain']) ? e['chain'] : null; // Tiến độ Nhập Môn
    // Trước đây migrate bỏ mất boss, nạp lại save là đánh lại được lượt hết trong ngày và nhận lại
    // mốc máu chung; giữ boss và stunt (đếm "Để sau", cờ đã gửi thư xin lỗi, reducers/stunt.ts).
    const bo = isObj(e['boss']) ? e['boss'] : null;
    const su = isObj(e['stunt']) ? e['stunt'] : null;
    out[id] = {
      run: e['run'], points: toCount(e['points'], 0), claimed: intList(e['claimed']), login: toCount(e['login'], 0), loginDay: str(e['loginDay']), bought,
      ...(ch ? { chain: { step: toCount(ch['step'], 0), n: toCount(ch['n'], 0) } } : {}),
      ...(bo ? { boss: { day: str(bo['day']), fights: toCount(bo['fights'], 0), best: Math.min(100, toCount(bo['best'], 0)), claimed: intList(bo['claimed']), ...(bo['hit'] === true && !toCount(bo['best'], 0) ? { hit: true as const } : {}) } } : {}),
      ...(su ? { stunt: { day: str(su['day']), n: toCount(su['n'], 0), ...(su['mailed'] === true ? { mailed: true } : {}) } } : {}),
      // Kim cương đã tiết kiệm của boost có trần (Thứ Sáu Đen).
      ...(toCount(e['saved'], 0) > 0 ? { saved: toCount(e['saved'], 0) } : {}),
      ...(isObj(e['game']) ? { game: cleanEventGame(e['game'])! } : {})
    };
  }
  return out;
}

const BATTLE_MODES: readonly BattleSpec['mode'][] = ['campaign', 'elite', 'dungeon', 'tower', 'gate', 'boss', 'arena', 'guild_boss', 'maze', 'guild_war', 'endless', ...FEATURE_BATTLE_MODES];

/** Phiên trận (v16): giữ phiên có id, seed, spec đúng chế độ; còn lại bỏ phiên (người chơi mở lại trận). */
function cleanBattle(x: unknown): BattleState {
  if (!isObj(x)) return { session: null, seq: 0, rejects: 0 };
  const seq = toCount(x['seq'], 0);
  const rejects = toCount(x['rejects'], 0);
  const ss = x['session'];
  let session: BattleSession | null = null;
  if (isObj(ss) && typeof ss['id'] === 'string' && isNum(ss['seed']) && isNum(ss['at']) && isNum(ss['expiresAt']) && isObj(ss['spec'])) {
    const mode = ss['spec']['mode'];
    if (BATTLE_MODES.includes(mode as BattleSpec['mode'])) {
      const spec = ss['spec'] as unknown as BattleSpec;
      // Phiên chiến dịch có spec.borrow phải còn tướng mượn đúng dạng, không thì bỏ phiên (người chơi mở lại trận).
      const borrowed = cleanBorrowed(ss['borrowed']);
      const wantsBorrow = (spec.mode === 'campaign' || spec.mode === 'maze') && isObj(ss['spec']['borrow']);
      if (!wantsBorrow || borrowed) {
        session = {
          id: ss['id'], spec, ...(wantsBorrow && borrowed ? { borrowed } : {}), ...(typeof ss['snap'] === 'string' ? { snap: ss['snap'] } : {}), ...(ss['meal'] === true ? { meal: true as const } : {}), seed: ss['seed'] >>> 0, at: ss['at'], expiresAt: ss['expiresAt']
        };
      }
    }
  }
  const multi = cleanMultiRun(x['multi']);
  // Phiên của lượt ba đội mà lượt không còn thì bỏ, đừng để dựng nhầm thành trận một đội.
  if (session && 'multi' in session.spec && session.spec.multi && multi?.open !== session.id) session = null;
  return { session, seq, rejects, ...(multi ? { multi } : {}) };
}

/** Tướng mượn của phiên: đủ chủ, tướng, ô 0.8, UnitInput cùng tướng có cấp; sai thì null. */
function cleanBorrowed(x: unknown): BorrowedUnit | null {
  if (!isObj(x)) return null;
  const { ownerId, heroId, cell, ownerName, unit } = x;
  if (typeof ownerId !== 'string' || !ownerId || typeof heroId !== 'string' || !heroes[heroId]) return null;
  if (!isNum(cell) || !Number.isInteger(cell) || cell < 0 || cell >= GRID_CELLS) return null;
  if (!isObj(unit) || unit['heroId'] !== heroId || !isNum(unit['level'])) return null;
  return {
    ownerId, heroId, cell, ownerName: typeof ownerName === 'string' ? ownerName : '', unit: { ...(unit as unknown as UnitInput), cell },
    ...(x['again'] === true ? { again: true as const } : {})
  };
}

// Không tăng STATE_VERSION: Mê Cung. Thiếu hay sai dạng nặng (week, seed) là null (chưa vào hay bỏ lượt hỏng); các
// trường khác lọc về miền đúng: team tỷ lệ máu 0..1 và nộ 0..100, mercs có UnitInput cùng tướng, offer đúng loại, đếm không âm.
const MAZE_OFFER_KINDS: ReadonlySet<string> = new Set(['relic', 'camp', 'merchant', 'event']);
const WEEK_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
// Không tăng STATE_VERSION: nhánh pets tùy chọn, thiếu hay hỏng thì bỏ (chưa có Linh Thú). Giữ con còn trong dữ liệu,
// cấp kẹp 1 tới trần theo sao, sao kẹp 1 tới maxStar; con đang mang phải đang sở hữu; lượt ấp, mốc ổ giữ khi đúng kiểu.
function cleanPets(x: unknown): PetsState | null {
  if (!isObj(x) || !isObj(x['owned'])) return null;
  const owned: PetsState['owned'] = {};
  for (const [id, v] of Object.entries(x['owned'])) {
    if (!petData.pets[id] || !isObj(v)) continue;
    const star = Math.min(petData.maxStar, Math.max(1, Math.floor(isNum(v['star']) ? v['star'] : 1)));
    const level = Math.min(petLevelCap(star), Math.max(1, Math.floor(isNum(v['level']) ? v['level'] : 1)));
    owned[id] = { level, star };
  }
  const out: PetsState = { owned };
  const active = x['active'];
  if (typeof active === 'string' && owned[active]) out.active = active;
  else if (active === null) out.active = null;
  if (x['starter'] === true) out.starter = true;
  if (typeof x['hatchDay'] === 'string') out.hatchDay = x['hatchDay'];
  if (isNum(x['hatchFree']) && x['hatchFree'] >= 0) out.hatchFree = Math.floor(x['hatchFree']);
  if (isNum(x['nestAt'])) out.nestAt = x['nestAt'];
  return out;
}

// Không tăng STATE_VERSION: nhánh skins tùy chọn, thiếu hay hỏng thì bỏ (mọi tướng mặc hình gốc). Giữ khóa có skin trong
// dữ liệu và thuộc đúng tướng đó; tướng chưa sở hữu hay skin chưa có vẫn giữ (skinOf tự bỏ qua, có lại là mặc lại). Rỗng thì bỏ.
function cleanSkins(x: unknown): SkinsState | null {
  if (!isObj(x) || !isObj(x['equipped'])) return null;
  const equipped: SkinsState['equipped'] = {};
  for (const [heroId, id] of Object.entries(x['equipped'])) {
    if (typeof id === 'string' && skinDef(id)?.heroId === heroId) equipped[heroId] = id;
  }
  return Object.keys(equipped).length ? { equipped } : null;
}

function cleanMaze(x: unknown): MazeState | null {
  if (!isObj(x) || typeof x['week'] !== 'string' || !WEEK_KEY_RE.test(x['week']) || !isNum(x['seed'])) return null;
  // Mùa lạ thì bản đồ không dựng lại được, bỏ lượt như lượt hỏng.
  const season = typeof x['season'] === 'string' ? x['season'] : undefined;
  if (season !== undefined && !mazeSeasonData.seasons.some(s => s.id === season)) return null;
  const team: MazeState['team'] = {};
  if (isObj(x['team'])) {
    for (const k of keysOf(x['team'])) {
      const t = x['team'][k];
      if (!heroes[k] || !isObj(t)) continue;
      const hp = isNum(t['hp']) ? Math.min(1, Math.max(0, t['hp'])) : 0;
      team[k] = { hp, rage: hp > 0 && isNum(t['rage']) ? Math.min(100, Math.max(0, t['rage'])) : 0 };
    }
  }
  const mercs: MazeState['mercs'] = [];
  if (Array.isArray(x['mercs'])) {
    for (const e of x['mercs']) {
      if (!isObj(e) || typeof e['heroId'] !== 'string' || !heroes[e['heroId']] || !(e['heroId'] in team)) continue;
      const u = e['unit'];
      if (!isObj(u) || u['heroId'] !== e['heroId'] || !isNum(u['level']) || mercs.some(m => m.heroId === e['heroId'])) continue;
      const cell = isNum(u['cell']) && Number.isInteger(u['cell']) && u['cell'] >= 0 && u['cell'] < GRID_CELLS ? u['cell'] : 0;
      mercs.push({
        heroId: e['heroId'], unit: { ...(u as unknown as UnitInput), cell },
        ...(typeof e['ownerId'] === 'string' ? { ownerId: e['ownerId'] } : {}), ...(typeof e['ownerName'] === 'string' ? { ownerName: e['ownerName'] } : {})
      });
    }
  }
  const marks = mazeSeasonData.explore.marks.length;
  const claimed = Array.isArray(x['claimed']) ? [...new Set(x['claimed'].filter((i): i is number => Number.isInteger(i) && i >= 0 && i < marks))] : [];
  const o = x['offer'];
  const offer: MazeState['offer'] = isObj(o) && typeof o['node'] === 'string' && MAZE_OFFER_KINDS.has(o['kind'] as string)
    && Array.isArray(o['ids']) && o['ids'].length > 0 && o['ids'].every(i => typeof i === 'string')
    && (o['kind'] !== 'event' || !!mazeEventById[o['ids'][0] as string])
    ? { node: o['node'], kind: o['kind'] as 'relic' | 'camp' | 'merchant' | 'event', ids: [...(o['ids'] as string[])] }
    : null;
  return {
    week: x['week'], seed: x['seed'] >>> 0, power: isNum(x['power']) ? Math.max(0, x['power']) : 0,
    floor: toCount(x['floor'], 0), at: str(x['at']), visited: strList(x['visited']), team,
    relics: strList(x['relics']), mercs, offer,
    cleared: toCount(x['cleared'], 0), best: toCount(x['best'], 0), swept: x['swept'] === true,
    ...(x['ended'] === true ? { ended: true } : {}),
    ...(season ? { season } : {}),
    ...(toCount(x['losses'], 0) > 0 ? { losses: toCount(x['losses'], 0) } : {}),
    ...(claimed.length ? { claimed } : {}),
    ...(isNum(x['foeRage']) && x['foeRage'] > 0 ? { foeRage: Math.min(mazeSeasonData.event.foeRageMax, x['foeRage']) } : {})
  };
}

// Không tăng STATE_VERSION: save thiếu friends dựng rỗng; tướng trợ giúp chỉ giữ tướng còn sở hữu, không trùng (số ô cắt
// lúc dùng theo thẻ tháng, friendHelpers); hộp Tim lọc lượt hỏng và cắt về FRIEND_INBOX_KEEP mới nhất; seen giữ FRIEND_SEEN_MAX khóa.
const FRIEND_INBOX_KEEP = 200;
const FRIEND_SEEN_MAX = 200;

function cleanFriends(x: unknown, owned: Record<string, HeroState>): FriendsState {
  const o = isObj(x) ? x : {};
  const strs = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((t): t is string => typeof t === 'string' && t.length > 0))] : []);
  const inbox: FriendsState['inbox'] = [];
  for (const e of Array.isArray(o['inbox']) ? o['inbox'] : []) {
    if (!isObj(e) || typeof e['from'] !== 'string' || !e['from'] || !isNum(e['at'])) continue;
    const kind = e['kind'] === 'borrow' ? 'borrow' : e['kind'] === 'gift' ? 'gift' : null;
    if (!kind) continue;
    inbox.push({ from: e['from'], name: typeof e['name'] === 'string' ? e['name'] : '', at: Math.floor(e['at']), kind });
  }
  return {
    helpers: strs(o['helpers']).filter(id => id in owned),
    day: str(o['day']),
    sent: strs(o['sent']),
    claimed: cnt(o['claimed']),
    inbox: inbox.slice(-FRIEND_INBOX_KEEP),
    borrowed: cnt(o['borrowed']),
    borrowIn: cnt(o['borrowIn']),
    seen: strs(o['seen']).slice(-FRIEND_SEEN_MAX),
    ...cleanLastBorrow(o['lastBorrow'])
  };
}

/** Đánh lại giữ lượt mượn (không tăng STATE_VERSION): giữ lastBorrow khi đúng dạng, hỏng thì bỏ. */
function cleanLastBorrow(x: unknown): Pick<FriendsState, 'lastBorrow'> {
  if (!isObj(x)) return {};
  const { day, stage, ownerId, heroId } = x;
  if (typeof day !== 'string' || !isNum(stage) || !Number.isInteger(stage) || typeof ownerId !== 'string' || !ownerId || typeof heroId !== 'string' || !heroId) return {};
  return { lastBorrow: { day, stage, ownerId, heroId } };
}

function cleanResonance(x: unknown, owned: Record<string, HeroState>): string[] {
  const seen = new Set<string>();
  const out = (Array.isArray(x) ? x : []).slice(0, resonanceMaxSlots()).map(id => {
    if (typeof id !== 'string' || !(id in owned) || seen.has(id)) return '';
    seen.add(id);
    return id;
  });
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

/** Bước chuẩn hóa cuối: điền nhánh thiếu từ freshState, ép các giá trị về miền hợp lệ, đặt v hiện tại. */
function normalize(raw: Obj, now: number): PlayerState {
  const base = freshState(now);
  const baseObj = base as unknown as Obj;
  const out: Obj = {};
  // Chỉ giữ các nhánh có trong PlayerState; bên trong mỗi nhánh fill giữ cả khóa lạ (bảng tra).
  for (const k of keysOf(baseObj)) out[k] = fill(baseObj[k], raw[k]);
  const s = out as unknown as PlayerState;

  s.v = STATE_VERSION;
  s.items = cleanItems(s.items);

  // Tướng: chỉ giữ tướng có trong save và còn trong heroOrder (sở hữu = có khóa). Không có tướng nào thì lấy bộ khởi điểm.
  const rawHeroes = isObj(raw['heroes']) ? raw['heroes'] : {};
  const heroStates: Record<string, HeroState> = {};
  for (const id of heroOrder) {
    const h = rawHeroes[id];
    if (isObj(h)) heroStates[id] = cleanHero(id, fill(freshHero(id), h) as HeroState);
  }
  s.heroes = Object.keys(heroStates).length > 0 ? heroStates : base.heroes;
  // Tướng đã Thăng UR mà không còn trong ascend.json (Quan Vũ, Tôn Ngộ Không lên UR gacha) bỏ cờ ascended
  // và hoàn đủ chi phí Thăng UR vào kho. Cờ bỏ rồi nên lần nạp sau không hoàn lại nữa. Cấp, sao, mảnh, đồ, Binh Khí giữ nguyên.
  for (const [id, h] of Object.entries(s.heroes)) {
    if (!h.ascended || ascendOf(id)) continue;
    delete h.ascended;
    for (const c of mergeReward(ascendData.cost)) s.items[c.item] = (s.items[c.item] ?? 0) + c.qty;
  }

  for (const k of keysOf(base.lineups as unknown as Obj) as (keyof Lineups)[]) s.lineups[k] = cleanLineup(s.lineups[k], s.heroes);
  for (const k of MULTI_FIELDS) {
    const l = cleanLineup(s.lineups[k], s.heroes);
    if (l.length) s.lineups[k] = l;
    else delete s.lineups[k];
  }
  if (s.lineups.campaign.length === 0) s.lineups.campaign = base.lineups.campaign.filter(x => x.heroId in s.heroes);

  s.gacha = cleanGacha(raw['gacha']);

  cleanEquipment(s);

  s.codex.claimed = Array.isArray(s.codex.claimed) ? s.codex.claimed.filter(i => isNum(i) && Number.isInteger(i) && i >= 0) : [];
  s.heroReset.week = typeof s.heroReset.week === 'string' ? s.heroReset.week : '';
  s.heroReset.used = toCount(s.heroReset.used, 0);

  s.campaign.cleared = toCount(s.campaign.cleared, 0);
  // Save trước v6 (kể cả v1 đã qua v1ToV2) đếm ải theo thang 5 x 10.
  const rawV = isNum(raw['v']) ? raw['v'] : 0;
  if (rawV < 6) s.campaign.cleared = remapClearedV5(s.campaign.cleared);
  s.campaign.cleared = Math.min(MAX_STAGE, s.campaign.cleared);
  s.campaign.chestsClaimed = Array.isArray(s.campaign.chestsClaimed)
    ? [...new Set(s.campaign.chestsClaimed.filter(i => isNum(i) && Number.isInteger(i) && i >= 1 && i <= MAX_STAGE))]
    : [];
  // Dựng lại nhánh để bỏ khóa cũ eliteCleared (trước v10).
  s.campaign = {
    cleared: s.campaign.cleared, chestsClaimed: s.campaign.chestsClaimed,
    eliteStars: cleanEliteStars(s.campaign.eliteStars), eliteChests: cleanEliteChests(s.campaign.eliteChests)
  };
  // Trước v7 quests, login, mail có hình khác và luôn rỗng: lấy nhánh mới.
  if (rawV < 7) {
    s.quests = base.quests;
    s.login = base.login;
    s.mail = base.mail;
  }
  s.quests = cleanQuests(s.quests);
  s.login = cleanLogin(s.login);
  s.mail = cleanMail(s.mail);
  s.dungeons = cleanDungeons(s.dungeons);
  s.shops = cleanShops(s.shops);
  s.tickets = cleanTickets(s.tickets);
  s.tower = cleanTower(s.tower, s.heroes);
  s.puzzle = cleanPuzzle(s.puzzle);
  s.gate = cleanGate(raw['gate']);
  s.boss = cleanBoss(raw['boss']);
  s.arena = cleanArena(raw['arena']);
  if (rawV < 19) ({ arena: s.arena, mail: s.mail } = seatsFromPoints(s.arena, s.mail, now));
  s.expeditions = cleanExpeditions(raw['expeditions'], s.heroes);
  s.resonance = cleanResonance(raw['resonance'], s.heroes);
  // Trước v15 entitlements, events có hình khác và luôn rỗng: lấy nhánh mới.
  s.entitlements = cleanEntitlements(rawV < 15 ? base.entitlements : raw['entitlements'], base.entitlements, now);
  s.events = rawV < 15 ? {} : cleanEvents(raw['events']);
  s.battle = cleanBattle(raw['battle']);
  s.guild = cleanGuild(raw['guild']);
  s.legal = cleanLegal(raw['legal']);
  s.account = cleanAccount(raw['account']);
  s.friends = cleanFriends(raw['friends'], s.heroes);
  const maze = cleanMaze(raw['maze']);
  if (maze) s.maze = maze;
  const pets = cleanPets(raw['pets']);
  if (pets) s.pets = pets;
  const skins = cleanSkins(raw['skins']);
  if (skins) s.skins = skins;
  // Rút chốt, kỹ năng bang, thân mật, banner tân thủ (nhánh tùy chọn, migrate-dot4.ts).
  cleanDot4(s, raw);
  cleanFeatures(s, raw);
  s.idle.lastClaimAt = toPastTime(s.idle.lastClaimAt, now);
  s.profile.createdAt = isNum(s.profile.createdAt) ? s.profile.createdAt : now;

  const st = s.settings as unknown as Obj;
  const speed = st['speed'];
  s.settings.speed = speed === 1 || speed === 2 || speed === 3 ? speed : base.settings.speed;
  const quality = st['quality'];
  const qualities: readonly Settings['quality'][] = ['auto', 'high', 'low'];
  s.settings.quality = qualities.find(q => q === quality) ?? base.settings.quality;
  s.settings.homeSeason = SEASON_PINS.find(p => p === st['homeSeason']) ?? base.settings.homeSeason;
  // Công tắc tắt giao diện stunt chỉ nhận true, false; khác thì bỏ (không ghi là bật).
  if (typeof st['hideStunt'] !== 'boolean') delete s.settings.hideStunt;

  return s;
}

// v17: chỉ ép kiểu.
const GUILD_ROLES: readonly GuildState['role'][] = ['leader', 'officer', 'member'];
const cnt = (x: unknown): number => (isNum(x) && x > 0 ? Math.floor(x) : 0);

function cleanGuild(x: unknown): GuildState {
  const o = isObj(x) ? x : {};
  const id = str(o['id']);
  return {
    id,
    name: id ? str(o['name']) : '',
    role: id ? (GUILD_ROLES.find(r => r === o['role']) ?? 'member') : '',
    joinedAt: id ? cnt(o['joinedAt']) : 0,
    leftAt: cnt(o['leftAt']),
    day: str(o['day']),
    contributed: Array.isArray(o['contributed']) ? [...new Set(o['contributed'].filter((t): t is string => typeof t === 'string'))] : [],
    bossFights: cnt(o['bossFights']),
    requested: o['requested'] === true,
    donated: cnt(o['donated']),
    // Kỷ lục Boss Bang (phần vạn), trường tùy chọn.
    ...(cnt(o['bossBest']) > 0 ? { bossBest: cnt(o['bossBest']) } : {})
  };
}

// legal-screens: năm sinh ngoài 1900 đến 2200 coi như chưa khai; đồng ý mà không có năm sinh (hay không có lúc) là hỏng, về chưa
// đồng ý để màn Điều khoản hỏi lại. Tuổi không kiểm ở đây (cần giờ hiện tại), accept_legal kiểm khi đồng ý.
function cleanLegal(x: unknown): LegalState {
  const o = isObj(x) ? x : {};
  const by = cnt(o['birthYear']);
  const birthYear = by >= 1900 && by <= 2200 ? by : 0;
  const at = cnt(o['at']);
  const version = birthYear > 0 && at > 0 ? cnt(o['version']) : 0;
  return { version, at: version > 0 ? at : 0, birthYear };
}

function cleanAccount(x: unknown): AccountState {
  const o = isObj(x) ? x : {};
  const flags = Array.isArray(o['importFlags']) ? o['importFlags'].filter((t): t is string => typeof t === 'string') : [];
  const v = isObj(o['virtual']) ? o['virtual'] : null;
  const virtual = v && typeof v['batch'] === 'string' ? { batch: v['batch'].slice(0, 16), day: cnt(v['day']), createdAt: cnt(v['createdAt']) } : null;
  return { importedAt: cnt(o['importedAt']), importFlags: [...new Set(flags)].slice(0, 50), ...(virtual ? { virtual } : {}) };
}
