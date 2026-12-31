// Thẻ quẻ: hạng, tên, hai câu thơ, lời giải. Vẽ được cả lên canvas để chia sẻ (drawSlip).
import type { CSSProperties } from 'react';
import { fortuneSlip, fortuneText } from '@nxt/data';
import type { FortuneRank } from '@nxt/data';
import { t } from '../../../i18n';
import { CARD_INK, CARD_PAPER, cardFont, cardLines, cardText, loadCardFonts, loadCardImage } from '../shareCard';
import type { CardArea } from '../shareCard';
import { fortuneArt } from './art';

/** Màu viền và màu triện của từng hạng, trầm để đi với nền Sơn Thủy. */
export const RANK_COLOR: Record<FortuneRank, string> = {
  dai_cat: '#1d6150', cat: '#456b45', binh: '#5c5a50', hung: '#3f566b', dai_hung: '#6f2a22'
};

export const slipNo = (id: string): string => t(id.startsWith('t') ? 'fortune.ui.slipTet' : 'fortune.ui.slipNo', { n: Number(id.slice(1)) });

export function RankSeal({ rank }: { rank: FortuneRank }) {
  return <span className="ff-seal font-brush" style={{ background: RANK_COLOR[rank] }}>{fortuneText.ranks[rank]}</span>;
}

export function SlipCard({ id, fresh, flip }: { id: string; fresh?: boolean; flip?: boolean }) {
  const rank = fortuneSlip(id)!.rank;
  const s = fortuneText.slips[id]!;
  const art = fortuneArt.card(rank);
  return (
    <article className={`ff-card ${flip ? 'is-flip' : ''} ${art ? 'has-art' : ''}`} data-testid="fortune-card" data-rank={rank}
      style={{ '--ff-rank': RANK_COLOR[rank], ...(art ? { backgroundImage: `url("${art}")` } : {}) } as CSSProperties}>
      <p className="ff-card-no">{slipNo(id)}{fresh && <b>{t('fortune.ui.isNew')}</b>}</p>
      <RankSeal rank={rank} />
      <h2 className="ff-card-name font-brush">{s.name}</h2>
      <p className="ff-poem">{s.poem.map(l => <span key={l}>{l}</span>)}</p>
      <p className="ff-note">{s.note}</p>
      {flip && fortuneArt.back && <i className="ff-card-back" style={{ backgroundImage: `url("${fortuneArt.back}")` }} aria-hidden />}
    </article>
  );
}

export async function drawSlip(ctx: CanvasRenderingContext2D, a: CardArea, id: string): Promise<void> {
  const rank = fortuneSlip(id)!.rank;
  const s = fortuneText.slips[id]!;
  const path = fortuneArt.cardPath(rank);
  const [im] = await Promise.all([path ? loadCardImage(path) : null, loadCardFonts(`${s.name}${s.poem.join('')}${s.note}${fortuneText.ranks[rank]}${slipNo(id)}`)]);
  const w = Math.min(a.w, a.h * 0.78), x = a.x + (a.w - w) / 2, cx = x + w / 2;
  if (im) ctx.drawImage(im, x, a.y, w, a.h);
  else {
    ctx.fillStyle = CARD_INK;
    ctx.beginPath(); ctx.roundRect(x, a.y, w, a.h, 34); ctx.fill();
    ctx.fillStyle = RANK_COLOR[rank];
    ctx.beginPath(); ctx.roundRect(x + 8, a.y + 8, w - 16, a.h - 16, 28); ctx.fill();
    ctx.fillStyle = CARD_PAPER;
    ctx.beginPath(); ctx.roundRect(x + 30, a.y + 30, w - 60, a.h - 60, 14); ctx.fill();
  }
  const y = (k: number) => a.y + a.h * k;
  const maxW = w * 0.76;
  cardText(ctx, slipNo(id), cx, y(0.12), { px: 34, maxW });
  ctx.fillStyle = RANK_COLOR[rank];
  ctx.fillRect(cx - 150, y(0.17), 300, 92);
  cardText(ctx, fortuneText.ranks[rank], cx, y(0.17) + 48, { px: 64, maxW: 270, font: 'brush', color: CARD_PAPER });
  cardText(ctx, s.name, cx, y(0.36), { px: 78, maxW, font: 'brush' });
  s.poem.forEach((l, i) => cardText(ctx, l, cx, y(0.49) + i * 58, { px: 40, maxW }));
  ctx.font = cardFont(34);
  cardLines(ctx, s.note, maxW).forEach((l, i) => cardText(ctx, l, cx, y(0.68) + i * 46, { px: 34, maxW, color: '#46554f' }));
}
