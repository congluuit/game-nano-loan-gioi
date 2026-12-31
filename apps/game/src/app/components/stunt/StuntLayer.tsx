// Giao diện stunt "Hội chiếm app". App gắn một lớp này cho mọi màn trong game
// (không ở màn chào, chọn máy chủ). Khi sự kiện có theme hoi_chiem_app đang chạy theo giờ game, Cài đặt chưa tắt
// (settings.hideStunt) và cả cụm chưa gỡ đủ biển chung (EventBossState.cleared của stunt-core):
//   - gốc tài liệu có data-stunt="hoi_chiem_app": stunt.css đổi họa tiết (viền nút nhấp nháy nhẹ, nhãn chữ chen vào tiêu đề màn
//     lấy từ --stunt-insert), giữ màu giảm bão hòa, không che nút, không đổi luồng nạp;
//   - màn Nhà có băng quảng cáo giả chạy chữ (StuntAdBanner), bấm vào thì ra câu của Hội, không dẫn đi nạp;
//   - thỉnh thoảng hộp thoại Thông Báo Cập Nhật nhảy ra (nhịp và trần mỗi ngày ở stuntState.ts). "Để sau" gửi stunt_dismiss
//     (còn lượt thì nhận kim cương), nút đặt data-sfx="none" và phát adStuntSfx.later(); "Cập nhật" đi chương 15 nếu đã mở,
//     không thì màn Sự kiện (thẻ Gỡ Quảng Cáo).
// Cả cụm gỡ xong biển giữa phiên thì phát adStuntSfx.clear() một lần và tắt giao diện. Chữ lấy từ story/stunt.ts.
import { useEffect, useRef, useState } from 'react';
import { defaultContent } from '@nxt/core';
import type { Command } from '@nxt/core';
import { adStuntSfx } from '../../../audio';
import { STUNT_END_LINES, STUNT_HOME_LINES, STUNT_TAKEOVER } from '../../../story/stunt';
import { eventExtraOnline, loadEventBoss } from '../../../net/events-extra';
import { gameNow, useGame } from '../../store';
import type { Screen } from '../../store';
import { Button, Toast } from '../ui';
import type { ToastHandle } from '../ui';
import { notePopup, pick, popupDue, STUNT_CHAPTER, STUNT_THEME, stuntNow, updateTarget } from './stuntState';
import type { PopupLog, StuntNow } from './stuntState';
import { useOngTaoSfx } from './useOngTaoSfx';
import './stunt.css';

const LOG_KEY = 'nxt-stunt-popup';
/** Giờ game đổi theo phút: đo lại lịch mỗi chừng này (đồng hồ dev đổi thì trang tải lại). */
const TICK_MS = 15_000;
/** Hỏi bộ đếm biển chung mỗi chừng này khi có máy chủ. */
const CLEAR_POLL_MS = 5 * 60_000;
/** Màn không cho hộp thoại chen vào: trận, Nạp (không đứng cạnh luồng thanh toán), Cài đặt (đang tìm chỗ tắt). */
const NO_POPUP: readonly Screen[] = ['battle', 'topup', 'settings', 'legal', 'account'];

function readLog(): PopupLog | null {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_KEY) ?? 'null') as PopupLog | null;
    return v && typeof v.day === 'string' && typeof v.n === 'number' && typeof v.last === 'number' ? v : null;
  } catch { return null; }
}
/** Tiếng và câu gỡ xong chỉ một lần mỗi lượt trên máy này (những lần mở app sau thì giao diện thường, im lặng). */
function firstClear(run: string): boolean {
  try {
    const k = `nxt-stunt-cleared:${run}`;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, '1');
  } catch { /* bộ nhớ bị chặn: phát mỗi phiên */ }
  return true;
}
function writeLog(v: PopupLog) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(v)); } catch { /* bộ nhớ bị chặn: chỉ giữ trong phiên */ }
}

/** Lệnh tắt hoặc bật giao diện stunt (set_settings.hideStunt). Settings.tsx dùng. */
export const hideStuntCmd = (hide: boolean): Command => ({ kind: 'set_settings', hideStunt: hide });

/** Lượt stunt đang chạy theo giờ game, đo lại mỗi TICK_MS. null là giao diện thường. */
export function useStuntNow(): StuntNow | null {
  const state = useGame(s => s.state);
  const [now, setNow] = useState(gameNow);
  useEffect(() => { const t = window.setInterval(() => setNow(gameNow()), TICK_MS); return () => clearInterval(t); }, []);
  return stuntNow(state, now);
}

/** Cả cụm đã gỡ đủ biển chung chưa (GET /v1/events/boss/:event, cleared hoặc pct 100). Offline thì không bao giờ gỡ sớm. */
function useCleared(v: StuntNow | null): boolean {
  const [cleared, setCleared] = useState(false);
  const event = v?.event, run = v?.run;
  useEffect(() => {
    if (!event || !run || !eventExtraOnline()) return;
    const def = defaultContent().events.events.find(e => e.id === event);
    if (!def?.boss) return;
    let live = true;
    const ask = () => {
      void loadEventBoss(def, run).then(b => {
        if (!live || !b) return;
        const done = b.cleared === true || b.pct >= 100;
        if (done) setCleared(true);
      });
    };
    ask();
    const t = window.setInterval(ask, CLEAR_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [event, run]);
  return cleared;
}

export function StuntLayer({ screen }: { screen: Screen }) {
  const view = useStuntNow();
  const cleared = useCleared(view);
  const on = !!view && !view.hidden && !cleared;
  const toast = useRef<ToastHandle>(null);
  const [popup, setPopup] = useState<number | null>(null);
  const since = useRef<number | null>(null);
  const wasOn = useRef(false);
  // Lễ Ông Táo không thuộc stunt nhưng cũng là âm lễ Mùa 2 cần nối mà không sửa màn Sự kiện.
  useOngTaoSfx(screen);

  // Gỡ đủ biển giữa phiên: tiếng biển đổ dồn, câu hệ thống, rồi giao diện về thường.
  useEffect(() => {
    if (cleared && view && !view.hidden && firstClear(view.run)) {
      adStuntSfx.clear();
      toast.current?.show(STUNT_END_LINES[0]!.text, 3200);
    }
  }, [cleared]);

  // Cờ trên gốc tài liệu cho stunt.css, và chữ chen tiêu đề đổi theo màn.
  useEffect(() => {
    const root = document.documentElement;
    // Trong trận thì để giao diện trận yên, họa tiết quay lại khi ra.
    if (!on || screen === 'battle') {
      root.removeAttribute('data-stunt');
      root.style.removeProperty('--stunt-insert');
      return;
    }
    root.setAttribute('data-stunt', STUNT_THEME);
    root.style.setProperty('--stunt-insert', JSON.stringify(pick(STUNT_TAKEOVER.titleInsert, hashText(screen))));
  }, [on, screen]);
  useEffect(() => () => { document.documentElement.removeAttribute('data-stunt'); document.documentElement.style.removeProperty('--stunt-insert'); }, []);

  // Nhịp hộp thoại: kiểm mỗi 5 giây, chỉ khi không có popup khác đang mở.
  useEffect(() => {
    if (!on) { since.current = null; wasOn.current = false; return; }
    if (!wasOn.current) { wasOn.current = true; since.current = gameNow(); }
    const t = window.setInterval(() => {
      if (popup !== null || NO_POPUP.includes(useGame.getState().screen) || blocked()) return;
      const now = gameNow();
      const v = stuntNow(useGame.getState().state, now);
      if (!v || v.hidden) return;
      const log = readLog();
      if (!popupDue(log, now, v.day, since.current ?? now)) return;
      const next = notePopup(log, now, v.day);
      writeLog(next);
      adStuntSfx.popup();
      setPopup(next.n);
    }, 5000);
    return () => clearInterval(t);
  }, [on, popup]);

  // Tắt giữa chừng (Cài đặt, hết giờ, gỡ xong) thì đóng hộp thoại đang mở.
  useEffect(() => { if (!on) setPopup(null); }, [on]);

  if (!view) return null;
  return (
    <>
      {on && screen === 'home' && <StuntAdBanner onTap={k => toast.current?.show(pick(STUNT_HOME_LINES, k).text, 2600)} />}
      {on && popup !== null && view && (
        <StuntUpdateDialog n={popup} view={view}
          onLater={text => { setPopup(null); toast.current?.show(text, 2600); }}
          onUpdate={text => { setPopup(null); toast.current?.show(text, 2400); goUpdate(); }} />
      )}
      <Toast ref={toast} />
    </>
  );
}

/** Popup khác đang mở (thưởng, lịch đăng nhập, mở tính năng, điều khoản, tutorial) thì hộp thoại chờ lượt sau. */
function blocked(): boolean {
  const g = useGame.getState();
  if (g.reward || g.loginOpen || g.devOpen || !g.state.story.tutorialDone) return true;
  return !!document.querySelector(
    '[data-testid="unlock-popup"], [data-testid="legal-gate"], [data-testid="name-entry"], [data-testid^="guide"], [data-testid="dialogue"], .modal-veil'
  );
}

function goUpdate() {
  const g = useGame.getState();
  if (updateTarget(g.state, gameNow()) === 'campaign') g.openCampaign(STUNT_CHAPTER);
  else g.openEvents('go_quang_cao');
}

const hashText = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

// Hộp thoại Thông Báo Cập Nhật

function StuntUpdateDialog({ n, view, onLater, onUpdate }: {
  n: number; view: StuntNow; onLater: (text: string) => void; onUpdate: (text: string) => void;
}) {
  const dispatch = useGame(s => s.dispatch);
  const gems = view.dismissReward.find(r => r.item === 'kimcuong')?.qty ?? 0;
  const later = () => {
    adStuntSfx.later();
    if (view.dismissLeft > 0) {
      const r = dispatch({ kind: 'stunt_dismiss', event: view.event });
      if (r.ok) { onLater(pick(STUNT_TAKEOVER.laterGift, n)); return; }
    }
    onLater(pick(STUNT_TAKEOVER.laterNoGift, n));
  };
  return (
    <div className="stunt-veil" data-testid="stunt-popup" role="dialog" aria-modal aria-labelledby="stunt-pop-title">
      <div className="stunt-pop animate-pop-in">
        <div className="stunt-pop-bar">
          <span className="stunt-pop-dot" />
          <span id="stunt-pop-title" className="stunt-pop-title">{STUNT_TAKEOVER.popupTitle}</span>
          <span className="stunt-pop-ver num">v2.0</span>
        </div>
        <div className="stunt-pop-body">
          <p className="stunt-pop-text" data-testid="stunt-popup-text">{pick(STUNT_TAKEOVER.popupBody, n - 1)}</p>
          <div className="stunt-pop-load" aria-hidden><span /></div>
          <p className="stunt-pop-note">
            {view.dismissLeft > 0 && gems > 0
              ? `Bấm Để sau còn nhận ${gems} kim cương, hôm nay còn ${view.dismissLeft} lần.`
              : 'Hôm nay bấm Để sau hết quà rồi. Bấm vẫn được.'}
          </p>
        </div>
        <div className="stunt-pop-actions">
          <Button tone="dark" size="sm" sfx="none" className="flex-1" onClick={later} data-testid="stunt-later">{STUNT_TAKEOVER.buttonLater}</Button>
          <Button tone="ngoc" size="sm" className="flex-1" onClick={() => onUpdate(pick(STUNT_TAKEOVER.updateGo, n))} data-testid="stunt-update">
            {STUNT_TAKEOVER.buttonUpdate}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Băng quảng cáo giả ở màn Nhà

/** Băng chữ chạy dán xéo dưới thanh trên của màn Nhà: chỉ là chữ, bấm thì con rối than một câu, không dẫn tới Nạp. */
function StuntAdBanner({ onTap }: { onTap: (k: number) => void }) {
  const [k, setK] = useState(0);
  const items = [...STUNT_TAKEOVER.titleInsert, STUNT_TAKEOVER.popupTitle];
  const row = items.map((t, i) => <span key={i} className="stunt-ad-item">{t}</span>);
  return (
    <button type="button" className="stunt-ad" data-testid="stunt-ad" aria-label="Băng quảng cáo của Hội"
      onClick={() => { onTap(k); setK(k + 1); }}>
      <span className="stunt-ad-tag">QC</span>
      <span className="stunt-ad-track"><span className="stunt-ad-run">{row}{row}</span></span>
    </button>
  );
}
