// Nút điều khiển của Rạp: DOM phủ lên canvas nên không lọt vào clip. Nằm trên viền mực
// phía trên (màn dọc) hoặc hai cột viền hai bên (màn ngang) của khung 9:16. Xem: nhãn "Rạp Chiếu" và nút Thoát Rạp (phím Esc
// cũng thoát); quay: dấu "Đang quay" có chấm son nhịp và đồng hồ chạy, nút Hủy quay. Kiểu ở theater.css.
import { useEffect, useState } from 'react';
import { Button } from './kit';
import './theater.css';

export interface TheaterBarProps {
  /** Đang quay clip. */
  recording: boolean;
  /** Thoát Rạp (đang quay thì không hiện, dùng onCancel). */
  onExit: () => void;
  /** Hủy quay, trận diễn tiếp ở Rạp. */
  onCancel?: () => void;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Số giây từ lúc on bật (0 khi tắt), đếm lại mỗi lần bật. */
function useStopwatch(on: boolean) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    setSec(0);
    if (!on) return;
    const start = performance.now();
    const id = window.setInterval(() => setSec(Math.floor((performance.now() - start) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [on]);
  return sec;
}

export function TheaterBar(p: TheaterBarProps) {
  const sec = useStopwatch(p.recording);
  const { recording, onExit } = p;
  useEffect(() => {
    if (recording) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onExit(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [recording, onExit]);

  return (
    <div className="theater-bar safe-top" data-testid="theater-bar">
      {recording ? (
        <div className="theater-rec" data-testid="theater-rec" role="status" aria-live="polite">
          <span className="theater-rec-dot" aria-hidden />
          <span>Đang quay</span>
          <span className="theater-rec-time num" data-testid="theater-rec-time">{mmss(sec)}</span>
        </div>
      ) : (
        <div className="theater-title">Rạp Chiếu</div>
      )}
      <div className="flex-1" />
      {recording
        ? p.onCancel && <Button tone="dark" size="sm" className="theater-btn" onClick={p.onCancel} sfx="back" data-testid="theater-cancel">Hủy quay</Button>
        : <Button tone="dark" size="sm" className="theater-btn" onClick={p.onExit} sfx="back" data-testid="theater-exit">Thoát Rạp</Button>}
    </div>
  );
}
