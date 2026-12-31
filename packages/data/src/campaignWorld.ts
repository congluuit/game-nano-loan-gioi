// Chiến dịch tiểu thế giới (16): mỗi chương một tranh 780x1040 (public/ui/world/chNN.webp), 30 ải
// gộp thành 10 mốc nằm trên đường mòn vẽ trong tranh. Tọa độ là phần trăm của tranh (x từ trái, y từ trên). Mốc k (1 đến 10) gồm
// ải 3k-2 đến 3k của chương; mốc 10 là công trình boss chương, mốc chứa boss nhỏ (ải 10, 20) là 'mini'.
// chest: chỗ treo rương chương trên tranh. stand: lối vào đường mòn ở mép dưới tranh; con rối tướng đầu đội đi từ đây tới mốc 1
// khi vừa qua boss chương trước (đang đi thì con rối đứng cạnh mốc hiện tại, qua hết chương thì đứng cạnh công trình boss). Đặt tọa độ bằng lab apps/game/src/ui-lab/world.html, áp bằng node tools/world/apply.mjs <file.json>.
import worldJson from './campaign_world.json';

export type WorldNodeKind = 'camp' | 'mini' | 'boss';

export interface WorldPoint { x: number; y: number }

export interface WorldNode extends WorldPoint {
  kind: WorldNodeKind;
  /** Bề ngang vùng chạm, phần trăm tranh (bỏ trống: theo kind). */
  w?: number;
}

export interface WorldChapter {
  id: number;
  /** Đường dẫn tranh trong public (không có dấu / đầu). */
  art: string;
  nodes: WorldNode[];
  chest: WorldPoint;
  stand: WorldPoint;
}

export interface CampaignWorldData { chapters: WorldChapter[] }

/** Số mốc mỗi chương và số ải mỗi mốc. */
export const WORLD_NODES = 10;
export const STAGES_PER_NODE = 3;

export const campaignWorld = worldJson as unknown as CampaignWorldData;

const byId = new Map(campaignWorld.chapters.map(c => [c.id, c]));

/** Tranh và mốc của chương id (undefined khi chưa có). */
export function worldChapter(id: number): WorldChapter | undefined {
  return byId.get(id);
}

/** Mốc (1 đến 10) chứa ải thứ idx (1 đến 30) của chương. */
export function worldNodeOf(idx: number): number {
  return Math.min(WORLD_NODES, Math.max(1, Math.ceil(idx / STAGES_PER_NODE)));
}

/** Ba ải (số thứ tự trong chương, 1 đến 30) của mốc k. */
export function worldNodeStages(k: number): number[] {
  const a = (k - 1) * STAGES_PER_NODE + 1;
  return [a, a + 1, a + 2];
}

const inPct = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Kiểm dữ liệu: đủ chapterCount chương (id 1..n, không trùng), mỗi chương đủ 10 mốc, mốc 10 là boss và chỉ mốc 10, mốc chứa ải
 * boss nhỏ (bossEvery) là mini, tọa độ trong 0..100. Trả danh sách lỗi (rỗng là hợp lệ).
 */
export function validateCampaignWorld(d: CampaignWorldData, chapterCount: number, stagesPerChapter = 30, bossEvery = 10): string[] {
  const errors: string[] = [];
  if (d.chapters.length !== chapterCount) errors.push(`cần ${chapterCount} chương, có ${d.chapters.length}`);
  const seen = new Set<number>();
  const miniNodes = new Set<number>();
  for (let i = bossEvery; i < stagesPerChapter; i += bossEvery) miniNodes.add(worldNodeOf(i));
  for (const c of d.chapters) {
    const at = `chương ${c.id}`;
    if (seen.has(c.id)) errors.push(`${at}: trùng id`);
    seen.add(c.id);
    if (!(c.id >= 1 && c.id <= chapterCount)) errors.push(`${at}: id ngoài khoảng`);
    if (typeof c.art !== 'string' || !/^ui\/world\/ch\d{2}\.webp$/.test(c.art)) errors.push(`${at}: art phải dạng ui/world/chNN.webp`);
    if (!Array.isArray(c.nodes) || c.nodes.length !== WORLD_NODES) {
      errors.push(`${at}: cần ${WORLD_NODES} mốc`);
      continue;
    }
    c.nodes.forEach((n, i) => {
      const k = i + 1;
      if (!inPct(n.x) || !inPct(n.y)) errors.push(`${at} mốc ${k}: tọa độ ngoài 0..100`);
      const want: WorldNodeKind = k === WORLD_NODES ? 'boss' : miniNodes.has(k) ? 'mini' : 'camp';
      if (n.kind !== want) errors.push(`${at} mốc ${k}: kind phải là ${want}`);
      if (n.w !== undefined && !(n.w > 0 && n.w <= 60)) errors.push(`${at} mốc ${k}: w ngoài 0..60`);
    });
    for (const [name, p] of [['chest', c.chest], ['stand', c.stand]] as const) {
      if (!p || !inPct(p.x) || !inPct(p.y)) errors.push(`${at}: ${name} thiếu hoặc ngoài 0..100`);
    }
  }
  return errors;
}
