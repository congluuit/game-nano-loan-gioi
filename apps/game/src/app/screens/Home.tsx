// Màn Nhà: bản đồ Thành Thiên Thư cuộn dọc (app/home/HomeMap.tsx), mỗi công trình là một cửa vào; lớp cố định
// trên bản đồ: HUD đỉnh dùng chung TopHud (avatar trong khung bậc, tên, lực chiến thư pháp, tiền),
// một hàng icon ưu đãi thu gọn được, banner sự kiện và cột icon tròn bên phải, nút Chính tuyến gọn góc dưới trái (chân dung boss,
// Ải thư pháp, thanh kéo co lực chiến; giữ data-testid fight và data-tutorial battle-start), thanh điều hướng đáy.
// Rương treo máy là cái rương giữa quảng trường có đồng hồ; chạm mở hộp IdleChest (Nhận, nhận nhanh, quảng cáo, Tự nhân 2).
import { chatUnlocked, listDm } from '../../net/chat';
import { comebackView, fortuneView, marketView, mazeView, referralView, petsOf, skinOf, teamPetPower } from '@nxt/core';
import { heartBox } from '../../net/friends';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { teamPower } from '@nxt/sim';
import {
  arenaView, bossView, defaultContent, dungeonView, eliteView, eventsView, dormView, expeditionView, gateView, idlePreview, isUnlocked,
  chapterReleaseLock, passView, topupView, unlockLabel, vipLevel
} from '@nxt/core';
import { vnDay } from './releaseUi';
import type { FeatureId } from '@nxt/data';
import { buildingTextOf, content, eventTextOf, homeTextOf, MAX_STAGE, stageDef, STAGES_PER_CHAPTER } from '@nxt/data';
import { freePulls, gameNow, lineupInput, selState, useGame } from '../store';
import { expeditionDot, useRedDots } from '../redDots';
import { Button, Modal, Portrait, SealButton, short, Toast } from '../components/ui';
import { TopHud } from '../components/TopHud';
import { IdleChest } from '../components/IdleChest';
import { NextTask } from '../components/NextTask';
import { DailyTasksHost, openDailyTasks } from '../components/DailyTasks';
import { COMEBACK_ART } from '../components/ComebackCard';
import { t } from '../../i18n';
import { WelcomeBack } from '../components/WelcomeBack';
import { FirstTopupPopup } from '../components/FirstTopupPopup';
import { markPhongThanShown, PhongThan, phongThanDue } from '../components/PhongThan';
import { Leaderboard } from '../components/Leaderboard';
import { focusTopup } from './Topup';
import type { ToastHandle } from '../components/ui';
import { NavBar } from '../components/NavBar';
import { HomeMap } from '../home/HomeMap';
import type { MapEntry } from '../home/HomeMap';
import { countdownShort, OfferRow, SideRail } from '../home/SideRail';
import type { OfferItem, RailBanner, RailIcon } from '../home/SideRail';
import { BUILDINGS } from '../home/buildings';
import type { BuildingId } from '../home/buildings';
import './home.css';
import { hatchView, needsStarter, nestDot, nestView } from '../components/pet/model';

/** Chấm cột Linh Thú: chưa nhận con đầu, Ổ có từ một giờ Linh Thực, hay còn lượt ấp miễn phí hôm nay. */
const petRailDot = (s: Parameters<typeof nestView>[0], now: number) => needsStarter(petsOf(s)) || nestDot(nestView(s, now)) || hatchView(s, now).freeLeft > 0;
import { assetUrl } from '../../assets/url';

/** Giờ game (gameNow, có độ lệch đồng hồ dev) cập nhật mỗi ms mili giây. */
function useNow(ms: number) {
  const [now, setNow] = useState(gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const hhmm = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Nút cộng trên thanh tiền màn Nhà: chỉ Kim Cương, bấm mở màn Nạp ở mục kim cương. */
const HOME_PLUS = ['kimcuong'] as const;

/** Người mới: chưa qua ải này thì mở màn ở quảng trường và cổng thành, cổng thành có vòng son. */
const NEWBIE_STAGE = 3;

/** Kém địch từ 10% trở đi thì thanh kéo co trong nút Chính tuyến đổi son và ghi "Khó" (j). */
const HARD_RATIO = 0.9;

export function Home() {
  const state = useGame(selState);
  const reduceMotion = useGame(s => s.state.settings.reduceMotion);
  const g = useGame.getState();
  const gc = defaultContent();
  const now = useNow(1000);
  const dots = useRedDots();
  // Số tin riêng chưa đọc (GET /v1/dm), hỏi lúc vào màn Nhà rồi 60 giây một lần khi chat đã mở.
  const [dmUnread, setDmUnread] = useState(0);
  const chatOpen = chatUnlocked(state);
  useEffect(() => {
    if (!chatOpen) return;
    let live = true;
    const poll = () => { void listDm().then(r => { if (live && r.ok) setDmUnread(r.data.reduce((n, t) => n + t.unread, 0)); }); };
    poll();
    const id = window.setInterval(poll, 60_000);
    return () => { live = false; window.clearInterval(id); };
  }, [chatOpen]);
  const toast = useRef<ToastHandle>(null);
  const [chestOpen, setChestOpen] = useState(false);
  const [firstOpen, setFirstOpen] = useState(false);
  // Bảng Phong Thần: chạm dòng lực chiến dưới tên, hoặc tự hiện một lần mỗi ngày game (usePhongThanAuto).
  const [phongOpen, setPhongOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  usePhongThanAuto(!chestOpen && !firstOpen && !boardOpen, () => setPhongOpen(true));

  const cleared = state.campaign.cleared;
  const lineup = state.lineups.campaign;
  const next = Math.min(cleared + 1, MAX_STAGE);
  const stage = stageDef(next);
  const power = useMemo(() => teamPower(lineupInput(state), content) + teamPetPower(state, gc), [lineup, state.heroes, state.equipment, state.pets]);
  const enemyPower = useMemo(() => teamPower(stage.team.units, content), [stage]);
  const chapterStart = (stage.chapter.id - 1) * STAGES_PER_CHAPTER;
  const doneInChapter = Math.max(0, Math.min(STAGES_PER_CHAPTER, cleared - chapterStart));
  const boss = stage.team.units.find(u => u.boss) ?? stage.team.units[0];
  // Ải kế thuộc chương chưa tới ngày mở thì nút báo ngày mở, không vào trận, không lộ boss chương mới.
  const releaseAt = next > cleared ? chapterReleaseLock(gc, stage.chapter.id, now) : null;
  const lockedText = releaseAt === null ? '' : `Chương ${stage.chapter.id} mở ngày ${vnDay(releaseAt)}`;
  // Chương trên thanh tiến độ: đang đứng ở ải đầu chương khóa thì hiện chương vừa qua (đủ ải), không hiện chương chưa mở.
  const pillBack = releaseAt !== null && doneInChapter === 0 && stage.chapter.id > 1;
  const pillChapter = pillBack ? stage.chapter.id - 1 : stage.chapter.id;
  const pillDone = pillBack ? STAGES_PER_CHAPTER : doneInChapter;
  const vip = vipLevel(state, gc);
  const avatar = state.profile.avatar && state.heroes[state.profile.avatar] ? state.profile.avatar : (lineup[0]?.heroId ?? 'lu_bo');
  const text = homeTextOf();
  const open = (f: string) => !f || isUnlocked(f as FeatureId, state, gc);

  // Trạng thái nhỏ dưới biển tên từng công trình đã mở (vé còn, tầng, lượt chờ nhận).
  const statusOf = (id: BuildingId): { status?: string; dot?: boolean } => {
    const ctx = { now, content: gc };
    switch (id) {
      case 'summon': return { status: freePulls(state, now) > 0 ? 'Có lượt miễn phí' : undefined, dot: dots.summon };
      case 'quests': return { status: dots.quests > 0 ? `${dots.quests} nhận được` : undefined, dot: dots.quests > 0 };
      case 'mail': return { status: dots.mail > 0 ? `${dots.mail} thư quà` : undefined, dot: dots.mail > 0 };
      case 'dungeons': {
        const n = gc.dungeons.dungeons.reduce((s, d) => { const v = dungeonView(state, d.id, ctx); return v?.unlocked ? s + v.tickets : s; }, 0);
        return { status: n > 0 ? `Còn ${n} vé` : 'Hết vé hôm nay' };
      }
      case 'tower': return { status: `Tầng ${state.tower.floor}` };
      case 'puzzle': return { status: dots.puzzle ? 'Có đề mới' : 'Đã giải', dot: dots.puzzle };
      case 'elite': return { status: `Còn ${eliteView(state, ctx).tickets} vé`, dot: dots.elite };
      case 'gate': return { status: `Còn ${gateView(state, ctx).tickets} vé`, dot: dots.gate };
      case 'boss': { const v = bossView(state, ctx); return { status: v.today.defeated ? 'Boss đã gục' : `Còn ${v.tickets} vé`, dot: dots.boss }; }
      case 'arena': return { status: `Còn ${arenaView(state, ctx).tickets} vé`, dot: dots.arena };
      case 'maze': {
        const v = mazeView(state, now, gc);
        if (!v.unlocked) return {};
        const fresh = !v.started || v.canSweep || dots.maze;
        return { status: v.status === 'ended' || v.status === 'swept' || v.status === 'cleared' ? 'Tuần này xong' : `Tầng ${v.floor + 1}`, dot: fresh };
      }
      case 'fortune': {
        const v = fortuneView(state, ctx);
        return { status: v.pending ? 'Chờ chọn lộc' : v.left > 0 ? `Còn ${v.left} quẻ` : 'Mai xin tiếp', dot: dots.fortune };
      }
      case 'market': {
        const v = marketView(state, ctx);
        return { status: v.ready > 0 ? `${v.ready} kiện chờ nhận` : v.slots.some(s => s.status === 'idle') ? 'Có kiện chờ giao' : 'Đang gánh hàng', dot: dots.market };
      }
      case 'dorm': {
        const v = dormView(state, ctx), busy = v.stations.reduce((n, s) => n + s.jobs.length, 0);
        return { status: v.ready > 0 ? `${v.ready} ca xong` : busy > 0 ? `${busy} người đang làm` : 'Chưa giao việc', dot: dots.dorm };
      }
      case 'expedition': {
        const v = expeditionView(state, ctx);
        return { status: v.ready > 0 ? `${v.ready} lượt chờ nhận` : `Đang đi ${v.used}/${v.slots}`, dot: expeditionDot(state, now) };
      }
      case 'equipment': return {};
      case 'resonance': return {};
      case 'codex': return {};
      case 'shop': return {};
      default: return {};
    }
  };

  // Rương treo máy giữa quảng trường: rương nảy khi có lộc, đồng hồ đã treo trên trần.
  const idle = idlePreview(state, now, gc);
  const idleSeal = (
    <span className={`hb-chest ${idle.reward.length > 0 ? 'has-loot' : ''}`}>
      <img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} />
      <span className={`hb-clock num ${idle.full ? 'is-full' : ''}`} data-testid="idle-clock">
        {idle.full ? 'Rương đầy' : `${hhmm(idle.elapsedMs)} / ${hhmm(idle.capMs)}`}
      </span>
    </span>
  );

  const entries: MapEntry[] = BUILDINGS.map(b => {
    const on = open(b.feature);
    if (b.id === 'idle') return { id: b.id, open: true, seal: idleSeal, dot: idle.full, tutorialOff: chestOpen };
    if (!on) return { id: b.id, open: false, status: unlockLabel(b.feature as FeatureId, gc) };
    return { id: b.id, open: true, ...statusOf(b.id) };
  });

  const openBuilding = (id: BuildingId) => {
    switch (id) {
      case 'campaign': return g.openCampaign();
      case 'elite': return g.openElite();
      case 'resonance': return g.openResonance();
      case 'idle': return setChestOpen(true);
      case 'shop': return g.openShop();
      case 'equipment': return g.openEquipment();
      case 'dungeons': return g.openDungeons();
      case 'tower': return g.openTower();
      case 'puzzle': return g.openPuzzle();
      case 'arena': return g.openArena();
      case 'maze': return g.go('maze');
      case 'fortune': return g.go('fortune');
      case 'market': return g.go('market');
      case 'dorm': return g.go('dorm');
      case 'gate': return g.openGate();
      case 'boss': return g.openBoss();
      case 'expedition': return g.openExpedition();
      case 'summon': case 'quests': case 'mail': case 'codex': return g.go(id);
    }
  };
  const day = Math.floor(now / 86_400_000);
  const lockedLine = (id: BuildingId) => {
    const b = BUILDINGS.find(x => x.id === id)!;
    const lines = buildingTextOf(b.textKey).locked;
    const line = lines.length ? lines[(day + BUILDINGS.indexOf(b)) % lines.length]! : 'Đang bảo trì.';
    return `${line} ${unlockLabel(b.feature as FeatureId, gc)}.`;
  };

  // Lưới ưu đãi: Nạp Đầu, Thẻ Tháng, Quỹ, Bỏ Quảng Cáo theo màn Nạp; Pass Mùa, Sự kiện khi đã mở.
  const top = topupView(state, { now, content: gc });
  const eventsOpen = isUnlocked('events', state, gc);
  const runs = eventsOpen ? eventsView(state, { now, content: gc }).runs.filter(r => r.live && !r.locked) : [];
  const passOpen = isUnlocked('pass', state, gc);
  const pass = passOpen ? passView(state, { now, content: gc }) : null;
  const fundLeft = top.fund.milestones.filter(m => !m.claimed).length;
  // Không còn dòng trạng thái ("VIP 1", "Chưa mua", "Tự nhân 2"), chỉ đồng hồ khi còn dưới 24 giờ (OfferRow lo).
  const offers: OfferItem[] = [
    { key: 'topup', art: 'icon_topup', label: top.firstTopup.state < 2 ? 'Nạp Đầu' : 'Nạp', dot: dots.topup, testId: 'home-topup', onClick: () => (top.firstTopup.state < 2 ? setFirstOpen(true) : g.openTopup()) },
    { key: 'monthly', art: 'icon_monthly', label: 'Thẻ Tháng', endsAt: top.monthly.active ? top.monthly.until : undefined, dot: top.monthly.canClaim, testId: 'home-monthly', onClick: () => g.openTopup() },
    ...(fundLeft > 0 ? [{ key: 'fund', art: 'icon_fund', label: 'Quỹ', testId: 'home-fund', onClick: () => g.openTopup() }] : []),
    ...(!top.noAds ? [{ key: 'noads', art: 'icon_noads', label: 'Bỏ QC', testId: 'home-noads', onClick: () => g.openTopup() }] : []),
    ...(pass ? [{ key: 'pass', art: 'icon_pass', label: 'Pass Mùa', endsAt: pass.endAt, dot: dots.pass, testId: 'home-pass', onClick: () => g.openPass() }] : []),
    ...(eventsOpen ? [{
      key: 'events', art: 'icon_events', label: 'Sự kiện', dot: dots.events > 0, testId: 'home-events', onClick: () => g.openEvents(null),
      endsAt: runs.length ? Math.min(...runs.map(r => r.endAt)) : undefined
    }] : [])
  ];

  // Banner sự kiện dọc cột phải: tối đa 2 lượt đang chạy có ảnh. Lễ (def.holiday) và sự kiện có theme (stunt) đứng trước
  // để ngày đầu lễ màn Nhà có banner lễ, sau đó tới lượt hết sớm (thứ tự gốc của runs).
  const featured = (r: (typeof runs)[number]) => (r.def.holiday || r.def.theme ? 0 : 1);
  const comeback = eventsOpen ? comebackView(state, { now, content: gc }) : null;
  const comebackBanner: RailBanner[] = comeback ? [{
    key: 'comeback', art: COMEBACK_ART, title: t('comeback.title'), note: countdownShort(comeback.endsAt - now), dot: comeback.claimable > 0,
    onClick: () => g.go('comeback')
  }] : [];
  const banners: RailBanner[] = comebackBanner.concat(runs.filter(r => r.def.art && !r.def.gameOf).map((r, i) => ({ r, i }))
    .sort((a, b) => featured(a.r) - featured(b.r) || a.i - b.i).map(x => x.r).slice(0, 2).map(r => ({
    key: r.def.id, art: r.def.art, title: eventTextOf(r.def.id, r.def).name,
    note: countdownShort(r.endAt - now), dot: r.claimable > 0, onClick: () => g.openEvents(r.def.id)
  }))).slice(0, 2);

  const questsOpen = isUnlocked('quests', state, gc);
  const dailyLocked = useMemo(() => (line: string) => toast.current?.show(line), []);
  const icons: RailIcon[] = [
    {
      key: 'quests', icon: 'quests', label: text.rail.quests ?? 'Nhiệm vụ', dot: dots.quests > 0, testId: 'home-quests',
      onClick: () => (questsOpen ? g.go('quests') : toast.current?.show(`Nhiệm vụ ${unlockLabel('quests', gc).toLowerCase()}.`))
    },
    { key: 'mail', icon: 'mail', label: text.rail.mail ?? 'Thư', dot: dots.mail > 0, testId: 'home-mail', onClick: () => g.go('mail') },
    // Bang (cần mạng; màn Bang tự báo khi offline). Icon tạm dùng icon_friends tới khi có icon bang riêng.
    { key: 'guild', icon: 'icon_friends', label: text.rail.guild ?? 'Bang', testId: 'home-guild', onClick: () => g.go('guild') },
    // Bạn bè; chấm đỏ khi có Tim nhận được (lời mời nằm ở server, màn Bạn bè tự hiện).
    {
      key: 'friends', icon: 'icon_ban_be', label: 'Bạn bè', testId: 'home-friends',
      dot: isUnlocked('friends', state, gc) && (heartBox(state).claimable > 0 || referralView(state, gc).claimable > 0),
      onClick: () => (isUnlocked('friends', state, gc) ? g.go('friends') : toast.current?.show(`Bạn bè ${unlockLabel('friends', gc).toLowerCase()}.`))
    },
    // Chat (icon tạm icon_notice tới khi có icon chat riêng); chấm khi có tin riêng chưa đọc.
    {
      key: 'chat', icon: 'icon_notice', label: 'Chat', testId: 'home-chat', dot: dmUnread > 0,
      onClick: () => (chatUnlocked(state) ? g.go('chat') : toast.current?.show(`Chat ${unlockLabel('world_chat', gc).toLowerCase()}.`))
    },
    // Linh Thú; chấm khi Ổ Linh Thú đã đầy một giờ hay còn lượt ấp miễn phí (components/pet/model.ts).
    {
      key: 'pets', icon: 'icon_linh_thu', label: 'Linh Thú', testId: 'home-pets', dot: isUnlocked('pet', state, gc) && petRailDot(state, now),
      onClick: () => (isUnlocked('pet', state, gc) ? g.openPets() : toast.current?.show(`Linh Thú ${unlockLabel('pet', gc).toLowerCase()}.`))
    },
    { key: 'login', icon: 'login', label: 'Điểm danh', dot: dots.login, testId: 'home-login', onClick: () => g.setLoginOpen(true) },
    // Việc hôm nay một chạm (components/DailyTasks.tsx), mở theo VIP ở sweep.json.
    { key: 'daily_tasks', icon: 'quests', label: 'Việc hôm nay', testId: 'home-daily-tasks', onClick: openDailyTasks },
    { key: 'settings', icon: 'icon_settings', label: text.rail.settings ?? 'Cài đặt', testId: 'home-settings', onClick: () => g.openSettings() }
  ];

  return (
    <div className="home-root relative flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <HomeMap entries={entries} onOpen={openBuilding} crew={lineup.map(s => s.heroId)} crewSkins={lineup.map(s => skinOf(state, s.heroId) ?? '').join(',')} newbie={cleared < NEWBIE_STAGE}
          still={reduceMotion} lockedLine={lockedLine} />

        {/* Lớp cố định: khung không bắt chạm, chỉ các nút bắt chạm để vẫn kéo được bản đồ giữa các nút. */}
        <div className="home-hud">
          <TopHud items={state.items} power={power} name={state.profile.name} avatarHeroId={avatar} skin={skinOf(state, avatar)} vip={vip}
            onProfile={() => g.openProfile()} onPower={() => setPhongOpen(true)} onSecret={() => g.setDevOpen(true)}
            plus={HOME_PLUS} onPlus={() => { focusTopup('gems'); g.openTopup(); }} className="home-top" />
          <div className="home-mid">
            <OfferRow items={offers} now={now} />
            <SideRail banners={banners} icons={icons} />
          </div>

          {/* thẻ Việc tiếp theo (Việc Công Ty hiện tại) ngay trên nút Chính tuyến. */}
          {!chestOpen && <div className="home-next"><NextTask notify={t => toast.current?.show(t)} onChest={() => setChestOpen(true)} /></div>}
          <div className="home-main">
            {/* Vạch chương mảnh trên mép nút: chữ thư pháp nhỏ hai đầu, vạch kim nhũ ở giữa; chạm mở bản đồ chiến dịch. */}
            <button type="button" className="home-main-chapter" onClick={() => g.openCampaign()} data-testid="home-mainline-map">
              <span className="font-brush">Chương {pillChapter}</span>
              <span className="home-main-track"><span style={{ transform: `scaleX(${(pillDone / STAGES_PER_CHAPTER).toFixed(3)})` }} /></span>
              <span className="num">{pillDone}/{STAGES_PER_CHAPTER}</span>
            </button>
            {releaseAt !== null ? (
              <SealButton className="home-main-fight gb-plain is-locked" onClick={() => toast.current?.show(lockedText)}
                data-testid="fight" data-locked="1" data-tutorial="battle-start">
                <span className="home-main-seal home-main-seal-locked"><b className="num">{stage.chapter.id}</b></span>
                <span className="home-main-text">
                  <span className="home-main-stage"><b>{text.mainline.label}</b></span>
                  <span className="home-main-locked" data-testid="home-mainline-locked">{lockedText}</span>
                </span>
              </SealButton>
            ) : (
              <SealButton className="home-main-fight gb-plain" onClick={() => g.startBattle(next)} data-testid="fight" data-tutorial="battle-start">
                <span className="home-main-seal">{boss && <Portrait heroId={boss.heroId} flip className="w-full" />}</span>
                <span className="home-main-text">
                  <span className="home-main-stage"><b>Ải {stage.label}</b>{stage.boss && <i>Boss</i>}</span>
                  <MainlineTug ours={power} theirs={enemyPower} />
                </span>
              </SealButton>
            )}
          </div>
        </div>
      </div>

      <NavBar active="home" />

      {chestOpen && (
        <Modal onClose={() => setChestOpen(false)} testId="idle-chest-modal" className="home-chest-modal">
          <IdleChest toast={t => toast.current?.show(t)} />
          <Button tone="dark" size="sm" block className="mt-2" onClick={() => setChestOpen(false)} data-testid="idle-chest-close">Đóng</Button>
        </Modal>
      )}
      {phongOpen && <PhongThan onClose={() => setPhongOpen(false)} onOpenBoard={() => { setPhongOpen(false); setBoardOpen(true); }} />}
      {boardOpen && <Leaderboard board="arena" onClose={() => setBoardOpen(false)} />}
      {firstOpen && <FirstTopupPopup onClose={() => setFirstOpen(false)} onGo={() => { setFirstOpen(false); focusTopup('gems'); g.openTopup(); }} />}
      <WelcomeBack toast={t => toast.current?.show(t)} />
      {/* Bảng Việc hôm nay đặt ở gốc màn (ngoài lớp HUD) để modal nằm trên bản đồ. */}
      <DailyTasksHost onLocked={dailyLocked} />
      <Toast ref={toast} />
    </div>
  );
}

/** Chờ trước khi tự hiện Bảng Phong Thần, và thời gian xếp hàng tối đa sau popup khác (quá thì bỏ lượt lần vào Nhà này). */
const PHONG_DELAY_MS = 900;
const PHONG_QUEUE_MS = 30_000;

/**
 * Tự hiện Bảng Phong Thần một lần mỗi ngày game khi vào Nhà: chỉ khi đã qua tutorial, không có popup nào đang mở (lịch đăng
 * nhập, thưởng, thông báo, mở khóa tính năng, điều khoản, DevPanel, hộp của Nhà qua free). Đang vướng thì đợi tới 30 giây rồi
 * bỏ lượt (lần vào Nhà sau thử lại). Chỉ ghi ngày đã hiện khi thật sự hiện.
 */
function usePhongThanAuto(free: boolean, show: () => void) {
  const done = useGame(s => s.state.story.tutorialDone);
  const freeRef = useRef(free);
  freeRef.current = free;
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    if (!done || !phongThanDue()) return;
    const t0 = Date.now();
    let t = 0;
    const tick = () => {
      const s = useGame.getState();
      const busy = !freeRef.current || s.loginOpen || !!s.reward || !!s.notice || s.devOpen
        || !!document.querySelector('[data-testid="unlock-popup"], [data-testid="legal-gate"], [data-testid="welcome-back"]');
      if (!busy && phongThanDue()) { markPhongThanShown(); showRef.current(); return; }
      if (Date.now() - t0 < PHONG_QUEUE_MS) t = window.setTimeout(tick, 1500);
    };
    t = window.setTimeout(tick, PHONG_DELAY_MS);
    return () => clearTimeout(t);
  }, [done]);
}

/**
 * Thanh kéo co mảnh trong nút Chính tuyến (j): dây son, phần ngọc của ta lấn theo tỉ lệ
 * ta / (ta + địch); kém địch từ 10% trở đi thì phần ngọc rút, có chữ "Khó". Số lực chiến địch rút gọn ở đầu phải.
 * Dòng lực chiến của ta đã có ở HUD đỉnh nên không lặp. Thay dòng chữ "Ta X đấu Y" cũ.
 */
function MainlineTug({ ours, theirs }: { ours: number; theirs: number }) {
  const share = ours + theirs > 0 ? ours / (ours + theirs) : 0.5;
  const hard = ours < theirs * HARD_RATIO;
  return (
    <span className={`home-main-tug ${hard ? 'is-hard' : ''}`} style={{ '--tug': Math.max(0.06, Math.min(0.94, share)).toFixed(3) } as CSSProperties}
      data-testid="home-mainline-tug" data-hard={hard ? '1' : undefined}>
      {hard && <span className="home-main-tug-tag font-brush">Khó</span>}
      <span className="home-main-rope"><span className="home-main-rope-ours" /></span>
      <span className="home-main-tug-foe num">{short(theirs)}</span>
    </span>
  );
}
