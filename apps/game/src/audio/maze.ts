// Tiếng Mê Cung. Màn Mê Cung và hiệu ứng ở components/maze/fx gọi:
//   mazeSfx.open(kind)        chạm mở một ô trên bản đồ (InkOpenFx tự gọi khi chiếu, trừ khi tắt bằng prop sound={false})
//   mazeSfx.cards(n)          n thẻ di vật lật ra lần lượt (RelicFlipCard tự gọi)
//   mazeSfx.relic(rarity)     chọn xong một di vật; bậc 3 thêm chiêng nhỏ
//   mazeSfx.spring()          vào suối hồi
//   mazeSfx.chest()           mở rương
// Nhạc nền: musicForScreen('maze') trả 'maze' ("Lối Rẽ", music.ts), App.tsx tự đổi khi vào màn.
// Âm sinh bằng code (recipes.ts, nhóm mz_*). Phần thuần (openPlan, cardsPlan, relicPlan) để test và trang thử dùng.
import type { MazeNodeKind } from '@nxt/data';
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);

/** Cao độ nốt đàn tranh khi mở ô (nửa cung so với La 4, Si thứ ngũ cung của nhạc "Lối Rẽ"); ô trận thấp và chắc hơn. */
export const OPEN_STEP: Readonly<Record<MazeNodeKind, number>> = {
  battle: -4, elite: -7, boss: -9, chest: 3, spring: 5, merchant: 1, relic: 8, camp: -2, event: 6
};

export function openPlan(kind: MazeNodeKind): BossStep[] {
  return [{ id: 'mz_open', rate: semis(OPEN_STEP[kind] ?? 0), at: 0 }];
}

/** Khoảng cách giữa hai thẻ lật (giây), khớp RELIC_FLIP_GAP của RelicFlipCard. */
export const CARD_GAP = 0.16;

/** n thẻ lật nối nhau, mỗi thẻ cao hơn thẻ trước hai nửa cung. */
export function cardsPlan(n: number, delay = 0): BossStep[] {
  const k = Math.max(0, Math.min(6, Math.floor(n)));
  return Array.from({ length: k }, (_, i) => ({ id: 'mz_card' as const, rate: semis(i * 2), at: delay + i * CARD_GAP, variant: i % 3 }));
}

/** Nhận di vật: bậc 1 gốc, bậc 2 cao hơn hai nửa cung, bậc 3 thêm chiêng nhỏ. */
export function relicPlan(rarity: number): BossStep[] {
  const r = Math.max(1, Math.min(3, Math.floor(rarity) || 1));
  const plan: BossStep[] = [{ id: 'mz_relic', rate: semis((r - 1) * 2), at: 0 }];
  if (r >= 3) plan.push({ id: 'mz_relic_rare', rate: 1, at: 0.05 });
  return plan;
}

export const mazeSfx = {
  open(kind: MazeNodeKind): () => void { return playBoss(openPlan(kind)); },
  cards(n: number, delay = 0): () => void { return playBoss(cardsPlan(n, delay)); },
  relic(rarity: number): () => void {
    if (rarity >= 3) audio.duckMusic(-3, 1.4);
    return playBoss(relicPlan(rarity));
  },
  spring(): void {
    audio.duckMusic(-2, 1.6);
    audio.play('mz_spring');
  },
  chest(): void { audio.play('mz_chest'); }
};
