// Ảnh thẻ chia sẻ một đề: đội giữ đề đứng đúng ô, rổ tướng cho người giải bên dưới.
import type { UgcItem } from '@nxt/core';
import { ugcTitleText } from '@nxt/data';
import { t } from '../../../i18n';
import { CARD_INK, CARD_PAPER, CARD_SON, cardText, drawCover, drawShareCard, loadCardImage } from '../shareCard';
import { heroName } from './Board';

export async function ugcCard(item: UgcItem, by: string): Promise<HTMLCanvasElement> {
  const thumb = (id: string) => loadCardImage(`/ui/card-thumbs/${id}.webp`);
  const [foes, basket] = await Promise.all([Promise.all(item.defense.map(s => thumb(s.heroId))), Promise.all(item.basket.map(thumb))]);
  return drawShareCard({
    title: ugcTitleText(item.title), subtitle: t('ugc.share.subtitle', { name: by }), footer: t('ugc.share.footer'),
    draw: (ctx, a) => {
      const tile = (x: number, y: number, w: number, h: number, art: HTMLImageElement | null, name: string) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 18);
        ctx.fillStyle = name ? CARD_INK : 'rgb(28 40 38 / 0.08)';
        ctx.fill();
        if (name) {
          ctx.save();
          ctx.clip();
          if (art) drawCover(ctx, art, { x, y, w, h }, 0.2);
          ctx.fillStyle = 'rgb(28 40 38 / 0.82)';
          ctx.fillRect(x, y + h - 40, w, 40);
          ctx.restore();
          cardText(ctx, name, x + w / 2, y + h - 19, { px: 26, maxW: w - 14, color: CARD_PAPER });
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 18);
        }
        ctx.lineWidth = name ? 5 : 3;
        ctx.strokeStyle = name ? CARD_INK : 'rgb(28 40 38 / 0.3)';
        ctx.stroke();
      };
      const gap = 14, foeH = a.h * 0.6, cw = (a.w - gap * 2) / 3, ch = (foeH - gap * 2) / 3;
      for (let i = 0; i < 9; i++) {
        const cell = (2 - Math.floor(i / 3)) * 3 + (i % 3), k = item.defense.findIndex(s => s.cell === cell);
        tile(a.x + (i % 3) * (cw + gap), a.y + Math.floor(i / 3) * (ch + gap), cw, ch, foes[k] ?? null, k < 0 ? '' : heroName(item.defense[k]!.heroId));
      }
      const callY = a.y + foeH + 44;
      cardText(ctx, t('ugc.share.make'), a.x + a.w / 2, callY, { px: 50, maxW: a.w, font: 'brush', color: CARD_SON });
      const n = item.basket.length, bw = (a.w - 10 * (n / 2 - 1)) / (n / 2), top = callY + 42, bh = (a.y + a.h - top - 10) / 2;
      item.basket.forEach((id, i) => tile(a.x + (i % (n / 2)) * (bw + 10), top + Math.floor(i / (n / 2)) * (bh + 10), bw, bh, basket[i] ?? null, heroName(id)));
    }
  });
}
