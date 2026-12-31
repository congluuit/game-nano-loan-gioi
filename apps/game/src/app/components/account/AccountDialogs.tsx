// Hộp thoại và mảnh nhỏ của màn Tài khoản. Hộp thoại là cuộn lụa Dialog của kit trong Modal,
// nút hủy Mộc Bài bên trái, nút làm son bản trơn (việc mất dữ liệu, không icon kiếm) hoặc Ngọc Bài bên phải.
// data-testid: acc-confirm (hộp hỏi chung), acc-confirm-ok, acc-confirm-cancel, acc-conflict, acc-conflict-switch, acc-conflict-keep,
// acc-del-1, acc-del-1-ok, acc-del-2, acc-del-word, acc-del-2-ok.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Dialog, Modal } from '../ui';
import { DELETE_WORD, deleteDays, deleteWordOk, PROVIDER_NAME } from '../../../net/account';
import type { AuthProvider, OAuthOutcome } from '../../../net/account';

/** Dấu tròn chữ cái của provider (chữ, không phải logo). */
export function ProviderMark({ provider, dim }: { provider: AuthProvider; dim?: boolean }) {
  return <span className={`acc-mark acc-mark-${provider} ${dim ? 'is-dim' : ''}`} aria-hidden>{PROVIDER_NAME[provider].slice(0, 1)}</span>;
}

export function fmtDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} lúc ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Còn bao lâu tới mốc, viết bằng chữ. */
export function fmtLeft(ms: number): string {
  if (ms <= 0) return 'sắp xóa';
  const h = Math.floor(ms / 3_600_000);
  if (h >= 24) return h % 24 === 0 ? `còn ${h / 24} ngày` : `còn ${Math.floor(h / 24)} ngày ${h % 24} giờ`;
  if (h >= 1) return `còn ${h} giờ`;
  return `còn ${Math.max(1, Math.floor(ms / 60_000))} phút`;
}

/** Hộp hỏi lại chung. danger: nút làm màu son. */
export function ConfirmBox({ title, children, okText, onOk, onCancel, danger, busy, testId = 'acc-confirm' }: {
  title: string; children: ReactNode; okText: string; onOk: () => void; onCancel: () => void; danger?: boolean; busy?: boolean; testId?: string;
}) {
  return (
    <Modal onClose={busy ? undefined : onCancel} testId={testId}>
      <Dialog title={title} actions={<>
        <Button tone="dark" sfx="back" className="flex-1" disabled={busy} onClick={onCancel} data-testid={`${testId}-cancel`}>Thôi</Button>
        <Button tone={danger ? 'son' : 'ngoc'} className="gb-plain flex-1" disabled={busy} onClick={onOk} data-testid={`${testId}-ok`}>{busy ? 'Đang làm' : okText}</Button>
      </>}>
        <div className="acc-dialog-text">{children}</div>
      </Dialog>
    </Modal>
  );
}

/** Liên kết trùng: provider đã gắn với người chơi khác. Đổi sang tài khoản đó hay giữ máy này. */
export function ConflictDialog({ o, isGuest, busy, onSwitch, onKeep }: {
  o: Extract<OAuthOutcome, { kind: 'conflict' }>; isGuest: boolean; busy: boolean; onSwitch: () => void; onKeep: () => void;
}) {
  const name = PROVIDER_NAME[o.provider];
  return (
    <Modal onClose={busy ? undefined : onKeep} testId="acc-conflict">
      <Dialog title="Tài khoản này có chủ rồi" actions={<>
        <Button tone="dark" sfx="back" className="flex-1" disabled={busy} onClick={onKeep} data-testid="acc-conflict-keep">Giữ máy này</Button>
        <Button tone="son" className="gb-plain flex-1" disabled={busy} onClick={onSwitch} data-testid="acc-conflict-switch">{busy ? 'Đang đổi' : 'Đổi sang đó'}</Button>
      </>}>
        <div className="acc-dialog-text">
          <p>Tài khoản {name} này đã gắn với một người chơi khác:</p>
          <div className="acc-other">
            <ProviderMark provider={o.provider} />
            <div className="min-w-0 flex-1">
              <div className="acc-other-name">{o.conflict.name || 'Người chơi giấu tên'}</div>
              <div className="acc-other-sub">Đã qua ải {o.conflict.stage}</div>
            </div>
          </div>
          <p><b>Đổi sang đó</b>: máy này chơi tiếp bằng người chơi kia.</p>
          <p><b>Giữ máy này</b>: chơi tiếp như cũ, {name} không gắn vào đây.</p>
          {isGuest && <p className="acc-warn-text">Tiến độ khách trên máy này chưa liên kết, đổi sang đó là không còn nữa.</p>}
        </div>
      </Dialog>
    </Modal>
  );
}

/** Xóa tài khoản bước một: nói rõ mất gì, hẹn bao nhiêu ngày. */
export function DeleteStepOne({ onNext, onCancel }: { onNext: () => void; onCancel: () => void }) {
  return (
    <ConfirmBox title="Xóa tài khoản" okText="Hiểu, xóa tiếp" danger onOk={onNext} onCancel={onCancel} testId="acc-del-1">
      <p>Xóa hẳn người chơi này trên máy chủ: tướng, đồ, tiến độ, kim cương, bang, thứ hạng, mọi liên kết.</p>
      <p>Có {deleteDays()} ngày để đổi ý. Trong thời gian đó vẫn chơi bình thường và hủy được. Quá hạn là xóa thật, không ai lấy lại được.</p>
      <p className="acc-muted-text">Kim cương đã nạp không hoàn lại.</p>
    </ConfirmBox>
  );
}

/** Bước hai: gõ chữ xác nhận, chờ vài giây mới bấm được. */
export function DeleteStepTwo({ busy, onOk, onCancel }: { busy: boolean; onOk: () => void; onCancel: () => void }) {
  const [word, setWord] = useState('');
  const [left, setLeft] = useState(3);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const ok = deleteWordOk(word);
  return (
    <Modal onClose={busy ? undefined : onCancel} testId="acc-del-2">
      <Dialog title="Hỏi lại lần cuối" actions={<>
        <Button tone="dark" sfx="back" className="flex-1" disabled={busy} onClick={onCancel} data-testid="acc-del-2-cancel">Thôi</Button>
        <Button tone="son" className="gb-plain flex-1" disabled={!ok || left > 0 || busy} onClick={onOk} data-testid="acc-del-2-ok">
          {busy ? 'Đang gửi' : left > 0 ? `Chờ ${left} giây` : 'Hẹn xóa'}
        </Button>
      </>}>
        <div className="acc-dialog-text">
          <p>Gõ chữ <b className="acc-word">{DELETE_WORD}</b> vào ô dưới để xác nhận.</p>
          <input className="acc-input" value={word} onChange={e => setWord(e.target.value)} placeholder={DELETE_WORD}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} data-testid="acc-del-word" aria-label="Chữ xác nhận" />
          <p className="acc-muted-text">Bấm Hẹn xóa thì {deleteDays()} ngày sau tài khoản mới mất thật.</p>
        </div>
      </Dialog>
    </Modal>
  );
}
