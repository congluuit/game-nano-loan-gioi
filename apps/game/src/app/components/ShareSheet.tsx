// Bảng chia sẻ clip: xem trước clip (video lặp, câm), caption cuối trận kèm nút Sao chép (chữ shareText),
// Chia sẻ qua Web Share API kèm file (Chrome Android, Safari iOS) khi navigator.canShare({ files }) nhận, luôn có Lưu về máy
// (thẻ a download; iOS không chia sẻ được thì mở video ở tab mới và chỉ cách giữ để lưu). Người chơi hủy chia sẻ thì im, lỗi khác
// hiện lời rõ. onDone báo BattleScreen khi clip đã ra khỏi game; BattleScreen ghi clip_share, clip_saved và gửi client_event
// clip_exported, ở đây chỉ ghi clip_share_fail, clip_share_cancel, caption_copy để không đếm hai lần.
import { useEffect, useMemo, useRef, useState } from 'react';
import { captionsData, shareText } from '@nxt/data';
import type { ClipFile } from '../../battle/director';
import { track } from '../analytics';
import { Button, Modal } from './kit';
import { ShareToChat } from './chat/share';
import './share.css';

export interface ShareSheetProps {
  clip: ClipFile;
  /** Caption cuối trận (Theater), null khi không có. */
  caption: string | null;
  /** Clip đã ra khỏi game: how là cách (chia sẻ, tải về). */
  onDone: (how: 'share' | 'download') => void;
  onClose: () => void;
}

// Hàm thuần (share.test.ts)

/** Cỡ file kiểu Việt: 850 KB, 2,4 MB. */
export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / (1024 * 1024);
  return `${mb.toFixed(mb >= 10 ? 0 : 1).replace('.', ',')} MB`;
}

/** Độ dài clip: 0:07, 1:32. */
export function formatSeconds(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** Phần của navigator mà bảng cần, để test dựng giả. */
export interface ShareNav {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

/** iPhone, iPad (iPadOS báo là Mac có cảm ứng). */
export function isIOS(nav: ShareNav): boolean {
  const ua = nav.userAgent ?? '';
  return /iPad|iPhone|iPod/.test(ua) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
}

/** Trình duyệt chia sẻ được file này không (Chrome desktop có share nhưng thường không nhận file video). */
export function canShareFile(nav: ShareNav, file: File): boolean {
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try { return nav.canShare({ files: [file] }); } catch { return false; }
}

/** Người chơi tự đóng bảng chia sẻ của hệ thống. */
export function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AbortError';
}

/** Lời báo khi chia sẻ hỏng (không gọi cho AbortError). */
export function shareErrorText(e: unknown): string {
  const name = typeof e === 'object' && e !== null ? (e as { name?: string }).name : undefined;
  if (name === 'NotAllowedError') return 'Trình duyệt chặn chia sẻ lần này. Bấm Chia sẻ lần nữa, hoặc Lưu về máy rồi đăng từ thư viện.';
  if (name === 'DataError' || name === 'TypeError') return 'Ứng dụng này không nhận được file clip. Hãy Lưu về máy rồi đăng từ thư viện.';
  return 'Không chia sẻ được clip. Hãy Lưu về máy rồi đăng từ thư viện.';
}

// Bảng

export function ShareSheet(p: ShareSheetProps) {
  const nav = navigator as ShareNav;
  const file = useMemo(() => new File([p.clip.blob], p.clip.name, { type: p.clip.mime }), [p.clip]);
  const shareable = useMemo(() => canShareFile(nav, file), [nav, file]);
  const ios = useMemo(() => isIOS(nav), [nav]);
  const text = useMemo(() => shareText(p.caption), [p.caption]);

  // Một object URL cho cả video xem trước, tải về, mở tab; thu hồi khi đóng bảng.
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(p.clip.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [p.clip]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef(0);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const share = async () => {
    if (busy || !nav.share) return;
    setError(null); setNote(null); setBusy(true);
    try {
      // Gọi share ngay trong lượt bấm, không await gì trước đó, kẻo mất quyền kích hoạt của người dùng.
      await nav.share({ files: [file], title: captionsData.share.title, text });
      p.onDone('share');
      setNote('Đã gửi clip. Nhớ dán caption nếu ứng dụng không tự điền.');
    } catch (e) {
      if (isAbort(e)) track('clip_share_cancel', {});
      else {
        track('clip_share_fail', { error: (e as { name?: string })?.name ?? 'unknown' });
        setError(shareErrorText(e));
      }
    } finally { setBusy(false); }
  };

  const download = () => {
    if (!url) return;
    setError(null);
    if (ios) {
      // iOS Safari và WebView thường bỏ qua thuộc tính download: mở video ở tab mới để giữ ngón tay và chọn lưu.
      const w = window.open(url, '_blank');
      if (!w) { setError('Không mở được tab mới. Hãy cho phép cửa sổ bật lên rồi bấm lại.'); return; }
      setNote('Ở tab mới, giữ ngón tay trên video rồi chọn Lưu vào Ảnh, hoặc bấm nút chia sẻ của Safari.');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = p.clip.name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setNote('Clip đang lưu vào mục Tải về của máy. Mở TikTok, Zalo hoặc Facebook và chọn clip từ máy.');
    }
    p.onDone('download');
  };

  const copy = async () => {
    const done = (how: string) => {
      track('caption_copy', { how });
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    };
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      done('clipboard');
    } catch {
      // Không có quyền bộ nhớ tạm (http, WebView cũ): chọn sẵn chữ, thử lệnh copy cũ, không được thì để người chơi tự giữ để chép.
      const el = textRef.current;
      const sel = window.getSelection();
      if (!el || !sel) return;
      sel.selectAllChildren(el);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      if (ok) { sel.removeAllRanges(); done('select'); }
      else setNote('Đã chọn sẵn chữ. Giữ ngón tay lên chữ và chọn Sao chép.');
    }
  };

  return (
    <Modal onClose={p.onClose} testId="share-sheet" className="share-modal">
      <div className="panel frame-corners share-sheet mt-3 p-3 pt-6">
        <div className="ribbon">Clip trận</div>

        <div className="share-top">
          <div className="share-film">
            {url && (
              <video className="share-video" src={url} autoPlay loop muted playsInline controls={false}
                disablePictureInPicture data-testid="share-video" />
            )}
          </div>
          <div className="share-meta">
            <div className="chip share-chip num" data-testid="share-size">{formatBytes(p.clip.blob.size)}</div>
            <div className="chip share-chip num" data-testid="share-length">{formatSeconds(p.clip.seconds)}</div>
            <div className="chip share-chip">{p.clip.ext.toUpperCase()}</div>
          </div>
        </div>

        <div className="paper share-paper mt-3">
          <div className="share-head">
            <div className="share-label">Caption</div>
            <Button tone="ngoc" size="sm" onClick={copy} data-testid="share-copy">{copied ? 'Đã chép' : 'Sao chép'}</Button>
          </div>
          <div ref={textRef} className="share-text" data-testid="share-caption">{text}</div>
        </div>

        {error && <div className="share-msg is-error" role="alert" data-testid="share-error">{error}</div>}
        {!error && note && <div className="share-msg" data-testid="share-note">{note}</div>}

        <div className="share-actions mt-3">
          {shareable && (
            <Button tone="gold" block shine onClick={share} disabled={busy} data-testid="share-share">
              {busy ? 'Đang mở' : 'Chia sẻ'}
            </Button>
          )}
          <div className="flex gap-2">
            <Button tone={shareable ? 'dark' : 'gold'} block onClick={download} disabled={!url} data-testid="share-download">
              {ios && !shareable ? 'Mở để lưu' : 'Lưu về máy'}
            </Button>
            <ShareToChat kind="clip" make={() => ({ kind: 'clip', clipId: p.clip.name, ...(p.caption ? { caption: p.caption } : {}) })} />
            <Button tone="ghost" sfx="back" onClick={p.onClose} data-testid="share-close" className="shrink-0">Đóng</Button>
          </div>
        </div>

        <div className="share-hint" data-testid="share-hint">
          {shareable
            ? 'Bấm Chia sẻ rồi chọn TikTok, Zalo hoặc Facebook. Caption đã kèm sẵn, ứng dụng nào không nhận thì dán từ nút Sao chép.'
            : 'Lưu clip về máy, sao chép caption, rồi đăng lên TikTok, Zalo hoặc Facebook từ thư viện.'}
        </div>
      </div>
    </Modal>
  );
}
