// Phó bản tinh anh: mỗi chương đã qua có bản Tinh Anh gồm ải 10, 20, 30 của chương, địch cộng
// starAdd sao (mặc định 2) và có luật biến đổi (BattleInput.modifiers, sim battle/modifiers.ts). Số liệu ở elite.json, chữ ở
// text/elite.vi.json, logic (thắng, càn quét, rương sao, vé) ở @nxt/core reducers/elite.ts.
// Quy ước:
//   - Id ải Tinh Anh là "<chương>-<ải>" (ví dụ "3-20"), trùng nhãn ải chiến dịch gốc. ELITE_IDS xếp theo chương rồi theo ải.
//   - Ải mở khi tính năng elite mở, đã qua trọn chương đó ở chiến dịch (campaign.cleared tới ải cuối chương) và đã thắng ải
//     Tinh Anh đứng trước trong ELITE_IDS. Thắng mới tốn 1 vé (ticket), thua không gửi lệnh, không mất vé.
//   - Đội địch: đội của ải chiến dịch gốc (stageDef) giữ nguyên tướng, ô, cấp; sao cộng starAdd (tướng gacha không vượt sao tối
//     đa của bậc, quái không trần), chỉ số máu, công, thủ cộng thêm bonus của chương và của ải. Nền trận là nền chương.
//   - Luật của trận: modifiers của chương nối modifiers riêng của ải.
//   - Sao: stars là đúng 3 điều kiện, điều kiện đầu luôn là win. Số sao một lần thắng là số điều kiện đạt (eliteStarsOf).
//     Sao lưu là số sao cao nhất từng đạt. Ải đạt 3 sao mới càn quét được (mỗi lượt 1 vé, thưởng như một lần thắng).
//   - Mảnh: mỗi ải có danh sách heroes, tuần thứ w (eliteWeek, tuần game tính từ epoch là thứ Hai) rơi mảnh của
//     heroes[w % số tướng]. Mỗi lần thắng hay mỗi lượt càn quét: reward cố định, thêm shards.qty mảnh của tướng tuần
//     với xác suất shards.chance (ctx.rng). Lần thắng đầu thêm firstClear.
//   - Rương sao: mỗi chương có chests theo tổng sao của 3 ải (tối đa 9), nhận một lần mỗi rương.
// Số liệu: mỗi chương một luật hợp chủ đề, 10 chương đủ 10 loại luật, chương 10 chồng 2 luật; ải 20 có
// điều kiện phe chủ đề của chương, ải 10 và 30 thắng trong 45 giây. bonus từng ải dò bằng `pnpm --filter @nxt/data elite:tune`
// để người vừa qua trọn chương thắng khoảng 75%, 70%, 65% (ải 10, 20, 30). Lý do lịch mảnh và số mảnh mỗi lần ở đầu
// scripts/elite-lib.ts, bảng theo ngày in bằng `pnpm --filter @nxt/data elite`.
import { hashSeed, MODIFIER_KINDS, PERCENT_STATS } from '@nxt/sim';
import type { Bonus, Modifier, StatKey, TeamInput, UnitInput } from '@nxt/sim';
import { content, heroes } from './content';
import type { ItemId, Reward } from './items';
import { progression } from './progression';
import { campaign, CHAPTERS, stageDef, stageNumber, STAGES_PER_CHAPTER } from './stages';
import type { FeatureId } from './unlocks';
import eliteJson from './elite.json';
import eliteTextJson from './text/elite.vi.json';

/** "<chương>-<ải>", ví dụ "1-10". */
export type EliteId = string;

/** Điều kiện một sao. time: thắng khi đồng hồ trận chưa quá max giây. faction: đội ta có ít nhất min tướng phe faction. */
export type EliteStarCond =
  | { kind: 'win' }
  | { kind: 'noDeaths' }
  | { kind: 'time'; max: number }
  | { kind: 'faction'; faction: string; min: number };

export interface EliteStageDef {
  /** Ải gốc trong chương (bội của bossEvery: 10, 20, 30). */
  at: number;
  /** Tướng rơi mảnh theo lịch xoay tuần (eliteShardHero). Tướng gacha, có mảnh manh_<id> trong items.json. */
  heroes: string[];
  /** Đúng 3 điều kiện sao, điều kiện đầu là win. */
  stars: EliteStarCond[];
  /** Luật riêng của ải, nối sau modifiers của chương. */
  modifiers?: Modifier[];
  /** Sao địch cộng thêm thay cho starAdd của chương (hay của EliteData). */
  starAdd?: number;
  /** Phần trăm máu, công, thủ cộng thêm cho mọi địch của ải, cộng với bonus chương (0,1 là +10%). */
  bonus?: number;
  /** Thưởng cố định mỗi lần thắng hay mỗi lượt càn quét. */
  reward: Reward;
  /** Mảnh tướng tuần mỗi lần thắng hay mỗi lượt càn quét. */
  shards: { qty: number; chance: number };
  /** Thưởng lần thắng đầu (sao lưu đang là 0). */
  firstClear: Reward;
}

export interface EliteChestDef {
  /** Tổng sao của chương cần có. */
  stars: number;
  reward: Reward;
}

export interface EliteChapterDef {
  /** Id chương chiến dịch (1 đến CHAPTERS.length). */
  chapter: number;
  /** Luật biến đổi đặc trưng của chương, áp cho cả 3 ải. */
  modifiers: Modifier[];
  starAdd?: number;
  /** Phần trăm máu, công, thủ cộng thêm cho mọi địch của chương. */
  bonus?: number;
  /** 3 ải theo thứ tự at tăng dần. */
  stages: EliteStageDef[];
  /** Rương sao theo stars tăng dần. */
  chests: EliteChestDef[];
}

export interface EliteData {
  feature: FeatureId;
  /** Vé vào (items.json, kiểu ticket, có daily, cap, feature elite). */
  ticket: ItemId;
  /** Giây mỗi trận (BattleInput.maxTime). */
  maxTime: number;
  /** Sao địch cộng thêm mặc định. */
  starAdd: number;
  /** Ngày game (thứ Hai, YYYY-MM-DD) làm mốc đếm tuần xoay lịch mảnh. */
  epoch: string;
  chapters: EliteChapterDef[];
}

/** Một ải Tinh Anh đã dựng đủ để vào trận và hiện ở UI. */
export interface EliteStageFull {
  id: EliteId;
  chapter: number;
  at: number;
  /** Chỉ số trong ELITE_IDS (0 là ải đầu). */
  order: number;
  /** Số thứ tự toàn chiến dịch của ải gốc. */
  stage: number;
  def: EliteStageDef;
  chapterDef: EliteChapterDef;
  team: TeamInput;
  /** modifiers của chương nối modifiers của ải. */
  modifiers: Modifier[];
  maxTime: number;
  seed: number;
  bg: string;
  boss: boolean;
  chapterBoss: boolean;
  enemyLevel: number;
  /** Sao địch đã cộng (trước trần sao theo bậc). */
  enemyStar: number;
}

/** Kết quả một trận thắng để tính sao: giây trận, số tướng ta gục lúc hết trận (không tính đơn vị sinh giữa trận), id tướng ta đã xếp. */
export interface EliteOutcome { time: number; fallen: number; heroes: readonly string[] }

export const eliteData = eliteJson as unknown as EliteData;

/** Mọi id ải Tinh Anh theo thứ tự mở. */
export function eliteIdsOf(d: EliteData = eliteData): EliteId[] {
  return d.chapters.flatMap(c => c.stages.map(s => eliteId(c.chapter, s.at)));
}
export const ELITE_IDS: readonly EliteId[] = eliteIdsOf();

export function eliteId(chapter: number, at: number): EliteId {
  return `${chapter}-${at}`;
}

/** Tách id thành chương và ải; sai dạng thì null. */
export function parseEliteId(id: string): { chapter: number; at: number } | null {
  const m = /^(\d+)-(\d+)$/.exec(String(id));
  return m ? { chapter: Number(m[1]), at: Number(m[2]) } : null;
}

/** Tướng gacha làm địch không vượt sao tối đa của bậc; quái không trần (như stages.ts). */
const starFor = (id: string, star: number) => (heroes[id]?.monster ? star : Math.min(star, progression.starMax[heroes[id]?.rarity ?? 'R']));

/** Cộng pct vào máu, công, thủ của danh sách bonus (gộp dòng cùng chỉ số). */
function addStatBonus(list: readonly Bonus[] | undefined, pct: number): Bonus[] {
  const out = (list ?? []).map(b => ({ ...b }));
  for (const stat of ['hp', 'atk', 'def'] as const) {
    const b = out.find(x => x.stat === stat);
    if (b) b.value = Math.round((b.value + pct) * 1000) / 1000;
    else out.push({ stat, value: Math.round(pct * 1000) / 1000 });
  }
  return out;
}

const cache = new Map<EliteId, EliteStageFull | null>();

/** Ải Tinh Anh id (quy ước ở đầu file); không có thì null. Dữ liệu mặc định được nhớ đệm. */
export function eliteStage(id: EliteId, d: EliteData = eliteData): EliteStageFull | null {
  if (d === eliteData && cache.has(id)) return cache.get(id)!;
  const full = buildStage(id, d);
  if (d === eliteData) cache.set(id, full);
  return full;
}

function buildStage(id: EliteId, d: EliteData): EliteStageFull | null {
  const p = parseEliteId(id);
  const ch = p ? d.chapters.find(c => c.chapter === p.chapter) : undefined;
  const st = ch?.stages.find(s => s.at === p!.at);
  if (!p || !ch || !st || !CHAPTERS[p.chapter - 1] || !(p.at >= 1 && p.at <= STAGES_PER_CHAPTER)) return null;
  const n = stageNumber(p.chapter, p.at);
  const base = stageDef(n);
  const starAdd = st.starAdd ?? ch.starAdd ?? d.starAdd;
  const bonus = (ch.bonus ?? 0) + (st.bonus ?? 0);
  const units: UnitInput[] = base.team.units.map(u => ({
    ...u,
    star: starFor(u.heroId, (u.star ?? base.enemyStar) + starAdd),
    ...(bonus ? { bonus: addStatBonus(u.bonus, bonus) } : {})
  }));
  return {
    id: eliteId(p.chapter, p.at), chapter: p.chapter, at: p.at, order: eliteIdsOf(d).indexOf(eliteId(p.chapter, p.at)), stage: n,
    def: st, chapterDef: ch, team: { units }, modifiers: [...ch.modifiers, ...(st.modifiers ?? [])], maxTime: d.maxTime,
    seed: hashSeed('elite', p.chapter, p.at), bg: base.chapter.bg, boss: base.boss, chapterBoss: base.chapterBoss,
    enemyLevel: base.enemyLevel, enemyStar: base.enemyStar + starAdd
  };
}

/** Đội địch của ải Tinh Anh (rỗng nếu không có ải đó). */
export function eliteTeam(id: EliteId): TeamInput {
  return eliteStage(id)?.team ?? { units: [] };
}

/** Tuần game thứ mấy tính từ epoch (âm nếu trước epoch). day là ngày game YYYY-MM-DD (dayKey của @nxt/core). */
export function eliteWeek(day: string, d: EliteData = eliteData): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  if (Number.isNaN(t) || Number.isNaN(e)) return 0;
  return Math.floor(Math.round((t - e) / 86400000) / 7);
}

/** Tướng rơi mảnh ở ải st trong tuần week; ải không có danh sách thì null. */
export function eliteShardHero(st: EliteStageDef, week: number): string | null {
  const n = st.heroes.length;
  return n ? st.heroes[((week % n) + n) % n]! : null;
}

/** Từng điều kiện sao đạt hay không cho một lần thắng (cùng thứ tự với def.stars). Số sao là số phần tử true. */
export function eliteStarsOf(def: EliteStageDef, o: EliteOutcome): boolean[] {
  return def.stars.map(c => {
    switch (c.kind) {
      case 'win': return true;
      case 'noDeaths': return o.fallen === 0;
      case 'time': return o.time <= c.max;
      case 'faction': return o.heroes.filter(id => heroes[id]?.faction === c.faction).length >= c.min;
    }
  });
}

// Chữ

export interface ModifierText {
  name: string;
  /** Tên khi luật làm yếu đi (stat, escalate có value âm; ultPower có pct âm). Không ghi thì dùng name. */
  nameDown?: string;
  /** Mẫu câu mô tả, thay {side} {sign} {value} {stat} {pct} {every} {row} {until}. */
  desc: string;
  /** Câu đùa ngắn kèm luật (rỗng thì không hiện). */
  quip?: string;
}

export interface EliteText {
  name: string;
  tagline: string;
  chapters: Record<string, { name: string; quip: string }>;
  modifiers: Record<Modifier['kind'], ModifierText>;
  stats: Record<StatKey, string>;
  /** Tên phe theo side: [ta, địch]. */
  sides: [string, string];
  /** Chữ thay {side} khi luật áp cả hai phe. */
  both: string;
  rows: [string, string, string];
  /** Mẫu chữ điều kiện sao: time thay {max}, faction thay {min} {faction}. */
  stars: Record<EliteStarCond['kind'], string>;
  chest: string;
  shard: string;
  noTicket: string;
  /** Câu ở màn kết quả khi thắng, thua; câu khi càn quét xong. */
  win: string[];
  lose: string[];
  sweep: string[];
}

const eliteText = eliteTextJson as unknown as EliteText;

export function eliteTextOf(): EliteText {
  return eliteText;
}

const fill = (tpl: string, vars: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
const pctOf = (v: number) => Math.round(Math.abs(v) * 100);

/** Tên và câu mô tả của một luật biến đổi, số liệu điền từ chính luật. */
export function modifierText(m: Modifier, t: EliteText = eliteText): { name: string; desc: string; quip: string } {
  const tx = t.modifiers[m.kind] ?? { name: m.kind, desc: '' };
  const vars: Record<string, string | number> = {};
  let down = false;
  if ('side' in m) vars['side'] = m.side === undefined ? t.both : t.sides[m.side];
  else vars['side'] = t.both;
  switch (m.kind) {
    case 'stat':
    case 'escalate':
      down = m.value < 0;
      vars['sign'] = down ? '-' : '+';
      vars['value'] = PERCENT_STATS.has(m.stat) || m.stat === 'crit' || m.stat === 'dodge' ? `${pctOf(m.value)}%` : `${Math.abs(m.value)}`;
      vars['stat'] = t.stats[m.stat] ?? m.stat;
      if (m.kind === 'escalate') vars['every'] = m.every;
      break;
    case 'ragePulse': vars['value'] = m.value; vars['every'] = m.every; break;
    case 'slowZone': vars['pct'] = pctOf(m.pct); break;
    case 'rowSlow': vars['pct'] = pctOf(m.pct); vars['row'] = t.rows[m.row] ?? String(m.row); break;
    case 'ultPower': down = m.pct < 0; vars['sign'] = down ? '-' : '+'; vars['pct'] = pctOf(m.pct); break;
    case 'thorns': vars['pct'] = pctOf(m.pct); break;
    case 'hazard': vars['pct'] = pctOf(m.pct); vars['every'] = m.every; break;
    case 'ultLock': vars['until'] = m.until; break;
    case 'noHeal': break;
  }
  return { name: down && tx.nameDown ? tx.nameDown : tx.name, desc: fill(tx.desc, vars), quip: tx.quip ?? '' };
}

/** Chữ một điều kiện sao. */
export function eliteStarText(c: EliteStarCond, t: EliteText = eliteText): string {
  const tpl = t.stars[c.kind] ?? c.kind;
  if (c.kind === 'time') return fill(tpl, { max: c.max });
  if (c.kind === 'faction') return fill(tpl, { min: c.min, faction: content.factions[c.faction]?.name ?? c.faction });
  return tpl;
}

// Kiểm dữ liệu

const STAT_KEYS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];

/** Lỗi của một luật biến đổi (rỗng là hợp lệ). */
export function modifierErrors(m: Modifier, at: string): string[] {
  const errors: string[] = [];
  if (!MODIFIER_KINDS.includes(m.kind)) return [`${at}: luật lạ ${String((m as { kind: unknown }).kind)}`];
  const side = (s: unknown, optional = false) => (optional && s === undefined) || s === 0 || s === 1;
  const frac = (v: number) => v > 0 && v < 1;
  switch (m.kind) {
    case 'stat': if (!side(m.side) || !STAT_KEYS.includes(m.stat) || !(Math.abs(m.value) > 0 && Math.abs(m.value) <= 3)) errors.push(`${at}: stat sai`); break;
    case 'ragePulse': if (!side(m.side) || !(m.every > 0) || !(m.value > 0)) errors.push(`${at}: ragePulse sai`); break;
    case 'slowZone': if (!(m.r > 0) || !frac(m.pct)) errors.push(`${at}: slowZone sai`); break;
    case 'rowSlow': if (!side(m.side) || ![0, 1, 2].includes(m.row) || !frac(m.pct)) errors.push(`${at}: rowSlow sai`); break;
    case 'ultPower': if (!side(m.side) || !(m.pct > -1 && m.pct !== 0 && m.pct <= 3)) errors.push(`${at}: ultPower sai`); break;
    case 'thorns': if (!side(m.side) || !(m.pct > 0 && m.pct <= 1)) errors.push(`${at}: thorns sai`); break;
    case 'escalate': if (!side(m.side) || !STAT_KEYS.includes(m.stat) || !(m.every > 0) || !(m.value !== 0)) errors.push(`${at}: escalate sai`); break;
    case 'hazard': if (!side(m.side, true) || !(m.every > 0) || !frac(m.pct)) errors.push(`${at}: hazard sai`); break;
    case 'ultLock': if (!side(m.side) || !(m.until > 0)) errors.push(`${at}: ultLock sai`); break;
    case 'noHeal': break;
  }
  return errors;
}

function rewardErrors(r: Reward, at: string, itemIds: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  for (const x of r) {
    if (!itemIds.has(x.item)) errors.push(`${at}: vật phẩm lạ ${x.item}`);
    if (!(Number.isInteger(x.qty) && x.qty > 0)) errors.push(`${at}: số lượng ${x.item} phải nguyên dương`);
  }
  return errors;
}

/** Lỗi dữ liệu Tinh Anh (rỗng là hợp lệ). itemIds: mọi id trong items.json; features: FeatureId trong unlocks.json. */
export function validateElite(d: EliteData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  if (!features.has(d.feature)) errors.push(`feature lạ ${d.feature}`);
  if (!itemIds.has(d.ticket)) errors.push(`vé lạ ${d.ticket}`);
  if (!(d.maxTime > 0)) errors.push('maxTime phải dương');
  if (!(Number.isInteger(d.starAdd) && d.starAdd >= 0)) errors.push('starAdd phải nguyên không âm');
  if (Number.isNaN(Date.parse(`${d.epoch}T00:00:00Z`)) || new Date(`${d.epoch}T00:00:00Z`).getUTCDay() !== 1) errors.push('epoch phải là một thứ Hai YYYY-MM-DD');
  const seen = new Set<number>();
  for (const c of d.chapters) {
    const at = `chương ${c.chapter}`;
    if (!CHAPTERS[c.chapter - 1] || seen.has(c.chapter)) errors.push(`${at}: chương lạ hoặc trùng`);
    seen.add(c.chapter);
    c.modifiers.forEach((m, i) => errors.push(...modifierErrors(m, `${at} luật ${i}`)));
    if (c.stages.length === 0) errors.push(`${at}: không có ải`);
    let lastAt = 0;
    for (const s of c.stages) {
      const sat = `ải ${c.chapter}-${s.at}`;
      if (!(Number.isInteger(s.at) && s.at > lastAt && s.at <= STAGES_PER_CHAPTER && s.at % campaign.bossEvery === 0)) errors.push(`${sat}: at phải tăng dần, là ải boss trong chương`);
      lastAt = s.at;
      if (s.heroes.length === 0) errors.push(`${sat}: không có tướng rơi mảnh`);
      for (const h of s.heroes) {
        if (!heroes[h] || heroes[h]!.monster) errors.push(`${sat}: ${h} không phải tướng gacha`);
        else if (!itemIds.has(`manh_${h}`)) errors.push(`${sat}: thiếu vật phẩm manh_${h}`);
      }
      if (s.stars.length !== 3 || s.stars[0]?.kind !== 'win') errors.push(`${sat}: stars phải đúng 3 điều kiện, đầu là win`);
      for (const cond of s.stars) {
        if (cond.kind === 'time' && !(cond.max > 0 && cond.max < d.maxTime)) errors.push(`${sat}: time.max phải trong 0 đến maxTime`);
        if (cond.kind === 'faction' && (!content.factions[cond.faction] || !(Number.isInteger(cond.min) && cond.min >= 1 && cond.min <= 5))) errors.push(`${sat}: điều kiện phe sai`);
      }
      (s.modifiers ?? []).forEach((m, i) => errors.push(...modifierErrors(m, `${sat} luật ${i}`)));
      const bonus = (c.bonus ?? 0) + (s.bonus ?? 0);
      if (!(bonus > -1 && bonus <= 5)) errors.push(`${sat}: bonus chương cộng ải phải trong (-1, 5]`);
      if (s.starAdd !== undefined && !(Number.isInteger(s.starAdd) && s.starAdd >= 0)) errors.push(`${sat}: starAdd phải nguyên không âm`);
      if (!(s.shards.qty > 0 && Number.isInteger(s.shards.qty) && s.shards.chance > 0 && s.shards.chance <= 1)) errors.push(`${sat}: shards sai`);
      errors.push(...rewardErrors(s.reward, `${sat} reward`, itemIds), ...rewardErrors(s.firstClear, `${sat} firstClear`, itemIds));
    }
    let lastStars = 0;
    for (const ch of c.chests) {
      if (!(Number.isInteger(ch.stars) && ch.stars > lastStars && ch.stars <= c.stages.length * 3)) errors.push(`${at}: mốc rương ${ch.stars} sai`);
      lastStars = ch.stars;
      if (ch.reward.length === 0) errors.push(`${at}: rương ${ch.stars} sao rỗng`);
      errors.push(...rewardErrors(ch.reward, `${at} rương ${ch.stars}`, itemIds));
    }
  }
  return errors;
}
