// Giải Cân Não: dữ liệu và phần tính thuần của một lượt. Bể tướng tuần, ba gói mở đầu, Quầy Tuyển, đội bot và
// luật di vật đều tất định theo seed nên client tính trước được, server tính lại ra y hệt. Luật chơi ở core features/duel.ts.
import { hashSeed, Rng } from '@nxt/sim';
import type { Modifier, Rarity, Role } from '@nxt/sim';
import { content, heroOrder } from './content';
import { mazeData, mazeRelicEffects } from './maze';
import type { MazeData, MazeRelicDef } from './maze';
import type { Reward } from './items';
import duelJson from './duel.json';
import textJson from './text/duel.vi.json';

export interface DuelData {
  feature: string;
  ticket: string;
  medal: string;
  shop: string;
  /** Lượt kết thúc khi đủ ngần này trận thắng hoặc thua. */
  wins: number;
  losses: number;
  team: number;
  bench: number;
  maxUp: number;
  relicMax: number;
  coins: { start: number; win: number; lose: number; reroll: number; sell: number };
  price: Record<Rarity | 'relic', number>;
  pool: Record<'R' | 'SR' | 'SSR', number> & { urFactions: number; extra: Rarity[]; minTank: number; minHealer: number };
  shopSize: number;
  /** Xác suất quầy có một di vật; xác suất một thẻ tướng rút từ tướng đang có. */
  relicChance: number;
  ownChance: number;
  relicWeight: number[];
  odds: (Record<Rarity, number> & { from: number })[];
  packs: number;
  packRarity: Rarity[];
  maxTime: number;
  modifiers: Modifier[];
  relicOff: string[];
  relicScale: Record<string, number>;
  /** Huy Chương theo số trận thắng của lượt (0 tới wins). */
  runMedals: number[];
  milestones: { wins: number; reward: Reward }[];
  keepWeeks: number;
}
export interface DuelText {
  name: string;
  tagline: string;
  packs: string[];
  bots: string[];
  rule_lines: string[];
  vs: string[];
  win: string[];
  lose: string[];
  [k: string]: unknown;
}

export const duelData = duelJson as unknown as DuelData;
export const duelText = textJson as unknown as DuelText;

export interface DuelPack { relic: string; heroes: string[] }
export interface DuelGood { kind: 'hero' | 'relic'; id: string }
export interface DuelSlot { h: string; c: number }
/** Đội ra sân của một bên: ô đứng, bậc sao cộng thêm theo tướng, di vật. */
export interface DuelTeam { slots: DuelSlot[]; up: Record<string, number>; relics: string[] }

const RARITIES: readonly Rarity[] = ['R', 'SR', 'SSR', 'UR'];
const heroOf = (id: string) => content.heroes[id];
const HEAL = new Set<Role>(['healer', 'support']);

/** Rút n phần tử không trùng. */
function draw<T>(rng: Rng, from: readonly T[], n: number): T[] {
  const bag = [...from];
  const out: T[] = [];
  while (out.length < n && bag.length) out.push(bag.splice(rng.int(bag.length), 1)[0]!);
  return out;
}

function weighted<T>(rng: Rng, items: readonly T[], w: (x: T) => number): T | undefined {
  let x = rng.next() * items.reduce((a, i) => a + w(i), 0);
  for (const i of items) { x -= w(i); if (x < 0) return i; }
  return items.at(-1);
}

// Di vật

const scale = (v: number, k: number) => Math.round(v * k * 1e4) / 1e4;

function scaleRelic(r: MazeRelicDef, k: number): MazeRelicDef {
  if (k === 1) return r;
  return {
    ...r,
    ...(r.bonus ? { bonus: r.bonus.map(b => ({ ...b, value: scale(b.value, k) })) } : {}),
    ...(r.rage ? { rage: Math.round(r.rage * k) } : {}),
    ...(r.modifiers ? {
      modifiers: r.modifiers.map(m => {
        const x = { ...m } as Record<string, unknown>;
        // Nhịp (every) giữ nguyên, chỉ độ lớn đổi; khóa tuyệt kỹ thì độ lớn là thời gian.
        for (const f of ['value', 'pct', 'until']) if (typeof x[f] === 'number') x[f] = scale(x[f] as number, k);
        return x as unknown as Modifier;
      })
    } : {})
  };
}

/** Bảng di vật của chế độ này: bỏ relicOff, nhân relicScale. Dùng được với mọi hàm nhận MazeData. */
export function duelRelicData(d: DuelData = duelData): MazeData {
  return { ...mazeData, relics: mazeData.relics.filter(r => !d.relicOff.includes(r.id)).map(r => scaleRelic(r, d.relicScale[r.id] ?? 1)) };
}
export const duelRelics: MazeData = duelRelicData();
export const duelRelicIds: readonly string[] = duelRelics.relics.map(r => r.id);

export function drawDuelRelic(rng: Rng, owned: readonly string[], d: DuelData = duelData): string | undefined {
  const free = duelRelics.relics.filter(r => !owned.includes(r.id));
  return weighted(rng, free, r => d.relicWeight[r.rarity - 1] ?? 1)?.id;
}

/** Luật trận của di vật viết cho bên trái (side 0 là chủ di vật); đối thủ cầm thì đổi bên. */
export function flipModifiers(mods: readonly Modifier[]): Modifier[] {
  return mods.map(m => ('side' in m && (m.side === 0 || m.side === 1) ? { ...m, side: 1 - m.side } as Modifier : m));
}

/** Luật trận chung cộng di vật hai bên. */
export function duelModifiers(left: DuelTeam, right: DuelTeam, d: DuelData = duelData, table: MazeData = duelRelics): Modifier[] {
  const of = (t: DuelTeam) => mazeRelicEffects(t.relics, t.slots.map(s => s.h), table).modifiers;
  return [...d.modifiers, ...of(left), ...flipModifiers(of(right))];
}

// Bể tướng tuần

const FACTIONS: readonly string[] = [...new Set(heroOrder.map(id => content.heroes[id]!.faction))];

/** Bể tướng của tuần (khóa tuần YYYY-MM-DD): đủ năm phe, đủ độ hiếm, có đỡ đòn và hồi máu. heroes: tướng được vào bể. */
export function duelPool(week: string, heroes: readonly string[] = heroOrder, d: DuelData = duelData): string[] {
  const roles = (ids: string[], ok: (r: Role) => boolean) => ids.filter(id => ok(heroOf(id)!.role)).length;
  let best: string[] = [];
  for (let t = 0; t < 40; t++) {
    const rng = new Rng(hashSeed('duel-pool', week, t));
    const pick = (r: Rarity, f: string | null, n: number, out: string[]) =>
      out.push(...draw(rng, heroes.filter(id => heroOf(id)!.rarity === r && (!f || heroOf(id)!.faction === f) && !out.includes(id)), n));
    const out: string[] = [];
    for (const f of FACTIONS) {
      let part: string[] = [];
      for (let k = 0; k < 20; k++) {
        part = [];
        for (const r of ['R', 'SR', 'SSR'] as const) pick(r, f, d.pool[r], part);
        if (part.some(id => heroOf(id)!.role === 'tank')) break;
      }
      out.push(...part);
    }
    for (const f of draw(rng, FACTIONS, d.pool.urFactions)) pick('UR', f, 1, out);
    for (const r of d.pool.extra) pick(r, null, 1, out);
    if (out.length >= best.length) best = out;
    if (roles(out, r => r === 'tank') >= d.pool.minTank && roles(out, r => HEAL.has(r)) >= d.pool.minHealer) { best = out; break; }
  }
  return heroOrder.filter(id => best.includes(id));
}

// Gói mở đầu, Quầy Tuyển

/** Ba gói mở đầu, mỗi gói một di vật và ba tướng; mỗi gói nghiêng về một phe khác nhau, không trùng tướng, trùng di vật. */
export function duelPacks(seed: number, pool: readonly string[], d: DuelData = duelData): DuelPack[] {
  const rng = new Rng(hashSeed('duel-pack', seed));
  const used: string[] = [];
  const relics: string[] = [];
  return draw(rng, FACTIONS, d.packs).map(f => {
    const odd = rng.int(d.packRarity.length);
    const heroes: string[] = [];
    d.packRarity.forEach((r, i) => {
      const free = pool.filter(id => heroOf(id)!.rarity === r && !used.includes(id));
      const same = free.filter(id => (heroOf(id)!.faction === f) === (i !== odd));
      // Gói nào cũng phải có người đứng trước.
      const last = i === d.packRarity.length - 1 && !heroes.some(id => isFront(id));
      const front = (last ? same.filter(isFront) : same);
      const id = draw(rng, front.length ? front : last && free.some(isFront) ? free.filter(isFront) : same.length ? same : free, 1)[0]!;
      heroes.push(id);
      used.push(id);
    });
    const relic = drawDuelRelic(rng, relics, d)!;
    relics.push(relic);
    return { relic, heroes };
  });
}

export const duelPrice = (g: DuelGood, d: DuelData = duelData): number => (g.kind === 'relic' ? d.price.relic : d.price[heroOf(g.id)!.rarity]);

/**
 * Hàng của Quầy Tuyển sau round trận, lần đổi thứ roll. up: bậc của tướng đang có (đủ maxUp thì thôi bán), keep: món khóa từ lượt trước
 * nằm ô đầu.
 */
export function duelOffer(
  seed: number, round: number, roll: number, pool: readonly string[], up: Readonly<Record<string, number>>, relics: readonly string[],
  keep: DuelGood | null = null, d: DuelData = duelData
): DuelGood[] {
  const rng = new Rng(hashSeed('duel-shop', seed, round, roll));
  const out: DuelGood[] = keep ? [keep] : [];
  if (rng.next() < d.relicChance && relics.length < d.relicMax && keep?.kind !== 'relic') {
    const id = drawDuelRelic(rng, relics, d);
    if (id) out.push({ kind: 'relic', id });
  }
  const odds = d.odds.filter(o => round >= o.from).at(-1)!;
  const sold = (id: string) => (up[id] ?? -1) >= d.maxUp || out.some(g => g.id === id);
  while (out.length < d.shopSize) {
    const own = Object.keys(up).filter(id => !sold(id)).sort();
    if (own.length && rng.next() < d.ownChance) { out.push({ kind: 'hero', id: own[rng.int(own.length)]! }); continue; }
    const free = pool.filter(id => !sold(id));
    const r = weighted(rng, RARITIES.filter(x => free.some(id => heroOf(id)!.rarity === x)), x => odds[x]);
    const same = free.filter(id => heroOf(id)!.rarity === r);
    if (!same.length) break;
    out.push({ kind: 'hero', id: same[rng.int(same.length)]! });
  }
  return out;
}

// Xếp ô, đội bot

const FRONT_CELLS = [1, 0, 2, 4, 3, 5, 7, 6, 8];
const BACK_CELLS = [7, 6, 8, 4, 3, 5, 1, 0, 2];
const MELEE: Partial<Record<Role, number>> = { tank: 0, warrior: 1 };
export const isFront = (id: string): boolean => MELEE[heroOf(id)!.role] !== undefined;

/** Ô trống hợp vai nhất cho một tướng mới vào đội. */
export function duelFreeCell(id: string, slots: readonly DuelSlot[]): number {
  return (isFront(id) ? FRONT_CELLS : BACK_CELLS).find(c => !slots.some(s => s.c === c))!;
}

/** Xếp cả đội: đỡ đòn, chiến binh lên trước, còn lại ra sau. */
export function duelPlace(ids: readonly string[]): DuelSlot[] {
  const rank = (id: string) => MELEE[heroOf(id)!.role] ?? 2;
  const slots: DuelSlot[] = [];
  for (const h of [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) slots.push({ h, c: duelFreeCell(h, slots) });
  return slots;
}

/** Điểm chọn người của bot: độ hiếm, bậc sao, cùng phe với đội, có người đứng trước. */
function lineupOf(up: Readonly<Record<string, number>>, d: DuelData): string[] {
  const value = (id: string) => RARITIES.indexOf(heroOf(id)!.rarity) + up[id]! * 1.2;
  const all = Object.keys(up).sort((a, b) => value(b) - value(a) || a.localeCompare(b));
  const counts = new Map<string, number>();
  for (const id of all) counts.set(heroOf(id)!.faction, (counts.get(heroOf(id)!.faction) ?? 0) + 1);
  const score = (id: string) => value(id) + ((counts.get(heroOf(id)!.faction) ?? 0) >= 3 ? 1 : 0);
  const out = all.sort((a, b) => score(b) - score(a) || a.localeCompare(b)).slice(0, d.team);
  if (!out.some(isFront)) { const f = all.find(isFront); if (f) out[out.length - 1] = f; }
  return out;
}

/** Một lượt mua sắm của bot: gói seed chọn, rồi mỗi trận mua tới khi cạn tiền. round là số trận đã đánh, coins là tổng Huy Hiệu đã nhận. */
export function duelBotTeam(seed: number, pool: readonly string[], wins: number, losses: number, d: DuelData = duelData): DuelTeam {
  const rng = new Rng(hashSeed('duel-bot', seed));
  const pack = duelPacks(seed, pool, d)[rng.int(d.packs)]!;
  const up: Record<string, number> = Object.fromEntries(pack.heroes.map(id => [id, 0]));
  const relics = [pack.relic];
  let coins = 0;
  for (let round = 0; round <= wins + losses; round++) {
    // Trận thua rải sớm: lượt thua muộn thì đã có nhiều tiền hơn, bot không nên được lợi đó.
    coins += round === 0 ? d.coins.start : round <= losses ? d.coins.lose : d.coins.win;
    for (let roll = 0; roll < 4; roll++) {
      const goods = duelOffer(seed, round, roll, pool, up, relics, null, d);
      for (const g of goods) {
        const cost = duelPrice(g, d);
        if (cost > coins) continue;
        const have = Object.keys(up).length;
        if (g.kind === 'relic') {
          if (have < d.team || relics.length >= d.relicMax) continue;
          relics.push(g.id);
        } else if (up[g.id] !== undefined) up[g.id]!++;
        else if (have < d.team || (have < d.team + 2 && heroOf(g.id)!.rarity !== 'R')) up[g.id] = 0;
        else continue;
        coins -= cost;
      }
      if (coins < d.coins.reroll + d.price.R) break;
      coins -= d.coins.reroll;
    }
  }
  const ids = lineupOf(up, d);
  return { slots: duelPlace(ids), up: Object.fromEntries(ids.map(id => [id, up[id]!])), relics };
}

// Kiểm dữ liệu

export function validateDuel(itemIds: ReadonlySet<string>, features: ReadonlySet<string>, shopIds: ReadonlySet<string>, d: DuelData = duelData): string[] {
  const errs: string[] = [];
  const natural = (n: unknown) => Number.isInteger(n) && (n as number) > 0;
  if (!features.has(d.feature)) errs.push(`tính năng lạ ${d.feature}`);
  if (!shopIds.has(d.shop)) errs.push(`cửa hàng lạ ${d.shop}`);
  for (const k of ['wins', 'losses', 'team', 'bench', 'maxUp', 'relicMax', 'shopSize', 'packs', 'maxTime', 'keepWeeks'] as const) if (!natural(d[k])) errs.push(`${k} phải nguyên dương`);
  for (const [k, v] of [...Object.entries(d.coins), ...Object.entries(d.price)]) if (!natural(v)) errs.push(`${k} phải nguyên dương`);
  if (d.coins.sell >= d.price.R) errs.push('bán lại phải rẻ hơn giá mua');
  if (d.packs > FACTIONS.length) errs.push('packs nhiều hơn số phe');
  for (const k of ['relicChance', 'ownChance'] as const) if (!(d[k] >= 0 && d[k] <= 1)) errs.push(`${k} phải từ 0 đến 1`);
  if (d.odds[0]?.from !== 0 || d.odds.some((o, i) => i > 0 && o.from <= d.odds[i - 1]!.from)) errs.push('odds phải bắt đầu từ 0 và tăng dần');
  if (d.odds.some(o => RARITIES.some(r => !(o[r] >= 0)) || !RARITIES.some(r => o[r] > 0))) errs.push('odds sai trọng số');
  const relics = new Set(mazeData.relics.map(r => r.id));
  for (const id of [...d.relicOff, ...Object.keys(d.relicScale)]) if (!relics.has(id)) errs.push(`không có di vật ${id}`);
  for (const r of mazeData.relics) if (r.heal && !r.bonus && !r.rage && !r.modifiers && !d.relicOff.includes(r.id)) errs.push(`${r.id} chỉ hồi máu giữa trận, phải nằm trong relicOff`);
  for (const [id, k] of Object.entries(d.relicScale)) if (!(k >= 0.2 && k <= 3)) errs.push(`relicScale.${id} phải từ 0,2 đến 3`);
  if (d.runMedals.length !== d.wins + 1 || d.runMedals.some((n, i) => !natural(n) || n < (d.runMedals[i - 1] ?? 0))) errs.push('runMedals phải đủ mốc và không giảm');
  if (d.milestones.some((m, i) => !natural(m.wins) || m.wins <= (d.milestones[i - 1]?.wins ?? 0))) errs.push('milestones phải tăng dần');
  for (const id of [d.ticket, d.medal, ...d.milestones.flatMap(m => m.reward.map(r => r.item))]) if (!itemIds.has(id)) errs.push(`vật phẩm lạ ${id}`);
  return errs;
}
