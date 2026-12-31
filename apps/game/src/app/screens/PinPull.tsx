// Tab Rút Chốt của màn Câu đố. Mỗi ngày ba màn (dễ, vừa, khó) chọn từ kho 90 màn sinh
// sẵn, ba Chìa Khóa là ba lượt nhận rương: thắng màn lần đầu trong ngày gửi pinpull_win (chờ server, thứ tự rút chốt phải là một
// thứ tự thắng ghi sẵn) rồi hiện thưởng. Thắng đủ ba màn là một ngày tròn; mỗi 5 ngày tròn liên tiếp tặng Phù Thiên Thư.
// Màn đã nhận vẫn chơi lại được cho vui (không thưởng). Mini game và hình học kho màn nạp lười khi bấm Chơi.
// Dữ liệu: pinpullView của @nxt/core. data-testid: pinpull, pinpull-keys, pinpull-streak, pinpull-level-<tier>, pinpull-play-<tier>,
// pinpull-stamp-<tier>, pinpull-lock, pinpull-game (nút Thoát của mini game đóng lớp này).
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { defaultContent, pinpullView } from '@nxt/core';
import type { PinpullLevelView } from '@nxt/core';
import { pinpullData } from '@nxt/data';
import type { LevelDef, LevelResult, MiniHeroId } from '../../minigame';
import { gameNow, selState, useGame } from '../store';
import { Button, Panel, Toast, fmt } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ScreenShellProps } from '../components/ScreenShell';
import { ItemIcon } from '../components/ItemIcon';
import { pinpullSfx } from '../../audio/pinpull';
import './pinpull.css';

const MiniGame = lazy(() => import('../../minigame/MiniGame').then(m => ({ default: m.MiniGame })));
const TIER_NAMES = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' } as const;
/** Tướng đứng trong phòng theo bậc (ba con rối có sẵn của mini game). */
const TIER_HERO: Record<1 | 2 | 3, MiniHeroId> = { 1: 'tru_bat_gioi', 2: 'lu_bo', 3: 'thanh_giong' };

let poolCache: Promise<LevelDef[]> | null = null;
function loadPool(): Promise<LevelDef[]> {
  poolCache ??= import('../../minigame/pool/pool.json').then(m => (m.default as unknown as LevelDef[]));
  return poolCache;
}

const DAY_MS = 86_400_000, HOUR_MS = 3_600_000;
function msToReset(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR_MS;
  return DAY_MS - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
}
function fmtLeft(ms: number) {
  const h = Math.floor(ms / HOUR_MS), m = Math.max(1, Math.ceil((ms % HOUR_MS) / 60000));
  return h > 0 ? `${h} giờ ${m === 60 ? 59 : m} phút` : `${m} phút`;
}

export function PinPull({ shell }: { shell: Pick<ScreenShellProps, 'tabs' | 'tab' | 'onTab'> }) {
  const state = useGame(selState);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const now = gameNow();
  const view = pinpullView(state, { now, content: defaultContent() });
  const [playing, setPlaying] = useState<{ view: PinpullLevelView; level: LevelDef } | null>(null);
  const [busy, setBusy] = useState(false);
  const toastRef = useRef<ToastHandle>(null);
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 30_000); return () => clearInterval(t); }, []);

  const play = async (lv: PinpullLevelView) => {
    setBusy(true);
    try {
      const pool = await loadPool();
      const level = pool.find(l => l.id === lv.level.id);
      if (!level) { toastRef.current?.show('Không tải được màn này, thử lại sau', 2400); return; }
      setPlaying({ view: lv, level });
    } finally {
      setBusy(false);
    }
  };

  const onResult = async (r: LevelResult) => {
    const cur = playing;
    if (!cur || !r.won) return;
    // Màn đã nhận hôm nay thì chơi cho vui, không gửi.
    const fresh = pinpullView(useGame.getState().state, { now: gameNow(), content: defaultContent() }).levels.find(l => l.level.id === cur.view.level.id);
    if (!fresh || fresh.won) return;
    const res = await dispatchAsync({ kind: 'pinpull_win', level: cur.view.level.id, order: r.pinsPulled });
    if (!res.ok) { toastRef.current?.show(res.error, 2800); return; }
    const meta = res.result.meta ?? {};
    if (meta['streakGift']) toastRef.current?.show(`Đủ ${pinpullData.streakDays} ngày tròn liên tiếp, tặng thêm Phù Thiên Thư`, 2800);
    showReward(res.result.reward);
  };

  const every = Math.max(1, pinpullData.streakDays);
  return (
    <ScreenShell title="Rút Chốt" testId="pinpull" scroll={false} {...shell}>
      <div className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-2">
        <Panel tone="gold" title="Quảng Cáo Láo hằng ngày" className="px-3 pb-3">
          <p className="mb-2 text-center text-[12px] font-bold leading-snug text-muted">
            Mỗi ngày ba màn rút chốt. Thắng màn lần đầu trong ngày là dùng một Chìa Khóa mở rương.
          </p>
          <div className="pp-stats" data-testid="pinpull-status">
            <div data-testid="pinpull-keys">
              <span className="pp-keys">
                {view.levels.map((l, i) => <span key={i} className={`pp-key ${l.won ? 'is-used' : ''}`} aria-hidden />)}
              </span>
              <span>Chìa còn <b className="num text-cream">{view.keys}</b></span>
            </div>
            <div data-testid="pinpull-streak">
              <b className="num text-gold">{view.streak}</b>
              <span>Ngày tròn liên tiếp</span>
            </div>
            <div>
              <span className="flex items-center gap-1"><ItemIcon item={pinpullData.streakReward[0]!.item} size={22} /><b className="num">{view.toStreakReward}</b></span>
              <span>Ngày nữa tới quà</span>
            </div>
          </div>
          <p className="mt-1.5 text-center text-[11px] font-bold text-muted">
            Màn mới sau <b className="num text-cream">{fmtLeft(msToReset(now))}</b>. Đủ {every} ngày tròn liên tiếp tặng Phù Thiên Thư.
          </p>
          {view.lock && <p className="mt-1 text-center text-[12px] font-extrabold text-lose" data-testid="pinpull-lock">{view.lock}</p>}
        </Panel>

        {view.levels.map(lv => (
          <Panel key={lv.level.id} title={lv.level.title} className={`pp-card tier-${lv.level.tier} px-3 pb-3`} data-testid={`pinpull-level-${lv.level.tier}`}>
            {lv.won && <div className="pp-stamp" data-testid={`pinpull-stamp-${lv.level.tier}`}>Đã nhận</div>}
            <div className="flex items-center gap-3">
              <span className={`pp-tier tier-${lv.level.tier}`}>{TIER_NAMES[lv.level.tier]}</span>
              <div className="min-w-0 flex-1 text-[12px] font-bold leading-snug">
                <span className="flex items-center gap-1">
                  <ItemIcon item="vang" size={20} /><b className="num text-gold">{fmt(lv.gold)}</b>
                  <span className="text-muted">Đồng Xu Vàng</span>
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-muted">
                  <ItemIcon item={pinpullData.chanceItem} size={18} /> {lv.chance}% có thêm Phù Thường
                </span>
              </div>
              <Button tone={lv.won ? undefined : 'son'} size="sm" shine={!lv.won && view.unlocked} disabled={!view.unlocked || busy}
                onClick={() => void play(lv)} data-testid={`pinpull-play-${lv.level.tier}`}>
                {lv.won ? 'Chơi lại' : 'Chơi'}
              </Button>
            </div>
          </Panel>
        ))}
      </div>

      {playing && (
        <div className="pp-game" data-testid="pinpull-game">
          <Suspense fallback={<div className="pp-loading">Đang dựng màn</div>}>
            <MiniGame mode="game" hero={TIER_HERO[playing.view.level.tier]} levels={[playing.level]} level={0} single adDemo="never"
              onEvents={pinpullSfx.frame} onResult={r => void onResult(r)} onExit={() => setPlaying(null)} />
          </Suspense>
        </div>
      )}
      <Toast ref={toastRef} />
    </ScreenShell>
  );
}
