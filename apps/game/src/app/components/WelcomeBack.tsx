// Popup chào mừng quay lại (người mới): vắng app trên 30 phút mà rương treo máy đã có từ 30 phút thưởng thì
// lần tới màn Nhà hiện bảng tổng kết: đã vắng bao lâu, thưởng treo máy đang chờ, nút Nhận, nút quảng cáo nhân đôi khi đã mở và
// còn lượt (dùng chung useIdleActions với hộp IdleChest). Giờ vắng đo bằng giờ máy thật: localStorage giữ lần cuối thấy app
// (cập nhật mỗi phút khi app đang hiện và lúc ẩn app). Chỉ hiện khi đã xong tutorial và không vướng popup khác (lịch đăng nhập,
// thưởng, thông báo, mở khóa, hội thoại); vướng thì đợi, quá 30 giây thì bỏ lượt này.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, idlePreview } from '@nxt/core';
import type { CommandResult } from '@nxt/core';
import { t } from '../../i18n';
import { gameNow, useGame } from '../store';
import { ItemIcon } from './ItemIcon';
import { Button, fmt, Modal, Panel } from './ui';
import { useIdleActions } from './IdleChest';

/** Vắng từ chừng này trở lên mới chào (và rương phải có từ chừng này thưởng). */
export const AWAY_MS = 30 * 60_000;
const KEY = 'nxt.lastSeen';
const QUEUE_MS = 30_000;

function readSeen(): number {
  try { return Number(localStorage.getItem(KEY) ?? 0) || 0; } catch { return 0; }
}
function writeSeen(t: number) {
  try { localStorage.setItem(KEY, String(t)); } catch { /* chế độ riêng tư: bỏ qua */ }
}

/** Lần vắng chưa chào (ms), 0 là không có. */
let pendingAway = 0;
const listeners = new Set<() => void>();

/** Có vắng đủ lâu thì ghi lần vắng chờ chào. Xong thì đóng dấu giờ thấy app. */
function markBack() {
  const now = Date.now();
  const last = readSeen();
  if (last > 0 && now - last >= AWAY_MS) {
    pendingAway = now - last;
    listeners.forEach(f => f());
  }
  writeSeen(now);
}

/** Cắm một lần cho cả app (lúc module nạp): đo lúc mở app, lúc app hiện lại; đóng dấu mỗi phút và lúc ẩn. */
let installed = false;
function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  markBack();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') markBack();
    else writeSeen(Date.now());
  });
  window.addEventListener('pagehide', () => writeSeen(Date.now()));
  window.setInterval(() => { if (document.visibilityState === 'visible') writeSeen(Date.now()); }, 60_000);
}
install();

/** Chuỗi "2 giờ 15 phút" cho thời gian vắng. */
export function awayText(ms: number): string {
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return h > 0 ? `${d} ngày ${h} giờ` : `${d} ngày`;
  if (h > 0) return mm > 0 ? `${h} giờ ${mm} phút` : `${h} giờ`;
  return `${mm} phút`;
}

/** Popup cần hiện không: vắng đủ lâu, rương có từ AWAY_MS thưởng. Thuần, để test. */
export function welcomeDue(awayMs: number, idle: { elapsedMs: number; reward: unknown[] }): boolean {
  return awayMs >= AWAY_MS && idle.elapsedMs >= AWAY_MS && idle.reward.length > 0;
}

export function WelcomeBack({ toast }: { toast: (text: ReactNode) => void }) {
  const done = useGame(s => s.state.story.tutorialDone);
  const [away, setAway] = useState(0);
  // Nhận lần vắng chờ chào (lúc gắn và khi app hiện lại), rồi xếp hàng chờ hết popup khác.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick(t => t + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  useEffect(() => {
    if (!done || pendingAway <= 0) return;
    const ms = pendingAway;
    const t0 = Date.now();
    let t = 0;
    const tryShow = () => {
      const s = useGame.getState();
      const busy = s.loginOpen || !!s.reward || !!s.notice || s.devOpen || s.screen !== 'home'
        || !!document.querySelector('[data-testid="unlock-popup"], [data-testid="legal-gate"], [data-testid="dialogue"], [data-testid="idle-chest-modal"]');
      if (!busy) {
        pendingAway = 0;
        const idle = idlePreview(s.state, gameNow(), defaultContent());
        if (welcomeDue(ms, idle)) setAway(ms);
        return;
      }
      if (Date.now() - t0 < QUEUE_MS) t = window.setTimeout(tryShow, 1200);
      else pendingAway = 0;
    };
    t = window.setTimeout(tryShow, 700);
    return () => clearTimeout(t);
  }, [done, tick]);
  if (away <= 0) return null;
  return <WelcomeBox away={away} toast={toast} onClose={() => setAway(0)} />;
}

function WelcomeBox({ away, toast, onClose }: { away: number; toast: (text: ReactNode) => void; onClose: () => void }) {
  const state = useGame(s => s.state);
  const showReward = useGame.getState().showReward;
  const [now, setNow] = useState(gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 1000); return () => clearInterval(t); }, []);
  const idle = idlePreview(state, now, defaultContent());
  const closed = useRef(false);
  const after = (result: CommandResult) => {
    if (closed.current) return;
    closed.current = true;
    onClose();
    if (result.reward.length > 0 || (result.equips?.length ?? 0) > 0) showReward(result.reward, result.equips);
    else toast('Rương trống. Treo thêm chút nữa.');
  };
  const { pending, claim, watchAd, noAdNet, modalNode } = useIdleActions(idle, toast, after);
  const canAd = !idle.autoDouble && !noAdNet && idle.ad.unlocked && idle.ad.left > 0;
  return (
    <Modal onClose={onClose} testId="welcome-back">
      <Panel tone="gold" corners title="Mừng sếp quay lại" className="p-4 text-center">
        <p className="text-[13px] font-bold leading-snug text-cream">
          Sếp vắng <b className="num text-gold" data-testid="welcome-away">{awayText(away)}</b>. Đội vẫn đánh đều, đây là phần lương treo máy.
        </p>
        <div className="well mt-3 flex flex-wrap justify-center gap-2 p-2.5" data-testid="welcome-rewards">
          {idle.reward.map(r => (
            <span key={r.item} className="flex flex-col items-center gap-0.5">
              <ItemIcon item={r.item} qty={r.qty} size={44} />
              <span className="num text-[12px] font-extrabold text-cream">{fmt(r.qty)}</span>
            </span>
          ))}
          {idle.equipExpected >= 0.5 && <span className="chip self-center">khoảng {fmt(idle.equipExpected)} trang bị</span>}
        </div>
        {idle.cozyGold > 0 && <p className="mt-1.5 text-[12px] font-bold text-cream">{t('dorm.decor.idle', { n: fmt(idle.cozyGold) })}</p>}
        {idle.full && <p className="mt-1.5 text-[11px] font-bold text-lose">Rương đã đầy, treo thêm cũng không tăng. Nhớ ghé thường hơn.</p>}
        <div className={`mt-3 grid gap-2 ${canAd ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <Button tone={canAd ? 'ngoc' : 'gold'} shine={!canAd} disabled={pending} onClick={() => void claim()} sfx="reward" data-testid="welcome-claim">
            {pending ? 'Đang nhận' : 'Nhận'}
          </Button>
          {canAd && (
            <Button tone="gold" shine disabled={pending} onClick={() => void watchAd()} data-testid="welcome-ad">
              Quảng cáo x{idle.ad.mult}
            </Button>
          )}
        </div>
        {canAd && <p className="mt-1.5 text-[11px] font-bold text-muted">Xem quảng cáo để nhân đôi, còn {idle.ad.left}/{idle.ad.max} lượt hôm nay.</p>}
        <Button tone="ghost" size="sm" className="mt-1 text-muted" sfx="back" onClick={onClose} data-testid="welcome-later">Để sau</Button>
      </Panel>
      {modalNode}
    </Modal>
  );
}
