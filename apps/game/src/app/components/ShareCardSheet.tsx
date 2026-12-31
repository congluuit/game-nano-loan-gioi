// Xem trước ảnh thẻ (shareCard.ts) rồi Chia sẻ hoặc Lưu. make chỉ gọi một lần khi mở.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Modal } from './kit';
import { canShareImage, saveCanvas, shareCanvas } from './shareCard';
import './share.css';

export function ShareCardSheet({ title, fileName, text, make, extra, onClose }: {
  title: string; fileName: string; text: string; make: () => Promise<HTMLCanvasElement>; extra?: ReactNode; onClose: () => void;
}) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [src, setSrc] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const makeRef = useRef(make);
  const [shareable] = useState(canShareImage);

  useEffect(() => {
    let alive = true;
    makeRef.current().then(c => {
      if (!alive) return;
      setSrc(c.toDataURL('image/jpeg', 0.85));
      setCanvas(c);
    }).catch(() => { if (alive) setNote('Chưa vẽ được ảnh. Đóng lại rồi thử lần nữa nhé.'); });
    return () => { alive = false; };
  }, []);

  const run = async (how: 'share' | 'save') => {
    if (!canvas || busy) return;
    setBusy(true);
    const r = how === 'share' ? await shareCanvas(canvas, { fileName, title, text }) : (await saveCanvas(canvas, fileName)) ? 'download' : 'fail';
    setBusy(false);
    if (r === 'share') setNote('Đã gửi ảnh.');
    else if (r === 'download') setNote('Ảnh đã lưu về máy.');
    else if (r === 'fail') setNote('Máy không cho lưu ảnh. Chụp màn hình cũng được nhé sếp.');
  };

  return (
    <Modal onClose={onClose} testId="share-card" className="share-modal">
      <div className="panel frame-corners share-sheet mt-3 p-3 pt-6">
        <div className="ribbon">{title}</div>
        <div className="share-card-view">
          {src ? <img src={src} alt={title} data-testid="share-card-img" /> : <span>{note ? '' : 'Đang vẽ ảnh'}</span>}
        </div>
        {note && <div className="share-msg" role="status" data-testid="share-card-note">{note}</div>}
        <div className="share-actions mt-3">
          {extra}
          <div className="flex gap-2">
            {shareable && <Button tone="gold" block disabled={!canvas || busy} onClick={() => void run('share')} data-testid="share-card-share">Chia sẻ</Button>}
            <Button tone={shareable ? 'dark' : 'gold'} block disabled={!canvas || busy} onClick={() => void run('save')} data-testid="share-card-save">Lưu ảnh</Button>
            <Button tone="ghost" sfx="back" className="shrink-0" onClick={onClose} data-testid="share-card-close">Đóng</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
