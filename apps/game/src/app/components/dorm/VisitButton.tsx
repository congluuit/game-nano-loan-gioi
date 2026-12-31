// Lối sang nhà người khác từ hồ sơ bạn và bảng thành viên bang; chưa mở Khu Tập Thể thì không hiện.
import { defaultContent, isUnlocked } from '@nxt/core';
import { t } from '../../../i18n';
import { selState, useGame } from '../../store';
import { Button } from '../kit';

export function VisitButton({ id, name }: { id: string; name: string }) {
  if (!isUnlocked('dorm', useGame(selState), defaultContent())) return null;
  return <Button tone="ngoc" block onClick={() => useGame.getState().openDormVisit(id, name)} data-testid="dorm-visit-open">{t('dorm.visit.open')}</Button>;
}
