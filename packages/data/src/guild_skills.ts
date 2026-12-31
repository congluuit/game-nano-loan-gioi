// Kỹ năng bang. Số liệu và lý do số ở guild_skills.json; logic học ở @nxt/core reducers/guild-skills.ts.
// Kỹ năng vai cộng Bonus (phần trăm máu hoặc công) cho tướng đúng vai; kỹ năng treo máy cộng phần trăm một vật phẩm khi nhận treo máy.
// Cấp kỹ năng không vượt cấp bang (guildSkillCap); hiệu lực chỉ khi người chơi đang ở trong bang.
import data from './guild_skills.json';
import type { ItemId } from './items';

export type GuildSkillDef =
  | { id: string; kind: 'role'; role: string; stat: 'hp' | 'atk'; per: number; max: number }
  | { id: string; kind: 'idle'; item: ItemId; per: number; max: number };

export interface GuildSkillsData {
  skills: GuildSkillDef[];
  costs: { role: number[]; idle: number[] };
  currency: ItemId;
  text: Record<string, { name: string; desc: string }>;
}

export const guildSkillsData = data as unknown as GuildSkillsData;

export function guildSkillDefs(d: GuildSkillsData = guildSkillsData): GuildSkillDef[] {
  return d.skills;
}

export function guildSkillDef(id: string, d: GuildSkillsData = guildSkillsData): GuildSkillDef | undefined {
  return d.skills.find(s => s.id === id);
}

/** Giá học lên cấp level (từ 1) của kỹ năng; null khi vượt tối đa. */
export function guildSkillCost(def: GuildSkillDef, level: number, d: GuildSkillsData = guildSkillsData): number | null {
  if (level < 1 || level > def.max) return null;
  return d.costs[def.kind][level - 1] ?? null;
}

/** Cấp tối đa học được khi bang ở cấp guildLevel. */
export function guildSkillCap(def: GuildSkillDef, guildLevel: number): number {
  return Math.max(0, Math.min(def.max, Math.floor(guildLevel)));
}

/** Phần trăm cộng thêm (dạng phân số) của kỹ năng vai cho một vai, theo bảng cấp đã học. */
export function guildRoleBonus(levels: Readonly<Record<string, number>>, role: string, d: GuildSkillsData = guildSkillsData): { stat: 'hp' | 'atk'; value: number }[] {
  const out: { stat: 'hp' | 'atk'; value: number }[] = [];
  for (const s of d.skills) {
    if (s.kind !== 'role' || s.role !== role) continue;
    const lv = Math.min(s.max, levels[s.id] ?? 0);
    if (lv > 0) out.push({ stat: s.stat, value: Math.round(lv * s.per * 10000) / 10000 });
  }
  return out;
}

/** Hệ số cộng thêm (phân số) cho vật phẩm item khi nhận treo máy. */
export function guildIdleBonus(levels: Readonly<Record<string, number>>, item: string, d: GuildSkillsData = guildSkillsData): number {
  let v = 0;
  for (const s of d.skills) if (s.kind === 'idle' && s.item === item) v += Math.min(s.max, levels[s.id] ?? 0) * s.per;
  return v;
}

export function guildSkillText(id: string, d: GuildSkillsData = guildSkillsData): { name: string; desc: string } {
  return d.text[id] ?? { name: id, desc: '' };
}

/** Lỗi dữ liệu; rỗng là đúng. */
export function validateGuildSkills(itemIds: ReadonlySet<string>, roles: ReadonlySet<string>, d: GuildSkillsData = guildSkillsData): string[] {
  const errs: string[] = [];
  if (!itemIds.has(d.currency)) errs.push(`currency lạ ${d.currency}`);
  const ids = new Set<string>();
  for (const s of d.skills) {
    if (ids.has(s.id)) errs.push(`trùng ${s.id}`);
    ids.add(s.id);
    if (!d.text[s.id]) errs.push(`${s.id} thiếu chữ`);
    if (!(s.per > 0 && s.per <= 0.02)) errs.push(`${s.id} per phải nhỏ (tối đa 2% mỗi cấp)`);
    if (d.costs[s.kind].length < s.max) errs.push(`${s.id} thiếu giá cho ${s.max} cấp`);
    if (s.kind === 'role' && !roles.has(s.role)) errs.push(`${s.id} vai lạ ${s.role}`);
    if (s.kind === 'idle' && !itemIds.has(s.item)) errs.push(`${s.id} vật phẩm lạ ${s.item}`);
    if (s.per * s.max > 0.05) errs.push(`${s.id} tối đa vượt 5%`);
  }
  return errs;
}
