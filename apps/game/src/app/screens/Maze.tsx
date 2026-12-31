// Màn Mê Cung (luật ở @nxt/data maze.ts, reducer và mazeView ở @nxt/core reducers/maze.ts). Mở bằng go('maze').
// Từ trên xuống:
//   -: khung ScreenShell (tiêu đề thư pháp, nút Tiệm cạnh tiêu đề, Về tròn và nút chính ở hàng đáy). Dải tin: tuần, tầng (tên tầng), đồng hồ tới lượt mới, xu Mê Cung.
//   - Khung Quét Nhanh khi quét được (tuần trước qua hết, tuần này chưa đi ô nào): thưởng xem trước, nút maze_sweep.
//   -: hàng tầng có nút tầng mùa (SeasonSheet) và Thanh Thám Hiểm (ExploreButton). Ô event mở MazeEvent, trả lời xong có MazeEventResult.
//   - Bản đồ tầng cuộn dọc (components/maze/MazeMap): chạm ô sáng để đi (maze_move, hiệu ứng mở ô InkOpenFx của art-maze); ô trận mở
//     khung xem trước có lực địch, thưởng, Vào trận (start_battle { mode: 'maze', node }) và Mượn tướng (MazeBorrow, spec.borrow).
//     Lượt tuần chưa mở thì bản đồ là xem trước, bước vào ô hàng đầu là mở lượt.
//   - Đội đi mê cung (máu, nộ giữ qua trận, ngã mờ, lính thuê) và túi di vật (chạm xem mô tả).
//   - Dải hành động theo trạng thái lượt: ô trận chờ thì Vào trận và Mượn tướng; còn bảng chọn thì mở lại; lượt xong thì Tổng kết;
//     nút Bỏ lượt (hỏi lại).
// Bảng chọn (MazeOffer) tự bật khi lượt có offer: di vật 1 trong 3 (thẻ lật, nhận xong có RelicTakeFx), trại lính, thương nhân.
// Suối và rương báo bằng khung nhỏ (rương kèm popup thưởng). Đánh xong quay về đây (battleFrom 'maze'), màn báo thắng thua, qua tầng.
// Lượt xong (qua hết, thua hết người, bỏ lượt, đã quét) thì tóm tắt tuần tự bật một lần mỗi tuần, sau đó mở bằng nút Tổng kết.
// data-testid: maze, mz-locked, mz-week, mz-floor, mz-reset, mz-coins, mz-shop, mz-formation, mz-preview, mz-preview-go,
// mz-preview-borrow, mz-fight, mz-borrow-btn, mz-reopen, mz-abandon, mz-summary-btn, mz-notice, mz-hint; con: components/maze/*.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, mazeLineup, sweepLock } from '@nxt/core';
import type { ApplyResult, Command } from '@nxt/core';
import { mazeData, mazeDataFor, mazeEnemyPower, mazeNodeReward, mazeRelicById, modifierText } from '@nxt/data';
import type { MazeNodeKind } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Dialog, Modal, short, Toast } from '../components/ui';
import { KnobButton } from '../components/GameButtons';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ShopTile } from '../components/ShopTile';
import { MazeMap } from '../components/maze/MazeMap';
import { MazeRelics, MazeTeam, RelicDetail } from '../components/maze/MazeTeam';
import { MazeOffer } from '../components/maze/MazeOffer';
import { MazeBorrow } from '../components/maze/MazeBorrow';
import { MazeEvent, MazeEventResult } from '../components/maze/MazeEvent';
import type { EventResult } from '../components/maze/MazeEvent';
import { ExploreButton, ExploreSheet, SeasonSheet } from '../components/maze/MazeExplore';
import { AbandonAsk, MazeSummary, SweepBox } from '../components/maze/MazeSummary';
import { NodeIcon } from '../components/maze/NodeIcon';
import { RelicTakeFx } from '../components/maze/fx';
import { startMazeBattle } from '../components/maze/battle';
import { duration, isBattle, mazeUi } from '../components/maze/view';
import type { MazeUiNode } from '../components/maze/view';
import { bossOf, floorName, lineOf, mt, nodeDesc, nodeName } from '../components/maze/text';
import { mazeSfx } from '../../audio/maze';
import './maze.css';

/** Trận Mê Cung vừa mở từ màn này: lúc quay lại so state để báo thắng thua, qua tầng. */
let lastFight: { node: string; kind: MazeNodeKind; floor: number; cleared: number } | null = null;
/** Khóa nhớ tuần đã tự bật tóm tắt (tiện ích riêng máy, không vào save). */
const SUMMARY_KEY = 'nxt.mazeSummary';

function readSeen(): string { try { return localStorage.getItem(SUMMARY_KEY) ?? ''; } catch { return ''; } }
function writeSeen(week: string) { try { localStorage.setItem(SUMMARY_KEY, week); } catch { /* bộ nhớ bị chặn: bỏ qua */ } }

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

type Notice = { title: string; line: string; kind: MazeNodeKind };

export function Maze() {
  const state = useGame(selState);
  const { dispatchAsync, showReward, openShop, openFormation } = useGame.getState();
  const [now, setNow] = useState(gameNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(gameNow()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ui = useMemo(() => mazeUi(state, now), [state, now]);
  const v = ui.view;
  const toast = useRef<ToastHandle>(null);
  const say = (s: string) => toast.current?.show(s, 2600);

  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<MazeUiNode | null>(null);
  const [borrowFor, setBorrowFor] = useState<string | null>(null);
  const [offerOpen, setOfferOpen] = useState(true);
  const [offerErr, setOfferErr] = useState<string | null>(null);
  const [relic, setRelic] = useState<string | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ id: string; kind: MazeNodeKind; key: number } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [askAbandon, setAskAbandon] = useState(false);
  const [summary, setSummary] = useState(false);
  const [result, setResult] = useState<EventResult | null>(null);
  const [sheet, setSheet] = useState<'explore' | 'season' | null>(null);

  // Bảng chọn mới thì tự mở.
  const offerKey = ui.offer ? `${ui.offer.node}:${ui.offer.kind}:${ui.offer.ids.join(',')}` : '';
  useEffect(() => { if (offerKey) { setOfferOpen(true); setOfferErr(null); } }, [offerKey]);

  // Quay về từ trận: báo kết quả ô vừa đánh.
  useEffect(() => {
    const f = lastFight;
    if (!f) return;
    lastFight = null;
    const m = useGame.getState().state.maze;
    if (!m) return;
    const alive = ui.team.filter(t => !t.dead).length;
    if (m.cleared > f.cleared) say(mt('floor_clear', { n: f.floor + 1 }));
    else if (m.visited.includes(f.node)) say(mt('battle_win', { kind: nodeName(f.kind), alive, total: ui.team.length }));
    else if (ui.status === 'lost') { if (readSeen() === ui.week) say(mt('lost')); }
    else say(mt('battle_lose', { kind: nodeName(f.kind) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lượt xong: tóm tắt tự bật một lần mỗi tuần.
  useEffect(() => {
    if (ui.run && ui.finished && readSeen() !== ui.week) { writeSeen(ui.week); setSummary(true); }
  }, [ui.run, ui.finished, ui.week]);

  const run = async (cmd: Command): Promise<ApplyResult | null> => {
    if (busy) return null;
    setBusy(true);
    const r = await dispatchAsync(cmd);
    setBusy(false);
    return r;
  };

  const seed = (ui.run?.seed ?? 0) + (ui.run?.visited.length ?? 0);

  const move = async (n: MazeUiNode) => {
    const r = await run({ kind: 'maze_move', node: n.id });
    if (!r) return false;
    if (!r.ok) { say(mt('move_fail', { error: reason(r.error) })); return false; }
    setOpening({ id: n.id, kind: n.kind, key: Date.now() });
    if (n.kind === 'spring') {
      mazeSfx.spring();
      const pct = Math.round(mazeData.springHeal * 100);
      setNotice({ kind: 'spring', title: mt('spring_title'), line: `${lineOf('spring', seed)} ${mt('spring_line', { pct })}`.trim() });
    } else if (n.kind === 'chest') {
      mazeSfx.chest();
      setNotice({ kind: 'chest', title: mt('chest_title'), line: lineOf('chest', seed) || nodeDesc('chest') });
    }
    if (r.result.reward.length > 0) showReward(r.result.reward, r.result.equips ?? []);
    return true;
  };

  const fight = async (n: MazeUiNode, borrow: boolean) => {
    if (n.status === 'open' && !(await move(n))) return;
    setPreview(null);
    if (borrow) { setBorrowFor(n.id); return; }
    const before = useGame.getState().state.maze;
    lastFight = { node: n.id, kind: n.kind, floor: before?.floor ?? ui.floor, cleared: before?.cleared ?? 0 };
    const e = startMazeBattle(n.id);
    if (e) { lastFight = null; say(reason(e)); }
  };

  const tap = (n: MazeUiNode) => {
    if (ui.offer && n.status === 'here') { setOfferOpen(true); return; }
    if (ui.fight?.id === n.id || (n.status === 'open' && isBattle(n.kind))) { setPreview(n); return; }
    if (n.status === 'open') { void move(n); return; }
    if (n.status === 'done' || n.status === 'here') { say(mt('node_done')); return; }
    say(mt('node_locked'));
  };

  const pick = async (index: number) => {
    const offer = ui.offer;
    const r = await run({ kind: 'maze_pick', index });
    if (!r) return;
    if (!r.ok) { setOfferErr(reason(r.error)); return; }
    setOfferErr(null);
    const got = typeof r.result.meta?.['relic'] === 'string' ? String(r.result.meta['relic'])
      : typeof r.result.meta?.['good'] === 'string' && String(r.result.meta['good']).startsWith('relic:') ? String(r.result.meta['good']).slice(6)
      : offer?.kind === 'relic' && index >= 0 ? offer.ids[index] ?? null : null;
    if (got) setTaken(got);
    if (r.result.reward.length > 0) showReward(r.result.reward, r.result.equips ?? []);
  };

  const answer = async (choice: number) => {
    const r = await run({ kind: 'maze_event', choice });
    if (!r) return;
    if (!r.ok) { setOfferErr(reason(r.error)); return; }
    setOfferErr(null);
    const m = r.result.meta ?? {};
    const text = (k: string) => (typeof m[k] === 'string' ? String(m[k]) : undefined);
    setResult({
      event: text('event') ?? '', choice, outcome: Number(m['outcome'] ?? 0), relic: text('relic'), lost: text('lost'), full: m['relicFull'] === true,
      gold: defaultContent().stageGold(Math.max(1, state.campaign.cleared)), reward: r.result.reward
    });
    if (text('relic')) mazeSfx.relic(mazeRelicById[text('relic')!]?.rarity ?? 1);
    else if (r.result.reward.length > 0) mazeSfx.chest();
  };

  const claimExplore = async () => {
    const r = await run({ kind: 'maze_explore_claim' });
    if (!r) return;
    setSheet(null);
    if (!r.ok) { say(reason(r.error)); return; }
    showReward(r.result.reward, r.result.equips ?? []);
  };

  const sweep = async () => {
    const r = await run({ kind: 'maze_sweep' });
    if (!r) return;
    if (!r.ok) { say(reason(r.error)); return; }
    writeSeen(ui.week);
    showReward(r.result.reward, r.result.equips ?? []);
  };

  const abandon = async () => {
    const r = await run({ kind: 'maze_abandon' });
    setAskAbandon(false);
    if (!r) return;
    if (!r.ok) { say(reason(r.error)); return; }
    writeSeen(ui.week);
    setSummary(true);
  };

  // Số Xu Mê Cung đã có ở chip mz-coins dưới tiêu đề nên ô tiệm không lặp lại số.
  const shopRight = <ShopTile item={mazeData.currency} coins={ui.coins} showCoins={false} label={mt('shop')} onClick={() => openShop(mazeData.shop)} testId="mz-shop" />;

  if (!ui.unlocked) {
    return (
      <ScreenShell className="mz-screen" title={mt('title')} testId="maze">
        <div className="panel mx-4 mt-6 p-4 text-center" data-testid="mz-locked">
          <div className="font-brush text-[20px] text-cream">{mt('locked', { unlock: v.lock.toLowerCase() })}</div>
          <p className="mt-1 text-[12.5px] font-bold text-muted">{mt('locked_hint')}</p>
        </div>
      </ScreenShell>
    );
  }

  const fightNode = ui.fight;
  const d = mazeDataFor(v.season);
  // Đội Mê Cung: lineups.maze, rỗng thì đội chiến dịch (mazeLineup của core).
  const slots = mazeLineup(state).slots;
  const previewPower = preview ? Math.round(mazeEnemyPower(preview.kind, ui.floor, v.power, d)) : 0;
  const boss = preview?.kind === 'boss' ? bossOf(ui.floor, v.season) : null;
  const seasonRules = d.season && ui.floor === d.floors - 1 ? [...new Set(d.season.rules.map(m => modifierText(m).desc))] : [];
  const fname = floorName(ui.floor, v.season);
  const weekLabel = ui.week.slice(5).split('-').reverse().join('/');

  // Nút chính theo trạng thái lượt (Vào trận, mở lại bảng chọn, Tổng kết) là nút hành động ở hàng đáy ScreenShell;
  // Mượn tướng, Bỏ lượt và câu gợi ý ở lại dải dưới bản đồ.
  const primary = fightNode && ui.status === 'fight' ? (
    <Button tone="son" block disabled={busy} onClick={() => setPreview(fightNode)} data-testid="mz-fight">{mt('fight')}</Button>
  ) : ui.offer ? (
    <Button tone="ngoc" block onClick={() => setOfferOpen(true)} data-testid="mz-reopen">
      {ui.offer.kind === 'relic' ? mt('relic_title') : ui.offer.kind === 'camp' ? mt('camp_title') : ui.offer.kind === 'event' ? mt('event_reopen') : mt('merchant_title')}
    </Button>
  ) : ui.finished && ui.run ? (
    <Button tone="ngoc" block onClick={() => setSummary(true)} data-testid="mz-summary-btn">{mt('summary_title')}</Button>
  ) : null;

  return (
    <ScreenShell className="mz-screen" title={mt('title')} right={shopRight} testId="maze" scroll={false} action={primary ?? undefined}>
      <div className="mz-info">
        <span className="chip mz-chip" data-testid="mz-week">{mt('week', { week: weekLabel })}</span>
        <span className="chip mz-chip" data-testid="mz-floor">{mt('floor', { n: ui.floor + 1, max: ui.floors })}</span>
        <span className="mz-reset" data-testid="mz-reset">{mt('reset', { time: duration(ui.msLeft) })}</span>
        <span className="chip mz-chip mz-coins" data-testid="mz-coins" title={mt('coins')}>
          <ItemIcon item={mazeData.currency} size={20} detail={false} /><span className="num">{short(ui.coins)}</span>
        </span>
      </div>
      {v.canSweep && <SweepBox best={v.best} reward={v.sweepReward} busy={busy} onSweep={() => void sweep()} lock={sweepLock(state, 'maze', defaultContent())} />}

      <div className="mz-floorbar">
        <span className="mz-floorcol">
          <span className="flex gap-1.5">
            {Array.from({ length: ui.floors }, (_, f) => (
              <span key={f} className={`mz-pip ${f < v.cleared ? 'is-done' : f === ui.floor ? 'is-here' : ''}`} />
            ))}
          </span>
          {fname && <span className="mz-floorname">{fname}</span>}
        </span>
        {d.season && <KnobButton icon="info" size="sm" aria-label={mt('season_open')} onClick={() => setSheet('season')} data-testid="mz-season" />}
        <ExploreButton explore={v.explore} onOpen={() => setSheet('explore')} />
      </div>

      <div className="relative min-h-0 flex-1">
        <MazeMap nodes={ui.nodes} rows={ui.rows} width={ui.width} floor={ui.floor} bgFloor={d.season && ui.floor === d.floors - 1 ? d.season.bg : ui.floor + 1} onTap={tap}
          opening={opening} onOpened={() => setOpening(null)} />
      </div>

      <div className="mz-bottom">
        <div className="mz-bottom-head">
          <span className="mz-sec-title">{mt('team')}</span>
          {/* Đội Mê Cung (khóa 'maze'); rỗng thì lượt dùng đội chiến dịch. Đội chốt lúc mở lượt tuần. */}
          <Button size="sm" onClick={() => openFormation({ kind: 'maze' })} data-testid="mz-formation">{mt('formation')}</Button>
        </div>
        <MazeTeam team={ui.team} />
        <MazeRelics relics={ui.relics} onOpen={setRelic} />
        <div className="mz-actions">
          {fightNode && ui.status === 'fight' ? (
            <Button size="sm" disabled={busy} onClick={() => void fight(fightNode, true)} data-testid="mz-borrow-btn">{mt('borrow')}</Button>
          ) : !primary && (
            <span className="mz-hint" data-testid="mz-hint">{ui.here ? mt('here_done') : mt('start')}</span>
          )}
          {primary && <span className="flex-1" />}
          {ui.started && !ui.finished && (
            <Button size="sm" disabled={busy} onClick={() => setAskAbandon(true)} data-testid="mz-abandon">{mt('abandon')}</Button>
          )}
        </div>
      </div>

      {preview && (
        <Modal onClose={() => setPreview(null)} testId="mz-preview">
          <Dialog title={boss?.name || nodeName(preview.kind)} actions={<>
            <Button className="flex-1" sfx="back" onClick={() => setPreview(null)}>{mt('close')}</Button>
            <Button className="flex-1" disabled={busy} onClick={() => void fight(preview, true)} data-testid="mz-preview-borrow">{mt('borrow')}</Button>
            <Button tone="son" className="gb-plain flex-1" disabled={busy || slots.length === 0} onClick={() => void fight(preview, false)} data-testid="mz-preview-go">{mt('fight')}</Button>
          </>}>
            <div className="flex items-center gap-3">
              <NodeIcon kind={preview.kind} size={56} />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold">{boss?.line || nodeDesc(preview.kind)}</p>
                {boss?.rule && <p className="mt-0.5 text-[11.5px] font-extrabold text-son-deep">{boss.rule}</p>}
                {previewPower > 0 && <p className="mt-0.5 text-[12.5px] font-extrabold">{mt('enemy_power', { power: short(previewPower) })}</p>}
                {seasonRules.map(r => <p key={r} className="mt-0.5 text-[11.5px] font-extrabold text-son-deep">{r}</p>)}
                {v.foeRage > 0 && <p className="mt-0.5 text-[12px] font-extrabold text-son-deep">{mt('foe_rage', { n: v.foeRage })}</p>}
              </div>
            </div>
            <div className="mz-reward">
              {mazeNodeReward(preview.kind, ui.floor, d).map(r => (
                <span key={r.item} className="mz-reward-cell"><ItemIcon item={r.item} qty={r.qty} size={32} /><span className="num">{short(r.qty)}</span></span>
              ))}
            </div>
          </Dialog>
        </Modal>
      )}
      {ui.offer?.kind === 'event' && offerOpen && !result && (
        <MazeEvent key={offerKey} id={ui.offer.ids[0]!} choices={v.choices} coins={ui.coins} busy={busy} err={offerErr}
          onAnswer={i => void answer(i)} onClose={() => setOfferOpen(false)} />
      )}
      {result && <MazeEventResult r={result} onClose={() => setResult(null)} />}
      {sheet === 'explore' && <ExploreSheet explore={v.explore} busy={busy} onClaim={() => void claimExplore()} onClose={() => setSheet(null)} />}
      {sheet === 'season' && <SeasonSheet season={v.season} now={now} onClose={() => setSheet(null)} />}
      {ui.offer && ui.offer.kind !== 'event' && offerOpen && !taken && (
        <MazeOffer key={offerKey} offer={ui.offer} coins={ui.coins} busy={busy} err={offerErr} seed={seed}
          onPick={i => void pick(i)} onClose={() => setOfferOpen(false)} />
      )}
      {borrowFor && <MazeBorrow node={borrowFor} lineup={slots} onClose={() => setBorrowFor(null)}
        onStart={() => { const m = useGame.getState().state.maze; const n = ui.nodes.find(x => x.id === borrowFor); if (n) lastFight = { node: n.id, kind: n.kind, floor: m?.floor ?? ui.floor, cleared: m?.cleared ?? 0 }; }} />}
      {relic && <RelicDetail id={relic} onClose={() => setRelic(null)} />}
      {notice && (
        <Modal onClose={() => setNotice(null)} testId="mz-notice">
          <Dialog title={notice.title} actions={<Button tone="ngoc" className="flex-1" onClick={() => setNotice(null)}>{mt('leave')}</Button>}>
            <div className="flex items-center gap-3">
              <NodeIcon kind={notice.kind} size={52} />
              <p className="min-w-0 flex-1 text-[13.5px] font-bold">{notice.line}</p>
            </div>
          </Dialog>
        </Modal>
      )}
      {askAbandon && <AbandonAsk busy={busy} onYes={() => void abandon()} onNo={() => setAskAbandon(false)} />}
      {summary && ui.run && <MazeSummary run={ui.run} status={ui.status} msLeft={ui.msLeft} onClose={() => setSummary(false)} />}
      {taken && <RelicTakeFx relic={mazeRelicById[taken]} onDone={() => setTaken(null)} />}
      <Toast ref={toast} />
    </ScreenShell>
  );
}
