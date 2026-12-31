// Màn Bang chiến (luật ở @nxt/data guildwar.ts, route và kiểu ở @nxt/core net-guildwar.ts, gọi mạng ở
// net/guildwar.ts). Mở bằng go('guild_war') từ nút ở TopBar màn Bang (components/guildwar/Entry.tsx).
// Từ trên xuống:
//   -: khung ScreenShell (Về tròn về Bang, ba tab ở hàng đáy), dải tin: tuần, mùa, giai đoạn (dấu son), đồng hồ tới giai đoạn kế; giao chiến thì thêm lượt còn hôm nay
//     và nút Đội hình (đội chiến dịch là đội tấn công).
//   - Tab ở hàng đáy: tab chính theo giai đoạn (Ghi danh, Chiến trường, Kết quả), Nhật ký, Bảng mùa.
//   - register: khung ghi danh (luật tuần, nút Ghi danh chỉ bang trưởng hay phó bang bấm được, lý do khi khóa); đã ghi danh thì
//     khung chờ ghép cặp. Qua giờ ghi danh mà máy chủ chưa ghép xong (status.matching) thì khung Đang ghép cặp.
//   - battle: thanh so sao hai bang, bản đồ hai thành (components/guildwar/WarMap); chạm ô thành địch mở xem trước đội
//     (CellSheet) có nút Đánh: start_battle { mode: 'guild_war', war, cell } (components/guildwar/battle.ts); bản giả thì đánh
//     giả ngay tại màn (mockWarFight) rồi báo kết quả.
//   - result, rest: kết quả tuần (ResultPanel) và bản đồ chung cuộc chỉ xem.
// Đánh xong quay về đây (battleFrom 'guild_war'): so ô vừa đánh với bản đồ mới để báo sao lấy được.
// Offline (không có backend) báo cần mạng; bản dev `?mockwar=register|registered|battle|result|lose|rest` dùng chiến trường giả.
// Bản dev có hàng nút nhảy giai đoạn (POST /v1/guildwar/dev/phase; bản giả thì dựng lại giả).
// data-testid: guild-war, gw-mock, gw-offline, gw-locked, gw-loading, gw-error, gw-retry, gw-week, gw-season, gw-phase, gw-next,
// gw-attacks, gw-formation, gw-tab-<tab>, gw-fight-result, gw-fight-ok, gw-dev-<phase>; con: components/guildwar/*.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GuildWarCell, GuildWarLogEntry, GuildWarMap, GuildWarRankRow, GuildWarStatus } from '@nxt/core';
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import { guildWarData, stageDef } from '@nxt/data';
import type { GuildWarPhase } from '@nxt/data';
import { campaignPower, gameNow, useGame } from '../store';
import { Button, Dialog, Modal, StoneButton, Toast } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ShellTab } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import {
  devWarPhase, loadWarLog, loadWarMap, loadWarRanking, loadWarStatus, MOCK_ME, mockWar, mockWarFight, registerWar, warOnline
} from '../../net/guildwar';
import type { MockFight } from '../../net/guildwar';
import { apiEnabled } from '../../net/api';
import { sessionPlayerId } from '../components/guild/GuildHall';
import { ScoreBar, WarMap } from '../components/guildwar/WarMap';
import { CellSheet } from '../components/guildwar/CellSheet';
import { LogPanel, Matching, NoMatch, RankPanel, RegisterPanel, ResultPanel } from '../components/guildwar/WarPanels';
import { StarRow, WarIcon } from '../components/guildwar/art';
import { guildWarSfx } from '../../audio/guildwar';
import { startGuildWarBattle, takeWarFight } from '../components/guildwar/battle';
import { MultiQuit, MultiResume, MultiTeams } from '../components/multi/MultiPanels';
import { pendingRun, sideTeams, startNextRound } from '../components/multi/rounds';
import { t as txt } from '../../i18n';
import { cellLabel, countdown, gateOrder, phaseName, weekLabel, wt } from '../components/guildwar/text';
import './guild.css';
import './guildwar.css';

type Tab = 'main' | 'log' | 'rank';
const PHASES: GuildWarPhase[] = ['register', 'battle', 'result', 'rest'];
const MATCHING_POLL_MS = 20_000;

export function GuildWar() {
  const online = warOnline();
  const unlocked = useGame(s => isUnlocked('guild_war', s.state, defaultContent()));
  const power = useGame(s => campaignPower(s.state));
  const { openFormation } = useGame.getState();
  const toastRef = useRef<ToastHandle>(null);
  const toast = useCallback((t: string) => toastRef.current?.show(t, 2600), []);

  const [status, setStatus] = useState<GuildWarStatus | null>(null);
  const [err, setErr] = useState<{ error: string; net?: boolean } | null>(null);
  const [map, setMap] = useState<GuildWarMap | null>(null);
  const [tab, setTab] = useState<Tab>('main');
  const [log, setLog] = useState<GuildWarLogEntry[] | null>(null);
  const [logMore, setLogMore] = useState(true);
  const [rank, setRank] = useState<GuildWarRankRow[] | null>(null);
  const [sheet, setSheet] = useState<GuildWarCell | null>(null);
  const [quit, setQuit] = useState(false);
  const multi = !!map?.multi;
  const multiPower = useGame(s => (multi ? sideTeams(s.state, 'attack')?.power[0] ?? 0 : 0));
  const [busy, setBusy] = useState(false);
  const [fight, setFight] = useState<MockFight | null>(null);
  const [now, setNow] = useState(gameNow);
  const myId = mockWar() ? MOCK_ME : sessionPlayerId() ?? '';

  useEffect(() => {
    const t = window.setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadMap = useCallback(async (s: GuildWarStatus) => {
    if (s.phase === 'register' || !s.match) { setMap(null); return; }
    const r = await loadWarMap();
    if (!r.ok) { toast(r.error); return; }
    setMap(r.data);
    // Vừa đánh xong một ô (về từ màn trận): báo sao lấy được ở ô đó.
    const note = takeWarFight();
    if (note) {
      const c = r.data.them.cells.find(x => x.id === note.cell);
      const gained = Math.max(0, r.data.us.stars - note.usStars);
      if (c && gained > 0) { toast(wt('fight.back_win', { n: c.stars, cell: note.label, g: gained })); guildWarSfx.stars(Math.min(3, gained)); }
      else toast(wt('fight.back_lose', { cell: note.label }));
    }
  }, [toast]);

  const reload = useCallback(async () => {
    const r = await loadWarStatus();
    if (!r.ok) { setErr({ error: r.error, net: r.net }); return; }
    setErr(null);
    setStatus(r.data);
    await loadMap(r.data);
  }, [loadMap]);

  useEffect(() => { if (online && unlocked) void reload(); }, [online, unlocked, reload]);

  // Tới mốc giai đoạn kế thì tải lại trạng thái một lần.
  const nextAt = status?.nextAt ?? 0;
  const stale = nextAt > 0 && now >= nextAt + 2000;
  useEffect(() => { if (stale) void reload(); }, [stale, reload]);
  // Máy chủ đang ghép cặp: hỏi lại mỗi MATCHING_POLL_MS tới khi có cặp.
  const matching = !!status?.matching && !mockWar();
  useEffect(() => {
    if (!matching) return;
    const t = window.setInterval(() => void reload(), MATCHING_POLL_MS);
    return () => clearInterval(t);
  }, [matching, reload]);

  const loadLog = useCallback(async (before?: number) => {
    const r = await loadWarLog(before);
    if (!r.ok) { toast(r.error); if (before === undefined) setLog([]); return; }
    setLogMore(r.data.length >= 20);
    setLog(l => (before === undefined ? r.data : [...(l ?? []), ...r.data]));
  }, [toast]);

  const onTab = (t: Tab) => {
    setTab(t);
    if (t === 'log') { setLog(null); void loadLog(); }
    if (t === 'rank' && rank === null) void loadWarRanking().then(r => { if (r.ok) setRank(r.data); else { setRank([]); toast(r.error); } });
  };

  const register = async () => {
    setBusy(true);
    const r = await registerWar();
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setStatus(r.data);
    toast(wt('register.done'));
  };

  const lockOf = (s: GuildWarStatus): string =>
    s.phase !== 'battle' || !s.match ? wt('cell.not_battle') : s.attacksLeft <= 0 ? wt('cell.no_attacks') : '';

  const onCell = (c: GuildWarCell, side: 'us' | 'them') => {
    if (side === 'us') { toast(wt('map.own_cell', { name: c.name })); return; }
    setSheet(c);
  };

  const doFight = async (drop = false) => {
    if (!sheet || !status?.match || !map) return;
    if (!drop && pendingRun(useGame.getState().state)?.resume) { setQuit(true); return; }
    const label = cellLabel(sheet, gateOrder(map.them.cells));
    if (mockWar()) {
      const r = mockWarFight(sheet.id, power);
      setSheet(null);
      if (!r.ok) { toast(r.error); return; }
      setFight(r.data);
      if (r.data.stars > 0) guildWarSfx.stars(r.data.stars, 0.3);
      await reload();
      return;
    }
    setBusy(true);
    guildWarSfx.drum();
    const e = startGuildWarBattle(status.match.warId, sheet.id, { label, prevStars: sheet.stars, usStars: map.us.stars });
    setBusy(false);
    if (e) toast(e);
  };

  const devJump = async (p: GuildWarPhase) => {
    const r = await devWarPhase(p);
    if (!r.ok) { toast(r.error); return; }
    setStatus(r.data);
    setTab('main');
    setRank(null);
    await loadMap(r.data);
    toast(wt('dev.done', { phase: phaseName(p) }));
  };

  let body;
  // Ba tab (tab chính theo giai đoạn, Nhật ký, Bảng mùa) ở hàng đáy ScreenShell; trước là cờ FlagTabs dưới dải tin.
  let shellTabs: ShellTab[] | undefined;
  if (!online) {
    body = (
      <section className="gw-box mx-3 mt-6 text-center" data-testid="gw-offline">
        <div className="title-brush text-[23px]">{wt('offline.title')}</div>
        <p className="gw-hint">{wt('offline.body')}</p>
      </section>
    );
  } else if (!unlocked) {
    body = (
      <section className="gw-box mx-3 mt-6 text-center" data-testid="gw-locked">
        <div className="title-brush text-[23px]">{wt('title')}</div>
        <p className="gw-hint">{wt('entry_locked', { stage: stageDef(unlockStage('guild_war', defaultContent())).label })}</p>
      </section>
    );
  } else if (!status && err) {
    body = (
      <section className="gw-box mx-3 mt-6 text-center" data-testid="gw-error">
        <div className="title-brush text-[20px]">{wt('error_title')}</div>
        <p className="gw-hint">{err.error}</p>
        <Button tone="ngoc" className="mt-2" onClick={() => void reload()} data-testid="gw-retry">{wt('retry')}</Button>
      </section>
    );
  } else if (!status) {
    body = <div className="gw-empty mt-10" data-testid="gw-loading">{wt('loading')}</div>;
  } else {
    const s = status;
    const lock = lockOf(s);
    shellTabs = [
      { id: 'main', label: wt(`tabs.${s.phase}`), testId: 'gw-tab-main' },
      { id: 'log', label: wt('tabs.log'), testId: 'gw-tab-log' },
      { id: 'rank', label: wt('tabs.rank'), testId: 'gw-tab-rank' }
    ];
    body = (
      <>
        <div className="gw-head">
          <div className="gw-head-row">
            <span className="gw-chip" data-testid="gw-week">{wt('week', { date: weekLabel(s.week) })}</span>
            <span className="gw-chip" data-testid="gw-season">{wt('season', { n: s.season })}</span>
            <span className={`gw-phase is-${s.phase}`} data-testid="gw-phase" data-phase={s.phase}>{phaseName(s.phase)}</span>
          </div>
          {s.nextAt > 0 && (
            <div className="gw-next" data-testid="gw-next">{wt(`next.${s.phase}`, { time: countdown(s.nextAt, now) })}</div>
          )}
          {s.phase === 'battle' && s.match && (
            <div className="gw-head-row mt-1.5">
              <span className="gw-attacks" data-testid="gw-attacks" data-left={s.attacksLeft}>
                <span>{wt('map.attacks')}</span>
                {Array.from({ length: guildWarData.attacksPerDay }, (_, i) => (
                  <WarIcon key={i} name="attack" size={22} className={`gw-pip ${i < s.attacksLeft ? 'is-on' : ''}`} />
                ))}
                <b className="num">{s.attacksLeft}/{guildWarData.attacksPerDay}</b>
              </span>
              <StoneButton size="sm" className="ml-auto" onClick={() => openFormation(multi ? { kind: 'multi', side: 'attack', back: 'guild_war' } : null)} data-testid="gw-formation">{wt('map.formation')}</StoneButton>
            </div>
          )}
        </div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
          {tab === 'main' && s.phase === 'register' && <RegisterPanel status={s} busy={busy} onRegister={() => void register()} />}
          {tab === 'main' && s.phase !== 'register' && !s.match && (s.matching ? <Matching /> : s.phase === 'battle' ? <NoMatch /> : <ResultPanel status={s} />)}
          {tab === 'main' && s.phase !== 'register' && s.match && (
            <>
              {s.phase !== 'battle' && <ResultPanel status={s} />}
              {s.phase !== 'battle' && map && <div className="gw-sub font-brush">{wt('result.final_map')}</div>}
              <ScoreBar us={map?.us ?? s.match.us} them={map?.them ?? s.match.them} />
              {s.phase === 'battle' && s.attacksLeft <= 0 && <div className="gw-note">{wt('map.attacks_none')}</div>}
              <MultiResume onError={toast} />
              {multi && s.phase === 'battle' && <p className="mt-rule" data-testid="gw-multi-rule">{txt('multi.rule_war', { s: guildWarData.multi.sweep, c: guildWarData.multi.close })}</p>}
              {map ? <WarMap map={map} myId={myId} onCell={onCell} focus={sheet ? `them:${sheet.id}` : null} />
                : <div className="gw-empty">{wt('loading')}</div>}
              {multi && s.phase === 'battle' && <section className="gw-box mt-3"><MultiTeams sides={['attack', 'defense']} back="guild_war" /></section>}
            </>
          )}
          {tab === 'log' && (
            <LogPanel log={log} usName={s.match?.us.name ?? ''} busy={false} more={logMore} cellName={map ? (id, who) => logCell(map, id, who) : undefined}
              onMore={() => { const last = log?.[log.length - 1]; if (last) void loadLog(last.at); }} />
          )}
          {tab === 'rank' && <RankPanel rows={rank} season={s.season} myGuild={s.match?.us.guildId ?? (mockWar() ? 'mock-guild' : '')} />}
          {import.meta.env.DEV && (mockWar() || apiEnabled()) && (
            <div className="gw-dev">
              <span>{wt('dev.title')}</span>
              {PHASES.map(p => (
                <button key={p} type="button" className={p === s.phase ? 'is-on' : ''} onClick={() => void devJump(p)} data-testid={`gw-dev-${p}`}>{phaseName(p)}</button>
              ))}
            </div>
          )}
        </div>
        {sheet && map && (
          <CellSheet cell={sheet} label={cellLabel(sheet, gateOrder(map.them.cells))} power={multiPower || power} lock={lock} busy={busy} multi={multi}
            onFight={() => void doFight()} onClose={() => setSheet(null)} />
        )}
        {quit && pendingRun(useGame.getState().state) && (
          <MultiQuit run={pendingRun(useGame.getState().state)!} onClose={() => setQuit(false)} onGo={() => { setQuit(false); void doFight(true); }}
            onStay={() => { setQuit(false); const e = startNextRound(pendingRun(useGame.getState().state)!); if (e) toast(e); }} />
        )}
        {fight && (
          <Modal onClose={() => setFight(null)} testId="gw-fight-result">
            <Dialog title={wt('fight.mock_title')} actions={
              <Button tone="ngoc" className="flex-1" onClick={() => setFight(null)} data-testid="gw-fight-ok">{wt('fight.ok')}</Button>
            }>
              <div className="gw-fight">
                <div className={`title-brush text-[30px] ${fight.win ? 'text-gold' : 'text-lose'}`}>{fight.win ? wt('fight.win') : wt('fight.lose')}</div>
                <div className="font-bold">{fight.cell.name}</div>
                {fight.win ? (
                  <>
                    <StarRow n={fight.stars} size={26} />
                    <div>{wt('fight.alive', { n: fight.alive })}. {wt('fight.stars', { n: fight.stars })}.</div>
                    <div className="font-extrabold">{fight.gained > 0 ? wt('fight.gained', { n: fight.gained }) : wt('fight.gained_zero')}</div>
                  </>
                ) : <div>{wt('fight.lose_line')}</div>}
              </div>
            </Dialog>
          </Modal>
        )}
      </>
    );
  }

  return (
    <ScreenShell className="gw-screen" title={wt('title')} backTo="guild" testId="guild-war" scroll={false}
      tabs={shellTabs} tab={tab} onTab={t => onTab(t as typeof tab)}>
      {mockWar() && <div className="gw-mock" data-testid="gw-mock">{wt('mock')}</div>}
      {body}
      <Toast ref={toastRef} />
    </ScreenShell>
  );
}

/** Tên ô trong nhật ký: tìm ô theo id và người giữ ở hai thành (id ô hai bang trùng nhau), ra "Chính Môn, ô 3". */
function logCell(map: GuildWarMap, id: string, defender: string): string {
  for (const side of [map.them, map.us]) {
    const c = side.cells.find(x => x.id === id && x.name === defender);
    if (c) return cellLabel(c, gateOrder(side.cells));
  }
  return `ô ${id}`;
}
