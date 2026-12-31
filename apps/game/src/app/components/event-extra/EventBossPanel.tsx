// Boss Sự Kiện trong thẻ sự kiện (giữ thư mục event-extra).
// EventCard gắn <EventBossPanel run={run} /> cho lượt có run.def.boss. Chân dung đội boss theo run.def.boss.team,
// máu chung từ GET /v1/events/boss/:event (EventBossState), lượt còn hôm nay và mốc qua eventBossView của core. Nút đánh gửi
// event_boss_fight bằng store.dispatchAsync (lệnh server: core chạy sim, server cộng sát thương vào máu chung), nút nhận mốc gửi
// event_boss_claim. Offline: vẫn đánh được (cộng điểm sự kiện), máu chung và mốc hiện chữ offline vì mốc cần số cả máy chủ.
// Lễ nào ra lễ nấy: tên trận theo chữ lễ (bossTitle), tên boss và hộ tống theo bossNames, bong bóng câu
// boss lễ (story holidayBossLine): câu mở trận khi mở thẻ, đánh xong đổi sang câu thắng (người chơi thắng) hay thua theo meta.win.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EventBossState, EventProgress, EventRunView } from '@nxt/core';
import { defaultContent, eventBossHit, eventBossView, sweepLock } from '@nxt/core';
import { content, eventsTextOf, eventTextOf } from '@nxt/data';
import { holidayBossLine } from '../../../story/holidayBoss';
import { eventExtraOnline, loadEventBoss, noteMockBossFight } from '../../../net/events-extra';
import { gameNow, selState, useGame } from '../../store';
import { markErrorShown } from '../../cmdError';
import { GoldButton, SealButton } from '../GameButtons';
import { Portrait } from '../Portrait';
import { short } from '../ui';
import { SweepButton } from '../SweepButton';
import { fill, RewardIcons } from './shared';
import './event-extra.css';

const FALLBACK = {
  title: 'Boss Sự Kiện', fight: 'Khiêu chiến', left: 'Còn {n} lượt', shared: 'Cả máy chủ đã bào {pct}%', milestone: 'Mốc {pct}%'
};
const OFFLINE = 'Cần mạng để xem máu chung và nhận mốc.';

type Load = { kind: 'loading' } | { kind: 'off' } | { kind: 'ok'; data: EventBossState };
type Last = { ok: true; pct: number; points: number; win: boolean } | { ok: false; error: string };

/** Tiến độ đúng lượt: khóa id, hay id~prev khi lượt đã sang thời gian ân hạn. */
function progressOf(events: Record<string, EventProgress>, id: string, run: string): EventProgress | undefined {
  const p = events[id];
  if (p && p.run === run) return p;
  const q = events[`${id}~prev`];
  return q && q.run === run ? q : undefined;
}

const metaNum = (m: Record<string, unknown> | undefined, k: string): number => {
  const v = m?.[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

export function EventBossPanel({ run }: { run: EventRunView }) {
  const text = { ...FALLBACK, ...eventsTextOf().boss };
  const boss = run.def.boss;
  const id = run.def.id;
  const state = useGame(selState);
  const gc = useMemo(() => defaultContent(), []);
  const [load, setLoad] = useState<Load>(() => (eventExtraOnline() ? { kind: 'loading' } : { kind: 'off' }));
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Last | null>(null);
  // Chữ theo lễ: bản lễ (def.holiday) đọc chữ theo id lễ qua eventTextOf; sự kiện cố định (Gỡ Quảng Cáo) theo id.
  const tx = eventTextOf(id);
  const holiday = run.def.holiday ?? '';
  const [line, setLine] = useState<string | undefined>(() => holidayBossLine(holiday, 'start'));

  const refresh = useCallback(() => {
    if (!eventExtraOnline()) { setLoad({ kind: 'off' }); return; }
    void loadEventBoss(run.def, run.run).then(data => setLoad(data ? { kind: 'ok', data } : { kind: 'off' }));
  }, [run.def, run.run]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(); }, [id, run.run]);

  if (!boss) return null;
  const shared = load.kind === 'ok' ? load.data : null;
  const p = progressOf(state.events, id, run.run);
  const view = eventBossView(run.def, p, shared?.pct ?? 0, gameNow(), { content: gc }) ?? {
    fightsLeft: boss.fightsPerDay, fightsPerDay: boss.fightsPerDay, best: 0,
    milestones: boss.milestones.map((m, index) => ({ index, pct: m.pct, reached: false, claimed: false }))
  };
  const canFight = run.live && !run.locked && view.fightsLeft > 0 && !busy;

  const fight = async () => {
    if (!canFight) return;
    setBusy(true);
    const { dispatchAsync, showReward } = useGame.getState();
    const r = await dispatchAsync({ kind: 'event_boss_fight', event: id });
    setBusy(false);
    if (!r.ok) { markErrorShown(); setLast({ ok: false, error: r.error }); return; }
    const meta = r.result.meta as Record<string, unknown> | undefined;
    const pct = metaNum(meta, 'pct');
    const win = meta?.win === true;
    setLast({ ok: true, pct, points: metaNum(meta, 'points'), win });
    setLine(holidayBossLine(holiday, win ? 'win' : 'lose') ?? line);
    noteMockBossFight(id, run.run, pct);
    if (r.result.reward.length > 0) showReward(r.result.reward, r.result.equips);
    refresh();
  };

  const claim = async (index: number) => {
    if (busy || !shared) return;
    setBusy(true);
    const { dispatchAsync, showReward } = useGame.getState();
    const r = await dispatchAsync({ kind: 'event_boss_claim', event: id, index });
    setBusy(false);
    if (!r.ok) { markErrorShown(); setLast({ ok: false, error: r.error }); return; }
    if (r.result.reward.length > 0 || (r.result.equips?.length ?? 0) > 0) showReward(r.result.reward, r.result.equips);
  };

  // Tên theo lễ (bossNames), thiếu thì tên tướng, quái; hộ tống là các đơn vị sau boss đầu, bỏ trùng.
  const nameOf = (h: string) => tx.bossNames?.[h] ?? content.heroes[h]?.name ?? h;
  const escorts = [...new Set(boss.team.slice(1).filter(h => h !== boss.team[0]))].map(nameOf);

  const hpLeft = shared ? Math.max(0, 1 - shared.pct / 100) : 1;

  return (
    <div className="evx evx-boss" data-testid={`event-boss-${id}`}>
      <div className="evx-head">
        <span className="evx-title font-brush" data-testid={`event-boss-title-${id}`}>{tx.bossTitle ?? text.title}</span>
        <span className="evx-left font-brush" data-testid={`event-boss-left-${id}`}>{fill(text.left, { n: view.fightsLeft })}</span>
      </div>

      <div className="evx-boss-stage">
        <span className="evx-boss-team">
          {boss.team.map((h, i) => (
            <span key={`${h}-${i}`} title={nameOf(h)}>
              <Portrait heroId={h} flip className={`evx-boss-face ${i === 0 ? 'is-lead w-14' : 'w-10'} rounded-lg border-2`} />
            </span>
          ))}
        </span>
        <span className="evx-boss-name" data-testid={`event-boss-name-${id}`}>{nameOf(boss.team[0] ?? '')}</span>
        {escorts.length > 0 && <span className="evx-boss-escort">cùng {escorts.join(', ')}</span>}
        {line && <span className="evx-boss-line" data-testid={`event-boss-line-${id}`}>{line}</span>}
      </div>

      <div className="evx-hp">
        <span className={`evx-hp-track ${shared ? '' : 'is-off'}`}>
          <span className="evx-hp-fill" style={{ transform: `scaleX(${hpLeft.toFixed(4)})` }} />
        </span>
        {shared
          ? <span className="evx-hp-line"><span>{fill(text.shared, { pct: shared.pct })}</span>{shared.fighters > 0 && <span className="evx-hp-n num">{short(shared.fighters)} người</span>}</span>
          : <span className="evx-hp-line is-off">{load.kind === 'loading' ? 'Đang tải máu chung' : OFFLINE}</span>}
      </div>

      <div className="evx-fight">
        <div className="evx-fight-info">
          {last?.ok
            ? <span className="evx-last" data-testid={`event-boss-last-${id}`}>Bào được <b className="num">{last.pct}%</b>{last.points > 0 && <>, <span className="evx-nw"><b className="num">+{short(last.points)}</b> điểm</span></>}</span>
            : last && !last.ok
              ? <span className="evx-last is-err">{last.error}</span>
              : <span className="evx-last">Cao nhất <b className="num">{view.best}%</b></span>}
          {boss.pointsPerPct > 0 && <span className="evx-rate">Mỗi 1% được {short(boss.pointsPerPct)} điểm</span>}
        </div>
        <SealButton disabled={!canFight} onClick={() => void fight()} data-testid={`event-boss-fight-${id}`}>
          {text.fight}
        </SealButton>
      </div>
      {/* Càn quét mọi lượt còn trong ngày (server chạy sim từng lượt), mở theo VIP, cần một lượt đã gây sát thương. */}
      {run.live && !run.locked && (
        <div className="mt-1.5">
          <SweepButton block testId={`event-boss-sweep-${id}`} label={`Càn quét ${view.fightsLeft} lượt`} lock={sweepLock(state, 'event_boss', gc)}
            why={!eventBossHit(p?.boss) ? 'Đánh trúng boss một trận đã' : view.fightsLeft <= 0 ? 'Hết lượt hôm nay' : busy ? 'Đang đánh' : ''}
            cmd={{ kind: 'event_boss_sweep', event: id }}
            onDone={m => { setLast({ ok: true, pct: metaNum(m, 'best'), points: metaNum(m, 'points'), win: false }); refresh(); }}
            onError={e => { markErrorShown(); setLast({ ok: false, error: e }); }} />
        </div>
      )}

      {view.milestones.length > 0 && (
        <div className="evx-miles">
          {view.milestones.map(m => {
            const reward = boss.milestones[m.index]?.reward ?? [];
            const ready = !!shared && m.reached && !m.claimed;
            return (
              <div key={m.index} className={`evx-mile ${ready ? 'is-ready' : ''} ${m.claimed ? 'is-claimed' : ''}`} data-testid={`event-boss-mile-${id}-${m.index}`}>
                <span className="evx-mile-pct font-brush">{fill(text.milestone, { pct: m.pct })}</span>
                <RewardIcons reward={reward} />
                <span className="evx-mile-act">
                  {m.claimed
                    ? <span className="evx-done font-brush">Đã nhận</span>
                    : ready
                      ? <GoldButton size="sm" disabled={busy} onClick={() => void claim(m.index)} data-testid={`event-boss-claim-${id}-${m.index}`}>Nhận</GoldButton>
                      : shared ? <span className="evx-wait num">{shared.pct}/{m.pct}%</span> : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
