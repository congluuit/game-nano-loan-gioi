// Nối cảnh chương với tiến độ người chơi: cảnh nào chưa xem thì chiếu, xem rồi thì thôi.
// Dấu đã xem nằm ở state.story.seen của @nxt/core, ghi bằng lệnh mark_seen.
import { CHAPTER_SCENES } from './chapters';
import { NEWBIE_SCENES } from './newbie';
import type { Scene, SceneWhen } from './types';

/** Cảnh của ải `stageLabel` ở thời điểm `when` mà người chơi chưa xem. Đánh lại ải đã xem thì trả rỗng. */
export function pendingScenes(stageLabel: string, when: SceneWhen, seen: readonly string[]): Scene[] {
  const set = new Set(seen);
  return [...CHAPTER_SCENES, ...NEWBIE_SCENES].filter(s => s.stage === stageLabel && s.when === when && !set.has(s.id));
}

/** Số chương của cảnh kết chương (nhãn "3-10" ra 3), dùng cho lệnh claim_chapter_end. */
export function chapterOf(scene: Scene): number {
  return Number(scene.stage.split('-')[0]);
}
