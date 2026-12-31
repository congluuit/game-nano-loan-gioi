// Hộp thư. Mở bằng go('mail').
// Danh sách thư mới nhất trước (thư chưa nhận nổi hơn, đã nhận mờ), bấm mở khung đọc có nút Nhận, nút Nhận tất cả gộp thưởng
// vào một RewardPopup, ô nhập giftcode ở đầu màn (thư mới hiện ngay khi đổi được).
// Dữ liệu: mailInbox(state, gameNow()) của @nxt/core; lệnh claim_mail, claim_all_mail, redeem_code. Màn không tự kiểm tra luật.
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { mailInbox } from '@nxt/core';
import type { MailView } from '@nxt/core';
import { itemDef } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Modal, Toast, fmt, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { GoldButton } from '../components/GameButtons';
import { ScreenShell } from '../components/ScreenShell';
import { flyReward } from './flyReward';
import './mail.css';

/** Số ô thưởng nhỏ hiện trên một dòng thư, quá thì gộp thành "+N". */
const ROW_ICONS = 4;
/** Còn chừng này ngày thì ghi đỏ cho người chơi nhận kẻo mất. */
const URGENT_DAYS = 3;

const EMPTY_LINES = [
  'Hộp thư trống trơn. Đến thư rác cũng không thèm ghé.',
  'Chưa ai viết thư cho bạn. Kể cả Tào Tháo, người viết thư cho cả thiên hạ.',
  'Bồ câu đưa thư đang đình công đòi tăng lương. Quay lại sau nhé.'
];

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

const dateOf = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const hasPrize = (m: MailView) => m.reward.length > 0 && !m.claimed;

export function Mail() {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const toast = useRef<ToastHandle>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  /** Đang chờ máy chủ kiểm mã (mã quà do server quyết). */
  const [redeeming, setRedeeming] = useState(false);
  const [emptyLine] = useState(() => EMPTY_LINES[Math.floor(Math.random() * EMPTY_LINES.length)]!);

  const inbox = mailInbox(state, gameNow());
  const prizes = inbox.filter(hasPrize).length;
  const open = inbox.find(m => m.id === openId) ?? null;

  const claim = (m: MailView) => {
    const r = dispatch({ kind: 'claim_mail', id: m.id });
    if (!r.ok) { toast.current?.show(reason(r.error)); return; }
    setOpenId(null);
    flyReward(document.querySelector('[data-testid="mail-reader-claim"]') ?? document.querySelector(`[data-testid="mail-row-${m.id}"]`), r.result.reward);
    showReward(r.result.reward, r.result.equips);
  };

  const claimAll = () => {
    const r = dispatch({ kind: 'claim_all_mail' });
    if (!r.ok) { toast.current?.show(reason(r.error)); return; }
    flyReward(document.querySelector('[data-testid="mail-claim-all"]'), r.result.reward);
    showReward(r.result.reward, r.result.equips);
  };

  const redeem = async (e: FormEvent) => {
    e.preventDefault();
    if (redeeming) return;
    const c = code.trim();
    if (!c) { toast.current?.show('Nhập mã trước đã'); return; }
    setRedeeming(true);
    const r = await dispatchAsync({ kind: 'redeem_code', code: c });
    setRedeeming(false);
    if (!r.ok) { toast.current?.show(reason(r.error)); return; }
    setCode('');
    toast.current?.show('Đổi mã thành công, quà nằm trong thư mới');
  };

  return (
    // Khung màn con; Nhận tất cả là nút chính ở hàng đáy cạnh nút Về.
    <ScreenShell testId="mail" title="Hộp thư" scroll={false} ambient="mist"
      action={
        <GoldButton disabled={prizes === 0} onClick={claimAll} sfx="reward" data-testid="mail-claim-all">
          Nhận tất cả
        </GoldButton>
      }>

      <form className="mail-code mx-3" onSubmit={e => void redeem(e)}>
        <input
          className="mail-code-input"
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="Nhập giftcode"
          maxLength={32}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label="Giftcode"
          data-testid="mail-code-input"
        />
        <Button type="submit" tone="ngoc" size="sm" disabled={redeeming} data-testid="mail-code-redeem">{redeeming ? 'Đang đổi' : 'Đổi'}</Button>
      </form>

      <div className="mx-3 mt-3 flex items-center gap-2">
        <div className="mail-count flex-1 text-sm text-muted">
          {inbox.length === 0 ? 'Không có thư' : <><b className="text-cream">{inbox.length}</b> thư{prizes > 0 && <>, <b className="text-gold">{prizes}</b> thư có quà</>}</>}
        </div>
      </div>

      <div className="no-scrollbar mt-2 flex-1 space-y-2 overflow-y-auto px-3 pb-4">
        {inbox.length === 0 && (
          <div className="mail-empty" data-testid="mail-empty">
            <Envelope open />
            <p>{emptyLine}</p>
          </div>
        )}
        {inbox.map((m, i) => (
          <MailRow key={m.id} mail={m} index={i} onOpen={() => setOpenId(m.id)} />
        ))}
      </div>

      {open && <MailReader mail={open} onClaim={() => claim(open)} onClose={() => setOpenId(null)} />}
      <Toast ref={toast} className="top-28" />
    </ScreenShell>
  );
}

function MailRow({ mail: m, index, onOpen }: { mail: MailView; index: number; onOpen: () => void }) {
  const fresh = !m.claimed;
  const extra = m.reward.length - ROW_ICONS;
  return (
    <button
      className={`mail-row ${fresh ? 'is-new' : 'is-done'}`}
      style={{ ['--i' as string]: Math.min(index, 10) }}
      onClick={onOpen}
      data-testid={`mail-row-${m.id}`}
    >
      <Envelope open={!fresh} seal={hasPrize(m)} />
      <span className="min-w-0 flex-1">
        <FitText className="mail-row-title">{m.title}</FitText>
        <span className="mail-row-meta">
          <span className={m.daysLeft <= URGENT_DAYS && hasPrize(m) ? 'text-lose' : ''}>Còn {m.daysLeft} ngày</span>
          {m.claimed && m.reward.length > 0 && <span className="mail-row-done">Đã nhận</span>}
        </span>
        {m.reward.length > 0 && (
          <span className="mail-row-icons">
            {m.reward.slice(0, ROW_ICONS).map((r, j) => <ItemIcon key={`${r.item}-${j}`} item={r.item} qty={r.qty} size={30} showQty />)}
            {extra > 0 && <span className="mail-row-more">+{extra}</span>}
          </span>
        )}
      </span>
      {fresh && <span className="mail-row-dot" aria-label="Chưa nhận" />}
    </button>
  );
}

function MailReader({ mail: m, onClaim, onClose }: { mail: MailView; onClaim: () => void; onClose: () => void }) {
  return (
    <Modal onClose={onClose} testId="mail-reader">
      <div className="mail-paper">
        <div className="mail-paper-head">
          <div className="title-brush-ink text-[22px] leading-tight">{m.title}</div>
          <div className="mt-0.5 text-[11px] text-muted">Gửi ngày {dateOf(m.at)}, còn {m.daysLeft} ngày</div>
        </div>
        <div className="mail-paper-body no-scrollbar">{m.body || 'Thư không có chữ. Chắc người gửi ngại.'}</div>
        {m.reward.length > 0 && <RewardList reward={m.reward} claimed={m.claimed} />}
        <div className="mt-3 flex gap-2">
          <Button tone="dark" className="flex-1" onClick={onClose} sfx="back" data-testid="mail-reader-close">Đóng</Button>
          {m.reward.length > 0 && (
            m.claimed
              ? <Button tone="dark" className="flex-1" disabled>Đã nhận</Button>
              : <Button tone="gold" className="flex-1" shine onClick={onClaim} sfx="reward" data-testid="mail-reader-claim">Nhận</Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function RewardList({ reward, claimed }: { reward: Reward; claimed: boolean }) {
  return (
    <div className={`mail-paper-rewards ${claimed ? 'is-claimed' : ''}`}>
      <div className="mail-paper-label">Quà đính kèm</div>
      <div className="mail-paper-grid">
        {reward.map((r, i) => (
          <div key={`${r.item}-${i}`} className="mail-paper-cell" data-testid={`mail-reward-${r.item}`}>
            <ItemIcon item={r.item} qty={r.qty} size={48} />
            <FitText className="mail-paper-name">{itemDef(r.item).name}</FitText>
            <span className="num text-[11px] text-gold">x{fmt(r.qty)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Phong bì vẽ bằng CSS: thân, nắp tam giác, con dấu sáp khi còn quà. open: nắp mở (thư đã nhận). */
function Envelope({ open = false, seal = false }: { open?: boolean; seal?: boolean }) {
  return (
    <span className={`mail-env ${open ? 'is-open' : ''}`} aria-hidden>
      <span className="mail-env-back" />
      <span className="mail-env-letter" />
      <span className="mail-env-front" />
      <span className="mail-env-flap" />
      {seal && <span className="mail-env-seal" />}
    </span>
  );
}
