// Thanh Thám Hiểm của tuần và bảng tin mùa.
// data-testid: mz-explore, mz-explore-dot, mz-explore-sheet, mz-mark-<i>, mz-explore-claim, mz-season, mz-season-sheet.
import type { MazeView } from '@nxt/core';
import { contentSeasonAt, contentSeasonRange, mazeDataFor, mazeFloorText, mazeSeasonData, modifierText } from '@nxt/data';
import { Bar, Button, Dialog, Modal, short } from '../kit';
import { ItemIcon } from '../ItemIcon';
import { RedDot } from '../RedDot';
import { assetUrl } from '../../../assets/url';
import { GameIcon } from '../GameIcon';
import { exploreArt } from './art';
import { RelicIcon } from './MazeTeam';
import { bossOf, mt, relicEffects, relicName } from './text';

type Explore = MazeView['explore'];

export function ExploreButton({ explore, onOpen }: { explore: Explore; onOpen: () => void }) {
  const next = explore.marks.find(m => m.state === 'locked') ?? explore.marks[explore.marks.length - 1]!;
  return (
    <button type="button" className="mz-explore" onClick={onOpen} data-testid="mz-explore" aria-label={`${mt('explore')} ${explore.points}/${next.at}`}>
      {exploreArt ? <img src={assetUrl(exploreArt)} alt="" width={26} height={26} /> : <GameIcon id="codex" size={26} label="" />}
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-1 text-[11px] font-extrabold leading-tight"><span>{mt('explore')}</span><span className="num">{explore.points}/{next.at}</span></span>
        <Bar value={explore.points / next.at} kind="gold" className="mt-0.5 h-1.5" />
      </span>
      <RedDot on={explore.ready > 0} testId="mz-explore-dot" />
    </button>
  );
}

export function ExploreSheet({ explore, busy, onClaim, onClose }: { explore: Explore; busy: boolean; onClaim: () => void; onClose: () => void }) {
  const { points, loss } = mazeSeasonData.explore;
  const same = (['chest', 'spring', 'merchant', 'relic', 'camp', 'event'] as const).every(k => points[k] === points.chest);
  return (
    <Modal onClose={onClose} testId="mz-explore-sheet">
      <Dialog title={mt('explore')} actions={<>
        <Button className="flex-1" sfx="back" onClick={onClose}>{mt('close')}</Button>
        <Button tone="gold" className="flex-1" disabled={busy || explore.ready === 0} onClick={onClaim} data-testid="mz-explore-claim">{mt('explore_claim')}</Button>
      </>}>
        <p className="text-center text-[12px] font-bold text-inkmuted">{mt('explore_hint')}</p>
        <p className="mb-2 text-center text-[12px] font-extrabold">
          {mt('explore_points', { battle: points.battle!, elite: points.elite!, boss: points.boss!, other: same ? points.chest! : points.event!, loss })}
        </p>
        <div className="flex flex-col gap-1.5">
          {explore.marks.map((m, i) => (
            <div key={m.at} className={`mz-pick mz-mark is-${m.state}`} data-testid={`mz-mark-${i}`} data-state={m.state}>
              <span className="mz-mark-at num">{m.at}</span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-2">
                {m.reward.map(r => (
                  <span key={r.item} className="inline-flex items-center gap-1 text-[12.5px] font-extrabold"><ItemIcon item={r.item} qty={r.qty} size={26} /><span className="num">{short(r.qty)}</span></span>
                ))}
              </span>
              <span className="mz-mark-state">{mt(`explore_${m.state}`)}</span>
            </div>
          ))}
        </div>
      </Dialog>
    </Modal>
  );
}

/** Ngày game cuối cùng của mùa (mùa đổi lúc 05:00 sáng). */
const lastDay = (end: number) => dayMonth(end - 6 * 3_600_000);
const dayMonth = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(5, 10).split('-').reverse().join('/');

export function SeasonSheet({ season, now, onClose }: { season: string; now: number; onClose: () => void }) {
  const d = mazeDataFor(season);
  const def = d.season;
  if (!def) return null;
  const floor = d.floors - 1;
  const tx = mazeFloorText(floor, d);
  const boss = bossOf(floor, season);
  const rules = [...new Set(def.rules.map(m => modifierText(m).desc))];
  return (
    <Modal onClose={onClose} testId="mz-season-sheet">
      <Dialog title={tx?.name} actions={<Button className="flex-1" sfx="back" onClick={onClose}>{mt('close')}</Button>}>
        <p className="text-center text-[12.5px] font-bold">{tx?.desc}</p>
        <p className="text-center text-[11.5px] font-bold text-inkmuted">{mt('season_when', { n: floor + 1, date: lastDay(contentSeasonRange(contentSeasonAt(now)).end) })}</p>
        <div className="mz-sec">{mt('season_rules')}</div>
        {rules.map(r => <p key={r} className="mz-season-line">{r}</p>)}
        {boss && <p className="mz-season-line">Boss {boss.name}. {boss.rule}</p>}
        <div className="mz-sec">{mt('season_relics')}</div>
        <div className="flex flex-col gap-1">
          {def.relics.map(r => (
            <div key={r.id} className="flex items-center gap-2">
              <RelicIcon id={r.id} size={32} />
              <span className="min-w-0 flex-1 text-[12.5px] font-extrabold leading-tight">{relicName(r.id)}
                <span className="mz-effects">{relicEffects(r.id).join('. ')}</span>
              </span>
            </div>
          ))}
        </div>
      </Dialog>
    </Modal>
  );
}
