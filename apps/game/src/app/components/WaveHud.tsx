// HUD sóng của trận Giữ Cổng, tông Giấy Mực: chip "Sóng 3/10" chữ bút lông, chip đếm ngược tới sóng sau (sóng
// sau có boss thì chip đỏ son "Boss sau 8 giây", 3 giây cuối nhấp nháy), câu báo sóng ngắn từ text/gate.vi.json (waves.normal,
// boss, final) hiện chừng 2,6 giây mỗi khi sóng mới tới. Thanh máu Cổng vẽ trên sân (UnitView, theo gate.json hpBar) nên
// không lặp ở đây. Đặt ngay dưới dải trên của BattleHud (đồng hồ kẹp vệt mực và máu tổng hai phe, cao chừng 48 px dưới
// safe-top), giữa màn, không nhận chạm.
// BattleScreen gắn cạnh BattleHud trong trận Cổng và gọi sync mỗi khung từ sim (waveHudState); React chỉ render khi số sóng,
// giây đếm ngược hoặc cờ boss đổi (tối đa vài lần mỗi giây).
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { gateTextOf } from '@nxt/data';
import type { Battle } from '@nxt/sim';

export interface WaveHudState {
  /** Số sóng đã tới (0 trước sóng đầu). */
  wave: number;
  total: number;
  /** Giây tới sóng sau; null khi đã hết sóng. */
  nextIn: number | null;
  /** Sóng sau có boss (báo trước). */
  nextBoss: boolean;
  /** Sóng đang đánh có boss. */
  boss?: boolean;
  /** Máu Cổng: giữ cho ai cần đọc (BattleScreen, màn kết quả); HUD không vẽ vì Cổng có thanh máu trên sân. */
  gateHp: number;
  gateMaxHp: number;
}

export interface WaveHudHandle {
  sync: (s: WaveHudState) => void;
}

/** Đọc trạng thái HUD sóng từ sim đang chạy (chế độ defense, waves.ts lưu sóng kế ở mem 'def.next'). */
export function waveHudState(b: Battle): WaveHudState {
  const waves = [...(b.spec.waves ?? [])].sort((a, c) => a.at - c.at);
  const next = b.mem['def.next'] ?? 0;
  const gate = b.units.find(u => u.gate);
  const nw = waves[next];
  return {
    wave: next, total: waves.length, nextIn: nw ? Math.max(0, nw.at - b.time) : null, nextBoss: !!nw?.units.some(u => u.boss),
    boss: !!waves[next - 1]?.units.some(u => u.boss),
    gateHp: Math.max(0, gate?.hp ?? 0), gateMaxHp: gate?.maxHp ?? 0
  };
}

/** Câu báo sóng thứ wave (từ 1): sóng cuối, sóng boss hay sóng thường, chọn theo số sóng để mỗi sóng một câu cố định. */
function waveLine(wave: number, total: number, boss: boolean): string {
  const w = gateTextOf().waves;
  const lines = wave >= total ? w.final : boss ? w.boss : w.normal;
  return lines.length ? lines[(wave - 1) % lines.length]! : '';
}

const ANNOUNCE_MS = 2600;

export const WaveHud = forwardRef<WaveHudHandle, { initial: WaveHudState }>(function WaveHud({ initial }, ref) {
  const [s, setS] = useState(initial);
  const [line, setLine] = useState<{ wave: number; text: string } | null>(null);
  useImperativeHandle(ref, () => ({
    sync: next => setS(prev => (prev.wave === next.wave && Math.ceil(prev.nextIn ?? -1) === Math.ceil(next.nextIn ?? -1)
      && prev.nextBoss === next.nextBoss && !!prev.boss === !!next.boss ? prev : next))
  }), []);

  // Sóng mới tới: hiện câu báo một lúc rồi tắt.
  useEffect(() => {
    if (s.wave < 1) return;
    setLine({ wave: s.wave, text: waveLine(s.wave, s.total, !!s.boss) });
    const t = setTimeout(() => setLine(null), ANNOUNCE_MS);
    return () => clearTimeout(t);
  }, [s.wave]);

  const secs = s.nextIn === null ? null : Math.ceil(s.nextIn);
  const soon = secs !== null && secs <= 3;
  const last = s.nextIn === null;
  return (
    <div className="wave-hud pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center gap-1 px-2" data-testid="wave-hud"
      style={{ top: 'calc(max(10px, env(safe-area-inset-top, 0px)) + 52px)' }}>
      <div className="flex items-center gap-1.5">
        <div className={`chip gap-1 px-2.5 py-0 leading-none ${s.boss && !last ? 'border-son-deep' : ''}`}>
          <span className="title-brush text-[15px] text-gold">Sóng</span>
          <span className="title-brush num text-[17px]" data-testid="wave-count">{s.wave}/{s.total}</span>
        </div>
        {secs !== null ? (
          <div className={`chip px-2 py-0.5 text-[12px] leading-none ${s.nextBoss ? 'bg-son-deep/85 text-cream' : 'text-muted'} ${soon ? 'animate-pulse' : ''}`}
            data-testid="wave-next">
            {s.nextBoss ? 'Boss' : s.wave === 0 ? 'Sóng đầu' : 'Sóng sau'} <span className="num text-[13px] text-cream">{secs}</span> giây
          </div>
        ) : (
          <div className="chip px-2 py-0.5 text-[12px] leading-none text-muted" data-testid="wave-next">Sóng cuối</div>
        )}
      </div>
      {line && line.text && (
        <div key={line.wave} className="chip-paper chip max-w-[300px] animate-pop-in justify-center whitespace-normal px-3 py-0.5 text-center text-[12px] leading-snug"
          data-testid="wave-line">
          {line.text}
        </div>
      )}
    </div>
  );
});
