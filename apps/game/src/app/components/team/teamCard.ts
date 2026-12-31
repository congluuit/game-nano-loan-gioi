// Ảnh thẻ đội hình: lưới 3x3 hàng trước ở trên, tướng đứng đúng ô, tên trận pháp, lực chiến, Mã Trận.
import type { Slot } from '@nxt/core';
import { content } from '@nxt/data';
import { t } from '../../../i18n';
import { short } from '../kit';
import { CARD_INK, CARD_PAPER, cardText, drawCover, drawShareCard, loadCardImage } from '../shareCard';

const ROWS = ['Trước', 'Giữa', 'Sau'];

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export async function teamCard(o: { slots: readonly Slot[]; formation: string; power: number; code: string }): Promise<HTMLCanvasElement> {
  const arts = await Promise.all(o.slots.map(s => loadCardImage(`/ui/card-thumbs/${s.heroId}.webp`)));
  return drawShareCard({
    title: t('team_code.card.title'),
    subtitle: t('team_code.card.subtitle', { name: o.formation, power: short(o.power) }),
    footer: t('team_code.card.footer', { code: o.code }),
    draw: (ctx, a) => {
      const gap = 18, lab = 92;
      const cw = (a.w - lab - gap * 2) / 3, ch = (a.h - gap * 2) / 3;
      for (let cell = 0; cell < 9; cell++) {
        const row = Math.floor(cell / 3);
        const x = a.x + lab + (cell % 3) * (cw + gap), y = a.y + row * (ch + gap);
        if (cell % 3 === 0) cardText(ctx, ROWS[row]!, a.x + lab / 2 - 8, y + ch / 2, { px: 34, maxW: lab - 14, font: 'brush', stroke: CARD_PAPER, strokeW: 6 });
        const i = o.slots.findIndex(s => s.cell === cell);
        box(ctx, x, y, cw, ch, 26);
        ctx.fillStyle = i < 0 ? 'rgb(238 241 234 / 0.35)' : CARD_INK;
        ctx.fill();
        if (i >= 0) {
          ctx.save();
          ctx.clip();
          const art = arts[i];
          if (art) drawCover(ctx, art, { x, y, w: cw, h: ch }, 0.2);
          ctx.fillStyle = 'rgb(28 40 38 / 0.82)';
          ctx.fillRect(x, y + ch - 58, cw, 58);
          ctx.restore();
          cardText(ctx, content.heroes[o.slots[i]!.heroId]?.name ?? '', x + cw / 2, y + ch - 28, { px: 34, maxW: cw - 20, color: CARD_PAPER });
          box(ctx, x, y, cw, ch, 26);
        }
        ctx.lineWidth = i < 0 ? 3 : 7;
        ctx.strokeStyle = i < 0 ? 'rgb(28 40 38 / 0.35)' : CARD_INK;
        ctx.stroke();
      }
    }
  });
}
