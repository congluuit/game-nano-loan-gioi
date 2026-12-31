// Thẻ "Việc tiếp theo" ở màn Nhà (người mới): Việc Công Ty hiện tại (company_tasks.json, tab Việc Công Ty của
// màn Nhiệm vụ) kèm tiến độ, có từ ải 0. Theo: không khung giấy, dải mực mảnh viết thẳng lên tranh, icon đích bên
// trái, nút tròn bên phải thay nút chữ (mũi tên là Đi, rương vàng là Nhận). Chạm thân thẻ mở tab Việc Công Ty khi Nhiệm vụ đã mở.
// Đích home (nhận treo máy) mở hộp rương ngay ở màn Nhà (onChest). Hết việc thì ẩn thẻ.
import { defaultContent, isUnlocked, questBoard } from '@nxt/core';
import { questDesc, questTextOf } from '@nxt/data';
import type { QuestGoto } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { goQuest } from '../screens/Quests';
import { GameIcon } from './GameIcon';
import type { GameIconId } from './GameIcon';
import { uiSfx } from './ui';
import { flyReward } from '../screens/flyReward';
import { assetUrl } from '../../assets/url';
import './next-task.css';

const ICON: Partial<Record<QuestGoto, GameIconId>> = {
  campaign: 'campaign', heroes: 'nav_heroes', summon: 'nav_summon', formation: 'nav_formation', equipment: 'equipment',
  home: 'bag', codex: 'codex', mail: 'mail', dungeon: 'dungeons', shop: 'shop', tower: 'tower', puzzle: 'puzzle', gate: 'gate',
  arena: 'arena', boss: 'boss', login: 'login'
};

export function NextTask({ notify, onChest }: { notify: (text: string) => void; onChest: () => void }) {
  const state = useGame(s => s.state);
  const gc = defaultContent();
  const board = questBoard(state, { now: gameNow(), content: gc }).company;
  const def = board.def;
  if (!def) return null;
  const text = questTextOf('company', def.id);
  const target = board.waitChapter ? 'campaign' : def.goto;
  const pct = Math.max(0, Math.min(1, board.progress / Math.max(1, board.target)));

  const claim = (el: Element | null) => {
    const r = useGame.getState().dispatch({ kind: 'claim_company' });
    if (!r.ok) { uiSfx('back'); notify(r.error); return; }
    flyReward(el, r.result.reward);
    useGame.getState().showReward(r.result.reward, r.result.equips);
  };
  const openList = () => {
    if (!isUnlocked('quests', state, gc)) return;
    useGame.getState().go('quests');
  };

  return (
    <div className={`nt-card ${board.ready ? 'is-ready' : ''}`} data-testid="next-task" data-task={def.id}>
      <button type="button" className="nt-body" onClick={openList} data-testid="next-task-open">
        <GameIcon id={ICON[target ?? 'campaign'] ?? 'quests'} size={30} />
        <span className="nt-text">
          <span className="nt-name">{text.name}</span>
          <span className="nt-desc">{board.waitChapter ? `Mở khi tới chương ${def.chapter}` : questDesc(text.desc, def.target)}</span>
          {!board.waitChapter && (
            <span className="nt-bar"><span style={{ transform: `scaleX(${pct.toFixed(3)})` }} /><b className="num">{board.progress}/{board.target}</b></span>
          )}
        </span>
      </button>
      {board.ready ? (
        <button type="button" className="nt-knob is-claim" aria-label="Nhận" data-testid="next-task-claim"
          onClick={e => claim(e.currentTarget)}>
          <img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} />
        </button>
      ) : (
        <button type="button" className="nt-knob" aria-label="Đi" data-testid="next-task-go"
          onClick={() => goQuest(target, notify, onChest)}>
          <span className="nt-arrow" />
        </button>
      )}
    </div>
  );
}
