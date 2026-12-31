// Thẻ một đề trong danh sách: bên trái là hình đội giữ đề thu nhỏ, bên phải tên đề, tác giả, điểm chấm.
import type { ReactNode } from 'react';
import type { Slot, UgcItem } from '@nxt/core';
import { ugcTitleText } from '@nxt/data';
import { t } from '../../../i18n';
import { Portrait } from '../ui';
import { ugcArt } from './art';

export const point = (n: number): string => n.toFixed(1).replace('.', ',');
export const authorOf = (i: UgcItem): string => (i.own ? t('ugc.card.me') : i.owner.name ? t('ugc.card.by', { name: i.owner.name }) : t('ugc.card.gone'));

export function MiniBoard({ slots }: { slots: readonly Slot[] }) {
  return (
    <span className="ug-mini" aria-hidden>
      {[6, 7, 8, 3, 4, 5, 0, 1, 2].map(cell => {
        const id = slots.find(s => s.cell === cell)?.heroId;
        return <span key={cell}>{id && <Portrait heroId={id} flip className="h-full w-full rounded-[5px] border" />}</span>;
      })}
    </span>
  );
}

export function Scores({ item }: { item: UgcItem }) {
  return (
    <span className="ug-scores">
      <span>{item.players ? t('ugc.card.players', { n: item.players }) : t('ugc.card.fresh')}</span>
      {item.fun > 0
        ? <><span>{t('ugc.card.fun', { n: point(item.fun) })}</span><span>{t('ugc.card.hard', { n: point(item.hard) })}</span></>
        : item.players > 0 && <span>{t('ugc.card.norate')}</span>}
    </span>
  );
}

export function UgcCard({ item, onOpen, plain, children }: { item: UgcItem; onOpen?: () => void; /** Mục toàn Đề Tuyển thì khỏi dán nhãn từng đề. */ plain?: boolean; children?: ReactNode }) {
  const picked = item.picked && !plain;
  const mark = item.state !== 'open' ? item.state : item.solved ? 'solved' : '';
  const body = (
    <>
      <MiniBoard slots={item.defense} />
      <span className="ug-card-text">
        <b className="font-brush">{ugcTitleText(item.title)}</b>
        <span className="ug-by">{authorOf(item)}</span>
        <Scores item={item} />
        {(mark || picked) && (
          <span className="ug-marks">
            {picked && <em className="is-pick">{ugcArt.seal && <img src={ugcArt.seal} alt="" width={18} height={18} />}{t('ugc.card.picked')}</em>}
            {mark && <em className={`is-${mark}`}>{t(`ugc.card.${mark}`)}</em>}
          </span>
        )}
      </span>
    </>
  );
  return (
    <article className="ug-card paper" data-testid={`ugc-item-${item.id}`}>
      {onOpen ? <button type="button" className="ug-card-main" onClick={onOpen}>{body}</button> : <div className="ug-card-main">{body}</div>}
      {children}
    </article>
  );
}
