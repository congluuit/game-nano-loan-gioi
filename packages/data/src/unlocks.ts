// Mở khóa tính năng theo tiến độ chiến dịch: tính năng mở khi đã qua ải `stage` (0 là mở sẵn).
// Số liệu ở unlocks.json; luật kiểm tra (isUnlocked) ở @nxt/core unlocks.ts. Tính năng của phase sau khai sẵn để màn Nhà
// hiện "Mở ở ải X" và để chỉnh nhịp mở.
import unlocksJson from './unlocks.json';

export type FeatureId =
  | 'campaign' | 'formation' | 'heroes' | 'idle' | 'summon' | 'codex' | 'equipment' | 'idle_quick' | 'idle_ad'
  | 'mail' | 'login' | 'quests' | 'shop'
  | 'dungeon_gold' | 'puzzle' | 'dungeon_exp' | 'elite' | 'tower' | 'dungeon_forge' | 'expedition' | 'gate' | 'arena'
  | 'resonance' | 'world_boss' | 'tower_faction' | 'artifact'
  | 'events' | 'pass' | 'topup' | 'weekly_banner'
  /** Bạn bè và mượn tướng. */
  | 'friends'
  /** Mê Cung. */
  | 'maze'
  /** Chat thế giới và chat riêng. */
  | 'world_chat'
  /** Bang chiến. */
  | 'guild_war'
  /** Giải Đỉnh Cao tuần (xem, dự đoán; vào giải theo hạng Đấu trường). */
  | 'summit'
  /** Binh Khí Bản Mệnh (Thiên Phú mở theo cấp tướng, không theo ải). */
  | 'weapon'
  /** Linh Thú (mỗi đội mang một con đứng sau sân). */
  | 'pet'
  /** Ải Vô Tận theo mùa (endless.ts), mở khi hết chiến dịch. */
  | 'endless'
  /** Tiệm Vàng Dư (shops.json tiem_vang): chỗ tiêu vàng cuối game. */
  | 'gold_shop'
  /** Mời bạn, Tiệm Meme, Xin Xăm. */
  | 'referral' | 'meme_shop' | 'fortune'
  /** Giải Cân Não. */
  | 'duel'
  /** Ra Đề. */
  | 'ugc'
  /** Chợ Phiên. */
  | 'market'
  /** Khu Tập Thể. */
  | 'dorm';

export interface UnlockDef {
  id: FeatureId;
  /** Mở khi campaign.cleared >= stage. */
  stage: number;
  /** Tên hiện trong thông báo mở khóa. */
  name: string;
  /** Đã quay banner này thì coi như đã mở, để dời stage lên không khóa lại người đang chơi. */
  keepBanner?: string;
}

export interface UnlockData { features: UnlockDef[] }

export const unlockData = unlocksJson as unknown as UnlockData;

export function unlockById(id: FeatureId, d: UnlockData = unlockData): UnlockDef | undefined {
  return d.features.find(f => f.id === id);
}

/** Lỗi dữ liệu mở khóa (rỗng là hợp lệ). maxStage là ải cuối của chiến dịch. */
export function validateUnlocks(d: UnlockData, maxStage: number): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const f of d.features) {
    if (seen.has(f.id)) errors.push(`trùng tính năng ${f.id}`);
    seen.add(f.id);
    if (!(Number.isInteger(f.stage) && f.stage >= 0 && f.stage <= maxStage)) errors.push(`${f.id}: stage ${f.stage} ngoài 0 đến ${maxStage}`);
    if (!f.name) errors.push(`${f.id}: thiếu tên`);
  }
  return errors;
}
