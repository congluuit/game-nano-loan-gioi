// Popup quà đăng nhập: lịch 7 ngày đầu (ô ngày 3 Trương Phi, ngày 7 Quan Vũ lớn
// có tranh tướng), sau đó lịch tháng 28 ô lưới 7x4 (ô 28 chọn 1 SSR trong 3). Ô hôm nay sáng và nhấp nháy, ô đã nhận đóng dấu.
// App mở khi vào game nếu hôm nay chưa nhận (store.loginOpen); màn Nhà có nút mở lại. Nhận xong có tướng thì hiện khung báo
// tướng mới (hoặc đã có, ra mảnh) trước RewardPopup. Đã nhận hôm nay thì nút thành Đóng và ghi giờ tới lần sau (mốc reset ngày).
// Dữ liệu: loginStatus(state, { now: gameNow(), content }) của @nxt/core; lệnh claim_login { pick? }.
import { useEffect, useRef, useState } from 'react';
import { defaultContent, loginStatus } from '@nxt/core';
import type { LoginDayView } from '@nxt/core';
import { content, itemDef } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Modal, Toast, fmt, uiSfx } from './ui';
import type { ToastHandle } from './ui';
import { ItemIcon } from './ItemIcon';
import { HeroSplash } from './HeroSplash';
import './login.css';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Mili giây tới mốc reset ngày kế tiếp (economy.daily, mặc định 05:00 giờ Việt Nam), cùng cách tính với dayKey. */
function msToReset(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR_MS;
  return DAY_MS - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
}
const resetClock = () => `${String(defaultContent().economy.daily.resetHour).padStart(2, '0')}:00`;

function fmtLeft(ms: number) {
  const h = Math.floor(ms / HOUR_MS), m = Math.max(1, Math.ceil((ms % HOUR_MS) / 60000));
  return h > 0 ? `${h} giờ ${m === 60 ? 59 : m} phút` : `${m} phút`;
}

/** Vẽ lại mỗi ms mili giây cho dòng đếm ngược. Giờ đọc bằng gameNow() lúc render để đổi đồng hồ dev là thấy ngay. */
function useTick(ms: number) {
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), ms); return () => clearInterval(t); }, [ms]);
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;
const heroRarity = (id: string) => content.heroes[id]?.rarity ?? '';
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');
const rewardText = (r: Reward) => r.map(x => `${itemDef(x.item).name} x${fmt(x.qty)}`).join(', ');

/** Khung báo tướng sau khi nhận: tướng mới về đội, hoặc đã có thì ra bao nhiêu mảnh. */
interface Reveal { heroId: string; fresh: boolean; shards: number; reward: Reward; title: string }

export function LoginCalendar({ onClose }: { onClose: () => void }) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const showReward = useGame(s => s.showReward);
  useTick(20000);
  const now = gameNow();
  const toast = useRef<ToastHandle>(null);
  const [picking, setPicking] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  const st = loginStatus(state, { now, content: defaultContent() });
  const today = st.days.find(d => d.today) ?? st.days[st.next - 1]!;
  const needPick = st.canClaim && !!today.pick?.length;

  const claim = (pick?: string) => {
    const before = useGame.getState().state.heroes;
    const r = dispatch(pick ? { kind: 'claim_login', pick } : { kind: 'claim_login' });
    if (!r.ok) { toast.current?.show(reason(r.error)); return; }
    setPicking(false);
    const reward = r.result.reward;
    const title = `Quà ngày ${today.day}`;
    const heroId = pick ?? today.hero;
    if (heroId) {
      const shards = reward.find(x => x.item === `manh_${heroId}`)?.qty ?? 0;
      setReveal({ heroId, fresh: !before[heroId] && !!useGame.getState().state.heroes[heroId], shards, reward, title });
      return;
    }
    showReward(reward, r.result.equips);
  };

  const closeReveal = () => {
    if (reveal) showReward(reveal.reward);
    setReveal(null);
  };

  return (
    <Modal onClose={reveal ? closeReveal : picking ? () => setPicking(false) : onClose} testId="login-calendar">
      <div className={`login-box ${st.phase === 'month' ? 'is-month' : ''}`}>
        {reveal ? (
          <HeroReveal reveal={reveal} onDone={closeReveal} />
        ) : picking && today.pick ? (
          <PickHero day={today} owned={id => !!state.heroes[id]} onBack={() => setPicking(false)} onPick={claim} />
        ) : (
          <>
            <div className="login-ribbon font-display">{st.phase === 'week' ? 'Quà 7 ngày đầu' : 'Lịch tháng'}</div>
            <p className="login-sub">
              {st.phase === 'week'
                ? 'Mỗi ngày đăng nhập nhận một ô. Nghỉ hôm nào thì quà chờ hôm đó, không ai lấy mất.'
                : `28 ô, ô cuối chọn 1 tướng SSR. Vòng ${st.days.every(d => d.claimed) ? st.cycles : st.cycles + 1}.`}
            </p>
            {st.phase === 'week' ? <WeekGrid days={st.days} canClaim={st.canClaim} /> : <MonthGrid days={st.days} canClaim={st.canClaim} />}
            <div className="login-actions">
              {st.canClaim ? (
                <>
                  <Button tone="ghost" size="sm" onClick={onClose} sfx="back" data-testid="login-later">Để sau</Button>
                  <Button tone="gold" size="lg" shine className="flex-1" sfx="reward"
                    onClick={() => (needPick ? setPicking(true) : claim())} data-testid="login-claim">
                    {needPick ? 'Chọn tướng' : `Nhận ngày ${today.day}`}
                  </Button>
                </>
              ) : (
                <div className="flex w-full flex-col items-center gap-1.5">
                  <div className="login-next" data-testid="login-next">
                    Đã nhận hôm nay. Ô kế mở lúc {resetClock()}, còn <b className="num">{fmtLeft(msToReset(now))}</b>
                  </div>
                  <Button tone="dark" block onClick={onClose} sfx="back" data-testid="login-close">Đóng</Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <Toast ref={toast} className="top-6" />
    </Modal>
  );
}

// Lịch 7 ngày
// Lưới 3 cột: ngày 3 cao hai hàng ở cột phải, ngày 7 rộng hai cột ở hàng cuối.
const WEEK_AREA: Record<number, string> = { 1: 'd1', 2: 'd2', 3: 'd3', 4: 'd4', 5: 'd5', 6: 'd6', 7: 'd7' };

function WeekGrid({ days, canClaim }: { days: LoginDayView[]; canClaim: boolean }) {
  return (
    <div className="login-week" data-testid="login-week">
      {days.map(d => (d.hero
        ? <HeroDay key={d.day} d={d} canClaim={canClaim} />
        : <ItemDay key={d.day} d={d} canClaim={canClaim} />))}
    </div>
  );
}

const dayClass = (d: LoginDayView, canClaim: boolean) =>
  `login-day ${d.claimed ? 'is-claimed' : ''} ${d.today && canClaim ? 'is-today' : ''}`;

function ItemDay({ d, canClaim }: { d: LoginDayView; canClaim: boolean }) {
  return (
    <div className={dayClass(d, canClaim)} style={{ gridArea: WEEK_AREA[d.day] }} data-testid={`login-day-${d.day}`}>
      <div className="login-day-label">Ngày {d.day}</div>
      <div className="login-day-items">
        {d.reward.map((r, i) => <ItemIcon key={`${r.item}-${i}`} item={r.item} qty={r.qty} size={d.reward.length > 1 ? 36 : 46} showQty />)}
      </div>
      {d.claimed && <Stamp />}
    </div>
  );
}

function HeroDay({ d, canClaim }: { d: LoginDayView; canClaim: boolean }) {
  const id = d.hero!;
  return (
    <div className={`${dayClass(d, canClaim)} is-hero`} style={{ gridArea: WEEK_AREA[d.day] }} data-testid={`login-day-${d.day}`}>
      <HeroSplash heroId={id} className="login-splash">
        <div className="login-day-label">Ngày {d.day}</div>
        <div className="login-hero-name">
          <span className={`login-rarity is-${heroRarity(id).toLowerCase()}`}>{heroRarity(id)}</span>
          <span className="font-display sticker-sm">{heroName(id)}</span>
        </div>
      </HeroSplash>
      {d.claimed && <Stamp />}
    </div>
  );
}

/** Dấu "Đã nhận" đóng chéo lên ô, vẽ bằng CSS. */
function Stamp() {
  return <div className="login-stamp font-display" aria-label="Đã nhận">Đã nhận</div>;
}

// Lịch tháng
function MonthGrid({ days, canClaim }: { days: LoginDayView[]; canClaim: boolean }) {
  const [sel, setSel] = useState(() => days.find(d => d.today)?.day ?? 1);
  const cur = days.find(d => d.day === sel) ?? days[0]!;
  return (
    <>
      <div className="login-month" data-testid="login-month">
        {days.map(d => (
          <button key={d.day} data-sfx="none"
            className={`${dayClass(d, canClaim)} login-mday ${d.pick ? 'is-pick' : ''} ${d.reward.length > 1 ? 'is-big' : ''} ${sel === d.day ? 'is-sel' : ''}`}
            onClick={() => { uiSfx(); setSel(d.day); }} data-testid={`login-day-${d.day}`}>
            <span className="login-mday-num num">{d.day}</span>
            {d.pick
              ? <span className="login-mday-ssr font-display">SSR</span>
              : d.reward[0] && <ItemIcon item={d.reward[0].item} qty={d.reward[0].qty} size={30} />}
            {d.claimed && <span className="login-check" aria-label="Đã nhận" />}
          </button>
        ))}
      </div>
      <div className="login-info" data-testid="login-info">
        <b>Ngày {cur.day}:</b>{' '}
        {cur.pick ? `chọn 1 trong ${cur.pick.map(heroName).join(', ')}` : rewardText(cur.reward)}
        {cur.claimed && <span className="text-win"> (đã nhận)</span>}
      </div>
    </>
  );
}

// Chọn 1 SSR (ô 28)
function PickHero({ day, owned, onBack, onPick }: {
  day: LoginDayView; owned: (id: string) => boolean; onBack: () => void; onPick: (id: string) => void;
}) {
  const [sel, setSel] = useState<string | null>(null);
  return (
    <div data-testid="login-pick">
      <div className="login-ribbon font-display">Chọn 1 tướng SSR</div>
      <p className="login-sub">Chọn kỹ. Đổi ý thì đợi thêm 28 ngày nữa.</p>
      <div className="login-pick-row">
        {day.pick!.map(id => (
          <button key={id} data-sfx="none" className={`login-pick ${sel === id ? 'is-sel' : ''}`}
            onClick={() => { uiSfx(); setSel(id); }} data-testid={`login-pick-${id}`}>
            <HeroSplash heroId={id} className="login-pick-splash" />
            <span className="login-pick-name">{heroName(id)}</span>
            <span className="login-pick-note">{owned(id) ? 'Đã có, ra mảnh' : 'Chưa có'}</span>
          </button>
        ))}
      </div>
      <div className="login-actions">
        <Button tone="dark" onClick={onBack} sfx="back">Quay lại</Button>
        <Button tone="gold" size="lg" shine className="flex-1" disabled={!sel} sfx="reward"
          onClick={() => sel && onPick(sel)} data-testid="login-pick-claim">
          {sel ? `Nhận ${heroName(sel)}` : 'Chọn một tướng'}
        </Button>
      </div>
    </div>
  );
}

// Báo tướng
function HeroReveal({ reveal: r, onDone }: { reveal: Reveal; onDone: () => void }) {
  useEffect(() => { uiSfx('reward'); }, []);
  return (
    <div className="login-reveal" data-testid="login-reveal">
      <div className="login-ribbon font-display">{r.fresh ? 'Tướng mới về đội' : 'Tướng đã có'}</div>
      <HeroSplash heroId={r.heroId} className={`login-reveal-splash ${r.fresh ? 'is-fresh' : ''}`}>
        <div className="login-reveal-name">
          <span className={`login-rarity is-${heroRarity(r.heroId).toLowerCase()}`}>{heroRarity(r.heroId)}</span>
          <span className="font-display sticker text-3xl">{heroName(r.heroId)}</span>
        </div>
      </HeroSplash>
      <p className="login-sub mt-2">
        {r.fresh
          ? `${heroName(r.heroId)} đã gia nhập. Xếp vào trận là đánh được ngay.`
          : r.shards > 0
            ? `Bạn đã có ${heroName(r.heroId)}, quà đổi ra ${fmt(r.shards)} mảnh để lên sao.`
            : `Bạn đã có ${heroName(r.heroId)}.`}
      </p>
      <Button tone="gold" size="lg" block shine className="mt-2" onClick={onDone} data-testid="login-reveal-ok">
        {r.reward.length > 0 ? 'Xem quà' : 'Tuyệt'}
      </Button>
    </div>
  );
}
