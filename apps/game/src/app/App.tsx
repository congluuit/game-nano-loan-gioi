import { lazy, Suspense, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { defaultContent, isUnlocked, legalNeedsAccept, loginStatus, ROLE_SKIP_TUTORIAL_SEEN, startNameNeeded } from '@nxt/core';
import { loadingStageText } from '@nxt/data';
import { audio, musicForScreen } from '../audio';
import { prefetchBattle, whenIdle } from '../assets/preload';
import { RunnerRig, pickRunner } from './components/loading/RunnerRig';
import { appBoot, devClockOffset, gameNow, setDevClock, useGame } from './store';
import type { Screen } from './store';
import { apiEnabled } from '../net/api';
import { initPushOpen } from '../net/push';
// Import sớm để giữ mã ?ref= trước khi đăng nhập làm mất tham số URL.
import '../net/referral';
import { ReferralPrompt } from './components/friends/ReferralBind';
import { platformId } from '../platform';
import type { PurchaseResult } from '../platform';
import { resumeWebPurchase } from '../platform/purchase-web';
import { webPushResync } from '../platform/push-web';
import { LINK_SCREENS, markFirstFrame } from '../platform/app-native';
// Màn nạp ngay trong bundle chính: màn chào, Chọn máy chủ, màn Nhà, bốn tab đáy và các màn tutorial đi qua sớm (Tướng, chi
// tiết tướng, Kho trang bị, Chiến dịch). Nạp, Cài đặt, Hồ Sơ cũng tĩnh vì màn khác (TopHud, Title, thẻ người chơi) đã import
// thẳng, tách ra không bớt được gì. Màn còn lại nạp lười (lazyScreen bên dưới).
import { Home } from './screens/Home';
import { Formation } from './screens/Formation';
import { Heroes } from './screens/Heroes';
import { HeroDetail } from './screens/HeroDetail';
import { Summon } from './screens/Summon';
import { Equipment } from './screens/Equipment';
import { Campaign } from './screens/Campaign';
import { queuePurchaseResult, Topup } from './screens/Topup';
import { Title } from './screens/Title';
import { Profile } from './screens/Profile';
import { Settings } from './screens/Settings';
import { Modes } from './screens/Modes';
import { UnlockPopup } from './components/UnlockPopup';
import { PowerLayer } from './components/PowerToast';
import { ItemDetailLayer } from './components/ItemDetail';
import { RewardPopup } from './components/RewardPopup';
import { CmdErrorLayer } from './components/CmdErrorLayer';
import { SkinUnlockWatcher } from './components/skin/SkinUnlockWatcher';
import { StuntLayer } from './components/stunt/StuntLayer';
import { LoginCalendar } from './components/LoginCalendar';
import { DevPanel, devRequested } from './dev/DevPanel';
import { NetStatus } from './components/NetStatus';
import { UpdatePrompt } from '../pwa';
import { LegalGate } from './components/legal/LegalGate';
import { NameEntry } from './components/account/NameEntry';
import { ServerSelect } from './screens/ServerSelect';
import { Button, Dialog } from './components/ui';
import { TutorialHost } from '../story';
import { TutorialGuide } from '../story/TutorialGuide';
import { ScreenTransition } from './components/motion';
import { ErrorBoundary } from './components/ErrorBoundary';

/** DevPanel chỉ có ở bản dev: mở bằng ?dev=1 hoặc chạm 5 lần vào ô vàng. */
const DEV = import.meta.env.DEV;

// Màn nạp lười

/** Lỗi nạp chunk (bản cũ còn mở sau khi deploy, mạng chập chờn). Chữ lỗi khác nhau theo trình duyệt. */
const CHUNK_ERR = /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch|Load failed|ChunkLoadError/i;
const RELOAD_KEY = 'nxt-chunk-reload';

/**
 * Nạp module màn, hỏng thì thử lại một lần sau 600 ms. Vẫn hỏng mà là lỗi nạp chunk thì tải lại trang một lần (bản deploy
 * mới đã xóa chunk cũ, thử lại cùng địa chỉ cũng không được); đã tải lại trong một phút gần đây thì ném lỗi cho
 * ErrorBoundary hiện hộp báo có nút Về Nhà và Tải lại.
 */
async function importRetry<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch {
    await new Promise(r => setTimeout(r, 600));
    try {
      return await load();
    } catch (e) {
      const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
      let last = 0;
      try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch { /* chế độ riêng tư */ }
      if (CHUNK_ERR.test(msg) && Date.now() - last > 60_000) {
        try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* chế độ riêng tư */ }
        location.reload();
        return new Promise<T>(() => undefined);
      }
      throw e;
    }
  }
}

type Lazy = ComponentType & { preload: () => Promise<unknown> };

/**
 * Màn nạp lười có preload. Module đã về (preload lúc rảnh hoặc lần mở trước) thì dựng thẳng, không qua Suspense nên không
 * chớp màn chờ và ScreenTransition chạy trên màn thật như cũ. Mỗi lần dựng chọn một lần (useState) để App re-render không
 * đổi loại phần tử làm màn dựng lại từ đầu. lazy() tạo mới mỗi lần dựng chưa có module, nên sau lỗi (ErrorBoundary) mở lại
 * màn là nạp lại chứ không giữ lỗi cũ.
 */
function lazyScreen<M>(load: () => Promise<M>, pick: (m: M) => ComponentType): Lazy {
  let comp: ComponentType | null = null;
  let p: Promise<ComponentType> | null = null;
  const get = () => (p ??= importRetry(load).then(m => (comp = pick(m)), e => { p = null; throw e; }));
  const Screen = () => {
    const [C] = useState<ComponentType>(() => comp ?? lazy(() => get().then(c => ({ default: c }))));
    return <C />;
  };
  return Object.assign(Screen, { preload: () => get().catch(() => undefined) });
}

const BattleScreen = lazyScreen(() => import('./screens/BattleScreen'), m => m.BattleScreen);
const Codex = lazyScreen(() => import('./screens/Codex'), m => m.Codex);
const Quests = lazyScreen(() => import('./screens/Quests'), m => m.Quests);
const Mail = lazyScreen(() => import('./screens/Mail'), m => m.Mail);
const Shop = lazyScreen(() => import('./screens/Shop'), m => m.Shop);
const Dungeons = lazyScreen(() => import('./screens/Dungeons'), m => m.Dungeons);
const Tower = lazyScreen(() => import('./screens/Tower'), m => m.Tower);
const Puzzle = lazyScreen(() => import('./screens/Puzzle'), m => m.Puzzle);
const Gate = lazyScreen(() => import('./screens/Gate'), m => m.Gate);
const Boss = lazyScreen(() => import('./screens/Boss'), m => m.Boss);
const Arena = lazyScreen(() => import('./screens/Arena'), m => m.Arena);
const Expedition = lazyScreen(() => import('./screens/Expedition'), m => m.Expedition);
const Resonance = lazyScreen(() => import('./screens/Resonance'), m => m.Resonance);
const BinhThu = lazyScreen(() => import('./screens/BinhThu'), m => m.BinhThu);
const Events = lazyScreen(() => import('./screens/Events'), m => m.Events);
const Pass = lazyScreen(() => import('./screens/Pass'), m => m.Pass);
const Guild = lazyScreen(() => import('./screens/Guild'), m => m.Guild);
const Friends = lazyScreen(() => import('./screens/Friends'), m => m.Friends);
const Duel = lazyScreen(() => import('./screens/Duel'), m => m.Duel);
const Market = lazyScreen(() => import('./screens/Market'), m => m.Market);
const Dorm = lazyScreen(() => import('./screens/Dorm'), m => m.Dorm);
const DormVisit = lazyScreen(() => import('./screens/DormVisit'), m => m.DormVisit);
const Endless = lazyScreen(() => import('./screens/Endless'), m => m.Endless);
const EventGame = lazyScreen(() => import('./screens/EventGame'), m => m.EventGame);
const Fortune = lazyScreen(() => import('./screens/Fortune'), m => m.Fortune);
const Comeback = lazyScreen(() => import('./screens/Comeback'), m => m.Comeback);
const Maze = lazyScreen(() => import('./screens/Maze'), m => m.Maze);
const Chat = lazyScreen(() => import('./screens/Chat'), m => m.Chat);
const GuildWar = lazyScreen(() => import('./screens/GuildWar'), m => m.GuildWar);
const GuildParty = lazyScreen(() => import('./screens/GuildParty'), m => m.GuildParty);
const Summit = lazyScreen(() => import('./screens/Summit'), m => m.Summit);
const Pets = lazyScreen(() => import('./screens/Pets'), m => m.Pets);
const Account = lazyScreen(() => import('./screens/Account'), m => m.Account);
const Legal = lazyScreen(() => import('./screens/Legal'), m => m.Legal);

/** Nạp trước lúc rảnh sau khi màn Nhà vẽ: trận trước (tutorial và nút Đánh), rồi các màn hay mở tiếp từ màn Nhà. */
const PREFETCH: Array<() => Promise<unknown>> = [
  prefetchBattle, BattleScreen.preload, Quests.preload, Dungeons.preload, Events.preload, Shop.preload, Mail.preload,
  Pass.preload, Arena.preload, Tower.preload
];
let prefetched = false;
function prefetchScreens() {
  if (prefetched) return;
  prefetched = true;
  // Mỗi lần rảnh nạp một món, chờ món trước xong, để không tranh luồng chính với màn Nhà vừa dựng.
  let i = 0;
  const next = () => {
    const job = PREFETCH[i++];
    if (job) whenIdle(() => { void job().finally(next); }, 3000);
  };
  next();
}

/**
 * Màn chờ khi màn nạp lười chưa về: nền, sương và tướng chạy của màn tải (loading.css), không thanh phần trăm. Chỉ hiện sau
 * 250 ms để lần nạp nhanh không chớp.
 */
function ScreenFallback() {
  const [shown, setShown] = useState(false);
  const [hero] = useState(pickRunner);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 250);
    return () => window.clearTimeout(id);
  }, []);
  if (!shown) return null;
  return (
    <div className="ld-screen" role="status" aria-live="polite" data-testid="screen-loading">
      <div className="ld-bg" aria-hidden />
      <div className="ld-mist" aria-hidden><i /><i /></div>
      <div className="ld-mid" style={{ alignItems: 'center' }}>
        <RunnerRig heroId={hero} size={112} />
        <span className="ld-stage">{loadingStageText('default')}</span>
      </div>
    </div>
  );
}

export function App() {
  const screen = useGame(s => s.screen);
  const notice = useGame(s => s.notice);
  const clearNotice = useGame(s => s.clearNotice);
  const reward = useGame(s => s.reward);
  const rewardEquips = useGame(s => s.rewardEquips);
  const devOpen = useGame(s => s.devOpen);
  const state = useGame(s => s.state);
  // Màn chào và màn Chọn máy chủ là trước khi vào nhân vật: không cổng Điều khoản, Xưng danh, tutorial, popup trong game.
  const preGame = screen === 'title' || screen === 'server_select';
  // Cổng Điều khoản khi bản đã đồng ý cũ hơn bản hiện hành (không hiện ở màn chào và trong trận).
  const legalGate = legalNeedsAccept(state, defaultContent()) && !preGame && screen !== 'battle';
  // người chơi mới đặt tên trước khi tutorial chạy (NameEntry, lệnh name_start). Nhân vật ở máy chủ mới
  // (role_init, kể cả nhân vật bỏ tutorial) cũng phải Xưng danh; save cũ xong tutorial trước khi có màn này thì không hỏi.
  const needName = startNameNeeded(state) && !preGame && !legalGate;
  // Nhân vật được server cho bỏ tutorial (đã chơi ở máy chủ khác) thì bỏ luôn các bước dạy tính năng.
  const skipGuide = state.story.seen.includes(ROLE_SKIP_TUTORIAL_SEEN);
  const loginOpen = useGame(s => s.loginOpen);
  const { dispatch, clearReward, setDevOpen, resetSave, exportSave, importSave, go, setLoginOpen } = useGame.getState();
  // Nhạc theo màn (màn chào có khóa title); trận do BattleSfx tự bật khi tạo trận, tự tắt khi có kết quả.
  useEffect(() => { const track = musicForScreen(screen); if (track) audio.music(track); }, [screen]);
  // Âm của nhóm hiếm (Mê Cung, Săn Boss, Bang chiến và các nhóm khác) sinh lười: vào màn nào thì đẩy nhóm của màn đó lên trước (engine.ts).
  useEffect(() => { audio.prepareFor(screen); }, [screen]);
  // Qua màn chào và màn đã vẽ hai khung: nạp trước code trận và các màn hay mở lúc rảnh (một lần mỗi phiên).
  useEffect(() => {
    if (screen === 'title' || screen === 'server_select') return;
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(prefetchScreens); });
    return () => cancelAnimationFrame(raf);
  }, [screen]);
  // Âm lượng theo save (Cài đặt ghi bằng set_settings), áp lúc mở app và mỗi khi đổi.
  const music = state.settings.music;
  const sfx = state.settings.sfx;
  useEffect(() => { audio.setVolumes(music, sfx); }, [music, sfx]);
  // Giảm chuyển động: cờ trên gốc để CSS và hiệu ứng trang trí tắt theo.
  const still = state.settings.reduceMotion;
  useEffect(() => { document.documentElement.toggleAttribute('data-reduce-motion', still); }, [still]);
  // Mỗi lần mở app: kiểm tra sang ngày game mới (mốc 05:00 giờ Việt Nam), mở lịch đăng nhập nếu hôm nay chưa nhận
  // (không chen vào tutorial), và mở DevPanel nếu URL yêu cầu.
  useEffect(() => {
    dispatch({ kind: 'daily_reset' });
    const s = useGame.getState().state;
    const c = defaultContent();
    if (s.story.tutorialDone && isUnlocked('login', s, c) && loginStatus(s, { now: gameNow(), content: c }).canClaim) setLoginOpen(true);
    if (DEV && devRequested()) setDevOpen(true);
  }, []);
  // Ghép. Khung đầu của App (sau màn tải BootGate): báo vỏ native ẩn splash (trên web không làm gì).
  useEffect(() => { requestAnimationFrame(() => requestAnimationFrame(() => markFirstFrame())); }, []);
  // Quảng cáo đang chạy (ads-web, IdleChest phát 'nxt-ad-start', 'nxt-ad-end'): tắt nhạc và tiếng, xong trả âm lượng theo save.
  useEffect(() => {
    const mute = () => audio.setVolumes(0, 0);
    const restore = () => { const st = useGame.getState().state.settings; audio.setVolumes(st.music, st.sfx); };
    window.addEventListener('nxt-ad-start', mute);
    window.addEventListener('nxt-ad-end', restore);
    return () => { window.removeEventListener('nxt-ad-start', mute); window.removeEventListener('nxt-ad-end', restore); };
  }, []);
  // Sau khi sync có phiên: thanh toán web quay về (?pay=) thì giữ kết quả chờ mở màn Nạp; web push đã bật thì gửi lại đăng ký.
  const [payBack, setPayBack] = useState<PurchaseResult | null>(null);
  useEffect(() => {
    let live = true;
    void appBoot.catch(() => undefined).then(async () => {
      const r = await resumeWebPurchase().catch(() => null);
      if (r && live) setPayBack(r);
      if (apiEnabled() && platformId() === 'web') void webPushResync();
    });
    return () => { live = false; };
  }, []);
  // Qua màn chào (và không bị cổng Điều khoản chặn) mới mở màn Nạp báo kết quả.
  useEffect(() => {
    if (!payBack || preGame || legalGate) return;
    setPayBack(null);
    queuePurchaseResult(payBack);
    if (screen !== 'topup') go('topup');
  }, [payBack, screen, legalGate]);
  // Bấm thông báo đẩy mở màn (net/push.ts): gắn sau khi qua màn chào, màn lạ thì bỏ qua.
  const inGame = !preGame;
  useEffect(() => {
    if (!inGame) return;
    return initPushOpen(s => { if ((LINK_SCREENS as readonly string[]).includes(s)) useGame.getState().go(s as Screen); });
  }, [inGame]);
  return (
    <div className="night-bg h-full w-full">
      {/* Màn rộng: giữ cột dọc tối đa 480px ở giữa, viền đen hai bên như khung máy. overflow-clip chứ không hidden: khung
          hidden vẫn cuộn được bằng code, scrollIntoView của tutorial từng đẩy cả app lệch ngang (sương màn Nhà rộng hơn khung). */}
      <div className="relative mx-auto h-full w-full max-w-[480px] overflow-clip min-[481px]:border-x-[3px] min-[481px]:border-outline min-[481px]:shadow-[0_0_40px_var(--color-outline)]">
        {/* Chuyển màn (mực quét giữa các tab, trượt lên khi vào màn con), components/motion/ScreenTransition. */}
        <ErrorBoundary resetKey={screen} onHome={() => go('home')}>
        <ScreenTransition screen={screen}>
          <Suspense fallback={<ScreenFallback />}>
          {screen === 'home' && <Home />}
          {screen === 'formation' && <Formation />}
          {screen === 'heroes' && <Heroes />}
          {screen === 'hero_detail' && <HeroDetail />}
          {screen === 'codex' && <Codex />}
          {screen === 'summon' && <Summon />}
          {screen === 'equipment' && <Equipment />}
          {screen === 'campaign' && <Campaign />}
          {screen === 'battle' && <BattleScreen />}
          {screen === 'quests' && <Quests />}
          {screen === 'mail' && <Mail />}
          {screen === 'shop' && <Shop />}
          {screen === 'dungeons' && <Dungeons />}
          {screen === 'tower' && <Tower />}
          {screen === 'puzzle' && <Puzzle />}
          {screen === 'gate' && <Gate />}
          {screen === 'boss' && <Boss />}
          {screen === 'arena' && <Arena />}
          {screen === 'expedition' && <Expedition />}
          {screen === 'resonance' && <Resonance />}
          {screen === 'binh_thu' && <BinhThu />}
          {screen === 'events' && <Events />}
          {screen === 'pass' && <Pass />}
          {screen === 'topup' && <Topup />}
          {screen === 'title' && <Title />}
          {screen === 'profile' && <Profile />}
          {screen === 'settings' && <Settings />}
          {screen === 'guild' && <Guild />}
          {screen === 'friends' && <Friends />}
          {screen === 'maze' && <Maze />}
          {screen === 'fortune' && <Fortune />}
          {screen === 'event_game' && <EventGame />}
          {screen === 'comeback' && <Comeback />}
          {screen === 'endless' && <Endless />}
          {screen === 'duel' && <Duel />}
          {screen === 'market' && <Market />}
          {screen === 'dorm' && <Dorm />}
          {screen === 'dorm_visit' && <DormVisit />}
          {screen === 'chat' && <Chat />}
          {screen === 'guild_war' && <GuildWar />}
          {screen === 'guild_party' && <GuildParty />}
          {screen === 'summit' && <Summit />}
          {screen === 'pets' && <Pets />}
          {screen === 'modes' && <Modes />}
          {screen === 'server_select' && <ServerSelect />}
          {screen === 'account' && <Account />}
          {screen === 'legal' && <Legal />}
          </Suspense>
        </ScreenTransition>
        </ErrorBoundary>
        {screen !== 'battle' && !preGame && <UnlockPopup />}
        {screen !== 'battle' && !preGame && <PowerLayer />}
        {loginOpen && !legalGate && screen !== 'battle' && !preGame && <LoginCalendar onClose={() => setLoginOpen(false)} />}
        {reward && <RewardPopup reward={reward} equips={rewardEquips} onClose={clearReward} />}
        {/* Màn mở skin cho skin đến qua thư, giftcode, quà Admin, server cấp. */}
        {!preGame && <SkinUnlockWatcher />}
        {/* Giao diện stunt Hội chiếm app (theme sự kiện, hộp thoại Thông Báo Cập Nhật, băng quảng cáo màn Nhà). */}
        {!preGame && <StuntLayer screen={screen} />}
        {!preGame && !legalGate && !needName && <ReferralPrompt />}
        {!preGame && <ItemDetailLayer />}
        {/* Lệnh vừa bấm bị từ chối mà màn không tự báo (app/cmdError.ts). */}
        <CmdErrorLayer />
        <NetStatus />
        <UpdatePrompt />
        {/* Điều khoản mới hay chưa khai tuổi thì chặn trước khi chơi tiếp (không chen màn chào, trận). */}
        {legalGate && <LegalGate />}
        {notice && !legalGate && !preGame && (
          <Dialog title="Tài khoản" actions={<Button tone="ngoc" className="flex-1" onClick={clearNotice} data-testid="notice-ok">Đã hiểu</Button>}>
            <p>{notice}</p>
          </Dialog>
        )}
        {/* Tutorial người mới. Khóa theo createdAt để Chơi lại từ đầu chạy lại từ bước đầu. */}
        {needName && <NameEntry />}
        {!state.story.tutorialDone && !legalGate && !needName && !preGame && (
          <TutorialHost key={state.profile.createdAt} step={state.story.tutorialStep} cleared={state.campaign.cleared} screen={screen}
            setStep={(step, done) => { dispatch({ kind: 'set_tutorial_step', step, done }); }}
            go={go} paused={!!reward}
            idleGift={() => { if (!useGame.getState().state.story.seen.includes('tutorial:idle_gift')) dispatch({ kind: 'tutorial_idle_gift' }); }} />
        )}
        {/* Tutorial v2: dạy tính năng khi vừa mở, sau tutorial gốc. */}
        {!legalGate && !needName && !skipGuide && <TutorialGuide key={`guide-${state.profile.createdAt}`} state={state} screen={screen} paused={!!reward || loginOpen || devOpen}
          markSeen={id => { dispatch({ kind: 'mark_seen', id }); }} now={gameNow} />}
        {DEV && (
          <DevPanel open={devOpen} onClose={() => setDevOpen(false)} state={state} dispatch={dispatch}
            onReset={resetSave} exportJson={exportSave} importJson={importSave} clockOffset={devClockOffset()} setClock={setDevClock} />
        )}
      </div>
    </div>
  );
}
