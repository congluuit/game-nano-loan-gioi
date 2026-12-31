// Màn Ải Vô Tận theo mùa. Khung ScreenShell trên nền chương của mùa.
// Tranh chương lộ ra ở giữa màn, các khung nằm sát đáy cho dễ bấm.
// Từ trên xuống: mùa và giờ còn lại kèm nút bảng mùa; tầng kế với đội địch, lực hai bên, thưởng; phần treo máy đang cộng; khung đi
// nhanh đầu mùa (endless_sweep). Đáy là Đội hình và nút đánh. Dùng đội chiến dịch, thua không mất gì.
// data-testid: endless, endless-season, endless-floor, endless-foes, endless-idle, endless-sweep, endless-lineup, endless-fight,
// endless-board, endless-lock.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { defaultContent, endlessView } from '@nxt/core';
import { content, endlessChapter, endlessFloor, endlessText } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { Button, Portrait, short, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { ItemIcon } from '../components/ItemIcon';
import { PowerTug } from '../components/PowerTug';
import { SweepButton } from '../components/SweepButton';
import { Leaderboard } from '../components/Leaderboard';
import { assetUrl } from '../../assets/url';
import './endless.css';

const HOUR = 3600000;
const DAY = 24 * HOUR;

function leftText(ms: number): string {
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.max(1, Math.floor((ms % HOUR) / 60000));
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

const pct = (k: number) => `${Math.round(k * 100)}%`;

function Rewards({ reward }: { reward: Reward }) {
  return (
    <span className="vt-rewards">
      {reward.map(r => (
        <span key={r.item} className="vt-reward"><ItemIcon item={r.item} qty={r.qty} size={26} /><span className="num">{short(r.qty)}</span></span>
      ))}
    </span>
  );
}

export function Endless() {
  const state = useGame(selState);
  const { startEndless, openFormation } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 30000); return () => clearInterval(t); }, []);
  const v = endlessView(state, { now: Math.max(now, gameNow()), content: c });
  const toast = useRef<ToastHandle>(null);
  const [board, setBoard] = useState(false);

  const chapter = endlessChapter(v.season);
  const next = v.next;
  const every = c.endless.milestoneEvery;
  const chestFloor = Math.ceil((v.floor + 1) / every) * every;
  const chest = useMemo(() => endlessFloor(v.season, chestFloor), [v.season, chestFloor]);
  const team = useMemo(() => lineupInput(state, state.lineups.campaign), [state.lineups.campaign, state.heroes, state.equipment]);
  const ours = useMemo(() => teamPower(team, content), [team]);
  const boss = next?.team.units.find(u => u.boss);

  const fight = () => {
    if (!next) return;
    if (team.length === 0) { openFormation({ kind: 'endless' }); return; }
    const err = startEndless(v.season, next.floor);
    if (err) toast.current?.show(err);
  };

  return (
    <ScreenShell className="vt-screen" title={endlessText.name} testId="endless" bodyClassName="vt-body px-3 pb-4"
      rootProps={{ 'data-season': String(v.season) }}
      action={(
        <div className="vt-actions">
          <Button size="md" onClick={() => openFormation({ kind: 'endless' })} data-testid="endless-lineup">Đội hình</Button>
          <Button tone="son" size="md" disabled={!!v.lock} sfx="none" onClick={fight} data-testid="endless-fight">
            {v.lock ? 'Chưa mở' : team.length === 0 ? 'Xếp đội' : 'Đánh'}
          </Button>
        </div>
      )}>
      <div className="vt-bg" aria-hidden style={{ '--vt-bg': `url("${assetUrl(`/${chapter.bg}`)}")` } as CSSProperties} />

      <p className="vt-intro">{endlessText.intro}</p>
      <div className="vt-season" data-testid="endless-season">
        <span className="min-w-0 flex-1 leading-tight">
          <span className="vt-season-name font-brush">{v.season > 0 ? `Mùa ${v.season}` : 'Sắp mở'}</span>
          <span className="block text-[12px] font-bold">{v.season > 0 ? <>Còn <span className="num">{leftText(v.end - now)}</span></> : v.lock}</span>
        </span>
        <Button tone="gold" size="sm" onClick={() => { uiSfx(); setBoard(true); }} data-testid="endless-board">Bảng mùa</Button>
      </div>

      <div className="vt-gap" />
      {v.lock ? (
        <div className="panel vt-lock" data-testid="endless-lock">
          <span className="font-brush text-[20px]">Chưa vào được</span>
          <span className="text-[13px] font-bold">{v.lock}</span>
        </div>
      ) : next && (
        <section className={`panel vt-floor ${next.boss ? 'is-boss' : ''}`} aria-label={`Tầng ${next.floor}`}>
          <div className="vt-floor-head">
            <span className="vt-floor-n font-display">Tầng <span className="num" data-testid="endless-floor">{next.floor}</span></span>
            <span className="vt-floor-sub">
              {boss ? <>Boss <b>{boss.name ?? content.heroes[boss.heroId]?.name}</b></> : <>Địch cấp <b className="num">{next.enemyLevel}</b></>}
            </span>
          </div>
          <div className="vt-foes" data-testid="endless-foes">
            {next.team.units.map(u => (
              <span key={u.cell} className={`vt-foe ${u.boss ? 'is-boss' : ''}`}>
                <Portrait heroId={u.heroId} flip className="vt-foe-face" />
                <span className="vt-foe-name">{u.name ?? content.heroes[u.heroId]?.name ?? u.heroId}</span>
              </span>
            ))}
          </div>
          <PowerTug ours={ours} theirs={next.power} className="mt-3" testId="endless-tug" />
          <div className="vt-prize mt-2">
            <span className="vt-tag">Thắng nhận</span>
            <Rewards reward={next.reward} />
          </div>
          {chest && chest.floor !== next.floor && (
            <div className="vt-prize mt-1.5">
              <span className="vt-tag">Rương tầng <span className="num">{chest.floor}</span></span>
              <Rewards reward={chest.reward} />
            </div>
          )}
        </section>
      )}

      {v.sweepTo > 0 && (
        <section className="panel vt-sweep" data-testid="endless-sweep-box">
          <p className="vt-sweep-line">Mùa trước bạn leo tới tầng <b className="num">{v.prev}</b>, nên mùa này đi nhanh được tới tầng <b className="num">{v.sweepTo}</b> và nhận đủ thưởng.</p>
          <Rewards reward={v.sweepReward} />
          <div className="mt-2">
            <SweepButton block size="md" testId="endless-sweep" lock="" why="" label={`Đi nhanh tới tầng ${v.sweepTo}`} cmd={{ kind: 'endless_sweep' }}
              onError={e => toast.current?.show(e)} />
          </div>
        </section>
      )}

      {!v.lock && (
        <section className="vt-idle" data-testid="endless-idle">
          <img src={assetUrl('/ui/chest.webp')} alt="" width={44} height={44} draggable={false} />
          <span className="min-w-0 flex-1 leading-snug">
            <b className="block text-[14px]">{v.idle > 0 ? <>Rương treo máy thêm <span className="num">{pct(v.idle)}</span></> : 'Rương treo máy chưa được cộng'}</b>
            <span className="block text-[12px] font-bold">
              {v.nextIdleAt === null ? 'Đã cộng hết mức của mùa này.' : <>Qua tầng <span className="num">{v.nextIdleAt}</span> thì thêm <span className="num">{pct(Math.min(c.endless.idle.cap, v.idle + c.endless.idle.add))}</span>, tính tới hết mùa.</>}
            </span>
          </span>
        </section>
      )}
      {v.best > 0 && <p className="vt-best">Cao nhất từng leo: tầng <span className="num">{v.best}</span></p>}

      <Toast ref={toast} />
      {board && <Leaderboard board="endless" art={assetUrl(`/${chapter.bg}`)} onClose={() => setBoard(false)} />}
    </ScreenShell>
  );
}
