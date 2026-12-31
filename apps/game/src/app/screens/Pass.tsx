// Màn Pass Mùa. Mở bằng openPass của store. Tông Giấy Mực (kit
// ), lớp riêng ở pass.css (tiền tố ps-).
// Từ trên xuống: đầu mùa (dấu cấp, mùa, thanh điểm trong cấp, đếm ngược hết mùa, dấu đã mở trả phí hoặc nút Mở nhánh trả phí đi
// tới màn Nạp ở mục Pass); biển khóa khi chưa mở; dải 50 cấp cuộn ngang hai hàng (Miễn phí trên, Trả phí dưới, giữa là đường cấp),
// ô nhận được sáng có chấm đỏ, ô đã nhận đóng dấu, ô trả phí khi chưa mở có nhãn Khóa; đáy là câu giới thiệu và nút Nhận hết.
// Dữ liệu: passView(state, { now: gameNow(), content }) của @nxt/core; chữ monetizeTextOf().pass. Lệnh: pass_claim { level?, pick? }.
// Âm: passSfx.claim(số ô), passSfx.level khi cấp tăng lúc đang mở màn. Thưởng hiện bằng showReward.
// data-testid: pass, pass-lock, pass-level, pass-exp, pass-ends, pass-premium, pass-buy, pass-track, pass-free-<cấp>,
// pass-paid-<cấp>, pass-claim-all.
// Chủ đề mùa (seasonInfo: tên chủ đề, câu giới thiệu, màu nhấn theo token phe qua --ps-accent), số mùa ở dấu
// nhỏ cạnh tên. data-testid: pass-theme, pass-tagline.
// Ô chọn tướng (ThemePick) cho ô theo chủ đề có pick (cấp 50 trả phí): ba chân dung tướng chủ đề, mặc định tướng core
// tự chọn (themePick); lệnh nhận gửi pass_claim { level?, pick }. Ẩn khi ô đó đã nhận. data-testid: pass-pick, pass-pick-<id>.
// Mùa có skin ở cấp cuối nhánh trả phí (passView.skin) thì ô đó vẽ ảnh thẻ skin thay icon vật phẩm, dưới dải
// có khối "Áo cuối Pass" (ảnh thẻ, tên, cấp nhận, đã có thì ghi quà thay; bấm cuộn tới cột, nút Thử mở Phòng Thay Đồ). Nhận ô
// có vật phẩm skin thì chiếu màn mở skin mới (SkinUnlock). data-testid: pass-skin, pass-skin-try.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { defaultContent, passView } from '@nxt/core';
import type { PassLevelView } from '@nxt/core';
import { content as dataContent, itemDef, monetizeTextOf, skinOfItem, skinTextOf } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, FitText, Toast, short, uiSfx } from '../components/ui';
import { assetUrl } from '../../assets/url';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { GoldButton } from '../components/GameButtons';
import { Portrait } from '../components/Portrait';
import { RedDot } from '../components/RedDot';
import { passSfx } from '../../audio/events';
import { EventArt, fill, focusTopup, timeLeft } from './Topup';
import { betaOn } from '../../net/beta';
import { betaText } from '../../platform/beta';
import { seasonInfo } from './seasonInfo';
import './pass.css';
import { SkinCardImg } from '../components/skin/SkinCard';
import { SkinUnlock, skinsFromReward } from '../components/skin/SkinUnlock';
import { openWardrobe } from '../components/skin/open';
import { useMockSkin } from '../components/skin/mock';
import { useAttnMotionOff } from '../attn';
import { sk } from '../components/skin/text';

/** Bề rộng một cột cấp, khớp --ps-col trong pass.css (cuộn tới cấp đang đứng). */
const COL = 66;
/** Mốc lớn hiện dưới dải: mỗi 10 cấp. */
const GOAL_STEP = 10;

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

type CellState = 'ready' | 'done' | 'locked' | 'future';

function cellState(l: PassLevelView, paid: boolean, premium: boolean): CellState {
  if (paid ? l.paidClaimed : l.freeClaimed) return 'done';
  if (paid && !premium) return 'locked';
  return l.reached ? 'ready' : 'future';
}

function PassCell({ level, reward, state, paid, onTap }: { level: number; reward: Reward; state: CellState; paid: boolean; onTap: () => void }) {
  const first = reward[0];
  const more = reward.length - 1;
  // Ô có vật phẩm skin (cấp cuối nhánh trả phí) vẽ ảnh thẻ skin, các quà khác gom vào "+n".
  const skin = reward.map(r => skinOfItem(r.item)).find(Boolean);
  // Ô vừa mở (tới cấp) hoặc vừa nhận thì nảy một lần; lần vẽ đầu không nảy.
  const prev = useRef(state);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (prev.current === state) return;
    prev.current = state;
    if (state !== 'ready' && state !== 'done') return;
    setPop(true);
    const t = setTimeout(() => setPop(false), 560);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <button type="button" data-sfx="none" onClick={onTap} data-state={state} data-testid={`pass-${paid ? 'paid' : 'free'}-${level}`}
      className={`ps-cell ${paid ? 'is-paid' : ''} is-${state} ${pop ? 'ps-pop' : ''}`} title={reward.map(r => `${itemDef(r.item).name} x${r.qty}`).join(', ')}>
      {first && (skin
        ? <span className="ps-cell-art ps-cell-skin"><SkinCardImg heroId={skin.heroId} skinId={skin.id} /></span>
        : (
          <span className="ps-cell-art">
            <ItemIcon item={first.item} qty={first.qty} size={38} />
            <span className="ps-cell-qty num">{short(first.qty)}</span>
          </span>
        ))}
      {more > 0 && <span className="ps-cell-more num">+{more}</span>}
      {state === 'locked' && <span className="ps-cell-lock">Khóa</span>}
      {state === 'done' && <span className="ps-cell-stamp">Đã nhận</span>}
      <RedDot on={state === 'ready'} className="-right-1.5 -top-1.5" />
    </button>
  );
}

/** Chọn 1 trong ba tướng chủ đề nhận mảnh ở ô có pick (cấp 50 trả phí). */
function ThemePick({ heroes, level, value, onPick }: { heroes: string[]; level: number; value: string; onPick: (id: string) => void }) {
  return (
    <div className="ps-pick" data-testid="pass-pick">
      <div className="ps-h">
        <span className="font-brush text-[17px]">Quà cấp {level}</span>
        <span className="ps-hint">Chọn tướng nhận mảnh</span>
      </div>
      <div className="ps-pick-row">
        {heroes.map(id => (
          <button key={id} type="button" data-sfx="none" aria-pressed={id === value} data-testid={`pass-pick-${id}`}
            className={`paper ps-pick-hero ${id === value ? 'is-on' : ''}`} onClick={() => { uiSfx(); onPick(id); }}>
            <Portrait heroId={id} className="w-12" />
            <span className="ps-pick-name">{dataContent.heroes[id]?.name ?? id}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Pass() {
  const state = useGame(selState);
  const { dispatch, showReward, openTopup } = useGame.getState();
  const gc = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  const view = passView(state, { now: Math.max(now, gameNow()), content: gc });
  const text = monetizeTextOf().pass;
  const season = seasonInfo(Math.max(now, gameNow()), gc.season, view);
  const toast = useRef<ToastHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const openHero = useGame(s => s.openHero);
  /** Skin vừa nhận ở ô cấp cuối, chiếu màn mở skin mới. */
  const [unlockSkin, setUnlockSkin] = useState<string | null>(null);
  useMockSkin();
  const still = useAttnMotionOff();

  useEffect(() => {
    const t = setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, []);

  // Cấp tăng lúc đang mở màn (DevPanel, nhiệm vụ ngày ở lớp khác) thì kêu tiếng lên cấp.
  const lastLevel = useRef(view.level);
  useEffect(() => {
    if (view.level > lastLevel.current && view.unlocked) passSfx.level();
    lastLevel.current = view.level;
  }, [view.level, view.unlocked]);

  // Tướng nhận mảnh ở ô theo chủ đề: người chơi chọn ở ThemePick, mặc định tướng core tự chọn. Ô theo chủ đề trên dải đổi mảnh
  // của tướng tự chọn sang tướng đã chọn (core trao đúng tướng gửi trong pick).
  const [chosen, setChosen] = useState<string | null>(null);
  const pick = chosen && view.themeHeroes.includes(chosen) ? chosen : view.themePick;
  const levels = useMemo(() => {
    if (!pick || !view.themePick || pick === view.themePick) return view.levels;
    const from = `manh_${view.themePick}`, to = `manh_${pick}`;
    const swap = (r: Reward) => r.map(x => (x.item === from ? { ...x, item: to } : x));
    return view.levels.map(l => (l.themedFree || l.themedPremium
      ? { ...l, free: l.themedFree ? swap(l.free) : l.free, premium: l.themedPremium ? swap(l.premium) : l.premium }
      : l));
  }, [view.levels, view.themePick, pick]);

  // Lúc mở màn cuộn tới ô nhận được đầu tiên, không có thì tới cấp đang đứng.
  const focusIdx = useMemo(() => {
    const ready = levels.findIndex(l => (l.reached && !l.freeClaimed) || (view.premium && l.reached && !l.paidClaimed));
    return ready >= 0 ? ready : Math.max(0, Math.min(levels.length - 1, view.level - 1));
    // Chỉ tính lúc mở màn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels.length]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, focusIdx * COL - el.clientWidth / 2 + COL / 2);
  }, [focusIdx]);

  const pickLevel = levels.find(l => l.pick);
  const showPick = view.unlocked && view.themeHeroes.length > 1 && !!pick && !!pickLevel && !pickLevel.paidClaimed;

  const claim = (level?: number) => {
    const r = dispatch({ kind: 'pass_claim', ...(level ? { level } : {}), ...(pick && view.themeHeroes.includes(pick) ? { pick } : {}) });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{reason(r.error)}</span>); return; }
    const n = r.result.meta?.['count'];
    passSfx.claim(typeof n === 'number' ? n : 1);
    const got = skinsFromReward(r.result.reward);
    const rest = r.result.reward.filter(x => !skinOfItem(x.item));
    if (got[0]) setUnlockSkin(got[0]);
    if (rest.length > 0 || !got[0]) showReward(rest);
  };

  const tap = (l: PassLevelView, paid: boolean) => {
    const s = cellState(l, paid, view.premium);
    if (s === 'ready') { claim(l.level); return; }
    uiSfx();
    if (s === 'done') toast.current?.show('Ô này nhận rồi.');
    else if (s === 'locked') toast.current?.show(`Mở nhánh ${text.premium} để nhận ô này.`);
    else toast.current?.show(`Lên ${fill(text.level, { level: l.level })} để nhận.`);
  };

  // Bấm mốc lớn: cuộn dải tới cột đó và nháy cột một nhịp.
  const [flash, setFlash] = useState(0);
  const jump = (level: number) => {
    uiSfx();
    const el = scroller.current;
    if (el) el.scrollTo({ left: Math.max(0, (level - 1) * COL - el.clientWidth / 2 + COL / 2), behavior: 'smooth' });
    setFlash(level);
  };
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(0), 1200);
    return () => clearTimeout(t);
  }, [flash]);
  const goals = levels.filter(l => l.level % GOAL_STEP === 0);

  const passPrice = `${short(defaultContent().products.products.find(p => p.entitlement === 'pass')?.price ?? 0)} đ`;
  const goBuy = () => {
    uiSfx();
    focusTopup('pass');
    openTopup();
  };

  const maxed = view.level >= levels.length && levels.length > 0;
  const pct = maxed ? 1 : view.perLevel > 0 ? Math.min(1, view.inLevel / view.perLevel) : 0;
  // Điểm cấp tăng (nhiệm vụ, mua pass) thì vạch sáng chạy dọc thanh một lần.
  const progress = view.level * 1e6 + view.inLevel;
  const lastProgress = useRef(progress);
  const [barFlash, setBarFlash] = useState(0);
  useEffect(() => {
    if (progress > lastProgress.current) setBarFlash(n => n + 1);
    lastProgress.current = progress;
  }, [progress]);
  const reachedPct = levels.length > 0 ? Math.min(1, view.level / levels.length) : 0;

  return (
    // Khung màn con; Nhận tất cả là nút chính ở hàng đáy cạnh nút Về.
    <ScreenShell className={`ps-screen ${still ? 'is-still' : ''}`} title={text.title} scroll={false}
      action={
        <GoldButton sfx="none" disabled={view.claimable === 0} dot={view.claimable > 0} onClick={() => claim()} data-testid="pass-claim-all">
          {text.claimAll}
        </GoldButton>
      }>
      <div className="ps-theme-scope flex min-h-0 flex-1 flex-col" data-theme={season?.theme.id}
        style={season ? ({ '--ps-accent': season.accent } as CSSProperties) : undefined}>
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3" data-testid="pass">
        {/* Đầu mùa */}
        <div className="panel panel-gold ps-head">
          <div className="ps-seal" data-testid="pass-level">
            <span className="ps-seal-cap">Cấp</span>
            <span className="ps-seal-n num">{view.level}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="ps-season">
              <span className="ps-season-n">Mùa <b className="num">{view.season}</b></span>
              {season && <FitText className="ps-theme font-brush" min={13} data-testid="pass-theme">{season.name}</FitText>}
            </div>
            <div className="ps-track-bar">
              <span className="ps-track-fill" style={{ transform: `scaleX(${pct.toFixed(4)})` }} />
              {barFlash > 0 && <span key={barFlash} className="ps-track-flash" aria-hidden="true" />}
            </div>
            <div className="ps-exp" data-testid="pass-exp">
              {maxed
                ? <span className="text-gold">Đã lên cấp tối đa</span>
                : <><span className="num">{view.inLevel}</span><span className="text-muted">/{view.perLevel} điểm tới {fill(text.level, { level: view.level + 1 })}</span></>}
            </div>
            <div className="ps-ends" data-testid="pass-ends">{fill(text.endsIn, { time: timeLeft(view.endAt - now) })}</div>
          </div>
          <div className="ps-head-side">
            <EventArt id="icon_pass" className="ps-head-icon" />
            {view.premium
              ? <span className="ps-premium" data-testid="pass-premium">Đã mở<br />{text.premium}</span>
              // Mở nhánh trả phí: Kim Nén chỉ ghi giá kèm ổ khóa mở (chữ Mở nhánh trả phí ở aria-label), bản Beta ghi chữ miễn phí.
              : <Button tone="gold" size="sm" sfx="none" onClick={goBuy} data-testid="pass-buy" className="ps-buy" aria-label={text.buy}>
                  <img className="ps-buy-lock" src={assetUrl('/ui/buttons/mo_khoa.webp')} alt="" draggable={false} />
                  {betaOn() ? betaText().passBuy : passPrice}
                </Button>}
          </div>
        </div>

        {season?.tagline && <p className="ps-tagline" data-testid="pass-tagline">{season.tagline}</p>}

        {!view.unlocked && (
          <div className="ps-lockboard" data-testid="pass-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
        )}

        {/* Dải 50 cấp */}
        <div className="ps-board" data-testid="pass-track">
          <div className="ps-rail">
            <span className="ps-rail-tag">{text.free}</span>
            <span className="ps-rail-mid" />
            <span className={`ps-rail-tag is-paid ${view.premium ? '' : 'is-locked'}`}>
              <EventArt id="badge_pass_premium" className="ps-rail-badge" />
              {text.premium}
            </span>
          </div>
          <div ref={scroller} className="no-scrollbar ps-scroll">
            <div className="ps-cols" style={{ '--ps-n': levels.length, '--ps-reached': reachedPct } as CSSProperties}>
              <span className="ps-line" />
              <span className="ps-line-fill" />
              {levels.map(l => (
                <div key={l.level} className={`ps-col ${l.reached ? 'is-reached' : ''} ${l.level === view.level ? 'is-here' : ''} ${l.level === flash ? 'is-flash' : ''}`}>
                  <PassCell level={l.level} reward={l.free} paid={false} state={cellState(l, false, view.premium)} onTap={() => tap(l, false)} />
                  <span className="ps-node num">{l.level}</span>
                  <PassCell level={l.level} reward={l.premium} paid state={cellState(l, true, view.premium)} onTap={() => tap(l, true)} />
                </div>
              ))}
            </div>
          </div>
        </div>
        {levels.length === 0 && <div className="paper ps-empty">Pass mùa này chưa có dữ liệu.</div>}

        {view.skin && (
          <div className={`ps-skin paper ${view.skin.owned ? 'is-owned' : ''}`} data-testid="pass-skin" style={{ '--sk-tint': view.skin.def.tint } as CSSProperties}>
            <button type="button" data-sfx="none" className="ps-skin-art" onClick={() => jump(view.skin!.level)} aria-label={skinTextOf(view.skin.def.id).name}>
              <SkinCardImg heroId={view.skin.def.heroId} skinId={view.skin.def.id} />
            </button>
            <div className="ps-skin-body">
              <span className="ps-skin-kicker">{sk('passSkin')}</span>
              <span className="ps-skin-name font-brush">{skinTextOf(view.skin.def.id).name}</span>
              <span className="ps-skin-lv">{view.skin.owned ? sk('passSkinOwned') : sk('passSkinLevel', { n: view.skin.level })}</span>
              <Button tone="dark" size="sm" sfx="none" className="ps-skin-try" data-testid="pass-skin-try"
                onClick={() => { uiSfx(); openWardrobe(view.skin!.def.heroId, view.skin!.def.id); openHero(view.skin!.def.heroId); }}>{sk('topupTry')}</Button>
            </div>
          </div>
        )}

        {showPick && <ThemePick heroes={view.themeHeroes} level={pickLevel!.level} value={pick!} onPick={setChosen} />}

        {/* Mốc lớn: xem nhanh quà mỗi 10 cấp, bấm để cuộn dải tới đó */}
        {goals.length > 0 && (
          <div className="ps-goals" data-testid="pass-goals">
            <div className="ps-h">
              <span className="font-brush text-[17px]">Mốc lớn</span>
              <span className="ps-hint">Bấm để xem trên dải cấp</span>
            </div>
            <div className="ps-goal-grid">
              {goals.map(l => {
                const prem = l.premium[0];
                const free = l.free[0];
                const done = l.freeClaimed && (!view.premium || l.paidClaimed);
                return (
                  <button key={l.level} type="button" data-sfx="none" onClick={() => jump(l.level)} data-testid={`pass-goal-${l.level}`}
                    className={`paper ps-goal ${l.reached ? 'is-reached' : ''} ${done ? 'is-done' : ''}`}>
                    <span className="ps-goal-lv num">{l.level}</span>
                    {prem && <span className="ps-goal-art"><ItemIcon item={prem.item} qty={prem.qty} size={34} /><span className="ps-goal-qty num">{short(prem.qty)}</span></span>}
                    {free && <span className="ps-goal-free"><ItemIcon item={free.item} qty={free.qty} size={18} /><span className="num">{short(free.qty)}</span></span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <p className="ps-intro">{text.intro}</p>
        {!view.premium && <p className="ps-plus">{fill(text.plus, { n: gc.pass.plusLevels })}. Mở ở màn Nạp.</p>}
      </div>

      <div className="ps-foot">
        <span className="ps-foot-note">
          {view.claimable > 0 ? <>Có <b className="num text-gold">{view.claimable}</b> ô chờ nhận</> : 'Chưa có ô nào chờ nhận'}
        </span>
      </div>
      </div>
      <Toast ref={toast} className="top-28" />
      {unlockSkin && <SkinUnlock skinId={unlockSkin} onDone={() => setUnlockSkin(null)} />}
    </ScreenShell>
  );
}
