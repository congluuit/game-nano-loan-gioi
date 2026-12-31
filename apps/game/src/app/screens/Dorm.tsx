// Màn Khu Tập Thể: sân cuộn ngang có tối đa sáu tướng, ba trạm giao ca, hàng Cơm Hộp ở chân màn.
// data-testid: dorm, dorm-lane, dorm-station-<id>, dorm-collect, dorm-meal, dorm-hero-<id>, dorm-gift, dorm-sheet, dorm-gift-sheet,
// dorm-edit, dorm-slot-<ô>, dorm-put-<ô>, dorm-decor-sheet, dorm-decor-<món>, dorm-slot-sheet, dorm-upgrade,
// dorm-visit-list, dorm-board, dorm-crew, dorm-photo (bảng của chúng ở SocialSheets.tsx, PhotoSheet.tsx).
import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultContent, dormBoard, dormCard, dormDecorView, dormView } from '@nxt/core';
import { content, dormData } from '@nxt/data';
import type { DormStationId, ItemId } from '@nxt/data';
import { assetUrl } from '../../assets/url';
import { t } from '../../i18n';
import { refreshState } from '../../net/sync';
import { gameNow, selState, useGame } from '../store';
import { DecorSheet } from '../components/dorm/DecorSheet';
import { SlotButtons } from '../components/dorm/Furniture';
import { WALL_X, YARD_SLOTS } from '../components/dorm/layout';
import { PhotoSheet } from '../components/dorm/PhotoSheet';
import { BoardSheet, CrewSheet, VisitSheet } from '../components/dorm/SocialSheets';
import { DormStage, YardTool } from '../components/dorm/Stage';
import type { StageHandle } from '../components/dorm/Stage';
import { StationSheet } from '../components/dorm/StationSheet';
import { FitText } from '../components/FitText';
import { IntimacyPanel } from '../components/intimacy/IntimacyPanel';
import { ItemIcon } from '../components/ItemIcon';
import { RedDot } from '../components/RedDot';
import { ScreenShell } from '../components/ScreenShell';
import { Button, Modal, Panel, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import './dorm.css';

const time = (ms: number): string => {
  const m = Math.ceil(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim() : `${m} phút`;
};
export function Dorm() {
  const state = useGame(selState);
  const mealOn = useGame(s => s.mealOn);
  const { dispatch, showReward, setMealOn } = useGame.getState();
  const c = defaultContent();
  const [now, setNow] = useState(gameNow);
  const [open, setOpen] = useState<DormStationId | null>(null);
  const [gift, setGift] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  const [people, setPeople] = useState<number | null>(null);
  const [social, setSocial] = useState<'visit' | 'board' | 'crew' | 'photo' | null>(null);
  const stage = useRef<StageHandle>(null);
  const toast = useRef<ToastHandle>(null);
  // Mở từ nút Tặng quà nên cuộn sẵn tới hàng quà.
  const giftBox = useCallback((el: HTMLDivElement | null) => { if (el) el.scrollTop = el.scrollHeight; }, []);
  const v = dormView(state, { now, content: c });

  useEffect(() => {
    const id = window.setInterval(() => setNow(gameNow()), 1000);
    // Bạn bè có thể vừa tưới hộ hay dán sticker.
    void refreshState();
    return () => window.clearInterval(id);
  }, []);

  const card = dormCard(state, { now, content: c }), decor = dormDecorView(state);
  const board = dormBoard(state, { now, content: c });

  const say = (s: string) => toast.current?.show(s);
  const collect = (station?: DormStationId) => {
    const r = dispatch(station ? { kind: 'dorm_collect', station } : { kind: 'dorm_collect' });
    if (!r.ok) { toast.current?.show(r.error); return; }
    if (r.result.reward.length) showReward(r.result.reward);
    else toast.current?.show(t('dorm.ui.nothing'));
    setNow(gameNow());
  };
  const send = (station: DormStationId, heroes: string[], hours: number) => {
    const r = dispatch({ kind: 'dorm_assign', station, heroes, hours });
    toast.current?.show(r.ok ? t('dorm.ui.sent', { station: t(`dorm.stations.${station}.name`), n: hours }) : r.error);
    if (r.ok) { setOpen(null); setNow(gameNow()); }
  };
  const upgrade = (station: DormStationId) => {
    const r = dispatch({ kind: 'dorm_upgrade', station });
    toast.current?.show(r.ok ? t('dorm.ui.upgraded', { station: t(`dorm.stations.${station}.name`), n: Number(r.result.meta?.['level']) }) : r.error);
  };
  const place = (item: ItemId, buy = false) => {
    if (buy) {
      const paid = dispatch({ kind: 'dorm_buy', item });
      if (!paid.ok) { toast.current?.show(paid.error); return; }
    }
    const r = dispatch({ kind: 'dorm_place', slot: slot!, item });
    if (!r.ok) toast.current?.show(r.error);
    else if (item && dormDecorView(useGame.getState().state).raw > decor.max) toast.current?.show(t('dorm.decor.full'));
    setSlot(null);
  };
  const openSlot = () => {
    const r = dispatch({ kind: 'dorm_slot', zone: YARD_SLOTS[slot!] ? 'san' : 'tuong' });
    toast.current?.show(r.ok ? t('dorm.decor.opened') : r.error);
    setSlot(null);
  };
  /** Vào sắp đặt thì đưa màn tới bức vách gần nhất, vì giữa sân không có ô nào. */
  const toggleEdit = () => {
    const el = stage.current?.lane();
    if (el && !edit) {
      const mid = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
      el.scrollTo({ left: WALL_X[mid > 0.5 ? 1 : 0] * el.scrollWidth - el.clientWidth / 2, behavior: state.settings.reduceMotion ? 'auto' : 'smooth' });
    }
    setEdit(!edit);
  };
  const pct = (decor.points / 100).toLocaleString('vi-VN');
  const sheet = open && v.stations.find(s => s.id === open);
  const canCarry = v.meal.have > 0 && v.meal.left > 0;
  const mealLine = canCarry ? t('dorm.meal.stock', { n: v.meal.have, left: v.meal.left }) : t(v.meal.left > 0 ? 'dorm.meal.none' : 'dorm.meal.spent');

  return (
    <ScreenShell title={t('dorm.name')} testId="dorm" scroll={false} className="dm-screen" bodyClassName="dm-body"
      action={v.ready > 0 ? <Button tone="gold" onClick={() => collect()} data-testid="dorm-collect">{t('dorm.ui.collectAll')}</Button> : undefined}>
      {!v.unlocked ? <p className="dm-empty">{v.lock}</p> : (
        <>
          <DormStage handle={stage} card={card} edit={edit} focus={v.stations.find(x => x.ready > 0)?.id ?? 'vuon'} onGift={setGift} onReady={setPeople}
            onStation={id => { uiSfx(); setOpen(id); }}
            sign={id => {
              const st = v.stations.find(x => x.id === id)!, left = Math.min(...st.jobs.filter(j => !j.done).map(j => j.left));
              return (
                <>
                  <FitText className="dm-sign-name">{t(`dorm.stations.${id}.name`)}</FitText>
                  <span className={`dm-sign-line ${st.ready ? 'dm-done' : ''}`}>
                    {st.ready ? t('dorm.ui.ready') : st.jobs.length ? t('dorm.ui.working', { time: time(left) }) : t('dorm.ui.idle')}
                  </span>
                  <RedDot on={st.ready > 0} testId={`dorm-dot-${id}`} />
                </>
              );
            }}
            yard={edit && <SlotButtons view={decor} onPick={id => { uiSfx(); setSlot(id); }} />}>
            <div className="dd-bar">
              <span className="min-w-0 flex-1">
                <b className="num" data-testid="dorm-points">{t('dorm.decor.name')} {decor.points}/{decor.max}</b>
                <span className="dm-note">{edit ? t('dorm.decor.hint') : decor.points > 0 ? t('dorm.decor.bonus', { n: pct }) : t('dorm.decor.none')}</span>
              </span>
              <Button size="sm" tone={edit ? 'ngoc' : 'dark'} className="dm-meal-btn" aria-pressed={edit} onClick={toggleEdit} data-testid="dorm-edit">{t(edit ? 'dorm.decor.done' : 'dorm.decor.edit')}</Button>
            </div>
            {!edit && (
              <div className="dv-tools">
                <YardTool icon={assetUrl('/ui/icons/icon_friends.webp')} label={t('dorm.visit.title')} onClick={() => { uiSfx(); setSocial('visit'); }} testId="dorm-visit-list" />
                <YardTool icon={assetUrl('/ui/icons/icon_notice.webp')} label={t('dorm.visit.board')} onClick={() => { uiSfx(); setSocial('board'); }} testId="dorm-board" dot={<RedDot on={board.fresh > 0} testId="dorm-board-dot" />} />
                <YardTool icon={assetUrl('/ui/icons/nav_heroes.webp')} label={t('dorm.visit.crew')} onClick={() => { uiSfx(); setSocial('crew'); }} testId="dorm-crew" />
                <YardTool icon={assetUrl('/ui/buttons/chia_se.webp')} label={t('dorm.visit.photo')} disabled={!people} onClick={() => { uiSfx(); setSocial('photo'); }} testId="dorm-photo" />
              </div>
            )}
            {people === null && <p className="dm-wait">{t('dorm.ui.loading')}</p>}
            {!!people && !edit && v.stations.every(s => !s.jobs.length) && <p className="dm-wait">{t('dorm.hint')}</p>}
            {people === 0 && <p className="dm-wait">{t('dorm.ui.noCrew')}</p>}
          </DormStage>
          <div className="dm-meal">
            <ItemIcon item={dormData.meal.item} size={46} />
            <span className="min-w-0 flex-1">
              <b>{mealLine}</b>
              <span className="dm-note">{t('dorm.meal.desc')}</span>
            </span>
            <Button size="sm" tone={mealOn && canCarry ? 'ngoc' : 'dark'} className="dm-meal-btn" aria-pressed={mealOn && canCarry} disabled={!canCarry}
              onClick={() => { setMealOn(!mealOn); if (!mealOn) toast.current?.show(t('dorm.meal.where')); }} data-testid="dorm-meal">{t(mealOn && canCarry ? 'dorm.meal.on' : 'dorm.meal.carry')}</Button>
          </div>
        </>
      )}
      {sheet && <StationSheet view={sheet} time={time} onSend={(h, n) => send(sheet.id, h, n)} onCollect={() => { collect(sheet.id); setOpen(null); }} onUpgrade={() => upgrade(sheet.id)} onClose={() => setOpen(null)} />}
      {slot && <DecorSheet key={slot} view={decor} slot={slot} have={i => state.items[i] ?? 0} onPlace={i => place(i)} onBuy={i => place(i, true)} onOpen={openSlot} onClose={() => setSlot(null)} />}
      {social === 'visit' && <VisitSheet myPoints={decor.points} onClose={() => setSocial(null)} />}
      {social === 'board' && <BoardSheet toast={say} onClose={() => setSocial(null)} />}
      {social === 'crew' && <CrewSheet toast={say} onClose={() => setSocial(null)} />}
      {social === 'photo' && stage.current && <PhotoSheet stage={stage.current} points={decor.points} onClose={() => setSocial(null)} />}
      {gift && (
        <Modal onClose={() => setGift(null)} testId="dorm-gift-sheet">
          <Panel tone="ngoc" title={content.heroes[gift]?.name ?? gift} className="px-3 pb-3">
            <div className="dm-sheet" ref={giftBox}><IntimacyPanel heroId={gift} /></div>
            <Button block className="mt-2.5" sfx="back" onClick={() => setGift(null)}>{t('dorm.ui.close')}</Button>
          </Panel>
        </Modal>
      )}
      <Toast ref={toast} />
    </ScreenShell>
  );
}
