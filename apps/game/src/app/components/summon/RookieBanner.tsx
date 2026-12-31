// Banner Tân Thủ ở màn Chiêu Mộ (lõi ở @nxt/core reducers/rookie.ts, số ở @nxt/data banners.json rookie).
// RookieThumb là mảnh chọn đứng đầu dải banner (chỉ hiện khi rookieView(...).open); chạm mở RookieSheet, tờ giấy trượt từ đáy
// như các sheet khác của màn. Sheet có thẻ banner nói rõ luật (10 tướng giá cost, chắc ít nhất minSsr SSR, quay lại miễn phí
// tới rolls lần tính cả lần đầu, mỗi tài khoản một lần), nút Quay trả phí lần đầu. Có kết quả đang chờ (view.pending) thì hiện
// lưới 10 chân dung viền màu bậc, nhãn Mới theo kho lúc này, kèm hai nút Quay lại (còn N lần) và Chốt kết quả này. Chốt hỏi xác
// nhận một lần; lần quay lại cuối cũng hỏi vì kết quả lần đó tự chốt. Kết quả đã nhận (chốt tay hay tự chốt) trả về màn qua
// onLocked để phát màn lật thẻ như quay thường. Mọi lệnh gọi bằng dispatchAsync vì rookie_roll do máy chủ quay.
// pending nằm trong state nên rời màn rồi quay lại vẫn thấy kết quả cũ; màn Chiêu Mộ tự mở sheet khi có pending.
// data-testid: banner-rookie (mảnh chọn), rookie-sheet, rookie-banner, rookie-roll, rookie-result, rookie-reroll, rookie-lock,
// rookie-last (dòng báo lần cuối), rookie-confirm (nút đồng ý trong hộp hỏi), rookie-confirm-cancel.
import { useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { GachaPull, PlayerState, RookieView } from '@nxt/core';
import { content, itemDef, itemIcon } from '@nxt/data';
import { useGame } from '../../store';
import { Dialog, FitText, Modal, Portrait, fmt, uiSfx } from '../ui';
import type { ToastHandle } from '../ui';
import { CloseButton, JadeButton, SealButton, StoneButton, TagIcon } from '../GameButtons';
import { RedDot } from '../RedDot';
import { RARITY_COLOR } from '../../rarity';
import { assetUrl } from '../../../assets/url';
import { gachaSfx } from '../../../audio/gacha';
import './rookie.css';

const BG_SUMMON = '/ui/cards/bg_summon.webp';

/** Mảnh chọn Tân Thủ ở dải banner: chấm đỏ khi còn chưa quay hoặc đang có kết quả chờ chốt. */
export function RookieThumb({ view, onPick }: { view: RookieView; onPick: () => void }) {
  return (
    <button data-sfx="none" role="tab" aria-selected={false} aria-label="Banner Tân Thủ, nửa giá, mỗi tài khoản một lần"
      data-testid="banner-rookie" className="smn-thumb is-rookie" onClick={() => { uiSfx(); onPick(); }}>
      <img className="smn-thumb-img is-bg" src={assetUrl(BG_SUMMON)} alt="" draggable={false} />
      <span className="rk-thumb-tag">Nửa giá</span>
      <FitText className="smn-thumb-name" min={8}>Tân Thủ</FitText>
      <RedDot className="right-0.5 top-0.5" />
      {view.pending && <span className="sr-only">Đang có kết quả chờ chốt</span>}
    </button>
  );
}

type Ask = 'lock' | 'last';

export function RookieSheet({ view, state, toast, onClose, onLocked }: {
  view: RookieView;
  /** State thật (không phải state giữ lúc lật thẻ) để đếm phù và nhãn Mới. */
  state: PlayerState;
  toast: RefObject<ToastHandle | null>;
  onClose: () => void;
  /** Kết quả đã nhận: màn phát lật thẻ từ state before. auto là lần cuối tự chốt. */
  onLocked: (cards: GachaPull[], before: PlayerState, auto: boolean) => void;
}) {
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** Đổi mỗi lần quay để lưới chạy lại hiệu ứng lật vào. */
  const [rollKey, setRollKey] = useState(0);
  const { def, pending, rerollsLeft } = view;
  const cost = def.cost[0];
  const ticketName = cost ? itemDef(cost.item).name : '';
  const have = cost ? state.items[cost.item] ?? 0 : 0;
  const costText = def.cost.map(c => `${c.qty} ${itemDef(c.item).name}`).join(', ');
  const lastRoll = rerollsLeft === 1;

  const roll = async () => {
    if (busy) return;
    if (!pending && def.cost.some(c => (state.items[c.item] ?? 0) < c.qty)) {
      uiSfx('back');
      toast.current?.show(`Thiếu ${ticketName}. Cần ${cost?.qty ?? 0}, sếp đang có ${fmt(have)}.`, 2600);
      return;
    }
    gachaSfx.pull(10);
    const before = useGame.getState().state;
    setBusy(true);
    const r = await dispatchAsync({ kind: 'rookie_roll' });
    setBusy(false);
    if (!r.ok) { toast.current?.show(r.error, 2600); return; }
    if (r.result.meta?.locked) {
      onLocked(r.result.gacha ?? [], before, true);
      return;
    }
    setRollKey(k => k + 1);
  };

  const lock = async () => {
    if (busy) return;
    const before = useGame.getState().state;
    setBusy(true);
    const r = await dispatchAsync({ kind: 'rookie_lock' });
    setBusy(false);
    if (!r.ok) { toast.current?.show(r.error, 2600); return; }
    onLocked(r.result.gacha ?? [], before, false);
  };

  const confirm = () => {
    const a = ask;
    setAsk(null);
    if (a === 'lock') void lock();
    else if (a === 'last') void roll();
  };

  // Nhãn Mới: tướng chưa có trong kho, trùng trong cùng kết quả thì chỉ ô đầu là Mới.
  const seen = new Set(Object.keys(state.heroes));
  const cells = (pending ?? []).map(p => {
    const isNew = !seen.has(p.heroId);
    seen.add(p.heroId);
    return { ...p, isNew };
  });
  const count = (r: string) => cells.filter(c => c.rarity === r).length;

  return (
    <>
      <div className="smn-veil" onClick={busy ? undefined : onClose} data-testid="rookie-sheet">
        <div className="smn-sheet paper" onClick={e => e.stopPropagation()} role="dialog" aria-label="Banner Tân Thủ">
          <div className="smn-sheet-grip" />
          <div className="smn-sheet-head">
            <h2 className="title-brush-ink text-[22px]">Banner Tân Thủ</h2>
            <CloseButton onClick={() => { if (!busy) onClose(); }} data-testid="rookie-sheet-close" />
          </div>
          <div className="smn-sheet-body no-scrollbar">
            <div className="rk-card" data-testid="rookie-banner">
              <div className="rk-card-head">
                <b className="rk-price num">{def.count} tướng</b>
                <span className="rk-cost">
                  {cost && <TagIcon src={assetUrl(itemIcon(cost.item) ?? '')} />}
                  <b className="num">{cost?.qty ?? 0}</b> {ticketName}, nửa giá
                </span>
              </div>
              <ul className="rk-rules">
                <li>Mỗi lượt chắc chắn có ít nhất <b className="rar-SSR">{def.minSsr} SSR</b>.</li>
                <li>Không ưng thì quay lại miễn phí, tối đa {def.rolls - 1} lần, rồi chốt bộ mình thích.</li>
                <li>Mỗi tài khoản một lần thôi. Chốt rồi là banner đóng cửa nghỉ hưu.</li>
              </ul>
            </div>

            {!pending ? (
              <>
                <p className="rk-note">Quay lần đầu tốn {costText}, sếp đang có <b className="num">{fmt(have)}</b>. Quay xong chưa nhận ngay, cứ ngắm trước đã.</p>
                <SealButton className="rk-main" sfx="none" disabled={busy} data-testid="rookie-roll" onClick={() => void roll()}
                  tag={<><TagIcon src={assetUrl(itemIcon(cost?.item ?? '') ?? '')} /><span className={have >= (cost?.qty ?? 0) ? '' : 'summon-lack'}>{fmt(cost?.qty ?? 0)}</span></>}>
                  {busy ? 'Đang quay' : `Quay ${def.count}`}
                </SealButton>
              </>
            ) : (
              <>
                <div className="rk-sum">
                  <span>Lần quay <b className="num">{view.rolls}</b> trên <b className="num">{def.rolls}</b></span>
                  <span className="rk-sum-r">
                    {(['SSR', 'SR', 'R'] as const).filter(r => count(r) > 0).map(r => (
                      <span key={r}><b className={`num rar-${r}`}>{count(r)}</b> <span className={`rar-${r}`}>{r}</span></span>
                    ))}
                  </span>
                </div>
                <div key={rollKey} className="rk-grid" data-testid="rookie-result">
                  {cells.map((c, i) => (
                    <div key={`${c.heroId}-${i}`} className={`rk-cell is-${c.rarity}`} style={{ '--rc': RARITY_COLOR[c.rarity], '--i': i } as CSSProperties}
                      data-testid={`rookie-hero-${c.heroId}`}>
                      <Portrait heroId={c.heroId} className="rk-face w-full" />
                      <span className={`rk-tier rar-${c.rarity}`}>{c.rarity}</span>
                      {c.isNew && <span className="rk-new">Mới</span>}
                      <FitText className="rk-name" min={8}>{content.heroes[c.heroId]?.name ?? c.heroId}</FitText>
                    </div>
                  ))}
                </div>
                {lastRoll && (
                  <p className="rk-last" data-testid="rookie-last">Lần cuối, kết quả tự chốt. Quay lần này là nhận luôn bộ mới, không quay lại được nữa.</p>
                )}
                <div className="rk-actions">
                  <StoneButton className="flex-1" disabled={busy || rerollsLeft < 1} data-testid="rookie-reroll"
                    onClick={() => (lastRoll ? setAsk('last') : void roll())}>
                    {busy ? 'Đang quay' : lastRoll ? 'Quay lần cuối' : `Quay lại (còn ${rerollsLeft} lần)`}
                  </StoneButton>
                  <JadeButton className="flex-1" disabled={busy} data-testid="rookie-lock" onClick={() => setAsk('lock')}>
                    Chốt kết quả này
                  </JadeButton>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {ask && (
        <Modal onClose={() => setAsk(null)} testId="rookie-ask">
          <Dialog title={ask === 'lock' ? 'Chốt bộ này?' : 'Quay lần cuối?'}
            actions={<>
              <StoneButton className="flex-1" sfx="back" data-testid="rookie-confirm-cancel" onClick={() => setAsk(null)}>Thôi</StoneButton>
              <JadeButton className="flex-1" data-testid="rookie-confirm" onClick={confirm}>{ask === 'lock' ? 'Chốt' : 'Quay luôn'}</JadeButton>
            </>}>
            {ask === 'lock'
              ? <>Nhận {count('SSR') ? <><b className="rar-SSR">{count('SSR')} SSR</b>, </> : ''}{count('SR')} SR và {count('R')} R này. Chốt rồi là banner Tân Thủ đóng hẳn, không quay lại được nữa.</>
              : <>Lần cuối, kết quả tự chốt. Bộ đang có sẽ bị bỏ, sếp nhận bộ mới dù đẹp hay xấu. Liều không?</>}
          </Dialog>
        </Modal>
      )}
    </>
  );
}
