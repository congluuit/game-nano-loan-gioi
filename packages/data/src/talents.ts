// Thiên Phú. Số liệu ở talents.json, chữ ở text/talents.vi.json, chọn và đặt lại ở @nxt/core
// reducers/weapon.ts, cộng vào trận qua heroInput.
// Quy ước:
//   - Mở khi tướng đạt cấp unlockLevel (cấp đột phá cuối của progression.json: trần 220 ở 10 sao, mốc đột phá cuối là cấp 200).
//     Chỉ SSR và UR tới được (R trần 100, SR trần 160).
//   - Điểm: pointsPerLevel mỗi cấp trên unlockLevel (làm tròn xuống) cộng pointsPerBreak mỗi mốc đột phá đã qua từ lúc mở (đột phá
//     ở chính cấp unlockLevel tính là qua từ lúc mở).
//   - Cây theo nhóm vai (roles[vai] ra id cây trong trees): 3 nhánh, mỗi nhánh các nút theo tầng; nút có giá điểm, nút yêu cầu (tầng
//     trước cùng nhánh), hiệu ứng bonus (Bonus sim) hay passives (PassiveEffect sim áp được từ UnitInput.passives, không dùng loại
//     chỉ số tĩnh như selfStat, allyStat vì sim chỉ đọc loại đó từ nội tại của chính tướng). Đặt lại miễn phí, trả hết điểm.
import type { Bonus, PassiveEffect, Role } from '@nxt/sim';
import { progression } from './progression';
import talentsJson from './talents.json';
import talentsTextJson from './text/talents.vi.json';

export interface TalentNodeDef {
  id: string;
  cost: number;
  /** Id nút phải có trước (cùng nhánh); rỗng là nút gốc. */
  requires?: string[];
  bonus?: Bonus[];
  passives?: PassiveEffect[];
}

export interface TalentBranchDef {
  id: string;
  nodes: TalentNodeDef[];
}

export interface TalentTreeDef {
  branches: TalentBranchDef[];
}

export interface TalentData {
  unlockLevel: number;
  pointsPerLevel: number;
  pointsPerBreak: number;
  /** Vai tướng ra id cây (nhóm vai). */
  roles: Record<string, string>;
  /** Cây theo nhóm vai (talentTreeOf chọn nhóm từ vai tướng). */
  trees: Record<string, TalentTreeDef>;
}

export const talentData = talentsJson as unknown as TalentData;

/** Id cây (nhóm vai) của vai role; vai lạ thì null. */
export function talentGroupOf(role: string, d: TalentData = talentData): string | null {
  const g = d.roles[role] ?? (d.trees[role] ? role : undefined);
  return g && d.trees[g] ? g : null;
}

/** Cây của vai role (theo nhóm vai); vai lạ thì null. */
export function talentTreeOf(role: string, d: TalentData = talentData): TalentTreeDef | null {
  const g = talentGroupOf(role, d);
  return g ? d.trees[g]! : null;
}

/** Số mốc đột phá đã qua khi tướng ở cấp level (đột phá ở cấp 20 đưa lên 21, nên cấp 21 là đã qua 1 mốc). */
export function talentBreaks(level: number, every: number = progression.breakthrough.every): number {
  return Math.max(0, Math.floor((level - 1) / every));
}

/** Tướng cấp level đã mở Thiên Phú chưa. */
export function talentUnlocked(level: number, d: TalentData = talentData): boolean {
  return d.unlockLevel > 0 && level >= d.unlockLevel;
}

/**
 * Tổng điểm Thiên Phú của tướng cấp level đã qua breaks mốc đột phá (bỏ trống thì suy từ cấp theo progression.json). Chưa mở
 * là 0. Mốc đột phá tính từ lúc mở: bỏ các mốc trước cấp unlockLevel.
 */
export function talentPoints(level: number, breaks: number = talentBreaks(level), d: TalentData = talentData): number {
  if (!talentUnlocked(level, d)) return 0;
  const before = talentBreaks(d.unlockLevel);
  const raw = d.pointsPerLevel * (level - d.unlockLevel) + d.pointsPerBreak * Math.max(0, breaks - before);
  return Math.max(0, Math.floor(raw + 1e-9));
}

/** Nút id trong cây của vai role, kèm nhánh và tầng (0 là tầng đầu); không có thì null. */
export function talentNode(role: string, id: string, d: TalentData = talentData): { node: TalentNodeDef; branch: TalentBranchDef; tier: number } | null {
  const tree = talentTreeOf(role, d);
  if (!tree) return null;
  for (const branch of tree.branches) {
    const tier = branch.nodes.findIndex(n => n.id === id);
    if (tier >= 0) return { node: branch.nodes[tier]!, branch, tier };
  }
  return null;
}

/** Điểm đã tiêu cho các nút picks của vai role (nút lạ không tính). */
export function talentSpent(role: string, picks: readonly string[], d: TalentData = talentData): number {
  let s = 0;
  for (const id of new Set(picks)) s += talentNode(role, id, d)?.node.cost ?? 0;
  return s;
}

/**
 * Kiểm chọn thêm nút node cho tướng vai role đang có picks và tổng points điểm: trả lý do không được, null là được. Luật: nút có
 * trong cây của vai, chưa chọn, đủ nút yêu cầu, điểm còn lại (points trừ điểm đã tiêu) đủ giá.
 */
export function talentCanPick(role: string, picks: readonly string[], node: string, points: number, d: TalentData = talentData): string | null {
  const found = talentNode(role, node, d);
  if (!found) return `Nút ${node} không có trong cây Thiên Phú của vai ${role}`;
  if (picks.includes(node)) return 'Nút này đã học rồi';
  const missing = (found.node.requires ?? []).filter(r => !picks.includes(r));
  if (missing.length) return 'Cần học nút trước trong nhánh';
  const left = points - talentSpent(role, picks, d);
  if (found.node.cost > left) return `Thiếu điểm Thiên Phú: cần ${found.node.cost}, còn ${Math.max(0, left)}`;
  return null;
}

/** Hiệu ứng cộng dồn của các nút picks (nút lạ hay trùng bỏ qua), theo thứ tự nhánh rồi tầng để kết quả không phụ thuộc thứ tự chọn. */
export function talentEffect(role: string, picks: readonly string[], d: TalentData = talentData): { bonus: Bonus[]; passives: PassiveEffect[] } {
  const bonus: Bonus[] = [];
  const passives: PassiveEffect[] = [];
  const tree = talentTreeOf(role, d);
  if (!tree || picks.length === 0) return { bonus, passives };
  const set = new Set(picks);
  for (const b of tree.branches) {
    for (const n of b.nodes) {
      if (!set.has(n.id)) continue;
      if (n.bonus) bonus.push(...n.bonus);
      if (n.passives) passives.push(...n.passives);
    }
  }
  return { bonus, passives };
}

/** Tổng điểm để học hết cây của vai role (cả 3 nhánh). */
export function talentTreeCost(role: string, d: TalentData = talentData): number {
  const tree = talentTreeOf(role, d);
  return tree ? tree.branches.reduce((s, b) => s + b.nodes.reduce((t, n) => t + n.cost, 0), 0) : 0;
}

/** Điểm tối đa một tướng có được (cấp trần của sao cao nhất trong progression.json). */
export function talentMaxPoints(d: TalentData = talentData): number {
  const caps = progression.levelCapByStar;
  return talentPoints(caps[caps.length - 1]!, undefined, d);
}

// Chữ

export interface TalentText {
  /** Tên cây và câu giới thiệu theo nhóm vai. */
  trees: Record<string, { name: string; desc: string }>;
  /** Tên nhánh và câu giới thiệu. */
  branches: Record<string, { name: string; desc: string }>;
  /** Tên nút và mô tả (có số khớp hiệu ứng). */
  nodes: Record<string, { name: string; desc: string }>;
}

export const talentText = talentsTextJson as unknown as TalentText & { $comment?: string };

/** Chữ của cây (nhóm vai), nhánh hay nút theo id; chưa viết thì trả id làm tên, mô tả rỗng. */
export function talentTextOf(kind: 'tree' | 'branch' | 'node', id: string): { name: string; desc: string } {
  const src = kind === 'tree' ? talentText.trees : kind === 'branch' ? talentText.branches : talentText.nodes;
  return src[id] ?? { name: id, desc: '' };
}

/**
 * Kiểm tra talents.json (và chữ); trả danh sách lỗi, rỗng là hợp lệ. roles là danh sách vai phải có cây (bỏ trống là 7 vai của
 * sim). Luật: cấp mở là mốc đột phá cuối, điểm dương; mỗi vai ra một cây có thật; mỗi cây 3 nhánh, mỗi nhánh 4 tới 5 nút; id nút
 * không trùng trong mọi cây; nút yêu cầu tồn tại, cùng nhánh, đứng trước (không vòng); giá nguyên dương; nút có hiệu ứng; Bonus
 * hợp lệ; nội tại không dùng loại chỉ số tĩnh; một nhánh đầy không vượt điểm tối đa, cả cây thì vượt (không học hết được).
 */
export function validateTalents(
  d: TalentData = talentData,
  roles: readonly string[] = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'] satisfies Role[],
  text: TalentText | null = talentText
): string[] {
  const errs: string[] = [];
  const p = progression;
  const topCap = p.levelCapByStar[p.levelCapByStar.length - 1]!;
  const lastBreak = Math.floor((topCap - 1) / p.breakthrough.every) * p.breakthrough.every;
  if (d.unlockLevel !== lastBreak) errs.push(`unlockLevel ${d.unlockLevel} phải là mốc đột phá cuối ${lastBreak}`);
  if (!(d.pointsPerLevel > 0)) errs.push('pointsPerLevel phải dương');
  if (!(d.pointsPerBreak >= 0)) errs.push('pointsPerBreak không được âm');
  for (const r of roles) if (!talentGroupOf(r, d)) errs.push(`vai ${r} không có cây Thiên Phú`);
  for (const [r, g] of Object.entries(d.roles)) if (!d.trees[g]) errs.push(`vai ${r} trỏ tới cây lạ ${g}`);
  const max = talentPoints(topCap, undefined, d);
  const STATIC: ReadonlySet<string> = new Set(['selfStat', 'allyStat', 'statPerOtherFaction', 'rowBonus', 'withAlly', 'factionAllyStat']);
  const STATS: ReadonlySet<string> = new Set(['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain']);
  const seenNode = new Set<string>();
  const seenBranch = new Set<string>();
  for (const [g, tree] of Object.entries(d.trees)) {
    if (tree.branches.length !== 3) errs.push(`cây ${g} cần 3 nhánh, có ${tree.branches.length}`);
    if (text && !text.trees[g]) errs.push(`cây ${g} thiếu chữ`);
    let total = 0;
    for (const b of tree.branches) {
      if (seenBranch.has(b.id)) errs.push(`nhánh ${b.id} trùng id`);
      seenBranch.add(b.id);
      if (text && !text.branches[b.id]) errs.push(`nhánh ${b.id} thiếu chữ`);
      if (b.nodes.length < 4 || b.nodes.length > 5) errs.push(`nhánh ${b.id} cần 4 tới 5 nút, có ${b.nodes.length}`);
      const before = new Set<string>();
      let branchCost = 0;
      b.nodes.forEach((n, i) => {
        const at = `nút ${n.id}`;
        if (seenNode.has(n.id)) errs.push(`${at} trùng id`);
        seenNode.add(n.id);
        if (text && !text.nodes[n.id]) errs.push(`${at} thiếu chữ`);
        if (!(Number.isInteger(n.cost) && n.cost > 0)) errs.push(`${at}: giá ${n.cost} phải nguyên dương`);
        branchCost += n.cost;
        const req = n.requires ?? [];
        if (i === 0 && req.length) errs.push(`${at}: nút gốc không được yêu cầu nút khác`);
        if (i > 0 && !req.length) errs.push(`${at}: thiếu nút yêu cầu (tầng ${i + 1})`);
        for (const r of req) if (!before.has(r)) errs.push(`${at}: nút yêu cầu ${r} không đứng trước trong nhánh ${b.id}`);
        if (!(n.bonus?.length || n.passives?.length)) errs.push(`${at}: không có hiệu ứng`);
        for (const x of n.bonus ?? []) {
          if (!STATS.has(x.stat)) errs.push(`${at}: chỉ số lạ ${x.stat}`);
          if (!(Number.isFinite(x.value) && x.value > 0 && x.value <= 0.2)) errs.push(`${at}: ${x.stat} ${x.value} phải trong (0; 0,2]`);
        }
        for (const ps of n.passives ?? []) if (STATIC.has(ps.kind)) errs.push(`${at}: nội tại ${ps.kind} là chỉ số tĩnh, sim không đọc từ UnitInput`);
        before.add(n.id);
      });
      if (branchCost > max) errs.push(`nhánh ${b.id} tốn ${branchCost} điểm, quá điểm tối đa ${max}`);
      total += branchCost;
    }
    if (total <= max) errs.push(`cây ${g} tốn ${total} điểm, học hết được bằng ${max} điểm tối đa (phải chọn đường)`);
  }
  return errs;
}
