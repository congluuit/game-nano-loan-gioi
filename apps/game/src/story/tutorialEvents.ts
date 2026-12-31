// Kênh sự kiện cho tutorial: màn hình phát (trận xong, đặt tướng, nhận rương), TutorialHost nghe và sang bước.
// Không có ai nghe (tutorial đã xong) thì phát cũng không sao.
import type { LoseReason } from '../minigame/types';

export type TutorialEvent =
  | { kind: 'minigame_demo_end' }
  | { kind: 'minigame'; won: boolean; reason?: LoseReason }
  | { kind: 'battle'; stage: string; win: boolean }
  | { kind: 'formation'; action: 'place' | 'formationLit' | 'confirm' }
  | { kind: 'idle'; action: 'claim' }
  | { kind: 'hero'; action: 'level_up' };

type Listener = (e: TutorialEvent) => void;
const listeners = new Set<Listener>();

export function tutorialEvent(e: TutorialEvent) {
  for (const l of [...listeners]) l(e);
}

export function onTutorialEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
