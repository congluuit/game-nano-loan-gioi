// Trang dev cho DevPanel: /dev.html. Không dùng store hay save thật: state dựng bằng freshState, mỗi lệnh chạy apply
// với ctx.dev bật, ok thì thay state. Nhập JSON đi qua migrate (có thể còn là stub trả freshState).
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { apply, freshState, makeCtx, migrate } from '@nxt/core';
import { fmt } from '../components/kit';
import { DevPanel, devRequested } from './DevPanel';
import '../styles.css';
import '../components/reward.css';

function Lab() {
  const [state, setStateRaw] = useState<PlayerState>(() => freshState(Date.now()));
  // Ref giữ state mới nhất để nhiều dispatch trong cùng một tick không dùng bản cũ.
  const latest = useRef(state);
  const setState = (s: PlayerState) => { latest.current = s; setStateRaw(s); };
  const [open, setOpen] = useState(true);
  const [log, setLog] = useState<string[]>([]);

  const dispatch = (cmd: Command): ApplyResult => {
    const now = Date.now();
    const r = apply(latest.current, cmd, makeCtx(now, now, true));
    setLog(l => [`${cmd.kind}: ${r.ok ? 'ok' : r.error}`, ...l].slice(0, 8));
    if (r.ok) setState(r.state);
    return r;
  };
  const exportJson = () => JSON.stringify(latest.current, null, 2);
  const importJson = (json: string): string | null => {
    try {
      setState(migrate(JSON.parse(json), Date.now()));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  };
  const onReset = () => setState(freshState(Date.now()));

  return (
    <div className="night-bg h-full w-full">
      <div className="relative mx-auto h-full w-full max-w-[480px] overflow-hidden p-4 min-[481px]:border-x-[3px] min-[481px]:border-outline">
        <div className="font-display text-2xl text-gold">Thử DevPanel</div>
        <div className="mt-1 text-sm text-muted">
          State giả từ freshState, lệnh chạy qua apply với ctx.dev bật. Reducer chưa cài đặt thì panel hiện lỗi trả về.
          {devRequested() ? ' URL có ?dev=1.' : ''}
        </div>
        <div className="well mt-3 p-3 text-sm">
          <div className="flex justify-between"><span className="text-muted">Vàng</span><b className="num" data-testid="lab-vang">{fmt(state.items['vang'] ?? 0)}</b></div>
          <div className="flex justify-between"><span className="text-muted">Kim cương</span><b className="num" data-testid="lab-kimcuong">{fmt(state.items['kimcuong'] ?? 0)}</b></div>
          <div className="flex justify-between"><span className="text-muted">Ải đã qua</span><b className="num">{state.campaign.cleared}</b></div>
          <div className="flex justify-between"><span className="text-muted">Mốc treo máy</span><b className="num">{new Date(state.idle.lastClaimAt).toLocaleString('vi-VN')}</b></div>
          <div className="flex justify-between"><span className="text-muted">Ngày game</span><b className="num">{state.daily.date || 'chưa reset'}</b></div>
        </div>
        <button className="btn-gold mt-3 w-full rounded-xl px-4 py-2" onClick={() => setOpen(true)} data-testid="lab-open">Mở panel dev</button>
        <div className="mt-3 text-xs text-muted">
          <div className="font-bold">Lệnh gần đây</div>
          {log.length === 0 && <div>Chưa có lệnh nào.</div>}
          {log.map((l, i) => <div key={i} className="num">{l}</div>)}
        </div>
      </div>
      <DevPanel open={open} onClose={() => setOpen(false)} state={state} dispatch={dispatch} onReset={onReset} exportJson={exportJson} importJson={importJson} />
    </div>
  );
}

// Giữ root qua HMR: file này không có export nên Vite chạy lại cả module khi DevPanel đổi, tạo root lần hai sẽ bị React báo lỗi.
const root: Root = (import.meta.hot?.data['root'] as Root | undefined) ?? createRoot(document.getElementById('root')!);
if (import.meta.hot) import.meta.hot.data['root'] = root;
root.render(<Lab />);
