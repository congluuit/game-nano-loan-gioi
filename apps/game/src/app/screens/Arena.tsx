// Màn Đấu trường bậc thang (viết lại). Mở bằng openArena
// của store (mùa cũ chưa chốt thì store gửi claim_arena_season trước). Tông Sơn Thủy (kit), lớp riêng ở arena.css (ar-).
// Khung ScreenShell; bốn tab ở đáy cạnh Về tròn: Leo ghế (mọi khối dưới đây trừ ba bảng), Bảng ghế, Bị đánh,
// Lịch sử (trước đây là Tabs ở cuối màn). Tab Leo ghế chấm đỏ khi còn vé và đánh được.
// Từ trên xuống: tranh sân đấu có tagline; dòng báo thư (thư nguồn 'arena' chưa nhận, một lần mỗi thư, nhớ ở localStorage; kèm
// arenaSfx.season); dòng báo mất ghế (lần bị đánh bại mới nhất chưa xem, câu pushed của arena.vi.json); khung hạng (huy hiệu dải,
// số hạng lớn, tên dải, thanh trong dải, "còn N hạng tới <dải kế>", kỷ lục, mùa); khung thưởng 21:00 (thưởng ngày của hạng hiện
// tại, đồng hồ tới nextDailyAt); dải vé và cửa hàng Danh Vọng; tiêu đề Đối thủ với nút Làm mới; 4 thẻ OpponentCard của view.foes
// (ô cuối nhảy cóc); đội tấn công và phòng thủ; tab Bảng ghế (offline view.top, online GET /v1/arena/seats), Bị đánh
// (view.defenses kèm hạng sau trận), Lịch sử (hạng mục tiêu, hạng sau trận); mẹo (ladderTips).
// Dữ liệu: arenaView(state, { now: gameNow(), content }) của @nxt/core; chữ arenaTextOf của @nxt/data; bảng online net/arenaSeats.
// data-testid: arena-season-mail, arena-pushed, arena-badge, arena-seat-rank, arena-band, arena-next, arena-best, arena-season,
// arena-lock, arena-claim, arena-daily, arena-daily-left, arena-tickets, arena-refill, arena-shop, arena-coins, arena-attack,
// arena-attack-formation, arena-defense-label, arena-defense, arena-run, arena-refresh, arena-foes, arena-foes-empty,
// arena-opponent-<ô>, arena-fight-<ô>, arena-tab-<board|defense|history>, arena-seats, arena-seats-me, arena-defenses,
// arena-history, arena-tips, arena-board.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { arenaView, defaultContent, sweepLock } from '@nxt/core';
import type { ArenaView, Slot } from '@nxt/core';
import { arenaData, arenaRankName, arenaTextOf, itemDef } from '@nxt/data';
import type { ArenaSeatRow, ArenaSeatsBoard } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { apiEnabled } from '../../net/api';
import { loadArenaSeats } from '../../net/arenaSeats';
import { BoardButton, Leaderboard } from '../components/Leaderboard';
import { Button, fmt, short, Toast, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { HeroCard } from '../components/HeroCard';
import { ItemIcon } from '../components/ItemIcon';
import { ShopTile } from '../components/ShopTile';
import { SweepButton } from '../components/SweepButton';
import { bandProgress, noteArenaStart, OpponentCard, RankBadge, seatLabel, useArenaArt } from '../components/OpponentCard';
import { MultiQuit, MultiResume, MultiTeams } from '../components/multi/MultiPanels';
import { pendingRun, score, sideTeams, startNextRound } from '../components/multi/rounds';
import { t } from '../../i18n';
import { arenaSfx } from '../../audio/arena';
import { DuelEntry } from '../components/duel/Entry';
import { SummitEntry } from '../components/summit/Entry';
import { seasonInfo } from './seasonInfo';
import './arena.css';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const TEAM_SIZE = 5;
const SEEN_KEY = 'nxt-arena-season-seen';
const PUSHED_KEY = 'nxt-arena-pushed-seen';

/** Mili giây tới lần phát vé kế (mốc reset ngày game), cùng cách tính với Săn Boss. */
function dayLeftMs(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR;
  return DAY - (((shifted % DAY) + DAY) % DAY);
}

/** Còn lại tới hết mùa: "12 ngày 05 giờ", dưới 1 ngày "5 giờ 20 phút". */
function seasonLeft(ms: number): string {
  if (ms < DAY) return duration(Math.max(0, ms));
  return `${Math.floor(ms / DAY)} ngày ${String(Math.floor((ms % DAY) / HOUR)).padStart(2, '0')} giờ`;
}

function duration(ms: number): string {
  const h = Math.floor(ms / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

/** Bao lâu trước: phút, giờ, ngày. */
function ago(at: number, now: number): string {
  const ms = Math.max(0, now - at);
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / 60000))} phút trước`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} giờ trước`;
  return `${Math.floor(ms / DAY)} ngày trước`;
}

function readKey(k: string): string {
  try { return localStorage.getItem(k) ?? ''; } catch { return ''; }
}
function writeKey(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* bỏ qua: chỉ là nhớ đã báo */ }
}

/** Câu trong danh sách chọn tất định theo hạt giống, thay {rank}. */
function pickLine(list: string[] | undefined, seed: number, rank: number): string {
  if (!list?.length) return '';
  return list[Math.abs(seed) % list.length]!.replace(/\{rank\}/g, seatLabel(rank));
}

/** Một đội 5 ô HeroCard cỡ row, ô trống chạm để xếp. */
function TeamRow({ slots, levels, onEdit, testId }: { slots: Slot[]; levels: Record<string, number>; onEdit: () => void; testId: string }) {
  const cells = Array.from({ length: TEAM_SIZE }, (_, i) => slots[i] ?? null);
  return (
    <div className="ar-cards" data-testid={testId}>
      {cells.map((s, i) => s ? (
        <span key={s.heroId} className="ar-card">
          <HeroCard heroId={s.heroId} size="row" level={levels[s.heroId]} />
          <span className="ar-card-lv num">Cấp {levels[s.heroId] ?? 1}</span>
        </span>
      ) : (
        <button key={`empty-${i}`} type="button" className="ar-card is-empty" onClick={onEdit} aria-label="Xếp tướng">
          <span className="ar-card-hole">Trống</span>
        </button>
      ))}
    </div>
  );
}

/** Dòng bảng ghế sau khi gộp: dòng thật hoặc vạch ngắt giữa hai đoạn không liền hạng. */
type BoardLine = { row: ArenaSeatRow } | { gap: number };

/** Gộp top và quanh mình theo hạng, bỏ trùng, chèn vạch ngắt; mình ngoài bảng thì thêm dòng cuối. */
function seatLines(board: { top: ArenaSeatRow[]; around: ArenaSeatRow[] }, myRank: number, myName: string, myPower: number): BoardLine[] {
  const seen = new Map<number, ArenaSeatRow>();
  for (const r of [...board.top, ...board.around]) {
    const prev = seen.get(r.rank);
    if (!prev || r.me) seen.set(r.rank, r);
  }
  const rows = [...seen.values()].sort((a, b) => a.rank - b.rank);
  const out: BoardLine[] = [];
  rows.forEach((row, i) => {
    if (i > 0 && row.rank > rows[i - 1]!.rank + 1) out.push({ gap: row.rank });
    out.push({ row });
  });
  // Bảng đã có dòng của mình (core xếp người chưa vào ở sau ghế cuối) thì không thêm.
  if (!(myRank > 0) && !rows.some(r => r.me)) {
    out.push({ gap: 0 });
    out.push({ row: { rank: 0, kind: 'player', name: myName, power: myPower, me: true } });
  }
  return out;
}

/** Bảng ghế: top và quanh mình; mở tab thì cuộn tới dòng mình. */
function SeatBoard({ view, name, online }: { view: ArenaView; name: string; online: ArenaSeatsBoard | null }) {
  const lines = useMemo(() => seatLines(online ?? { top: view.top, around: [] }, view.seatRank, name, view.power),
    [online, view.top, view.seatRank, name, view.power]);
  const box = useRef<HTMLDivElement>(null);
  const mine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current, m = mine.current;
    if (b && m) b.scrollTop = Math.max(0, m.offsetTop - b.offsetTop - (b.clientHeight - m.clientHeight) / 2);
  }, [lines]);
  if (lines.length === 0) return <div className="py-3 text-center text-[12px] font-bold text-muted" data-testid="arena-seats">Bảng ghế đang dựng, mở lại sau một trận.</div>;
  return (
    <div ref={box} className="ar-ladder no-scrollbar" data-testid="arena-seats">
      {lines.map((l, i) => 'gap' in l ? (
        <div key={`gap-${i}`} className="ar-lgap" aria-hidden />
      ) : (
        <div key={`${l.row.rank}-${l.row.name}`} ref={l.row.me ? mine : undefined} className={`ar-lrow ${l.row.me ? 'is-me' : ''}`}
          data-testid={l.row.me ? 'arena-seats-me' : undefined} data-rank={l.row.rank}>
          <span className="ar-lpos num">{l.row.rank > 0 ? fmt(l.row.rank) : 'Ngoài'}</span>
          <FitText className="ar-lname">{l.row.me ? <>{l.row.name || name} <span className="ar-you">Bạn</span></> : l.row.name}</FitText>
          {l.row.kind === 'player' && !l.row.me && <span className="ar-lkind">Người chơi</span>}
          <span className="ar-lpts num">{short(l.row.power)}</span>
        </div>
      ))}
    </div>
  );
}

export function Arena() {
  const state = useGame(selState);
  const { startArena, openFormation, openShop, dispatch, go } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 15000); return () => clearInterval(t); }, []);
  const at = Math.max(now, gameNow());
  const view = arenaView(state, { now: at, content: c });
  // Lượt ba đội so Đội 1 tấn công với đội đầu của ghế kia, giống Bang Chiến.
  const myPower = useMemo(() => (view.multi ? sideTeams(state, 'attack')?.power[0] : undefined) ?? view.power, [view.multi, view.power, state.lineups, state.heroes, state.equipment]);
  const text = arenaTextOf();
  const season = seasonInfo(at, c.season, view);
  const toast = useRef<ToastHandle>(null);
  const [tab, setTab] = useState<'fight' | 'board' | 'defense' | 'history'>('fight');
  const bg = useArenaArt('bg');

  const levels = useMemo(() => Object.fromEntries(Object.entries(state.heroes).map(([id, h]) => [id, h.level])), [state.heroes]);
  const ticketName = itemDef(view.ticket).name;
  const coins = state.items[arenaData.currency] ?? 0;
  const full = view.tickets >= view.cap;
  const prog = bandProgress(view.seatRank);
  const myName = state.profile.name || 'Bạn';

  // Thư nguồn 'arena' (thưởng ngày 21:00, thưởng mùa) mới nhất chưa nhận: báo một lần cho mỗi thư (nhớ id và giờ gửi).
  const arenaMail = useMemo(() => {
    const list = state.mail.inbox.filter(m => m.source === 'arena' && !m.claimed);
    return list.length ? list[list.length - 1]! : null;
  }, [state.mail.inbox]);
  const mailKey = arenaMail ? `${arenaMail.id}:${arenaMail.at}` : '';
  const [notice, setNotice] = useState<typeof arenaMail>(null);
  useEffect(() => {
    if (!arenaMail || readKey(SEEN_KEY) === mailKey) return;
    writeKey(SEEN_KEY, mailKey);
    setNotice(arenaMail);
    arenaSfx.season();
  }, [mailKey]);

  // Mất ghế: lần bị đánh bại mới nhất (win false là bên phòng thủ thua) chưa xem thì báo một lần.
  const lastLoss = useMemo(() => [...view.defenses].reverse().find(d => !d.win) ?? null, [view.defenses]);
  const lossKey = lastLoss ? `${lastLoss.at}:${lastLoss.attackerId}` : '';
  const [pushed, setPushed] = useState<typeof lastLoss>(null);
  useEffect(() => {
    if (!lastLoss || readKey(PUSHED_KEY) === lossKey) return;
    writeKey(PUSHED_KEY, lossKey);
    setPushed(lastLoss);
  }, [lossKey]);

  // Bảng ghế online: gọi route khi mở màn và sau mỗi lần hạng đổi; offline hay lỗi thì null (dùng view.top).
  const [online, setOnline] = useState<ArenaSeatsBoard | null>(null);
  useEffect(() => {
    if (!apiEnabled() || !view.unlocked) return;
    let live = true;
    void loadArenaSeats().then(b => { if (live && b) setOnline(b); });
    return () => { live = false; };
  }, [view.seatRank, view.unlocked]);

  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState(false);

  // Còn lượt ba đội đánh tiếp được thì hỏi trước, vì mở lượt mới là lượt đó tính thua.
  const pending = pendingRun(state);
  const [quit, setQuit] = useState<number | null>(null);

  const fight = async (slot: number, drop = false) => {
    if (!view.unlocked) { toast.current?.show(view.lock); return; }
    if (view.stale) { toast.current?.show('Mùa mới đã bắt đầu, nhận thưởng mùa trước đã.'); return; }
    if (view.tickets <= 0) { toast.current?.show(text.noTicket); return; }
    if (view.attack.length === 0) { toast.current?.show('Đội tấn công chưa có ai. Xếp đội chiến dịch trước.'); return; }
    if (busy) return;
    if (pending?.resume && !drop) { setQuit(slot); return; }
    arenaSfx.enter();
    noteArenaStart(view.seatRank, view.bestRank);
    // startArena có thể chờ server cấp seed (game-battle-flow): chờ cả dạng đồng bộ lẫn Promise, khóa nút trong lúc chờ.
    setBusy(true);
    const err = await Promise.resolve(startArena(slot)).finally(() => setBusy(false));
    if (err) toast.current?.show(err);
  };
  const refresh = async () => {
    if (!view.unlocked) { toast.current?.show(view.lock); return; }
    if (busy) return;
    // arena_refresh thuộc SERVER_RESOLVED (ghế thật chỉ server có): dispatchAsync chờ server, offline chạy ở máy.
    setBusy(true);
    const r = await useGame.getState().dispatchAsync({ kind: 'arena_refresh' }).finally(() => setBusy(false));
    if (!r.ok) toast.current?.show(<span className="text-lose">{r.error}</span>);
    else arenaSfx.refresh();
  };
  const claimSeason = () => {
    const r = dispatch({ kind: 'claim_arena_season' });
    if (!r.ok) toast.current?.show(<span className="text-lose">{r.error}</span>);
  };

  const noRefresh = view.refreshGem === null && view.refreshFree <= 0;
  const refreshLabel = noRefresh
    ? 'Hết lượt làm mới'
    : view.refreshGem !== null && view.refreshGem > 0 && view.refreshFree <= 0
      ? <>Làm mới <span className="ar-cost"><ItemIcon item="kimcuong" size={14} /> {view.refreshGem}</span></>
      : 'Làm mới';
  const history = [...view.history].reverse();
  // Mẹo: hai câu đổi theo ngày.
  const day = Math.floor(now / DAY);
  const tipList = text.ladderTips.length ? text.ladderTips : text.tips;
  const tips = tipList.length > 2 ? [tipList[day % tipList.length]!, tipList[(day + 1) % tipList.length]!] : tipList;
  const lastFoe = view.foes.length - 1;

  return (
    <ScreenShell className="ar-screen" title={text.name} testId="arena" bodyClassName="px-3 pb-4"
      tabs={[
        { id: 'fight', label: 'Leo ghế', testId: 'arena-tab-fight', dot: view.canFight },
        { id: 'board', label: 'Bảng ghế', testId: 'arena-tab-board' },
        { id: 'defense', label: 'Bị đánh', testId: 'arena-tab-defense' },
        { id: 'history', label: 'Lịch sử', testId: 'arena-tab-history' }
      ]}
      tab={tab} onTab={v => setTab(v as typeof tab)}>
        {tab === 'fight' ? <>
        {bg ? (
          <div className="ar-scene" data-testid="arena-scene">
            <img src={bg} alt="" width={768} height={512} draggable={false} decoding="async" />
            <p className="ar-tagline">{text.tagline}</p>
          </div>
        ) : <p className="ar-tagline">{text.tagline}</p>}

        {notice && (
          <div className="paper ar-mail animate-pop-in" data-testid="arena-season-mail">
            <div className="min-w-0 flex-1">
              <div className="title-brush-ink text-[15px] leading-tight">{notice.title}</div>
              <div className="text-[11.5px] font-bold leading-snug">Thưởng Đấu trường đã gửi vào hộp thư.</div>
              <div className="ar-mail-items">
                {notice.reward.map(r => (
                  <span key={r.item} className="ar-mail-cell" title={itemDef(r.item).name}>
                    <ItemIcon item={r.item} qty={r.qty} size={22} />
                    <span className="num">{short(r.qty)}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Button tone="ngoc" size="sm" onClick={() => go('mail')} data-testid="arena-season-open">Mở thư</Button>
              <Button tone="ghost" size="sm" onClick={() => setNotice(null)}>Đóng</Button>
            </div>
          </div>
        )}

        {pushed && (
          <div className="ar-run ar-pushed mt-2 flex items-center gap-2" data-testid="arena-pushed">
            <span className="min-w-0 flex-1">
              <b>{pushed.attacker}</b> thắng đội phòng thủ. {pickLine(text.pushed, pushed.at, pushed.rank ?? view.seatRank)}
            </span>
            <Button tone="ghost" size="sm" onClick={() => setPushed(null)}>Đóng</Button>
          </div>
        )}

        {/* Hạng và dải */}
        <div className="panel frame-corners-sm ar-rankbox">
          <RankBadge id={prog.band.id} size={84} testId="arena-badge" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="leading-none">
                {view.seatRank > 0 && <span className="ar-rank-k">Hạng </span>}
                <b className="title-brush num ar-rank-n" data-testid="arena-seat-rank">{seatLabel(view.seatRank)}</b>
              </span>
              <span className="ar-band-name font-brush" data-testid="arena-band" data-band={prog.band.id}>{arenaRankName(prog.band.id)}</span>
            </div>
            <div className="bar bar-gold ar-rankbar mt-1.5 h-2.5"><div className="bar-fill" style={{ transform: `scaleX(${prog.pct})` }} /></div>
            <div className="mt-1 text-[11px] font-bold text-muted" data-testid="arena-next">
              {view.seatRank <= 0
                ? <>Thắng một ghế trong bảng là vào dải {arenaRankName(prog.next?.id ?? 'bac')}</>
                : prog.next
                ? <>Còn <b className="num text-cream">{fmt(prog.need)}</b> hạng tới {arenaRankName(prog.next.id)}</>
                : 'Dải cao nhất. Giờ chỉ còn giữ ghế.'}
            </div>
            <div className="ar-rankfoot">
              <span data-testid="arena-best">Kỷ lục <b className="num">{view.bestRank > 0 ? `hạng ${fmt(view.bestRank)}` : 'chưa có'}</b>, thắng <b className="num">{view.wins}</b>, thua <b className="num">{view.losses}</b></span>
              {season ? (
                <span className="ar-season" data-testid="arena-season" style={{ '--ar-accent': season.accent } as CSSProperties}>
                  Mùa <b className="num">{season.n}</b> <span className="ar-theme" data-testid="arena-theme">{season.name.replace(/^Mùa\s+/, '')}</span>,
                  còn <b className="num" data-testid="arena-season-left">{seasonLeft(season.endAt - at)}</b>
                </span>
              ) : (
                <span data-testid="arena-season">Mùa <b className="num">{view.season}</b>, còn <b className="num">{view.daysLeft}</b> ngày</span>
              )}
            </div>
          </div>
          {!view.unlocked && (
            <div className="ar-lockboard" data-testid="arena-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
          )}
        </div>

        {view.unlocked && view.stale && (
          <div className="ar-run mt-2 flex items-center gap-2" data-testid="arena-stale">
            <span className="flex-1">Mùa mới đã bắt đầu. Nhận thưởng mùa trước để khiêu chiến tiếp.</span>
            <Button tone="gold" size="sm" onClick={claimSeason} data-testid="arena-claim">Nhận thưởng mùa</Button>
          </div>
        )}

        {/* Thưởng 21:00 theo hạng */}
        <div className="panel ar-daily" data-testid="arena-daily">
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[12px] font-extrabold">Lương ghế 21:00</span>
            <span className="block text-[10.5px] font-bold text-muted" data-testid="arena-daily-left">
              {view.seatRank > 0 ? <>Chốt theo ghế đang ngồi, còn <b className="num text-cream">{duration(Math.max(0, view.nextDailyAt - at))}</b></> : 'Thắng một trận để có ghế và nhận lương'}
            </span>
          </span>
          <span className="ar-daily-items">
            {view.dailyReward.map(r => (
              <span key={r.item} className="ar-mail-cell" title={itemDef(r.item).name}>
                <ItemIcon item={r.item} size={22} />
                <span className="num">{short(r.qty)}</span>
              </span>
            ))}
          </span>
        </div>

        {/* Vé và cửa hàng Danh Vọng */}
        <div className="ar-bar panel">
          <div className="ar-bar-cell">
            <ItemIcon item={view.ticket} size={32} />
            <span className="min-w-0 leading-tight">
              <FitText className="block text-[10.5px] font-bold text-muted">{ticketName}</FitText>
              <span className="block text-[16px] font-extrabold">
                <span className={`num ${view.tickets > 0 ? 'text-gold' : 'text-lose'}`} data-testid="arena-tickets">{view.tickets}</span>
                <span className="text-muted"> / {view.cap}</span>
              </span>
              <FitText className="block text-[10.5px] font-bold text-muted" data-testid="arena-refill">
                {!view.unlocked ? 'Phát khi mở Đấu trường' : full ? 'Đầy vé, mai phát tiếp' : `Vé mới sau ${duration(dayLeftMs(now))}`}
              </FitText>
            </span>
          </div>
          <span className="ar-board-tile"><BoardButton onClick={() => setBoard(true)} testId="arena-board" /></span>
          <ShopTile item={arenaData.currency} coins={coins} onClick={() => openShop('danh_vong')} testId="arena-shop" coinsTestId="arena-coins" />
        </div>

        <MultiResume onError={e => toast.current?.show(<span className="text-lose">{e}</span>)} />
        {view.multi && <p className="mt-rule" data-testid="arena-multi-rule">{t('multi.rule_arena', { n: arenaData.seats.multi.maxRank })}</p>}
        {view.run && !pending && (
          <div className="ar-run mt-2" data-testid="arena-run">Lượt trước bỏ dở giữa trận, vé đã dùng và ghế giữ nguyên. Khiêu chiến lượt mới để leo tiếp.</div>
        )}

        <SummitEntry onOpen={() => go('summit')} />
        <DuelEntry onOpen={() => go('duel')} />

        {/* Đối thủ */}
        <div className="ar-opp-title">
          <span className="font-brush text-[18px]">Ghế trên đầu</span>
          <Button size="sm" tone={noRefresh ? 'dark' : 'ngoc'} disabled={busy || noRefresh} sfx="none" onClick={() => void refresh()} data-testid="arena-refresh">
            {refreshLabel}
          </Button>
        </div>
        <div data-testid="arena-foes">
          {view.foes.length === 0 ? (
            <div className="paper px-3 py-3 text-center text-[12px] font-bold" data-testid="arena-foes-empty">
              {view.unlocked ? 'Chưa xếp đối thủ. Bấm Làm mới để xem bốn ghế trong tầm.' : 'Mở Đấu trường để thấy các ghế trên đầu.'}
            </div>
          ) : view.foes.map(f => (
            <OpponentCard key={`${f.slot}-${f.rank}-${f.playerId ?? f.seat ?? f.name}`} foe={f} myRank={view.seatRank} power={myPower}
              jump={f.slot === lastFoe && lastFoe > 0} ready={view.canFight && !busy} onFight={s => void fight(s)} />
          ))}
        </div>
        {/* Đánh nhanh ghế gần nhất, server chạy trận và xét chỗ, không xem hoạt ảnh. Mở theo VIP, cần đã thắng một trận. */}
        {view.unlocked && view.foes.length > 0 && (
          <div className="mt-2">
            <SweepButton block testId="arena-quick" label="Đánh nhanh ghế gần nhất" lock={sweepLock(state, 'arena', c)}
              why={(state.arena.wins ?? 0) < 1 ? 'Thắng một trận để mở đánh nhanh' : view.stale ? 'Nhận thưởng mùa trước đã' : view.tickets <= 0 ? text.noTicket : view.attack.length === 0 ? 'Đội tấn công trống' : pending?.resume ? t('multi.quick_block') : busy ? 'Đang bận' : ''}
              cmd={{ kind: 'arena_quick', slot: 0 }}
              onDone={m => toast.current?.show(m['win'] === true ? `Thắng, đang đứng hạng ${String(m['seatRank'] ?? view.seatRank)}` : 'Thua trận đánh nhanh, ghế giữ nguyên')}
              onError={e => toast.current?.show(<span className="text-lose">{e}</span>)} />
          </div>
        )}

        {/* Đội tấn công và đội phòng thủ */}
        <div className="panel frame-corners-sm ar-teams mt-5 px-2.5 pb-2.5 pt-5">
          <div className="ribbon">Đội hình</div>
          {view.multi ? <MultiTeams sides={['attack', 'defense']} back="arena" /> : <>
          <div className="ar-team-head">
            <span className="min-w-0 leading-tight">
              <span className="block text-[12.5px] font-extrabold">Đội tấn công</span>
              <span className="block text-[10.5px] font-bold text-muted">Đội chiến dịch, lực chiến <b className="num text-ngoc">{short(view.power)}</b></span>
            </span>
            <Button tone="ngoc" size="sm" onClick={() => openFormation()} data-testid="arena-attack-formation">Đội hình</Button>
          </div>
          <TeamRow slots={view.attack} levels={levels} onEdit={() => openFormation()} testId="arena-attack" />
          <div className="ar-team-sep" />
          <div className="ar-team-head">
            <span className="min-w-0 leading-tight">
              <span className="block text-[12.5px] font-extrabold">Đội phòng thủ giữ ghế</span>
              <span className="block text-[10.5px] font-bold" data-testid="arena-defense-label">
                {view.defenseKey === 'defense'
                  ? <span className="text-gold">Đội riêng, luôn tự động</span>
                  : <span className="text-muted">Đang dùng đội chiến dịch</span>}
              </span>
            </span>
            <Button tone="ngoc" size="sm" onClick={() => openFormation({ kind: 'arena' })} data-testid="arena-defense">Đội hình</Button>
          </div>
          <TeamRow slots={view.defense} levels={levels} onEdit={() => openFormation({ kind: 'arena' })} testId="arena-defense-team" />
          </>}
        </div>

        {tips.length > 0 && (
          <div className="ar-tips" data-testid="arena-tips">
            {tips.map((t, i) => <div key={i}>{t}</div>)}
          </div>
        )}
        </> : <>
        {/* Bảng ghế, nhật ký bị đánh, lịch sử: tab ở đáy, mỗi tab một tờ giấy */}
        <div className="paper ar-tabbody mt-2">
          {tab === 'board' ? (
            <>
              <SeatBoard view={view} name={myName} online={online} />
              <div className="mt-1 text-center text-[10.5px] font-bold text-muted">Top 10 và quanh ghế của bạn. Cột phải là lực chiến.</div>
            </>
          ) : tab === 'defense' ? (
            <div data-testid="arena-defenses">
              {view.defenses.length === 0 && <div className="py-3 text-center text-[12px] font-bold text-muted">Chưa ai đến đòi ghế. Đội phòng thủ đang ngồi chơi.</div>}
              {[...view.defenses].reverse().map((d, i) => (
                <div key={`${d.at}-${d.attackerId}-${i}`} className="ar-hrow">
                  <span className={`ar-hmark ${d.win ? 'is-win' : 'is-lose'}`}>{d.win ? 'Giữ' : 'Mất'}</span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <FitText className="block text-[12.5px] font-extrabold">{d.attacker}</FitText>
                    <span className="block text-[10.5px] font-bold text-muted">
                      {d.win ? pickLine(text.held, d.at, d.rank ?? 0) || 'Đến đánh, về tay không' : 'Đánh thắng, đổi ghế với bạn'}, lực chiến {short(d.power)}, {ago(d.at, now)}
                    </span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block text-[10px] font-bold text-muted">Còn ghế</span>
                    <span className={`num block text-[14px] font-extrabold ${d.win ? 'text-ngoc-deep' : 'text-son-deep'}`}>{d.rank !== undefined ? seatLabel(d.rank) : ''}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div data-testid="arena-history">
              {history.length === 0 && <div className="py-3 text-center text-[12px] font-bold text-muted">Chưa có trận nào. Khiêu chiến một ghế để mở sổ.</div>}
              {history.map((h, i) => (
                <div key={`${h.at}-${i}`} className="ar-hrow">
                  <span className={`ar-hmark ${h.win ? 'is-win' : 'is-lose'}`}>{h.win ? 'Thắng' : 'Thua'}</span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <FitText className="block text-[12.5px] font-extrabold">{h.opponent}</FitText>
                    <span className="block text-[10.5px] font-bold text-muted">
                      {h.rounds ? `${t('multi.history.score', score(h.rounds))}${h.left ? ` ${t('multi.history.left')}` : ''}, ` : ''}{h.targetRank ? `Ghế hạng ${fmt(h.targetRank)}, ` : ''}lực chiến {short(h.power)}, {ago(h.at, now)}
                    </span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block text-[10px] font-bold text-muted">Sau trận</span>
                    <span className={`num block text-[14px] font-extrabold ${h.win ? 'text-ngoc-deep' : 'text-inkbrown'}`}>{h.rank !== undefined ? seatLabel(h.rank) : ''}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        </>}
      <Toast ref={toast} />
      {quit !== null && pending && (
        <MultiQuit run={pending} onClose={() => setQuit(null)} onGo={() => { setQuit(null); void fight(quit, true); }}
          onStay={() => { setQuit(null); const e = startNextRound(pending); if (e) toast.current?.show(<span className="text-lose">{e}</span>); }} />
      )}
      {board && <Leaderboard board="arena" art={bg} onClose={() => setBoard(false)} />}
    </ScreenShell>
  );
}
