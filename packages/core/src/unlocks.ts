// Mở khóa tính năng theo ải đã qua. Số liệu ở @nxt/data unlocks.json; màn hình chỉ gọi các hàm ở đây.
import { stageDef } from '@nxt/data';
import type { FeatureId, UnlockDef } from '@nxt/data';
import type { GameContent } from './ctx';
import type { PlayerState } from './state';

/** Ải phải qua để mở tính năng (0 là mở sẵn). Tính năng không có trong unlocks.json coi như mở sẵn. */
export function unlockStage(feature: FeatureId, content: GameContent): number {
  return content.unlocks.features.find(f => f.id === feature)?.stage ?? 0;
}

export function isUnlocked(feature: FeatureId, state: PlayerState, content: GameContent): boolean {
  const f = content.unlocks.features.find(x => x.id === feature);
  if (!f || state.campaign.cleared >= f.stage) return true;
  return f.keepBanner !== undefined && (state.gacha.pulls[f.keepBanner] ?? 0) > 0;
}

/** Chữ khóa cho nút: "Mở ở ải 1-10". Tính năng mở sẵn thì rỗng. */
export function unlockLabel(feature: FeatureId, content: GameContent): string {
  const stage = unlockStage(feature, content);
  return stage > 0 ? `Mở ở ải ${stageDef(stage).label}` : '';
}

/** Tính năng vừa mở khi cleared đi từ before lên after (thông báo sau khi thắng ải), theo thứ tự trong unlocks.json. */
export function newlyUnlocked(before: number, after: number, content: GameContent): UnlockDef[] {
  return content.unlocks.features.filter(f => f.stage > before && f.stage <= after);
}
