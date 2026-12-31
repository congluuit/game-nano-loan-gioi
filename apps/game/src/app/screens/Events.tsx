// Màn Sự kiện. Mở bằng openEvents(event?) của store; eventFocus là thẻ đang mở (mở sẵn và cuộn tới).
// Tông Giấy Mực (kit), lớp riêng ở events.css (tiền tố evs-), thẻ ở components/EventCard.tsx.
// Từ trên xuống: câu giới thiệu; biển khóa khi tính năng chưa mở (thẻ vẫn hiện, nút báo khóa); dải tóm tắt (số sự kiện, quà chờ);
// thẻ sự kiện đang chạy và vừa hết (nhận nốt) theo endAt; sắp mở trong 7 ngày (mờ); không có gì thì câu text.empty.
// Đồng hồ theo gameNow, nhảy mỗi giây. Dữ liệu: eventsView(state, { now, content }) của @nxt/core; chữ eventsTextOf, eventTextOf.
// Lệnh: event_claim { event, index, pick? }, event_login { event }, event_buy { event, good }; lỗi hiện bằng Toast, thưởng bằng
// showReward. Âm: eventSfx.claim, eventSfx.buy. Nút Đi tới theo nguồn điểm của sự kiện (goTarget).
// data-testid: events, events-lock, events-summary, events-empty, events-upcoming, cùng các id của EventCard.
// Nhóm "Tuần này" (events-week) gom lớp cố định theo view.thisWeek.ids với một đồng hồ chung
// tới thứ Hai 05:00 (events-week-clock), thẻ trong nhóm ẩn đồng hồ riêng. Sự kiện serverOnly (Tích Nạp) ẩn khi chạy offline
// không có backend (apiEnabled của net/api).
// Thẻ có chuỗi Nhập Môn (run.chain) nhận bước bằng event_claim { event, index, step: true }, nút Đi tới theo
// step.goto (chainGo: id màn như quests goto). Thẻ lễ hằng năm do EventCard vẽ (def.holiday).
// Thẻ Tân Thủ (def.schedule account) đứng đầu màn với đồng hồ theo lượt riêng (events-account); thẻ khóa
// (run.locked) xuống cuối nhóm, không tính quà chờ, không mở sẵn; lịch live đổi thì vẽ lại ngay (onLive), vào màn thì hỏi lại lịch
// (refreshLive, chặn dồn dập). Nút Đi tới thêm Tháp, Săn Boss, Công Tác, Linh Thú, Bạn bè, Đấu trường theo luật và boost mới.
import { useEffect, useRef, useState } from 'react';
import { comebackView, defaultContent, eventsView } from '@nxt/core';
import { clientServerExt } from '../../net/role';
import type { EventGoodView, EventMilestoneView, EventRunView } from '@nxt/core';
import { content, eventsTextOf, shopTextOf } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { useAttnMotionOff } from '../attn';
import { ComebackCard } from '../components/ComebackCard';
import { EventCard, EventPickModal, UpcomingCard, eventClock, lockedLabel as fillLabel } from '../components/EventCard';
import type { EventGo } from '../components/EventCard';
import type { ChainGo } from '../components/LaunchChain';
import { eventSfx } from '../../audio/events';
import { apiEnabled } from '../../net/api';
import { onLive, refreshLive } from '../../net/live';
import './events.css';

/**
 * Nút Đi tới theo nguồn điểm: banner ra mắt và lượt quay mở Chiêu Mộ, mua ở cửa hàng mở cửa hàng của boost (shop `*` là mọi cửa
 * hàng: mở màn Cửa hàng ở thẻ đang chọn), câu đố, phó bản, tháp, ải. Săn Boss, Công Tác, Linh Thú, Bạn bè, Đấu trường
 * theo luật điểm mới (boss_fought, expedition_done, pet_hatched, pet_leveled, friend_heart_sent, arena_fought) và boost mới
 * (drop tower, boss, expedition; pet_nest). Sự kiện có Boss Sự Kiện đánh ngay trong thẻ nên luật event_boss_fought không có nút.
 */
function goTarget(def: EventDef): EventGo | null {
  const g = useGame.getState();
  const shopBoost = def.boosts?.find(b => b.kind === 'shop_discount' || b.kind === 'shop_free_refresh');
  const shop = shopBoost && 'shop' in shopBoost ? shopBoost.shop : 'cho_den';
  const kinds = [...(def.points?.rules.map(r => r.event) ?? []), ...(def.boosts?.map(b => (b.kind === 'drop' ? `drop_${b.target}` : b.kind)) ?? [])];
  if (def.banner || def.hero) return { label: 'Chiêu Mộ', go: () => g.go('summon') };
  for (const k of kinds) {
    switch (k) {
      case 'gacha_pulled': case 'hero_obtained': return { label: 'Chiêu Mộ', go: () => g.go('summon') };
      case 'shop_bought': case 'shop_discount': case 'shop_free_refresh':
        return shop === '*' ? { label: 'Cửa hàng', go: () => g.openShop() } : { label: shopTextOf(shop).name, go: () => g.openShop(shop) };
      case 'puzzle_solved': case 'puzzle_reward': return { label: 'Câu đố', go: () => g.openPuzzle() };
      case 'dungeon_cleared': case 'chest_opened': case 'drop_dungeon': return { label: 'Phó bản', go: () => g.openDungeons() };
      case 'elite_cleared': case 'drop_elite': return { label: 'Tinh Anh', go: () => g.openElite() };
      case 'tower_floor': case 'drop_tower': return { label: 'Tháp', go: () => g.openTower() };
      case 'boss_fought': case 'drop_boss': return { label: 'Săn Boss', go: () => g.openBoss() };
      case 'expedition_done': case 'drop_expedition': return { label: 'Công Tác', go: () => g.openExpedition() };
      case 'pet_hatched': case 'pet_leveled': case 'pet_nest': return { label: 'Linh Thú', go: () => g.openPets() };
      case 'friend_heart_sent': return { label: 'Bạn bè', go: () => g.go('friends') };
      case 'arena_fought': return { label: 'Đấu trường', go: () => g.openArena() };
      case 'gate_fought': return { label: 'Giữ Cổng', go: () => g.openGate() };
      case 'battle_end': case 'stage_cleared': return { label: 'Chiến dịch', go: () => g.openCampaign() };
    }
  }
  return null;
}

/** Sự kiện chạy theo nhân vật (Tân Thủ, schedule account): đứng đầu màn, đồng hồ theo lượt riêng. */
const isAccount = (r: EventRunView) => r.def.schedule?.kind === 'account';

const CHAIN_LABEL: Record<string, string> = {
  summon: 'Chiêu Mộ', campaign: 'Chiến dịch', heroes: 'Tướng', formation: 'Đội hình', equipment: 'Trang bị', arena: 'Đấu trường',
  tower: 'Tháp', dungeon: 'Phó bản', elite: 'Tinh Anh', shop: 'Cửa hàng', expedition: 'Viễn chinh', gate: 'Cổng', boss: 'Săn Boss',
  puzzle: 'Câu đố', quests: 'Nhiệm vụ', pass: 'Pass', codex: 'Thiên Thư Lục', home: 'Nhà'
};

/** Nút Đi tới của bước Nhập Môn theo step.goto (id như quests goto); id lạ thì không có nút. */
function chainGo(goto: string | undefined): ChainGo | null {
  if (!goto) return null;
  const g = useGame.getState();
  const label = CHAIN_LABEL[goto];
  const go: Record<string, () => void> = {
    summon: () => g.go('summon'), campaign: () => g.openCampaign(), heroes: () => g.go('heroes'), formation: () => g.openFormation(),
    equipment: () => g.openEquipment(), arena: () => g.openArena(), tower: () => g.openTower(), dungeon: () => g.openDungeons(),
    elite: () => g.openElite(), shop: () => g.openShop(), expedition: () => g.openExpedition(), gate: () => g.openGate(),
    boss: () => g.openBoss(), puzzle: () => g.openPuzzle(), quests: () => g.go('quests'), pass: () => g.openPass(),
    codex: () => g.go('codex'), home: () => g.go('home')
  };
  const fn = go[goto];
  return fn && label ? { label, go: fn } : null;
}

export function Events() {
  const state = useGame(selState);
  const still = useAttnMotionOff();
  const focus = useGame(s => s.eventFocus);
  const { dispatch, showReward, openEvents } = useGame.getState();
  // Lịch live đổi (net/live.ts hỏi lại 10 phút, quay về foreground): store áp setLiveEvents trước, ở đây chỉ đếm để vẽ lại ngay.
  // defaultContent() lấy mỗi lần vẽ (core giữ cache), không ghim bằng useMemo, để lịch mới hiện liền.
  const [, setLiveTick] = useState(0);
  useEffect(() => onLive(() => setLiveTick(n => n + 1)), []);
  useEffect(() => { void refreshLive(); }, []);
  const gc = defaultContent();
  const [now, setNow] = useState(() => gameNow());
  // ext.server: máy chủ còn khóa UR thì mốc, món mảnh UR bỏ phần mảnh (urLocked của từng lượt).
  const view = eventsView(state, { now, content: gc, ext: clientServerExt() });
  const text = eventsTextOf();
  const toast = useRef<ToastHandle>(null);
  const [pick, setPick] = useState<{ run: EventRunView; m: EventMilestoneView } | null>(null);
  const cards = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const t = setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, []);

  // Sự kiện chỉ server cộng điểm (Tích Nạp) không có nghĩa khi chạy offline: ẩn hẳn.
  const online = apiEnabled();
  const runs = view.runs.filter(r => online || !r.def.serverOnly);
  const weekIds = new Set((view.thisWeek?.ids ?? []).filter(id => runs.some(r => r.def.id === id)));
  const accountRuns = runs.filter(isAccount);
  const weekRuns = runs.filter(r => !isAccount(r) && r.live && weekIds.has(r.def.id));
  // Thẻ khóa (tính năng chưa mở) xuống cuối nhóm: thẻ nhận được đứng trước.
  const otherRuns = runs.filter(r => !isAccount(r) && !(r.live && weekIds.has(r.def.id))).sort((a, b) => Number(!!a.locked) - Number(!!b.locked));
  const comeback = comebackView(state, { now, content: gc });
  const claimable = runs.reduce((n, r) => n + (r.locked ? 0 : r.claimable), comeback?.claimable ?? 0);
  const upcoming = view.upcoming.filter(u => online || !u.def.serverOnly);
  // Không có thẻ nào đang mở thì mở sẵn thẻ đầu tiên có quà (không có thì thẻ đầu chưa khóa, theo thứ tự hiện trên màn).
  const shown = [...accountRuns, ...weekRuns, ...otherRuns];
  const firstOpen = shown.find(r => !r.locked && r.claimable > 0) ?? shown.find(r => !r.locked) ?? null;
  const openId = focus && runs.some(r => r.def.id === focus) ? focus : focus === null && firstOpen ? firstOpen.def.id : null;

  // Vào màn với eventFocus thì cuộn tới thẻ đó (một lần lúc gắn).
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !focus) return;
    const el = cards.current[focus];
    if (el) { scrolled.current = true; el.scrollIntoView({ block: 'start' }); }
  }, [focus, runs.length]);

  const guard = (run?: EventRunView): boolean => {
    if (!view.unlocked) { toast.current?.show(view.lock || 'Chưa mở'); return false; }
    if (run?.locked) { toast.current?.show(fillLabel(text.locked, run.locked)); return false; }
    return true;
  };
  const fail = (err: string) => toast.current?.show(<span className="text-lose">{err}</span>);

  const claim = (run: EventRunView, m: EventMilestoneView, heroId?: string) => {
    if (!guard(run)) return;
    if (m.pick?.length && !heroId) { setPick({ run, m }); return; }
    const r = dispatch({ kind: 'event_claim', event: run.def.id, index: m.index, ...(heroId ? { pick: heroId } : {}) });
    if (!r.ok) { fail(r.error); return; }
    eventSfx.claim();
    setPick(null);
    if (r.result.reward.length > 0 || (r.result.equips?.length ?? 0) > 0) showReward(r.result.reward, r.result.equips);
    else if (heroId) toast.current?.show(`Đã nhận ${content.heroes[heroId]?.name ?? heroId}.`);
  };
  const login = (run: EventRunView) => {
    if (!guard(run)) return;
    const r = dispatch({ kind: 'event_login', event: run.def.id });
    if (!r.ok) { fail(r.error); return; }
    eventSfx.claim();
    showReward(r.result.reward);
  };
  const buy = (run: EventRunView, g: EventGoodView) => {
    if (!guard(run)) return;
    if (!run.live) { toast.current?.show('Sự kiện đã hết, không đổi được nữa.'); return; }
    if (g.left <= 0) { toast.current?.show('Món này hết lượt đổi.'); return; }
    if (!g.canPay) { toast.current?.show('Không đủ xu để đổi.'); return; }
    const r = dispatch({ kind: 'event_buy', event: run.def.id, good: g.good.id });
    if (!r.ok) { fail(r.error); return; }
    eventSfx.buy();
    showReward(r.result.reward);
  };

  const claimStep = (run: EventRunView, index: number) => {
    if (!guard(run)) return;
    const r = dispatch({ kind: 'event_claim', event: run.def.id, index, step: true });
    if (!r.ok) { fail(r.error); return; }
    eventSfx.claim();
    if (r.result.reward.length > 0) showReward(r.result.reward);
  };

  const live = runs.filter(r => r.live).length;
  const card = (inWeek: boolean) => (r: EventRunView) => (
    <div key={r.run} ref={el => { cards.current[r.def.id] = el; }} className="evs-slot">
      <EventCard run={r} now={now} open={openId === r.def.id} locked={!view.unlocked} clock={!inWeek} go={goTarget(r.def)}
        onToggle={() => openEvents(openId === r.def.id ? '' : r.def.id)}
        onClaim={m => claim(r, m)} onLogin={() => login(r)} onBuy={g => buy(r, g)}
        onChainClaim={i => claimStep(r, i)} chainGo={chainGo} />
    </div>
  );

  return (
    // Khung màn con (tiêu đề thư pháp trên tranh, nút Về tròn ở đáy).
    // Nền động theo mùa như màn Nhà (sương và hạt mùa thưa, ScreenShell ambient), đứng yên khi Giảm chuyển động.
    <ScreenShell className={`evs-screen ${still ? 'is-still' : ''}`} title={text.title} scroll={false} ambient="season">
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" data-testid="events">
        <p className="evs-tagline">{text.intro}</p>

        {!view.unlocked && (
          <div className="evs-lockboard" data-testid="events-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
        )}

        {runs.length > 0 && (
          <div className="evs-summary" data-testid="events-summary" data-claimable={claimable}>
            <span>Đang chạy <b className="num">{live}</b></span>
            {runs.length > live && <span>Nhận nốt <b className="num">{runs.length - live}</b></span>}
            <span className={claimable > 0 ? 'is-hot' : ''}>Quà chờ nhận <b className="num">{claimable}</b></span>
          </div>
        )}

        <ComebackCard now={now} />
        {runs.length === 0 && view.unlocked && !comeback && <div className="paper evs-empty" data-testid="events-empty">{text.empty}</div>}

        {accountRuns.length > 0 && (
          <section className="evs-account" data-testid="events-account">
            <div className="space-y-2.5">{accountRuns.map(card(false))}</div>
          </section>
        )}

        {weekRuns.length > 0 && view.thisWeek && (
          <section className="evs-week" data-testid="events-week">
            <div className="evs-week-head">
              <span className="evs-week-seal font-brush">Tuần này</span>
              <span className="evs-week-clock" data-testid="events-week-clock">
                Đổi tuần sau <b className="num">{eventClock(view.thisWeek.endAt - now)}</b>
              </span>
            </div>
            <p className="evs-week-hint">Chạy mọi tuần, mốc cuối là mảnh UR của Banner Tuần. Thứ Hai 05:00 làm lại từ đầu.</p>
            <div className="space-y-2.5">{weekRuns.map(card(true))}</div>
          </section>
        )}

        {otherRuns.length > 0 && (
          <div className="mt-2 space-y-2.5">
            {weekRuns.length > 0 && <div className="evs-h mt-3"><span className="font-brush text-[17px]">Sự kiện khác</span></div>}
            {otherRuns.map(card(false))}
          </div>
        )}

        {upcoming.length > 0 && (
          <div className="mt-4" data-testid="events-upcoming">
            <div className="evs-h"><span className="font-brush text-[17px]">Sắp mở</span><span className="evs-hint">Trong 7 ngày tới</span></div>
            <div className="space-y-2">
              {upcoming.map(u => <UpcomingCard key={u.def.id} def={u.def} startAt={u.startAt} now={now} />)}
            </div>
          </div>
        )}

      </div>
      <Toast ref={toast} />
      {pick && (
        <EventPickModal heroes={pick.m.pick ?? []} owned={id => !!state.heroes[id]} onClose={() => setPick(null)} onPick={id => claim(pick.run, pick.m, id)} />
      )}
    </ScreenShell>
  );
}
