// Bang. Logic người chơi ở @nxt/core reducers/guild.ts,
// bang ở apps/api objects/GuildActor.ts. Lý do từng con số ở $comment của guild.json.
// Quy ước:
//   - Công Đức (xu_bang) là tiền của người chơi, chỉ có từ bang: đóng góp, Boss Bang, cho mảnh, thư boss ngã. Tiêu ở cửa hàng
//     `shop` (shops.json), chỉ mua được khi đang ở bang. Điểm kinh nghiệm bang (exp của mức đóng góp) là của cả bang, GuildActor
//     cộng; cấp bang theo levels (guildLevelOf), số chỗ theo membersPerLevel (guildMaxMembers).
//   - Đóng góp: mỗi mức trong contribute một lần mỗi ngày game.
//   - Boss Bang: boss của ngày là bosses[bossDayIndex(ngày) % số boss] (guildBossOfDay; bossDayIndex, epoch của bosses.ts), mỗi id
//     là một boss của Săn Boss (bosses.json, dùng chung chỉ số, nền, luật). Máu chung GuildActor chốt đầu ngày bằng
//     guildBossMaxHp(thành viên): max(minHp, hpShare x tổng máu Săn Boss riêng bossMaxHpAt(lực chiến, ải gốc) của từng người).
//     Mỗi người fightsPerDay lượt mỗi ngày. Thưởng lượt (guildBossFightReward): rewardPerFight cộng perPct nhân số phần trăm máu
//     tham chiếu (máu Săn Boss riêng của người đánh lúc vào trận, không phải máu chung) bào được, tối đa pctCap, cộng vàng bằng
//     goldMinutes phút treo máy ở ải gốc. Boss ngã: GuildActor gửi killReward bằng thư cho mọi người đã đánh trong ngày.
//   - Xin mảnh: perDay yêu cầu mỗi ngày, mảnh riêng của tướng đang có, số mảnh xin theo bậc (need; bậc không có khóa thì không
//     xin được). Một người cho một yêu cầu tối đa donateMax mảnh, tối đa donatePerDay mảnh mỗi ngày, mỗi mảnh nhận donateReward.
import data from './guild.json';
import { bossData, bossDayIndex, bossGold, bossMaxHpAt, bossPct } from './bosses';
import type { BossData } from './bosses';
import type { ItemId, Reward } from './items';
import { mergeReward } from './items';

export interface GuildContributeTier {
  id: string;
  cost: Reward;
  /** Thưởng của người đóng góp (xu_bang là Công Đức). */
  reward: Reward;
  /** Điểm kinh nghiệm bang (GuildActor cộng). */
  exp: number;
}

export interface GuildBossData {
  fightsPerDay: number;
  /** Boss theo thứ tự xoay vòng mỗi ngày (id trong bosses.json). */
  bosses: string[];
  /** Phần của tổng máu Săn Boss riêng của thành viên làm máu chung (guildBossMaxHp). */
  hpShare: number;
  /** Máu chung thấp nhất. */
  minHp: number;
  /** Thưởng cố định mỗi lượt. */
  rewardPerFight: Reward;
  /** Nhân với số phần trăm máu tham chiếu bào được trong lượt (0 tới pctCap). */
  perPct: Reward;
  pctCap: number;
  /** Vàng bằng chừng này phút treo máy ở ải gốc. */
  goldMinutes: number;
  /** Thưởng cho mọi người đã đánh khi boss bang ngã (thư). */
  killReward: Reward;
}

export interface GuildRequestData {
  perDay: number;
  /** Số mảnh tối đa xin được theo bậc tướng (bậc không có khóa thì không xin được). */
  need: Record<string, number>;
  /** Một người cho một yêu cầu tối đa bấy nhiêu mảnh. */
  donateMax: number;
  /** Một người cho tối đa bấy nhiêu mảnh mỗi ngày. */
  donatePerDay: number;
  /** Thưởng người cho, mỗi mảnh. */
  donateReward: Reward;
}

export interface GuildData {
  maxMembers: number;
  createCost: Reward;
  createMinStage: number;
  name: { min: number; max: number };
  intro: { max: number };
  notice: { max: number };
  rejoinHours: number;
  officers: number;
  badges: string[];
  /** Điểm kinh nghiệm bang tích lũy để đạt cấp i+1 (levels[0] = 0 là cấp 1). */
  levels: number[];
  /** Số thành viên tối đa theo cấp bang. */
  membersPerLevel: number[];
  /** Id cửa hàng bang trong shops.json (chỉ mua được khi đang ở bang). */
  shop: string;
  contribute: GuildContributeTier[];
  boss: GuildBossData;
  request: GuildRequestData;
  /** Id sticker meme cho chat (ảnh ở apps/game public/ui/guild/stickers). */
  stickers: string[];
}

export const guildData = data as unknown as GuildData;

/** Tiền của bang (Công Đức). */
export const GUILD_CURRENCY: ItemId = 'xu_bang';

/** Mức đóng góp id (undefined nếu không có). */
export function guildContributeTier(id: string, d: GuildData = guildData): GuildContributeTier | undefined {
  return d.contribute.find(t => t.id === id);
}

/** Cấp bang (từ 1) khi bang có exp điểm kinh nghiệm. */
export function guildLevelOf(exp: number, d: GuildData = guildData): number {
  let level = 1;
  for (let i = 1; i < d.levels.length; i++) if (exp >= d.levels[i]!) level = i + 1;
  return level;
}

/** Điểm kinh nghiệm cần để lên cấp kế từ cấp level; 0 là đã tối đa. */
export function guildExpNext(level: number, d: GuildData = guildData): number {
  return d.levels[Math.max(1, Math.floor(level))] ?? 0;
}

/** Số thành viên tối đa ở cấp level (kẹp vào bảng và maxMembers). */
export function guildMaxMembers(level: number, d: GuildData = guildData): number {
  const t = d.membersPerLevel;
  const i = Math.min(t.length - 1, Math.max(0, Math.floor(level) - 1));
  return Math.min(d.maxMembers, t[i] ?? d.maxMembers);
}

/** Id Boss Bang của ngày game day. */
export function guildBossOfDay(day: string, d: GuildData = guildData, bd: BossData = bossData): string {
  const list = d.boss.bosses;
  return list[bossDayIndex(day, bd) % list.length]!;
}

/** Máu Săn Boss riêng (máu tham chiếu) của một người có lực chiến power (bossPower của core), ải gốc stage. */
export function guildBossRefHp(power: number, stage: number, bd: BossData = bossData): number {
  return bossMaxHpAt(power, Math.max(1, Math.floor(stage) || 1), bd);
}

/**
 * Máu chung của Boss Bang trong ngày (GuildActor chốt lúc mở ngày): max(minHp, hpShare x tổng máu tham chiếu của thành viên).
 * members là lực chiến (bossPower) và ải cao nhất đã qua của từng thành viên lúc chốt.
 */
export function guildBossMaxHp(members: readonly { power: number; stage: number }[], d: GuildData = guildData, bd: BossData = bossData): number {
  const sum = members.reduce((s, m) => s + guildBossRefHp(m.power, m.stage, bd), 0);
  return Math.max(d.boss.minHp, Math.round(d.boss.hpShare * sum));
}

const times = (r: Reward, k: number): Reward => r.map(x => ({ item: x.item, qty: x.qty * k }));

/** Số phần trăm máu tham chiếu tính thưởng của một lượt bào dealt máu (0 tới pctCap). */
export function guildBossPct(dealt: number, refHp: number, d: GuildData = guildData): number {
  return Math.min(d.boss.pctCap, bossPct(dealt, refHp));
}

/** Thưởng một lượt Boss Bang bào được dealt máu, máu tham chiếu refHp, ải gốc stage. */
export function guildBossFightReward(dealt: number, refHp: number, stage: number, d: GuildData = guildData): Reward {
  const b = d.boss;
  const gold = bossGold(stage, b.goldMinutes);
  return mergeReward([...b.rewardPerFight, ...times(b.perPct, guildBossPct(dealt, refHp, d)), ...(gold > 0 ? [{ item: 'vang', qty: gold }] : [])])
    .filter(x => x.qty > 0);
}

/** Số mảnh xin được cho tướng bậc rarity; 0 là bậc này không xin được. */
export function guildRequestNeed(rarity: string, d: GuildData = guildData): number {
  return d.request.need[rarity] ?? 0;
}

/** Thưởng của người cho qty mảnh. */
export function guildDonateReward(qty: number, d: GuildData = guildData): Reward {
  return qty > 0 ? times(d.request.donateReward, qty) : [];
}

// Kiểm dữ liệu

/** Lỗi dữ liệu bang (rỗng là hợp lệ). bossIds: id boss của bosses.json; shopIds: id cửa hàng của shops.json. */
export function validateGuild(d: GuildData, itemIds: ReadonlySet<string>, bossIds: ReadonlySet<string>, shopIds: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  const count = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1;
  const reward = (where: string, r: Reward, allowEmpty = true) => {
    if (!allowEmpty && r.length === 0) errs.push(`${where}: rỗng`);
    for (const x of r) {
      if (!itemIds.has(x.item)) errs.push(`${where}: ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errs.push(`${where}: số lượng ${x.item} không hợp lệ`);
    }
  };
  if (!count(d.maxMembers)) errs.push('maxMembers phải nguyên dương');
  reward('createCost', d.createCost, false);
  if (!(Number.isInteger(d.createMinStage) && d.createMinStage >= 0)) errs.push('createMinStage không hợp lệ');
  if (!(count(d.name.min) && d.name.max >= d.name.min)) errs.push('name min, max không hợp lệ');
  if (!count(d.intro.max) || !count(d.notice.max)) errs.push('intro, notice max phải nguyên dương');
  if (!(d.rejoinHours >= 0)) errs.push('rejoinHours không hợp lệ');
  if (!(Number.isInteger(d.officers) && d.officers >= 0)) errs.push('officers không hợp lệ');
  if (d.badges.length === 0 || new Set(d.badges).size !== d.badges.length) errs.push('badges rỗng hoặc trùng');
  if (d.levels[0] !== 0) errs.push('levels[0] phải là 0');
  d.levels.forEach((x, i) => { if (i > 0 && !(Number.isInteger(x) && x > d.levels[i - 1]!)) errs.push(`levels ${i}: không tăng`); });
  if (d.membersPerLevel.length !== d.levels.length) errs.push('membersPerLevel phải dài bằng levels');
  d.membersPerLevel.forEach((x, i) => {
    if (!count(x) || x > d.maxMembers) errs.push(`membersPerLevel ${i}: phải từ 1 tới maxMembers`);
    if (i > 0 && x < d.membersPerLevel[i - 1]!) errs.push(`membersPerLevel ${i}: giảm`);
  });
  if (!shopIds.has(d.shop)) errs.push(`shop ${d.shop} không có trong shops.json`);
  const tiers = new Set<string>();
  for (const t of d.contribute) {
    if (tiers.has(t.id)) errs.push(`contribute ${t.id} trùng`);
    tiers.add(t.id);
    reward(`contribute ${t.id} cost`, t.cost, false);
    reward(`contribute ${t.id} reward`, t.reward, false);
    if (!count(t.exp)) errs.push(`contribute ${t.id}: exp phải nguyên dương`);
  }
  if (d.contribute.length === 0) errs.push('contribute rỗng');
  const b = d.boss;
  if (!count(b.fightsPerDay)) errs.push('boss.fightsPerDay phải nguyên dương');
  if (b.bosses.length === 0) errs.push('boss.bosses rỗng');
  if (new Set(b.bosses).size !== b.bosses.length) errs.push('boss.bosses trùng');
  for (const id of b.bosses) if (!bossIds.has(id)) errs.push(`boss.bosses: ${id} không có trong bosses.json`);
  if (!(b.hpShare > 0)) errs.push('boss.hpShare phải dương');
  if (!count(b.minHp)) errs.push('boss.minHp phải nguyên dương');
  reward('boss.rewardPerFight', b.rewardPerFight);
  reward('boss.perPct', b.perPct);
  if (!(Number.isInteger(b.pctCap) && b.pctCap >= 0 && b.pctCap <= 100)) errs.push('boss.pctCap phải từ 0 tới 100');
  if (!(b.goldMinutes >= 0)) errs.push('boss.goldMinutes không hợp lệ');
  reward('boss.killReward', b.killReward);
  const r = d.request;
  if (!count(r.perDay)) errs.push('request.perDay phải nguyên dương');
  for (const [rarity, n] of Object.entries(r.need)) if (!count(n)) errs.push(`request.need ${rarity}: phải nguyên dương`);
  if (!count(r.donateMax) || !count(r.donatePerDay) || r.donateMax > r.donatePerDay) errs.push('request.donateMax, donatePerDay không hợp lệ');
  reward('request.donateReward', r.donateReward, false);
  if (new Set(d.stickers).size !== d.stickers.length) errs.push('stickers trùng');
  return errs;
}
