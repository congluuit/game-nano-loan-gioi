// Cửa vào của module kịch bản. Màn hình chính chỉ cần import từ đây.
import { CHAPTER_SCENES } from './chapters';
import { NEWBIE_SCENES } from './newbie';
import type { Scene, SceneWhen } from './types';

export * from './types';
export { speaker, isKnownSpeaker } from './speakers';
export type { Speaker } from './speakers';
export { GACHA_SSR_LINES, HERO_BARKS, gachaLine, nextBark } from './barks';
export { CHAPTER_SCENES } from './chapters';
export { NEWBIE_SCENES } from './newbie';
export { TUTORIAL } from './tutorial';
export { DialoguePlayer } from './DialoguePlayer';
export type { DialogueResult } from './DialoguePlayer';
export { pendingScenes, chapterOf } from './progress';
export { MINI_BOSS_LINES, bossLine } from './bossLines';
export { HOLIDAY_BOSS_LINES, holidayBossLine } from './holidayBoss';
export type { HolidayBossLines, HolidayBossMoment } from './holidayBoss';
export { STUNT_END_LINES, STUNT_HOME_LINES, STUNT_TAKEOVER } from './stunt';
export { tutorialEvent, onTutorialEvent } from './tutorialEvents';
export type { TutorialEvent } from './tutorialEvents';
export { TutorialHost } from './TutorialHost';

/**
 * Các cảnh cần chiếu ở một ải, theo thứ tự. `seen` là id cảnh đã xem;
 * cảnh `once` đã xem thì bỏ, cảnh khác vẫn trả về để người chơi tự bấm bỏ qua.
 */
export function scenesFor(stageLabel: string, when: SceneWhen, seen?: ReadonlySet<string>): Scene[] {
  return [...CHAPTER_SCENES, ...NEWBIE_SCENES].filter(s => s.stage === stageLabel && s.when === when && !(s.once && seen?.has(s.id)));
}

export function sceneById(id: string): Scene | undefined {
  return CHAPTER_SCENES.find(s => s.id === id) ?? NEWBIE_SCENES.find(s => s.id === id);
}
