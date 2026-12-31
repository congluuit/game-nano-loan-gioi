// Bảng của một trạm: ai đang làm, chọn người vào chỗ trống, chọn ca 4 hoặc 8 giờ, xem trước ca này ra bao nhiêu.
import { useMemo, useState } from 'react';
import { defaultContent, dormHeroError, dormHeroPct, dormYield, unreleasedHeroes } from '@nxt/core';
import type { DormStationView } from '@nxt/core';
import { content, dormData, dormItemWork, dormMaxLevel, dormStation, dormWork } from '@nxt/data';
import { t } from '../../../i18n';
import { gameNow, selState, useGame } from '../../store';
import { FitText } from '../FitText';
import { HeroPortraitFrame } from '../HeroFrame';
import { itemName } from '../HeroCost';
import { Button, Coin, fmt, Modal, Panel, Segmented, uiSfx } from '../ui';

export function StationSheet({ view, time, onSend, onCollect, onUpgrade, onClose }: {
  view: DormStationView; time: (ms: number) => string; onSend: (heroes: string[], hours: number) => void; onCollect: () => void; onUpgrade: () => void; onClose: () => void;
}) {
  const state = useGame(selState);
  const c = defaultContent();
  const st = dormStation(view.id)!;
  const [picks, setPicks] = useState<string[]>([]);
  const [hours, setHours] = useState(dormData.hours[dormData.hours.length - 1]!);
  // Người rảnh, thưởng cao đứng trước.
  const ids = useMemo(() => {
    const off = unreleasedHeroes(c, gameNow());
    return c.heroOrder.filter(h => state.heroes[h] && !off.has(h) && !dormHeroError(state, h))
      .map(id => ({ id, pct: dormHeroPct(state, view.id, id, c) })).sort((a, b) => b.pct - a.pct);
  }, [state, view.id, c]);
  const on = picks.filter(h => ids.some(x => x.id === h)).slice(0, view.free);
  const toggle = (id: string) => { uiSfx(); setPicks(on.includes(id) ? on.filter(x => x !== id) : [...on, id].slice(-view.free)); };
  const jobs = on.map(h => ({ hours, pct: dormHeroPct(state, view.id, h, c), stage: state.campaign.cleared }));
  const gain = !jobs.length ? '' : st.item
    ? t('dorm.ui.gainItem', { n: (jobs.reduce((a, j) => a + dormWork(j.hours, j.pct), 0) / dormItemWork(st)).toFixed(1).replace('.', ','), item: itemName(st.item) })
    : t('dorm.ui.gainExp', { n: fmt(dormYield(st, jobs, 0, c).reward[0]?.qty ?? 0) });

  return (
    <Modal onClose={onClose} testId="dorm-sheet">
      <Panel tone="ngoc" title={t(`dorm.stations.${view.id}.name`)} className="px-3 pb-3">
        <div className="dm-sheet">
          <p className="dm-note">{t(`dorm.stations.${view.id}.makes`)}{st.item && view.progress > 0 && `. ${t('dorm.ui.progress', { n: view.progress })}`}</p>
          <div className="dm-level">
            <span className="min-w-0 flex-1">
              <b className="num">{t('dorm.ui.level', { n: view.level, max: dormMaxLevel() })}</b>
              <span className="dm-note">{view.nextPrice === null ? t('dorm.ui.levelMax') : view.level > 1 ? t('dorm.ui.levelPct', { n: (view.level - 1) * dormData.upgrade.pct }) : t('dorm.ui.levelNone', { n: dormData.upgrade.pct })}</span>
            </span>
            {view.nextPrice !== null && (
              <Button size="sm" tone="gold" className="dm-level-btn" disabled={(state.items['vang'] ?? 0) < view.nextPrice} onClick={onUpgrade} data-testid="dorm-upgrade">
                {t('dorm.ui.upgrade')} <Coin className="w-4" /> <span className="num">{fmt(view.nextPrice)}</span>
              </Button>
            )}
          </div>
          {view.jobs.map(j => (
            <div key={j.h} className="dm-job">
              <HeroPortraitFrame heroId={j.h} fx={false} still size={44} />
              <span className="min-w-0 flex-1"><FitText className="dm-job-name">{content.heroes[j.h]?.name ?? j.h}</FitText>
                <span className="dm-note">{t('dorm.ui.hours', { n: j.hours })}{j.pct > 0 && `, ${t('dorm.ui.bonus', { n: j.pct }).toLowerCase()}`}</span></span>
              <b className={`num ${j.done ? 'dm-done' : ''}`}>{j.done ? t('dorm.ui.ready') : t('dorm.ui.working', { time: time(j.left) })}</b>
            </div>
          ))}
          {view.free > 0 ? (
            <>
              <div className="dm-pick-head">
                <b>{t('dorm.ui.pick', { station: t(`dorm.stations.${view.id}.name`) })} <span className="num">{on.length}/{view.free}</span></b>
                <Segmented value={hours} options={dormData.hours.map(h => ({ value: h, label: t('dorm.ui.hours', { n: h }) }))} onChange={setHours} testId={h => `dorm-hours-${h}`} />
              </div>
              {ids.length ? (
                <div className="dm-faces no-scrollbar">
                  {ids.map(({ id, pct }) => (
                    <button key={id} type="button" className={`dm-face ${on.includes(id) ? 'is-on' : ''}`} aria-pressed={on.includes(id)} onClick={() => toggle(id)} data-testid={`dorm-pick-${id}`}>
                      <HeroPortraitFrame heroId={id} fx={false} still className="w-full" />
                      <FitText className="dm-face-name">{content.heroes[id]?.name ?? id}</FitText>
                      <span className="dm-face-n num">{pct > 0 ? `+${pct}%` : ''}{content.heroes[id]?.hobby === view.id && <i>{t('dorm.ui.likes')}</i>}</span>
                    </button>
                  ))}
                </div>
              ) : <p className="dm-note">{t('dorm.ui.noHero')}</p>}
              <p className="dm-note" data-testid="dorm-gain">{gain || t('dorm.ui.locked')}</p>
            </>
          ) : <p className="dm-note">{t('dorm.ui.full')}</p>}
        </div>
        <div className="mt-2.5 flex gap-2">
          <Button className="flex-1" sfx="back" onClick={onClose}>{t('dorm.ui.close')}</Button>
          {view.ready > 0 && <Button tone="gold" className="flex-1" onClick={onCollect} data-testid="dorm-collect-one">{t('dorm.ui.collect')}</Button>}
          {view.free > 0 && ids.length > 0 && <Button tone="ngoc" className="flex-1" disabled={!on.length} onClick={() => onSend(on, hours)} data-testid="dorm-send">{t('dorm.ui.send')}</Button>}
        </div>
      </Panel>
    </Modal>
  );
}
