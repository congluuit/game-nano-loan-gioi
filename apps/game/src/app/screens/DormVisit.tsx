// Khu Tập Thể của người khác: chỉ xem, vẽ từ DormCard server gửi. Bạn bè thì tưới cây hộ và dán sticker được,
// người cùng bang chỉ xem. data-testid: dorm-visit, dorm-water, dorm-stick, dorm-photo, dorm-stick-sheet, dorm-put-sticker-<id>.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DormVisit as Visit } from '@nxt/core';
import { dormData } from '@nxt/data';
import type { DormStationId } from '@nxt/data';
import { assetUrl } from '../../assets/url';
import { t } from '../../i18n';
import { loadVisit } from '../../net/dorm';
import { useGame } from '../store';
import { StickerButtons } from '../components/chat/StickerButtons';
import { PhotoSheet } from '../components/dorm/PhotoSheet';
import { DormStage, YardTool } from '../components/dorm/Stage';
import type { StageHandle } from '../components/dorm/Stage';
import { LoadNote } from '../components/dorm/SocialSheets';
import { FitText } from '../components/FitText';
import { Sticker } from '../components/guild/common';
import { ScreenShell } from '../components/ScreenShell';
import { Button, Modal, Panel, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import './guild.css';
import './dorm.css';

export function DormVisit() {
  const target = useGame(s => s.dormVisit);
  const from = useGame(s => s.dormVisitFrom);
  const back = () => useGame.getState().go(from);
  useEffect(() => { if (!target) back(); }, [target]);
  return target ? <House key={target.id} id={target.id} name={target.name} onBack={back} /> : null;
}

function House({ id, name, onBack }: { id: string; name: string; onBack: () => void }) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [error, setError] = useState('');
  const [people, setPeople] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'stick' | 'photo' | null>(null);
  const live = useRef(true);
  const stage = useRef<StageHandle>(null), toast = useRef<ToastHandle>(null);

  const load = useCallback(async () => {
    setError('');
    const r = await loadVisit(id);
    if (!live.current) return;
    if (r.ok) setVisit(r.data);
    else setError(r.error);
  }, [id]);
  useEffect(() => { live.current = true; void load(); return () => { live.current = false; }; }, [load]);

  const run = async (cmd: { kind: 'dorm_water'; friend: string } | { kind: 'dorm_stick'; friend: string; sticker: string }) => {
    if (busy) return;
    setBusy(true);
    const r = await useGame.getState().dispatchAsync(cmd);
    if (!live.current) return;
    const tim = r.ok ? Number(r.result.meta?.['tim'] ?? 0) : 0;
    toast.current?.show(!r.ok ? r.error : cmd.kind === 'dorm_stick' ? t('dorm.visit.stuckDone')
      : t(tim ? 'dorm.visit.waterDone' : 'dorm.visit.waterNoTim', { station: t(`dorm.stations.${String(r.result.meta?.['station'])}.name`), n: dormData.visit.waterMinutes, tim }), 2600);
    await load();
    if (live.current) setBusy(false);
  };

  const v = visit?.open ? visit : null;
  const sign = (st: DormStationId) => {
    const done = !v!.card.busy.includes(st) && v!.card.crew.some(m => m.st === st);
    return (
      <>
        <FitText className="dm-sign-name">{t(`dorm.stations.${st}.name`)}</FitText>
        <span className="dm-sign-line">{t(v!.card.busy.includes(st) ? 'dorm.visit.working' : done ? 'dorm.visit.waiting' : 'dorm.ui.idle')}</span>
      </>
    );
  };

  return (
    <ScreenShell title={t('dorm.visit.of', { name })} testId="dorm-visit" scroll={false} className="dm-screen" bodyClassName="dm-body" onBack={onBack}>
      {!v ? (
        <div className="dv-wait">{visit ? <div className="dv-note"><p>{t('dorm.visit.closed')}</p></div> : <LoadNote error={error || undefined} retry={() => void load()} />}</div>
      ) : (
        <>
          <DormStage handle={stage} card={v.card} focus={v.card.busy[0] ?? 'vuon'} sign={sign} onReady={setPeople}>
            <div className="dd-bar dv-bar">
              <b className="num min-w-0 flex-1" data-testid="dorm-points">{t('dorm.decor.name')} {v.card.points}/{dormData.decor.maxPoints}</b>
            </div>
            <div className="dv-tools">
              {v.friend && <YardTool icon={assetUrl('/ui/icons/icon_notice.webp')} label={t('dorm.visit.board')} onClick={() => setSheet('stick')} testId="dorm-stick" />}
              <YardTool icon={assetUrl('/ui/buttons/chia_se.webp')} label={t('dorm.visit.photo')} disabled={!people} onClick={() => setSheet('photo')} testId="dorm-photo" />
            </div>
            {people === null && <p className="dm-wait">{t('dorm.ui.loading')}</p>}
          </DormStage>
          <div className="dm-meal" data-testid="dorm-water-row">
            <img src={assetUrl('/ui/dorm/can.webp')} alt="" width={46} height={46} className="dv-can" draggable={false} />
            <span className="min-w-0 flex-1">
              <b>{t(v.friend ? 'dorm.visit.water' : 'dorm.visit.guildOnly')}</b>
              <span className="dm-note" data-testid="dorm-water-why">{!v.friend ? t('dorm.visit.guildOnlyHint') : v.waterWhy || t('dorm.visit.waterHint', { n: dormData.visit.waterMinutes, left: v.left })}</span>
            </span>
            {v.friend && <Button size="sm" tone="ngoc" className="dm-meal-btn" disabled={busy || !!v.waterWhy} onClick={() => void run({ kind: 'dorm_water', friend: id })} data-testid="dorm-water">{t('dorm.visit.waterGo')}</Button>}
          </div>
        </>
      )}
      {sheet === 'photo' && v && stage.current && <PhotoSheet stage={stage.current} points={v.card.points} onClose={() => setSheet(null)} />}
      {sheet === 'stick' && v && (
        <Modal onClose={() => setSheet(null)} testId="dorm-stick-sheet">
          <Panel tone="ngoc" title={t('dorm.visit.board')} className="px-3 pb-3">
            <div className="dm-sheet no-scrollbar">
              {v.board.length ? <div className="dv-notes is-small">{v.board.map((n, i) => <div key={i} className={`dv-paper ${n.mine ? 'is-mine' : ''}`}><Sticker id={n.s} size={56} />{n.mine && <span className="dv-paper-at">{t('dorm.visit.mine')}</span>}</div>)}</div>
                : <p className="dm-note">{t('dorm.visit.boardFirst')}</p>}
              {v.stuck ? <p className="dm-note">{t('dorm.visit.stuckToday')}</p> : (
                <>
                  <b>{t('dorm.visit.pickSticker')}</b>
                  <div className="gd-sticker-panel dv-stickers"><StickerButtons testId="dorm-put-sticker" disabled={busy} onPick={sticker => { setSheet(null); void run({ kind: 'dorm_stick', friend: id, sticker }); }} /></div>
                </>
              )}
            </div>
            <Button block className="mt-2.5" sfx="back" onClick={() => setSheet(null)}>{t('dorm.ui.close')}</Button>
          </Panel>
        </Modal>
      )}
      <Toast ref={toast} />
    </ScreenShell>
  );
}
