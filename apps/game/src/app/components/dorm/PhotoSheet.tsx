// Ảnh khu để chia sẻ: khoảng sân đang xem trên thẻ chung của game. Chỉ có hình và điểm Tiện Nghi, không có tên hay mã người chơi.
import { t } from '../../../i18n';
import { drawShareCard } from '../shareCard';
import { ShareCardSheet } from '../ShareCardSheet';
import type { StageHandle } from './Stage';

export function PhotoSheet({ stage, points, onClose }: { stage: StageHandle; points: number; onClose: () => void }) {
  const make = () => drawShareCard({
    title: t('dorm.name'), subtitle: t('dorm.visit.photoSub', { n: points }),
    draw: async (ctx, a) => {
      ctx.drawImage(await stage.snapshot(a.w, a.h), a.x, a.y);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1c2826';
      ctx.strokeRect(a.x, a.y, a.w, a.h);
    }
  });
  return <ShareCardSheet title={t('dorm.visit.photo')} fileName="khu-tap-the" text={t('dorm.visit.photoText')} make={make} onClose={onClose} />;
}
