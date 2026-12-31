// Màn Giải Đỉnh Cao tuần (luật và lịch ở @nxt/data summit.ts, route và kiểu ở @nxt/core net-summit.ts,
// gọi mạng ở net/summit.ts). Mở bằng go('summit') từ nút ở màn Đấu trường. Chữ ở text/summit.vi.json.
// Từ trên xuống:
//   -: khung ScreenShell (Về tròn về Đấu trường), dải tin: tuần, giai đoạn (dấu son), đồng hồ tới giai đoạn kế, xu dự đoán.
//   - Tab ở hàng đáy: Nhánh đấu, Dự đoán (chấm khi còn trận nhận mà chưa đặt và còn xu), Vô địch.
//   - Đầu vùng cuộn: dòng của tôi (có trong 64 cao thủ, vòng xa nhất đã tới, hay đứng xem); vô địch thì nhắc đeo khung (nút sang
//     Hồ sơ, tab Vô địch đã có lời nhắc riêng nên ẩn ở đây).
//   - Nhánh đấu: dòng lịch tuần; trận sắp tới của tôi (nếu có); trận chung kết khi đã có; cây loại trực tiếp cuộn ngang (khi đã có vòng 32); 16 bảng có bảng xếp hạng, chạm
//     bảng mở các trận của bảng. Chạm ô cây mở thẻ trận đầy đủ trong hộp thoại.
//   - Dự đoán: components/summit/PredictPanel; đặt trong PredictSheet.
//   - Vô địch: components/summit/ChampionPanel (tuần này và tuần trước nếu route trả).
//   - Xem lại: tải match/:id rồi chạy lại trong lớp phủ ReplayBattle (không thưởng).
// Offline (không có backend) báo cần mạng; bản dev `?mocksummit=locked|groups|knockout|final|done` dùng giải giả. Bản dev có hàng nút
// nhảy giai đoạn (POST /v1/summit/dev/phase; bản giả thì dựng lại giả).
// data-testid: summit, sm-mock, sm-offline, sm-locked, sm-loading, sm-error, sm-retry, sm-week, sm-phase, sm-next, sm-me, sm-wear,
// sm-tab-<tab>, sm-mynext, sm-final, sm-ko, sm-group-matches, sm-match-sheet, sm-replay-loading, sm-dev-<phase>; con: components/summit/*.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { SummitBracket, SummitMatch, SummitMatchReplay, SummitPhase, SummitPrediction, SummitStatus } from '@nxt/core';
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import { stageDef, summitData } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { Button, Dialog, JadeButton, Modal, StoneButton, Toast } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ShellTab } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import {
  devSummitPhase, loadSummitBracket, loadSummitMatch, loadSummitPredictions, loadSummitStatus, MOCK_ME, mockSummit,
  openForPredict, predictSummit, summitCoins, summitOnline, SUMMIT_PHASES
} from '../../net/summit';
import { apiEnabled } from '../../net/api';
import { sessionPlayerId } from '../components/guild/GuildHall';
import { GroupGrid, groupMatchesOf, KnockoutTree } from '../components/summit/Bracket';
import { MatchCard, isMe, mineMatch } from '../components/summit/MatchCard';
import { PredictPanel, PredictSheet } from '../components/summit/PredictPanel';
import { ChampionPanel } from '../components/summit/ChampionPanel';
import { ReplayBattle } from '../components/summit/ReplayBattle';
import { PredictCoin, StageBadge, summitArt } from '../components/summit/art';
import { countdown, phaseName, smt, stageName, weekLabel } from '../components/summit/text';
import { summitSfx } from '../../audio/summit';
import { roleScopedKey } from '../../net/role';
import './summit.css';

type Tab = 'bracket' | 'predict' | 'champion';

const weekBefore = (week: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 7)).toISOString().slice(0, 10) : '';
};

const SEEN_KEY = 'nxt-summit-pred-seen';
/** Khóa theo nhân vật đang chơi (net/role.ts). */
const seenKey = () => roleScopedKey(SEEN_KEY);

/** Dự đoán vừa có kết quả (chưa báo lần nào trên máy này): kêu trúng trật nối nhau một lần, nhớ id ở localStorage. */
function announcePredictions(list: SummitPrediction[], week: string): void {
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(seenKey()) ?? '[]') as string[]; } catch { /* bộ nhớ khóa */ }
  if (!Array.isArray(seen)) seen = [];
  const key = (p: SummitPrediction) => `${week}:${p.matchId}`;
  const fresh = list.filter(p => p.correct !== null && !seen.includes(key(p)));
  if (!fresh.length) return;
  summitSfx.predict(fresh.map(p => p.correct === true), 0.3);
  try { localStorage.setItem(seenKey(), JSON.stringify([...seen, ...fresh.map(key)].slice(-200))); } catch { /* bỏ qua */ }
}

export function Summit() {
  const online = summitOnline();
  const unlocked = useGame(s => isUnlocked('summit', s.state, defaultContent()));
  const go = useGame(s => s.go);
  useGame(s => s.state.items[summitData.predict.currency]);
  const toastRef = useRef<ToastHandle>(null);
  const toast = useCallback((t: string) => toastRef.current?.show(t, 2600), []);

  const [status, setStatus] = useState<SummitStatus | null>(null);
  const [err, setErr] = useState<{ error: string; net?: boolean } | null>(null);
  const [bracket, setBracket] = useState<SummitBracket | null>(null);
  const [last, setLast] = useState<SummitBracket | null>(null);
  const [preds, setPreds] = useState<SummitPrediction[] | null>(null);
  const [tab, setTab] = useState<Tab>('bracket');
  const [group, setGroup] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SummitMatch | null>(null);
  const [predictFor, setPredictFor] = useState<SummitMatch | null>(null);
  const [replay, setReplay] = useState<SummitMatchReplay | null>(null);
  // Bảng của trận đang xem lại: xem chung kết tuần trước (Nhà Vô Địch) thì tên hai bên lấy từ bảng tuần đó, không từ bảng tuần này.
  const [replayBracket, setReplayBracket] = useState<SummitBracket | null>(null);
  const [loadingReplay, setLoadingReplay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(gameNow);
  const myId = mockSummit() ? MOCK_ME : sessionPlayerId() ?? '';
  const champHeard = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const weekRef = useRef('');

  useEffect(() => {
    const t = window.setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadPreds = useCallback(async () => {
    const r = await loadSummitPredictions();
    setPreds(r.ok ? r.data : []);
    if (r.ok) announcePredictions(r.data, weekRef.current);
  }, []);

  const reload = useCallback(async () => {
    const r = await loadSummitStatus();
    if (!r.ok) { setErr({ error: r.error, net: r.net }); return; }
    setErr(null);
    setStatus(r.data);
    weekRef.current = r.data.week;
    if (r.data.phase === 'idle') { setBracket(null); }
    else {
      const b = await loadSummitBracket();
      if (b.ok) setBracket(b.data); else toast(b.error);
    }
    void loadPreds();
  }, [loadPreds, toast]);

  useEffect(() => { if (online && unlocked) void reload(); }, [online, unlocked, reload]);

  // Tới mốc giai đoạn kế thì tải lại một lần.
  const nextAt = status?.nextAt ?? 0;
  const stale = nextAt > 0 && now >= nextAt + 2000;
  useEffect(() => { if (stale) void reload(); }, [stale, reload]);

  const onTab = (t: Tab) => {
    setTab(t);
    if (scroller.current) scroller.current.scrollTop = 0;
    if (t === 'champion' && bracket?.champion !== null && bracket?.champion !== undefined && !champHeard.current) {
      champHeard.current = true;
      summitSfx.champion();
    }
    if (t === 'champion' && last === null && status) {
      const w = weekBefore(status.week);
      if (w) void loadSummitBracket(w).then(r => { if (r.ok) setLast(r.data); });
    }
    if (t === 'predict') void loadPreds();
  };

  const openReplay = async (m: SummitMatch, week?: string) => {
    setSheet(null);
    setLoadingReplay(true);
    const r = await loadSummitMatch(m.id, week);
    setLoadingReplay(false);
    if (!r.ok) { toast(r.error); return; }
    if (!r.data.games.length) { toast(smt('replay.load_fail')); return; }
    if (r.data.match.stage === 'final') summitSfx.fanfare();
    setReplayBracket(week && last?.week === week ? last : null);
    setReplay(r.data);
  };

  const sendPredict = async (pick: 0 | 1, amount: number) => {
    if (!predictFor || !bracket) return;
    setBusy(true);
    const r = await predictSummit(predictFor.id, pick, amount);
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    const e = bracket.entrants[pick === 0 ? predictFor.a : predictFor.b];
    summitSfx.bet();
    toast(smt('predict.sent', { n: amount, name: e?.name ?? '?', win: amount * summitData.predict.payout }));
    setPredictFor(null);
    await loadPreds();
  };

  const devJump = async (p: SummitPhase) => {
    const r = await devSummitPhase(p);
    if (!r.ok) { toast(r.error); return; }
    setTab('bracket');
    setGroup(null);
    setLast(null);
    await reload();
    toast(smt('dev.done', { phase: phaseName(p) }));
  };

  const coins = summitCoins(status);

  let body;
  // Ba tab Nhánh đấu, Dự đoán, Vô địch ở hàng đáy ScreenShell (trước là cờ FlagTabs dưới dải tin); chỉ có khi đã tải giải.
  let shellTabs: ShellTab[] | undefined;
  if (!online) {
    body = (
      <section className="sm-box mx-3 mt-6 text-center" data-testid="sm-offline">
        <div className="title-brush text-[23px]">{smt('offline.title')}</div>
        <p className="sm-hint">{smt('offline.body')}</p>
      </section>
    );
  } else if (!unlocked) {
    body = (
      <section className="sm-box mx-3 mt-6 text-center" data-testid="sm-locked">
        <div className="title-brush text-[23px]">{smt('title')}</div>
        <p className="sm-hint">{smt('entry_locked', { stage: stageDef(unlockStage('summit', defaultContent())).label })}</p>
      </section>
    );
  } else if (!status && err) {
    body = (
      <section className="sm-box mx-3 mt-6 text-center" data-testid="sm-error">
        <div className="title-brush text-[20px]">{smt('error_title')}</div>
        <p className="sm-hint">{err.error}</p>
        <Button tone="ngoc" className="mt-2" onClick={() => void reload()} data-testid="sm-retry">{smt('retry')}</Button>
      </section>
    );
  } else if (!status) {
    body = <div className="sm-empty mt-10" data-testid="sm-loading">{smt('loading')}</div>;
  } else {
    const s = status;
    const b = bracket;
    const placed = new Set((preds ?? []).map(p => p.matchId));
    const canPredict = !!b && coins >= summitData.predict.min && b.matches.some(m => openForPredict(m, now) && !placed.has(m.id) && !mineMatch(m, b, myId));
    const champMe = s.reached === 'champion' || (!!b && b.champion !== null && isMe(b.entrants[b.champion], myId));
    const myNext = b?.matches.filter(m => m.winner === null && mineMatch(m, b, myId)).sort((x, y) => x.at - y.at)[0];
    const hasKo = !!b?.matches.some(m => m.stage !== 'group');
    const finalMatch = b?.matches.find(m => m.stage === 'final');
    const predByMatch = new Map((preds ?? []).map(p => [p.matchId, p]));
    shellTabs = [
      { id: 'bracket', label: smt('tabs.bracket'), testId: 'sm-tab-bracket' },
      { id: 'predict', label: smt('tabs.predict'), testId: 'sm-tab-predict', dot: canPredict },
      { id: 'champion', label: smt('tabs.champion'), testId: 'sm-tab-champion' }
    ];
    body = (
      <>
        <div className="sm-head">
          <div className="sm-head-row">
            <span className="sm-chip" data-testid="sm-week">{smt('week', { date: weekLabel(s.week) })}</span>
            <span className={`sm-phase is-${s.phase}`} data-testid="sm-phase" data-phase={s.phase}>{phaseName(s.phase)}</span>
            <span className="sm-coin-chip ml-auto" title={smt('coins')}><PredictCoin size={18} /><b className="num">{coins}</b></span>
          </div>
          {s.nextAt > 0 && <div className="sm-next" data-testid="sm-next">{smt(`next.${s.phase}`, { time: countdown(s.nextAt, now) })}</div>}
        </div>
        <div ref={scroller} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
          <div className={`sm-me ${s.entrant ? 'is-in' : ''}`} data-testid="sm-me" data-entrant={s.entrant ? '1' : '0'}>
            {s.reached && <StageBadge stage={s.reached} size={30} />}
            <span className="flex-1">
              {s.entrant ? smt('me_in') : smt('me_out')}
              {s.entrant && s.reached && s.reached !== 'group' && <> {s.reached === 'champion' ? smt('me_champion') : smt('me_reached', { stage: stageName(s.reached) })}</>}
            </span>
          </div>
          {champMe && tab !== 'champion' && (
            <div className="sm-champ-me mt-1.5">
              <span className="flex-1">{smt('champion.me')}</span>
              <JadeButton size="sm" onClick={() => go('profile')} data-testid="sm-wear">{smt('champion.me_go')}</JadeButton>
            </div>
          )}
          {tab === 'bracket' && (
            <>
              <p className="sm-hint">{smt('schedule', { hour: summitData.schedule.finalHour })}</p>
              {!b && <div className="sm-empty">{smt('bracket.empty')}</div>}
              {b && myNext && (
                <div data-testid="sm-mynext">
                  <div className="sm-sub font-brush">{smt('bracket.my_next')}</div>
                  <MatchCard match={myNext} bracket={b} myId={myId} now={now} />
                </div>
              )}
              {b && finalMatch && finalMatch !== myNext && (
                <div data-testid="sm-final">
                  <div className="sm-sub font-brush">{stageName('final')}</div>
                  <MatchCard match={finalMatch} bracket={b} myId={myId} now={now} prediction={predByMatch.get(finalMatch.id)}
                    onReplay={m => void openReplay(m)} onPredict={setPredictFor} />
                </div>
              )}
              {b && hasKo && (
                <div data-testid="sm-ko">
                  <div className="sm-sub font-brush">{smt('bracket.knockout')}</div>
                  <p className="sm-hint">{smt('bracket.tree_hint')}</p>
                  <KnockoutTree bracket={b} myId={myId} onMatch={setSheet} />
                </div>
              )}
              {b && (
                <>
                  <div className="sm-sub font-brush">{smt('bracket.groups')}</div>
                  <p className="sm-hint">{smt('bracket.group_hint')}</p>
                  <GroupGrid bracket={b} myId={myId} open={group} onOpen={setGroup} />
                </>
              )}
            </>
          )}
          {tab === 'predict' && b && (
            <PredictPanel bracket={b} predictions={preds} myId={myId} now={now} coins={coins} onPredict={setPredictFor} onReplay={m => void openReplay(m)} />
          )}
          {tab === 'predict' && !b && <div className="sm-empty">{smt('predict.empty')}</div>}
          {tab === 'champion' && (
            <ChampionPanel status={s} bracket={b} last={last} myId={myId} onReplay={(m, week) => void openReplay(m, week)} onWear={() => go('profile')} />
          )}
          {import.meta.env.DEV && (mockSummit() || apiEnabled()) && (
            <div className="sm-dev">
              <span>{smt('dev.title')}</span>
              {SUMMIT_PHASES.filter(p => p !== 'idle' || !mockSummit()).map(p => (
                <button key={p} type="button" className={p === s.phase ? 'is-on' : ''} onClick={() => void devJump(p)} data-testid={`sm-dev-${p}`}>{phaseName(p)}</button>
              ))}
            </div>
          )}
        </div>
        {group && b && (
          <Modal onClose={() => setGroup(null)} testId="sm-group-matches">
            <Dialog title={smt('bracket.group', { name: group })} actions={
              <StoneButton className="flex-1" onClick={() => setGroup(null)}>{smt('match.close')}</StoneButton>
            }>
              <div className="sm-sheet-list no-scrollbar">
                {groupMatchesOf(b, group).map(m => (
                  <MatchCard key={m.id} match={m} bracket={b} myId={myId} now={now} prediction={predByMatch.get(m.id)} compact
                    onReplay={x => { setGroup(null); void openReplay(x); }} onPredict={x => { setGroup(null); setPredictFor(x); }} />
                ))}
              </div>
            </Dialog>
          </Modal>
        )}
        {sheet && b && (
          <Modal onClose={() => setSheet(null)} testId="sm-match-sheet">
            <Dialog title={stageName(sheet.stage)} actions={
              <StoneButton className="flex-1" onClick={() => setSheet(null)}>{smt('match.close')}</StoneButton>
            }>
              <MatchCard match={sheet} bracket={b} myId={myId} now={now} prediction={predByMatch.get(sheet.id)}
                onReplay={x => void openReplay(x)} onPredict={x => { setSheet(null); setPredictFor(x); }} />
            </Dialog>
          </Modal>
        )}
        {predictFor && b && (
          <PredictSheet match={predictFor} bracket={b} coins={coins} busy={busy} onSend={(p, a) => void sendPredict(p, a)} onClose={() => setPredictFor(null)} />
        )}
        {loadingReplay && (
          <div className="modal-veil absolute inset-0 z-30 grid place-items-center" data-testid="sm-replay-loading">
            <div className="chip px-4 py-1.5 text-sm text-muted">{smt('match.loading')}</div>
          </div>
        )}
        {replay && (replayBracket ?? b) && <ReplayBattle replay={replay} bracket={(replayBracket ?? b)!} myId={myId} onClose={() => setReplay(null)} />}
      </>
    );
  }

  return (
    <ScreenShell className="sm-screen" title={smt('title')} backTo="arena" testId="summit" scroll={false}
      tabs={shellTabs} tab={tab} onTab={t => onTab(t as Tab)}>
      {/* Tranh nền giải đặt qua biến --sm-bg (summit.css); khung không nhận style nên gắn lên lớp phủ trong suốt. */}
      <span className="sm-bg-var" style={{ '--sm-bg': `url(${summitArt('bg')})` } as CSSProperties} aria-hidden />
      {mockSummit() && <div className="sm-mock" data-testid="sm-mock">{smt('mock')}</div>}
      {body}
      <Toast ref={toastRef} />
    </ScreenShell>
  );
}
