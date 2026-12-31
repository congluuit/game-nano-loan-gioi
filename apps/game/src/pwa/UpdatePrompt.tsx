// Thanh "Bản mới, tải lại". Session chính gắn <UpdatePrompt /> một lần trong App.tsx (trong khung
// game 390 px). Ẩn khi đang ở màn trận (không cắt ngang trận), rời trận thì hiện lại. Bấm thì áp bản mới và tải lại.
import { useGame } from '../app/store';
import { JadeButton } from '../app/components/GameButtons';
import { applyUpdate } from './register';
import { usePwaState } from './state';
import './update-prompt.css';

export interface UpdatePromptProps {
  /** Ép hiện để chụp ảnh hay xem trong lab, bỏ qua trạng thái service worker. */
  forceShow?: boolean;
}

export function UpdatePrompt({ forceShow }: UpdatePromptProps) {
  const { needRefresh, updating } = usePwaState();
  const battle = useGame(s => s.screen === 'battle');
  if (!(needRefresh || forceShow) || battle) return null;
  return (
    <div className="pwa-update" role="status" data-testid="pwa-update">
      <span className="pwa-update-text">{updating ? 'Đang tải bản mới' : 'Có bản mới'}</span>
      <JadeButton size="sm" className="pwa-update-btn" onClick={applyUpdate} disabled={updating} data-testid="pwa-update-btn">Bản mới, tải lại</JadeButton>
    </div>
  );
}
