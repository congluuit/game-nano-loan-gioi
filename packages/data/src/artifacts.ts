// Bảo Vật: số liệu ở artifacts.json, tên ở text/artifacts.vi.json.
// SSR và UR có Bảo Vật riêng (ArtifactDef.hero), R và SR dùng Bảo Vật chung theo vai (ArtifactDef.role). Cấp lưu ở HeroState.artifactLv
// (0 là chưa mở). Hiệu ứng ở một cấp: artifactEffects (bonus chỉ số cộng dồn theo cấp, nội tại của tier đang bật) đổ vào
// UnitInput.bonus và UnitInput.passives qua heroInput của @nxt/core. Lệnh mở, nâng ở @nxt/core reducers/artifact.ts.
import type { Bonus, PassiveEffect, Role } from '@nxt/sim';
import { heroes } from './content';
import type { ItemId, Reward } from './items';
import type { FeatureId } from './unlocks';
import artifactsJson from './artifacts.json';
import artifactTextJson from './text/artifacts.vi.json';

export interface ArtifactTier {
  /** Cấp bắt đầu bật tier này. */
  at: number;
  /** Chữ mô tả hiệu ứng của tier (khớp số trong passives). */
  desc: string;
  /** Nội tại của tier, thay hẳn tier trước (không cộng dồn). Dùng mọi PassiveEffect của sim, kể cả skillMod. */
  passives: PassiveEffect[];
}

export interface ArtifactDef {
  /** `bv_<heroId>` cho Bảo Vật riêng, `bv_<role>` cho Bảo Vật chung. */
  id: string;
  /** Tướng SSR hay UR sở hữu riêng. */
  hero?: string;
  /** Vai dùng chung (tướng R, SR có vai này). */
  role?: Role;
  /** Mỗi cấp cộng value của từng dòng (cấp L nhận L × value), nghĩa Bonus của sim. */
  stats: Bonus[];
  /** Xếp tăng theo at; tier đầu nên có at 1. */
  tiers: ArtifactTier[];
}

export interface ArtifactData {
  feature: FeatureId;
  /** Sao tối thiểu để mở Bảo Vật. */
  star: number;
  maxLevel: number;
  /** Vật phẩm nâng cấp chính (Mảnh Bảo Vật). */
  item: ItemId;
  /** Chi phí mở (lên cấp 1). */
  unlock: Reward;
  /** upgrade[i]: chi phí từ cấp i + 1 lên cấp i + 2 (dài maxLevel - 1). */
  upgrade: Reward[];
  artifacts: ArtifactDef[];
}

export const artifactData = artifactsJson as unknown as ArtifactData;

export function artifactById(id: string, d: ArtifactData = artifactData): ArtifactDef | undefined {
  return d.artifacts.find(a => a.id === id);
}

/** Bậc có Bảo Vật riêng (UR có như SSR). */
export const hasOwnArtifact = (rarity: string): boolean => rarity === 'SSR' || rarity === 'UR';

/** Bảo Vật của tướng: SSR, UR lấy Bảo Vật riêng (không có thì chung theo vai), R và SR lấy Bảo Vật chung theo vai. Quái không có. */
export function artifactOf(heroId: string, d: ArtifactData = artifactData): ArtifactDef | undefined {
  const h = heroes[heroId];
  if (!h || h.monster) return undefined;
  if (hasOwnArtifact(h.rarity)) {
    const own = d.artifacts.find(a => a.hero === heroId);
    if (own) return own;
  }
  return d.artifacts.find(a => !a.hero && a.role === h.role);
}

/** Tier đang bật ở cấp lv (tier có at lớn nhất không vượt lv); lv 0 hay dưới tier đầu là undefined. */
export function artifactTier(def: ArtifactDef, lv: number): ArtifactTier | undefined {
  let out: ArtifactTier | undefined;
  for (const t of def.tiers) if (lv >= t.at) out = t;
  return out;
}

/** Bonus và nội tại của Bảo Vật ở cấp lv (lv 0 là rỗng). */
export function artifactEffects(def: ArtifactDef, lv: number): { bonus: Bonus[]; passives: PassiveEffect[] } {
  if (!(lv > 0)) return { bonus: [], passives: [] };
  return {
    bonus: def.stats.map(b => ({ stat: b.stat, value: Math.round(b.value * lv * 10000) / 10000 })),
    passives: artifactTier(def, lv)?.passives ?? []
  };
}

/** Chi phí lên cấp kế từ cấp lv (0 là mở); đã tối đa thì null. */
export function artifactCost(lv: number, d: ArtifactData = artifactData): Reward | null {
  if (lv <= 0) return d.unlock;
  if (lv >= d.maxLevel) return null;
  return d.upgrade[lv - 1] ?? null;
}

export interface ArtifactText {
  title: string;
  /** {star} là sao cần để mở. */
  locked: string;
  unlock: string;
  upgrade: string;
  max: string;
  shared: string;
  own: string;
  names: Record<string, { name: string; flavor: string }>;
}

const artifactText = artifactTextJson as unknown as ArtifactText;

export function artifactTextOf(): ArtifactText {
  return artifactText;
}

/** Tên Bảo Vật (chưa có chữ thì id). */
export function artifactName(id: string): string {
  return artifactText.names[id]?.name ?? id;
}

/**
 * Lỗi dữ liệu Bảo Vật (rỗng là hợp lệ): mọi SSR, UR gacha có Bảo Vật riêng, mỗi vai có một Bảo Vật chung, chi phí đủ cấp, vật phẩm có thật,
 * tier tăng dần trong 1 đến maxLevel, có chữ tên. Nội tại trong tier soát bằng validateContent của sim ở test (không lặp ở đây).
 */
export function validateArtifacts(d: ArtifactData, itemIds: readonly string[], roles: readonly string[]): string[] {
  const errs: string[] = [];
  const has = (id: string) => itemIds.includes(id);
  if (!(d.star >= 1)) errs.push('star phải từ 1');
  if (!(Number.isInteger(d.maxLevel) && d.maxLevel >= 1)) errs.push('maxLevel phải nguyên từ 1');
  if (!has(d.item)) errs.push(`không có vật phẩm ${d.item}`);
  if (d.upgrade.length !== d.maxLevel - 1) errs.push(`upgrade cần ${d.maxLevel - 1} mốc, có ${d.upgrade.length}`);
  for (const r of [d.unlock, ...d.upgrade].flat()) if (!has(r.item) || !(r.qty > 0)) errs.push(`chi phí ${r.item} không hợp lệ`);
  const seen = new Set<string>();
  for (const a of d.artifacts) {
    if (seen.has(a.id)) errs.push(`trùng Bảo Vật ${a.id}`);
    seen.add(a.id);
    if (!!a.hero === !!a.role) errs.push(`${a.id}: ghi đúng một trong hero, role`);
    if (a.hero && !hasOwnArtifact(heroes[a.hero]?.rarity ?? '')) errs.push(`${a.id}: ${a.hero} không phải SSR hay UR`);
    if (a.role && !roles.includes(a.role)) errs.push(`${a.id}: không có vai ${a.role}`);
    let last = 0;
    for (const t of a.tiers) {
      if (!(Number.isInteger(t.at) && t.at > last && t.at <= d.maxLevel)) errs.push(`${a.id}: tier at ${t.at} phải tăng trong 1 đến ${d.maxLevel}`);
      if (!t.desc) errs.push(`${a.id}: tier ${t.at} thiếu desc`);
      last = t.at;
    }
    if (!artifactText.names[a.id]) errs.push(`${a.id}: thiếu tên trong text/artifacts.vi.json`);
  }
  for (const h of Object.values(heroes)) {
    if (h.monster) continue;
    if (hasOwnArtifact(h.rarity) && !d.artifacts.some(a => a.hero === h.id)) errs.push(`${h.id}: ${h.rarity} chưa có Bảo Vật riêng`);
  }
  for (const r of roles) if (!d.artifacts.some(a => !a.hero && a.role === r)) errs.push(`vai ${r}: chưa có Bảo Vật chung`);
  return errs;
}
