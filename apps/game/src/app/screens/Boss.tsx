// Màn Săn Boss. Mở bằng openBoss của store. Tông Giấy Mực (kit).
// Khung ScreenShell (tên boss hôm nay là tiêu đề thư pháp; nút Đánh là nút hành động ở hàng đáy cạnh Về tròn).
// Từ trên xuống: tagline; cảnh boss hôm nay (tranh ngang 768x512 của art-boss, khóa id boss trong public/ui/boss/manifest.json;
// chưa có tranh thì chân dung rối trên nền mực) có dấu son thứ trong tuần, tên, câu giới thiệu, dấu "Đã gục" khi boss gục hôm nay,
// biển khóa khi chưa mở; khung máu của ngày (thanh sát thương cộng dồn chia nấc theo mốc, máu còn, số lượt, kỷ lục với boss này);
// dải gỗ vé (còn trên trần, giờ phát vé mới) và nút cửa hàng Vảy Boss (openShop('vay_boss'), kèm số xu_boss); nút Đánh; dòng báo
// lượt bỏ dở (view.run); khung đội săn boss (5 HeroCard cỡ row, nhãn đội riêng hay "Đang dùng đội chiến dịch", nút Đội hình mở
// openFormation({ kind: 'boss' })) và lời khuyên ngắn (tips của boss.vi.json, cộng một câu theo đội khi đội nhiều tướng đỡ đòn,
// hồi máu); mốc phần trăm có thưởng (chưa đạt, đạt, đã nhận); lịch tuần 7 boss (hôm nay nổi bật, kỷ lục từng boss); cuối là chỗ
// nút bảng xếp hạng ngày (components/Leaderboard). Có server và boss thế giới (net/boards loadWorldBoss) thì dưới cảnh
// thêm khung máu chung của cả máy chủ (đã ngã hay chưa, hạng sát thương của tôi); offline giữ như cũ.
// Dữ liệu: bossView(state, { now: gameNow(), content }) của @nxt/core; chữ bossTextOf của @nxt/data.
// Đánh: startBoss() gửi boss_start (trừ vé) rồi vào trận. Chưa mở báo view.lock, boss gục báo text.defeated, hết vé báo
// text.noTicket, lỗi khác hiện chữ lỗi (Toast).
// data-testid: boss-scene, boss-art, boss-weekday, boss-name, boss-intro, boss-defeated, boss-lock, boss-hp, boss-hp-left,
// boss-fights, boss-best, boss-tickets, boss-refill, boss-shop, boss-coins, boss-fight, boss-run, boss-team, boss-team-label,
// boss-formation, boss-advice, boss-milestone-<i>, boss-day-<thứ>, boss-board.
import { useEffect, useMemo, useRef, useState } from 'react';
import { bossView, defaultContent, sweepLock } from '@nxt/core';
import type { BossView } from '@nxt/core';
import { bossTextOf, content, itemDef } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { DayRuleNote } from '../components/DayRuleNote';
import type { WorldBossResponse } from '@nxt/core';
import { Bar, Button, fmt, Portrait, short, Toast, uiSfx, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { loadWorldBoss } from '../../net/boards';
import { BossDayBar } from '../components/BattleResult';
import { HeroCard } from '../components/HeroCard';
import { ItemIcon } from '../components/ItemIcon';
import { TicketTag } from '../components/TicketTag';
import { ShopTile } from '../components/ShopTile';
import { SweepButton } from '../components/SweepButton';
import { bossSfx } from '../../audio/boss';
import './boss.css';
import { assetMap, assetUrl } from '../../assets/url';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const TEAM_SIZE = 5;
const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAY_NAME = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];
/** Đội có từ chừng này tướng đỡ đòn, hồi máu, hỗ trợ thì nhắc dồn sát thương (trận 60 giây, boss đứng một mình). */
const SOFT_ROLES = new Set(['tank', 'healer', 'support']);
const SOFT_WARN = 3;

/** Mili giây tới lần phát vé kế (mốc reset ngày game), cùng cách tính với Giữ Cổng. */
function dayLeftMs(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR;
  return DAY - (((shifted % DAY) + DAY) % DAY);
}

function duration(ms: number): string {
  const h = Math.floor(ms / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

/** Như duration, dưới một giờ thì đếm cả giây (đồng hồ đổi boss thế giới). */
function countdown(ms: number): string {
  if (ms >= HOUR) return duration(ms);
  const m = Math.floor(ms / 60000), sec = Math.floor((ms % 60000) / 1000);
  return m > 0 ? `${m} phút ${sec} giây` : `${sec} giây`;
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;

// Tranh boss: manifest khóa id boss tới đường dẫn ảnh. Đọc một lần, lỗi hay rỗng thì dùng chân dung.
let artPromise: Promise<Record<string, string>> | null = null;
function bossArt(): Promise<Record<string, string>> {
  artPromise ??= fetch(assetUrl('/ui/boss/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then(j => (j && typeof j === 'object' ? assetMap(j as Record<string, unknown>) : {}))
    .catch(() => ({}));
  return artPromise;
}
function useBossArt(id: string): string | null {
  const [map, setMap] = useState<Record<string, string> | null>(null);
  useEffect(() => { let live = true; void bossArt().then(m => { if (live) setMap(m); }); return () => { live = false; }; }, []);
  const src = map?.[id];
  return typeof src === 'string' && src ? src : null;
}

/** Cảnh boss hôm nay: tranh ngang, không có thì chân dung rối trong vòng mực. */
function BossScene({ view, weekdayName }: { view: BossView; weekdayName: string }) {
  const text = bossTextOf();
  const t = view.today;
  const src = useBossArt(t.boss);
  const [broken, setBroken] = useState<string | null>(null);
  const art = src && broken !== src ? src : null;
  return (
    <div className={`bs-scene ${view.unlocked ? '' : 'is-locked'} ${t.defeated ? 'is-defeated' : ''}`} data-testid="boss-scene">
      {art ? (
        <img className="bs-art" src={art} alt={heroName(t.boss)} width={768} height={512} draggable={false} decoding="async"
          onError={() => setBroken(art)} data-testid="boss-art" />
      ) : (
        <div className="bs-art bs-art-fallback">
          <Portrait heroId={t.boss} flip className="bs-face" />
        </div>
      )}
      <span className="bs-weekday font-brush" data-testid="boss-weekday">{weekdayName}</span>
      <div className="bs-plate">
        <div className="title-brush text-[26px] leading-none" data-testid="boss-name">{heroName(t.boss)}</div>
        <div className="bs-intro" data-testid="boss-intro">{text.bosses[t.boss]?.intro ?? ''}</div>
      </div>
      {t.defeated && <span className="bs-stamp bs-stamp-scene title-brush" data-testid="boss-defeated">Đã gục</span>}
      {!view.unlocked && (
        <div className="bs-lockboard" data-testid="boss-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
      )}
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
const clock = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

/** Phần trăm một chữ số lẻ, dấu phẩy thập phân; không làm tròn lên 100 khi boss còn máu (bào vài nghìn trên 30 triệu vẫn thấy đổi). */
const pct1 = (x: number) => (x >= 1 ? '100' : (Math.floor(x * 1000) / 10).toFixed(1).replace('.', ','));

/** Số người trong top hiện sẵn ở khung boss thế giới; bấm Xem đủ thì hiện tới TOP_FULL. */
const TOP_SHORT = 3;
const TOP_FULL = 10;

/**
 * Khung boss thế giới: thanh máu chung của cả máy chủ, đã ngã hay chưa, đồng hồ đổi boss (đếm giây khi còn dưới một giờ),
 * top sát thương ngày, hạng của tôi, nút mở bảng ngày.
 */
function WorldBossBox({ world: w, onBoard }: { world: WorldBossResponse; onBoard: () => void }) {
  const left = w.maxHp > 0 ? Math.max(0, w.hp) / w.maxHp : 0;
  const [now, setNow] = useState(() => gameNow());
  const soon = w.endsAt - now < HOUR;
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), soon ? 1000 : 30000); return () => clearInterval(t); }, [soon]);
  const [more, setMore] = useState(false);
  const top = w.top.slice(0, more ? TOP_FULL : TOP_SHORT);
  return (
    <div className={`panel bs-world ${w.killed ? 'is-killed' : ''}`} data-testid="boss-world" data-killed={w.killed ? 1 : 0}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-brush text-[17px] leading-none">Boss thế giới</span>
        <span className="text-[10.5px] font-bold text-muted">Cả máy chủ cùng bào một thanh máu</span>
      </div>
      <Bar value={left} kind="enemy" className="bs-world-bar mt-1.5 h-3.5" />
      <div className="bs-world-line" data-testid="boss-world-hp">
        {w.killed
          ? <span><b className="text-son">Đã ngã</b>{w.killedAt ? <> lúc <span className="num">{clock(w.killedAt)}</span></> : null}, thưởng toàn máy chủ gửi qua thư</span>
          : <span>Còn <b className="num text-cream">{fmt(Math.max(0, w.hp))}</b> / <span className="num">{short(w.maxHp)}</span> máu (<span className="num">{pct1(left)}%</span>)</span>}
        <span className="text-muted" data-testid="boss-world-ends">Đổi boss sau <span className="num">{countdown(Math.max(0, w.endsAt - now))}</span></span>
      </div>
      {top.length > 0 && (
        <ol className="bs-world-top" data-testid="boss-world-top">
          {top.map(e => (
            <li key={e.playerId} className={e.playerId === w.me?.playerId ? 'is-me' : ''}>
              <span className={`num bs-world-rank r${Math.min(e.rank, 4)}`}>{e.rank}</span>
              <FitText className="min-w-0 flex-1 font-extrabold">{e.name}</FitText>
              <span className="num">{short(e.score)}</span>
            </li>
          ))}
          {w.top.length > TOP_SHORT && (
            <li className="bs-world-more">
              <button type="button" data-sfx="none" onClick={() => { uiSfx(); setMore(m => !m); }} data-testid="boss-world-more">
                {more ? 'Thu gọn' : `Xem đủ ${Math.min(TOP_FULL, w.top.length)} người`}
              </button>
            </li>
          )}
        </ol>
      )}
      <div className="bs-world-me">
        <span className="min-w-0 flex-1" data-testid="boss-world-me">
          {w.me
            ? <>Hạng sát thương của bạn <b className="num text-gold">{w.me.rank}</b>, <b className="num">{short(w.me.score)}</b> sát thương</>
            : <span className="text-muted">Bạn chưa góp sát thương hôm nay</span>}
        </span>
        <Button size="sm" tone="ngoc" onClick={onBoard} data-testid="boss-world-board">Xếp hạng</Button>
      </div>
      {w.killed && <span className="bs-stamp bs-world-stamp title-brush">Đã ngã</span>}
    </div>
  );
}

export function Boss() {
  const state = useGame(selState);
  const { startBoss, openFormation, openShop } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 30000); return () => clearInterval(t); }, []);
  // Boss thế giới: có server thì đọc máu chung, mở màn và mỗi 30 giây; offline null, màn giữ bản cục bộ.
  const [world, setWorld] = useState<WorldBossResponse | null>(null);
  useEffect(() => {
    let live = true;
    const pull = () => void loadWorldBoss().then(r => { if (live) setWorld(r && r.boss ? r : null); });
    pull();
    const id = setInterval(pull, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);
  // bossView nhận máu chung để today.world có số (boss đã ngã thì không mở lượt); máu riêng của ngày vẫn là tiến độ của mình.
  const live = world ? { boss: world.boss, day: world.day, maxHp: world.maxHp, hp: world.hp, killed: world.killed } : null;
  const view = bossView(state, { now: Math.max(now, gameNow()), content: c, world: live });
  const text = bossTextOf();
  const toast = useRef<ToastHandle>(null);
  const t = view.today;
  const [board, setBoard] = useState(false);
  const bossArtSrc = useBossArt(t.boss);

  const weekdayName = (() => {
    const id = view.schedule[t.weekday]?.boss;
    return (id && text.bosses[id]?.weekday) || WEEKDAY_NAME[t.weekday] || '';
  })();
  const ticketName = itemDef(view.ticket).name;
  const coins = state.items[c.boss.currency] ?? 0;
  const full = view.tickets >= view.cap;
  const hasTeam = view.lineup.length > 0;
  const slots = Array.from({ length: TEAM_SIZE }, (_, i) => view.lineup[i] ?? null);

  // Lời khuyên: hai câu của boss.vi.json đổi theo ngày, thêm một câu khi đội nhiều tướng không gây sát thương.
  const tips = useMemo(() => {
    const n = text.tips.length;
    const day = Math.floor(now / DAY);
    const out: { warn: boolean; line: string }[] = n
      ? [text.tips[day % n]!, ...(n > 1 ? [text.tips[(day + 1) % n]!] : [])].map(line => ({ warn: false, line }))
      : [];
    const soft = view.lineup.filter(s => SOFT_ROLES.has(content.heroes[s.heroId]?.role ?? '')).length;
    if (soft >= SOFT_WARN) out.unshift({ warn: true, line: `Đội có ${soft} tướng đỡ đòn, hồi máu hay hỗ trợ. Trận chỉ 60 giây, đổi bớt sang tướng gây sát thương để bào sâu hơn.` });
    return out;
  }, [now, view.lineup, text.tips]);

  const worldDown = !!world?.killed;
  const fight = async () => {
    if (!view.unlocked) { toast.current?.show(view.lock); return; }
    if (t.defeated) { toast.current?.show(text.defeated); return; }
    if (worldDown) { toast.current?.show('Boss thế giới hôm nay đã ngã. Mai 05:00 có boss mới.'); return; }
    if (view.tickets <= 0) { toast.current?.show(text.noTicket); return; }
    if (!hasTeam) { toast.current?.show('Đội săn boss chưa có ai. Bấm Đội hình để xếp.'); return; }
    bossSfx.enter();
    // startBoss có thể thành bất đồng bộ khi lượt vào trận chờ server (game-battle-flow): chờ cả hai dạng.
    const err = await startBoss();
    if (err) toast.current?.show(err);
  };

  const fightLabel = !view.unlocked ? 'Chưa mở'
    : t.defeated || worldDown ? 'Boss hôm nay đã gục'
    : view.tickets > 0 ? <>Đánh<TicketTag item={view.ticket} /></>
    : 'Hết vé hôm nay';
  const ready = view.unlocked && !t.defeated && !worldDown && view.tickets > 0 && hasTeam;

  return (
    <ScreenShell className="bs-screen" title={text.name} testId="boss" bodyClassName="px-3 pb-4"
      action={(
        <div className="flex gap-2">
          <div className="min-w-0 flex-[1.6]">
            <Button tone={ready ? 'son' : 'dark'} block shine={ready} sfx="none" onClick={fight} data-testid="boss-fight">
              {fightLabel}
            </Button>
          </div>
          {/* Càn quét mọi vé còn theo kỷ lục với boss hôm nay (mở ở VIP, sweep.json). */}
          {view.unlocked && (
            <div className="min-w-0 flex-1">
              <SweepButton block size="md" testId="boss-sweep" label={`Càn quét x${view.tickets}`}
                lock={sweepLock(state, 'boss', c)}
                why={view.best <= 0 ? 'Đánh một trận để có kỷ lục' : t.defeated || worldDown ? text.defeated : view.tickets <= 0 ? text.noTicket : ''}
                cmd={{ kind: 'boss_sweep', count: Math.max(1, view.tickets) }}
                onDone={m => toast.current?.show(`Càn quét ${String(m['count'] ?? 0)} lượt, bào ${fmt(Number(m['damage'] ?? 0))} máu`)}
                onError={e => toast.current?.show(e)} />
            </div>
          )}
        </div>
      )}>
        <p className="bs-tagline">{text.tagline}</p>

        <BossScene view={view} weekdayName={weekdayName} />

        {world && <WorldBossBox world={world} onBoard={() => setBoard(true)} />}

        {/* Luật ngày của Săn Boss (xoay theo thứ). */}
        {view.unlocked && <DayRuleNote mode="boss" className="mb-2" />}

        {/* Máu của ngày: thanh sát thương cộng dồn chia nấc theo mốc */}
        <div className="paper bs-hpbox" data-testid="boss-hp" data-pct={t.pct}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11.5px] font-bold">
              {world && <span className="block text-[10.5px] text-muted" data-testid="boss-hp-mine">Tiến độ riêng của bạn (thưởng lượt, mốc)</span>}
              Đã bào <b className="num text-[17px] text-son-deep">{t.pct}%</b>
              {!t.locked && <span className="text-muted"> (máu chốt ở lượt đầu)</span>}
            </span>
            <span className="text-[11.5px] font-bold text-muted" data-testid="boss-hp-left">
              {t.defeated ? 'Boss đã gục' : <>Còn <b className="num text-inkbrown">{fmt(t.hp)}</b> / <span className="num">{short(t.maxHp)}</span> máu</>}
            </span>
          </div>
          <BossDayBar maxHp={t.maxHp} before={t.damage} total={t.damage} />
          <div className="bs-hpfoot">
            <span data-testid="boss-fights">Lượt hôm nay <b className="num">{t.fights}</b></span>
            <span data-testid="boss-best">Kỷ lục với boss này <b className="num">{view.best > 0 ? fmt(view.best) : 'chưa có'}</b></span>
          </div>
        </div>

        {/* Vé và cửa hàng */}
        <div className="bs-bar panel">
          <div className="bs-bar-cell" data-testid="boss-ticket-box">
            <ItemIcon item={view.ticket} size={32} />
            <span className="min-w-0 leading-tight">
              <FitText className="block text-[10.5px] font-bold text-muted">{ticketName}</FitText>
              <span className="block text-[16px] font-extrabold">
                <span className={`num ${view.tickets > 0 ? 'text-gold' : 'text-lose'}`} data-testid="boss-tickets">{view.tickets}</span>
                <span className="text-muted"> / {view.cap}</span>
              </span>
              <FitText className="block text-[10.5px] font-bold text-muted" data-testid="boss-refill">
                {!view.unlocked ? 'Phát khi mở Săn Boss' : full ? 'Đầy vé, mai phát tiếp' : `Vé mới sau ${duration(dayLeftMs(now))}`}
              </FitText>
            </span>
          </div>
          <ShopTile item={c.boss.currency} coins={coins} onClick={() => openShop('vay_boss')} testId="boss-shop" coinsTestId="boss-coins" />
        </div>

        {view.run && (
          <div className="bs-run" data-testid="boss-run">Lượt trước bỏ dở giữa trận, vé đã dùng và sát thương không được tính. Đánh lượt mới để bào tiếp.</div>
        )}

        {/* Đội săn boss và lời khuyên */}
        <div className="panel frame-corners-sm bs-team mt-5 px-2.5 pb-2.5 pt-5" data-testid="boss-team">
          <div className="ribbon">Đội săn boss</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-extrabold" data-testid="boss-team-label">
              {view.lineupKey === 'boss'
                ? <span className="text-gold">Đội riêng săn boss</span>
                : <span className="text-muted">Đang dùng đội chiến dịch</span>}
            </span>
            <Button tone="ngoc" size="sm" onClick={() => openFormation({ kind: 'boss' })} data-testid="boss-formation">Đội hình</Button>
          </div>
          <div className="bs-cards mt-1.5">
            {slots.map((s, i) => s ? (
              <span key={s.heroId} className="bs-card">
                <HeroCard heroId={s.heroId} size="row" level={state.heroes[s.heroId]?.level} />
                <span className="bs-card-lv num">Cấp {state.heroes[s.heroId]?.level ?? 1}</span>
              </span>
            ) : (
              <button key={`empty-${i}`} type="button" className="bs-card is-empty" onClick={() => openFormation({ kind: 'boss' })} aria-label="Xếp tướng">
                <span className="bs-card-hole">Trống</span>
              </button>
            ))}
          </div>

          <div className="paper bs-advice mt-2" data-testid="boss-advice">
            <div className="title-brush-ink text-[15px]">Quân sư dặn</div>
            {tips.map((a, i) => (
              <div key={i} className="bs-advice-row">
                <span className={`bs-lv ${a.warn ? 'is-warn' : 'is-tip'}`}>{a.warn ? 'Cần sửa' : 'Mẹo'}</span>
                <span>{a.line}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Mốc phần trăm của ngày */}
        <div className="paper bs-milestones mt-3" data-testid="boss-milestones">
          <div className="flex items-baseline justify-between">
            <span className="title-brush-ink text-[16px]">Mốc hôm nay</span>
            <span className="text-[10.5px] font-bold text-muted">Thưởng trao ngay khi nộp lượt vượt mốc</span>
          </div>
          {view.milestones.map(m => {
            const st = m.claimed ? 'is-claimed' : m.reached ? 'is-reached' : '';
            return (
              <div key={m.index} className={`bs-ms ${st}`} data-testid={`boss-milestone-${m.index}`} data-state={m.claimed ? 'claimed' : m.reached ? 'reached' : 'open'}>
                <span className="bs-ms-pct num">{Math.round(m.pct * 100)}%</span>
                <span className="min-w-0 flex-1 leading-tight">
                  <FitText className="block text-[12.5px] font-extrabold">{text.milestones[m.index] ?? ''}</FitText>
                  <span className="block text-[10.5px] font-bold text-muted">
                    {m.claimed ? <span className="bs-ms-done">Đã nhận</span> : m.reached ? <span className="text-son-deep">Đã đạt, nhận ở lượt kế</span> : <>Còn <span className="num">{short(Math.max(0, m.hp - t.damage))}</span> sát thương</>}
                  </span>
                </span>
                <span className="bs-ms-items">
                  {m.reward.map(r => (
                    <span key={r.item} className="bs-ms-cell" title={itemDef(r.item).name}>
                      <ItemIcon item={r.item} qty={r.qty} size={20} />
                      <span className="num">{short(r.qty)}</span>
                    </span>
                  ))}
                </span>
              </div>
            );
          })}
        </div>

        {/* Lịch tuần */}
        <div className="panel bs-week mt-3 px-2 pb-2 pt-1.5">
          <div className="flex items-baseline justify-between px-1">
            <span className="font-brush text-[16px]">Lịch tuần</span>
            <span className="text-[10.5px] font-bold text-muted">Số dưới là kỷ lục một lượt</span>
          </div>
          <div className="bs-days mt-1">
            {view.schedule.map(s => {
              const today = s.weekday === t.weekday;
              const best = view.bests[s.boss] ?? 0;
              return (
                <div key={s.weekday} className={`bs-day ${today ? 'is-today' : ''}`} data-testid={`boss-day-${s.weekday}`} title={heroName(s.boss)}>
                  <span className="bs-day-tag">{today ? 'Nay' : WEEKDAY_SHORT[s.weekday]}</span>
                  <Portrait heroId={s.boss} flip className="bs-day-face" />
                  <span className="bs-day-name">{heroName(s.boss)}</span>
                  <span className={`bs-day-best num ${best > 0 ? '' : 'is-none'}`}>{best > 0 ? short(best) : 'chưa'}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bảng xếp hạng ngày: chạm mở Leaderboard, offline thì bảng tự báo cần mạng */}
        <button type="button" className="bs-board is-open mt-3" data-sfx="none" onClick={() => { uiSfx(); setBoard(true); }} data-testid="boss-board">
          <span className="font-brush text-[16px]">Bảng xếp hạng ngày</span>
          <span className="text-[11.5px] font-bold">Tổng sát thương hôm nay của mọi người, chốt 05:00</span>
        </button>
      <Toast ref={toast} />
      {board && <Leaderboard board="boss" art={bossArtSrc} onClose={() => setBoard(false)} />}
    </ScreenShell>
  );
}
