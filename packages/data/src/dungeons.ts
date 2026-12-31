// Phó bản tài nguyên: Kho Bạc (vàng), Lò Luyện (kinh nghiệm, Đá Đột Phá), Lò Rèn (Bản Vẽ,
// trang bị, Đá Cường Hóa). Mỗi phó bản 12 bậc, mỗi lần vào tốn 1 vé (items.json ticket của phó bản), thua không mất vé.
// Số liệu ở dungeons.json; chữ ở text/dungeons.vi.json; logic (thắng, càn quét, vé) ở @nxt/core reducers/dungeons.ts, tickets.ts.
// Quy ước:
//   - Bậc t mở khi đã qua bậc t - 1 và campaign.cleared đạt tiers[t - 1].stage. Bậc đã thắng thì càn quét được.
//   - Đội địch sinh tất định từ (phó bản, bậc) bằng dungeonTeam: "Lính Quảng Cáo biến thể". monsters là
//     danh sách suất theo thứ tự, được lặp id (đội lính nên hai lính cùng loại là bình thường, khác ải chiến dịch); teamSize
//     suất đầu vào trận. Mỗi phó bản một mùi đội: Kho Bạc nhiều Cầm Biển đỡ đòn máu trâu, Lò Luyện nhiều Cầm Loa đánh xa
//     gây câm, Lò Rèn nhiều Cầm Chốt sát thương cao. Bậc có boss thì boss đứng ô 1 thay suất đầu tiên cùng id (không có thì
//     suất cuối), cờ boss của sim (máu x3, công x1,25), cấp cộng boss.levelAdd, bonus cộng boss.bonus.
//   - Cấp và sao theo địch chiến dịch ở ải stage, cấp cộng levelAdd; chỉ số cộng bonus (thay cho bonus chương). Xếp ô như
//     stages.ts: đỡ đòn, chiến binh hàng trước (thừa thì hàng giữa); sát thủ, khống chế hàng giữa; còn lại hàng sau.
//     Trận dài maxTime giây, hết giờ thì bên thủ (địch) thắng như luật sim.
//   - Độ khó (bonus) dò bằng scripts/dungeon-tune.ts: đội mẫu của chương đã qua trước ải stage thắng chắc (từ 90%),
//     lực chiến địch không quá lực đội địch ải thường mạnh nhất người chơi đã thắng tới ải stage (bậc 1 chỉ 80%), lực không
//     giảm theo bậc. Phó bản là nguồn tài nguyên, không phải tường. Thưởng sinh theo giờ treo máy ở ải stage (dungeon-lib.ts).
//   - Thưởng mỗi lần thắng hay mỗi lượt càn quét: reward cố định, drops theo chance (ctx.rng), equips món trang bị
//     bậc tier phẩm theo drops.dungeon (rollEquip của @nxt/core).
import { hashSeed, MAX_ON_FIELD, Rng } from '@nxt/sim';
import type { TeamInput, UnitInput } from '@nxt/sim';
import { heroes } from './content';
import type { ItemId, Reward } from './items';
import { stageDef } from './stages';
import type { FeatureId } from './unlocks';
import dungeonsJson from './dungeons.json';
import dungeonTextJson from './text/dungeons.vi.json';

export type DungeonId = string;

export interface DungeonDrop { item: ItemId; qty: number; chance: number }

export interface DungeonTierDef {
  /** Mở khi campaign.cleared đạt ải này (và đã thắng bậc trước). */
  stage: number;
  /** Cấp địch cộng thêm so với địch chiến dịch ở ải stage (mặc định 0). */
  levelAdd?: number;
  /** Phần trăm máu, công, thủ cộng thêm của địch (0,1 là +10%), thay cho bonus chương. */
  bonus?: number;
  /** Thưởng cố định mỗi lần thắng hoặc mỗi lượt càn quét. */
  reward: Reward;
  /** Thưởng có xác suất, quay bằng ctx.rng mỗi lần. */
  drops?: DungeonDrop[];
  /** Trang bị rơi mỗi lần: count món bậc tier, phẩm theo drops.dungeon. Kho đầy thì đổi ra phần phân rã như treo máy. */
  equips?: { count: number; tier: number };
  /** Boss nhỏ của bậc (thường là bậc cuối): thay một suất lính, đứng ô 1. name rỗng thì lấy tên quái. */
  boss?: DungeonBoss;
}

export interface DungeonBoss { heroId: string; name?: string; levelAdd?: number; bonus?: number }

export interface DungeonDef {
  id: DungeonId;
  /** Phó bản mở khi tính năng này mở (unlocks.json). */
  feature: FeatureId;
  /** Vé vào (items.json, kiểu ticket, có daily, cap, buyGem). */
  ticket: ItemId;
  /** Nền trận (đường dẫn trong public, như chapters.json bg). */
  bg: string;
  /** Quái của phó bản (monsters.json), xếp xoay vòng vào đội. */
  monsters: string[];
  /** Số địch mỗi trận. */
  teamSize: number;
  tiers: DungeonTierDef[];
}

export interface DungeonData {
  /** Giây mỗi trận phó bản (BattleInput.maxTime). */
  maxTime: number;
  dungeons: DungeonDef[];
}

export const dungeonData = dungeonsJson as unknown as DungeonData;
export const dungeonById: Readonly<Record<DungeonId, DungeonDef>> = Object.fromEntries(dungeonData.dungeons.map(d => [d.id, d]));

/** Bậc tier (1 đến số bậc) của phó bản, không có thì undefined. */
export function dungeonTier(id: DungeonId, tier: number, d: DungeonData = dungeonData): DungeonTierDef | undefined {
  return d.dungeons.find(x => x.id === id)?.tiers[tier - 1];
}

const FRONT_ROLES = new Set(['tank', 'warrior']);
const MID_ROLES = new Set(['assassin', 'control']);
const BOSS_CELL = 1;

/** Bonus máu, công, thủ theo phần trăm; 0 thì không gắn (như stages.ts). */
const statBonus = (pct: number): Pick<UnitInput, 'bonus'> => {
  const v = Math.round(pct * 1000) / 1000;
  return v ? { bonus: (['hp', 'atk', 'def'] as const).map(stat => ({ stat, value: v })) } : {};
};

/** Suất lính của bậc: teamSize suất đầu của monsters (lặp vòng nếu thiếu); bậc có boss thì bỏ một suất cùng id với boss. */
function dungeonSlots(def: DungeonDef, t: DungeonTierDef): string[] {
  const slots = Array.from({ length: def.teamSize }, (_, i) => def.monsters[i % def.monsters.length]!);
  if (t.boss) {
    const k = slots.indexOf(t.boss.heroId);
    slots.splice(k >= 0 ? k : slots.length - 1, 1);
  }
  return slots;
}

/** Đội địch của bậc tier (quy ước ở đầu file). Bậc không có thì đội rỗng. */
export function dungeonTeam(id: DungeonId, tier: number, d: DungeonData = dungeonData): TeamInput {
  const def = d.dungeons.find(x => x.id === id);
  const t = def?.tiers[tier - 1];
  if (!def || !t) return { units: [] };
  const base = stageDef(t.stage);
  const level = Math.max(1, base.enemyLevel + (t.levelAdd ?? 0));
  const star = base.enemyStar;
  const pct = t.bonus ?? 0;
  const rng = new Rng(hashSeed('dungeon', id, tier));
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  // prefer: các nhóm ô theo thứ tự ưu tiên, lấy ngẫu nhiên trong nhóm đầu còn chỗ; hết cả thì ô trống bất kỳ.
  const take = (prefer: number[][]): number => {
    const options = prefer.map(g => g.filter(c => free.has(c))).find(g => g.length) ?? [...free];
    const c = rng.pick(options);
    free.delete(c);
    return c;
  };
  const units: UnitInput[] = [];
  if (t.boss) {
    const b = t.boss;
    free.delete(BOSS_CELL);
    units.push({
      heroId: b.heroId, level: Math.max(1, level + (b.levelAdd ?? 0)), star, cell: BOSS_CELL, boss: true,
      name: b.name || heroes[b.heroId]?.name, ...statBonus(pct + (b.bonus ?? 0))
    });
  }
  // Đỡ đòn, chiến binh xếp trước để giữ hàng trước; thừa (Kho Bạc 4 lính cận chiến) thì đứng hàng giữa.
  const front = (id: string) => FRONT_ROLES.has(heroes[id]?.role ?? '');
  const slots = dungeonSlots(def, t);
  for (const heroId of [...slots.filter(front), ...slots.filter(id => !front(id))]) {
    const role = heroes[heroId]?.role ?? '';
    const prefer = FRONT_ROLES.has(role) ? [[0, 1, 2], [3, 4, 5]] : MID_ROLES.has(role) ? [[3, 4, 5, 0, 2]] : [[6, 7, 8, 3, 5]];
    units.push({ heroId, level, star, cell: take(prefer), ...statBonus(pct) });
  }
  return { units };
}

export interface DungeonText {
  name: string;
  /** Một câu mô tả trên thẻ phó bản. */
  desc: string;
  /** Tên 12 bậc (rỗng thì UI ghi "Bậc N"). */
  tiers: string[];
  /** Câu hiện khi càn quét xong. */
  sweep: string[];
}

const dungeonText = dungeonTextJson as unknown as { dungeons: Record<DungeonId, DungeonText> };

/** Chữ của phó bản; chưa viết thì lấy id làm tên. */
export function dungeonTextOf(id: DungeonId): DungeonText {
  return dungeonText.dungeons[id] ?? { name: id, desc: '', tiers: [], sweep: [] };
}

/** Lỗi dữ liệu phó bản (rỗng là hợp lệ). itemIds: mọi id trong items.json; features: FeatureId trong unlocks.json; maxStage: ải cuối. */
export function validateDungeons(d: DungeonData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>, maxStage: number, maxEquipTier: number): string[] {
  const errors: string[] = [];
  if (!(d.maxTime > 0)) errors.push('maxTime phải dương');
  const seen = new Set<string>();
  const tickets = new Set<string>();
  for (const g of d.dungeons) {
    if (!/^[a-z][a-z0-9_]*$/.test(g.id)) errors.push(`phó bản ${g.id}: id không hợp lệ`);
    if (seen.has(g.id)) errors.push(`phó bản ${g.id} trùng`);
    seen.add(g.id);
    if (!features.has(g.feature)) errors.push(`${g.id}: feature ${g.feature} không có trong unlocks.json`);
    if (!itemIds.has(g.ticket)) errors.push(`${g.id}: vé ${g.ticket} không có`);
    if (tickets.has(g.ticket)) errors.push(`${g.id}: vé ${g.ticket} dùng chung với phó bản khác`);
    tickets.add(g.ticket);
    if (!g.bg) errors.push(`${g.id}: thiếu bg`);
    if (g.monsters.length === 0) errors.push(`${g.id}: monsters rỗng`);
    for (const m of g.monsters) if (!heroes[m]) errors.push(`${g.id}: quái ${m} không có`);
    if (!(Number.isInteger(g.teamSize) && g.teamSize >= 1 && g.teamSize <= MAX_ON_FIELD)) errors.push(`${g.id}: teamSize ngoài 1 đến ${MAX_ON_FIELD}`);
    if (g.tiers.length === 0) errors.push(`${g.id}: không có bậc`);
    let last = 0;
    g.tiers.forEach((t, i) => {
      const at = `${g.id} bậc ${i + 1}`;
      if (!(Number.isInteger(t.stage) && t.stage >= 1 && t.stage <= maxStage)) errors.push(`${at}: stage ${t.stage} ngoài 1 đến ${maxStage}`);
      if (t.stage < last) errors.push(`${at}: stage giảm so với bậc trước`);
      last = t.stage;
      if (t.reward.length === 0 && !t.drops?.length && !t.equips) errors.push(`${at}: không có thưởng`);
      for (const r of t.reward) {
        if (!itemIds.has(r.item)) errors.push(`${at}: thưởng ${r.item} không có`);
        if (!(Number.isInteger(r.qty) && r.qty > 0)) errors.push(`${at}: thưởng ${r.item} phải nguyên dương`);
      }
      for (const r of t.drops ?? []) {
        if (!itemIds.has(r.item)) errors.push(`${at}: drop ${r.item} không có`);
        if (!(Number.isInteger(r.qty) && r.qty > 0)) errors.push(`${at}: drop ${r.item} phải nguyên dương`);
        if (!(r.chance > 0 && r.chance <= 1)) errors.push(`${at}: drop ${r.item} chance ngoài (0, 1]`);
      }
      if (t.equips && !(Number.isInteger(t.equips.count) && t.equips.count > 0 && Number.isInteger(t.equips.tier) && t.equips.tier >= 1 && t.equips.tier <= maxEquipTier)) {
        errors.push(`${at}: equips sai`);
      }
      if (t.levelAdd !== undefined && !Number.isInteger(t.levelAdd)) errors.push(`${at}: levelAdd phải nguyên`);
      // Tổng bonus của một địch phải lớn hơn -1 (chỉ số không âm); giữ trong -0,5 đến 3 như chapters.json.
      if (t.bonus !== undefined && !(t.bonus > -0.5 && t.bonus < 3)) errors.push(`${at}: bonus phải trong -0,5 đến 3`);
      if (t.boss) {
        if (!heroes[t.boss.heroId]) errors.push(`${at}: boss ${t.boss.heroId} không có`);
        if (g.teamSize < 2) errors.push(`${at}: có boss thì teamSize ít nhất 2`);
        if (t.boss.levelAdd !== undefined && !Number.isInteger(t.boss.levelAdd)) errors.push(`${at}: boss.levelAdd phải nguyên`);
        const b = (t.bonus ?? 0) + (t.boss.bonus ?? 0);
        if (!(b > -0.5 && b < 3)) errors.push(`${at}: bonus của boss phải trong -0,5 đến 3`);
      }
    });
  }
  return errors;
}
