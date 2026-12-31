// Chỉ báo trạng thái mạng: viên nhỏ ở đỉnh màn khi đang kết nối, đang đồng bộ, chờ mạng hay lỗi; đồng bộ xong thì ẩn.
// Đang kết nối và đang đồng bộ chỉ hiện khi kéo dài quá SHOW_DELAY để lệnh nhanh không làm nháy. Có bản nội dung mới thì
// hiện thêm dải báo kèm nút Tải lại (Để sau thì ẩn tới lần mở app sau). Offline (không có API_URL) thì không vẽ gì.
// Nội dung lệch máy chủ giữa phiên (net/content.ts, lệnh bị trả content_stale): dải báo không có Để sau, chỉ có Tải lại.
// Phiên tài khoản đã liên kết hết hạn (sync.ts dừng hẳn, không thử lại): dải báo câu LINKED_EXPIRED kèm nút mở màn Tài khoản.
// Nút trong dải là bộ nút ảnh cỡ sm (Mộc Bài, Ngọc Bài), vùng chạm nới ra 44 px bằng lớp net-btn.
// Lệnh nộp trận lỡ (mất mạng, tắt app) gửi lại lúc kết nối (sync.ts onLateSubmit): hiện popup thưởng như trận thường (trừ khi đang
// ở màn trận, màn đó tự lo) và dải báo ngắn vài giây.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { acceptContentUpdate, contentUpdateVersion, dismissContentUpdate, LINKED_EXPIRED, netStatus, onContentUpdate, onLateSubmit, onNetStatus } from '../../net/sync';
import type { NetStatus as Status } from '../../net/sync';
import { contentStaleText, onContentStale, reloadForContent } from '../../net/content';
import { useGame } from '../store';
import { JadeButton, StoneButton } from './GameButtons';
import './net-status.css';

const SHOW_DELAY = 700;
/** Dải báo kết quả trận gửi lại giữ chừng này. */
const LATE_MS = 4000;
const LATE_OK = 'Đã nhận kết quả trận đánh lúc trước.';
const LATE_FAIL = 'Trận đánh lúc trước không nhận được kết quả.';

const LABEL: Record<Status, string> = {
  offline: '',
  online: '',
  connecting: 'Đang kết nối',
  syncing: 'Đang đồng bộ',
  pending: 'Chờ mạng',
  error: 'Lỗi đồng bộ',
  expired: ''
};

const subStatus = (fn: () => void) => onNetStatus(fn);
const subContent = (fn: () => void) => onContentUpdate(fn);
const subStale = (fn: () => void) => onContentStale(fn);

export function NetStatus() {
  const status = useSyncExternalStore(subStatus, netStatus);
  const update = useSyncExternalStore(subContent, contentUpdateVersion);
  const stale = useSyncExternalStore(subStale, contentStaleText);
  const slow = status === 'connecting' || status === 'syncing';
  const [shown, setShown] = useState<Status>('online');
  const [late, setLate] = useState<string | null>(null);
  // Đang ở màn Tài khoản (đăng nhập lại ở đó) thì không che màn bằng dải phiên hết hạn.
  const onAccount = useGame(s => s.screen === 'account');
  useEffect(() => onLateSubmit((_p, r) => {
    const ok = r.ok && r.result.meta?.['rejected'] !== true;
    const g = useGame.getState();
    if (r.ok && ok && g.screen !== 'battle') g.showReward(r.result.reward, r.result.equips ?? []);
    setLate(ok ? LATE_OK : LATE_FAIL);
  }), []);
  useEffect(() => {
    if (!late) return;
    const t = setTimeout(() => setLate(null), LATE_MS);
    return () => clearTimeout(t);
  }, [late]);
  useEffect(() => {
    if (!slow) { setShown(status); return; }
    const t = setTimeout(() => setShown(status), SHOW_DELAY);
    return () => clearTimeout(t);
  }, [status, slow]);

  if (status === 'offline') return null;
  const label = LABEL[shown];
  return (
    <div className="net-status" aria-live="polite">
      {label && (
        <div className={`net-pill is-${shown}`} role="status">
          <span className="net-dot" aria-hidden />
          {label}
        </div>
      )}
      {late && (
        <div className="net-update is-note" role="status" data-testid="net-late-submit">
          <span className="net-update-text">{late}</span>
        </div>
      )}
      {status === 'expired' && !onAccount && (
        <div className="net-update is-wrap" role="alert" data-testid="net-expired">
          <span className="net-update-text">{LINKED_EXPIRED}</span>
          <JadeButton type="button" size="sm" className="net-btn" onClick={() => useGame.getState().go('account')} data-testid="net-expired-account">Đăng nhập</JadeButton>
        </div>
      )}
      {stale && (
        <div className="net-update" role="alert">
          <span className="net-update-text">{stale}</span>
          <JadeButton type="button" size="sm" className="net-btn" onClick={reloadForContent}>Tải lại</JadeButton>
        </div>
      )}
      {update && !stale && (
        <div className="net-update">
          <span className="net-update-text">Có bản nội dung mới</span>
          <StoneButton type="button" size="sm" className="net-btn" onClick={dismissContentUpdate}>Để sau</StoneButton>
          <JadeButton type="button" size="sm" className="net-btn" onClick={acceptContentUpdate}>Tải lại</JadeButton>
        </div>
      )}
    </div>
  );
}
