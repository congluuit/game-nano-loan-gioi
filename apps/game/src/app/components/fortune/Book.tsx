// Sổ quẻ: 60 quẻ thường và 20 quẻ Tết, chạm quẻ đã gặp để đọc lại.
import { useState } from 'react';
import type { FortuneView } from '@nxt/core';
import { fortuneData, fortuneText, itemDef } from '@nxt/data';
import { t } from '../../../i18n';
import { Button, Modal, uiSfx } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { RANK_COLOR, SlipCard } from './SlipCard';

export function Book({ view }: { view: FortuneView }) {
  const [tet, setTet] = useState(view.tetDay > 0);
  const [open, setOpen] = useState<string | null>(null);
  const list = tet ? fortuneData.tetSlips : fortuneData.slips;
  const have = tet ? view.tet : view.book;
  const max = fortuneData.slips.length;
  const prize = fortuneData.bookReward[0]!.item;
  const item = itemDef(prize)?.name ?? prize;
  const full = view.book.length >= max;
  return (
    <div className="ff-book" data-testid="fortune-book">
      <div className="ff-switch" role="tablist">
        {[false, true].map(k => (
          <button key={String(k)} type="button" role="tab" aria-selected={tet === k} className={tet === k ? 'is-on' : ''}
            data-testid={k ? 'fortune-book-tet' : 'fortune-book-normal'} onClick={() => { uiSfx(); setTet(k); }}>
            {t(k ? 'fortune.ui.book.tet' : 'fortune.ui.book.normal')}{' '}
            <span className="num">{t('fortune.ui.book.count', { n: (k ? view.tet : view.book).length, max: (k ? fortuneData.tetSlips : fortuneData.slips).length })}</span>
          </button>
        ))}
      </div>
      {tet ? <p className="ff-book-note">{t('fortune.ui.book.tetNote', { n: fortuneData.tet.days })}</p> : (
        <div className="ff-book-prize">
          <ItemIcon item={prize} size={40} />
          <p>
            <b>{t(full ? 'fortune.ui.book.owned' : 'fortune.ui.book.reward', { max, item })}</b>
            {!full && <span>{view.toOnlyNew > 0 ? t('fortune.ui.book.later', { n: view.toOnlyNew }) : t('fortune.ui.book.now')}</span>}
          </p>
        </div>
      )}
      <div className="ff-grid">
        {list.map(s => {
          const got = have.includes(s.id);
          const name = fortuneText.slips[s.id]!.name;
          return (
            <button key={s.id} type="button" className={`ff-cell ${got ? 'is-got' : ''}`} disabled={!got} data-testid={`fortune-slip-${s.id}`}
              aria-label={got ? t('fortune.ui.book.open', { name }) : t('fortune.ui.book.unknown')} onClick={() => { uiSfx(); setOpen(s.id); }}>
              <span className="ff-cell-no num">{Number(s.id.slice(1))}</span>
              {got && <span className="ff-cell-name">{name}</span>}
              {got && <span className="ff-cell-rank" style={{ background: RANK_COLOR[s.rank] }}>{fortuneText.ranks[s.rank]}</span>}
            </button>
          );
        })}
      </div>
      {open && (
        <Modal onClose={() => setOpen(null)} testId="fortune-read">
          <SlipCard id={open} />
          <div className="mt-3 flex justify-center"><Button sfx="back" onClick={() => setOpen(null)} data-testid="fortune-read-close">Đóng</Button></div>
        </Modal>
      )}
    </div>
  );
}
