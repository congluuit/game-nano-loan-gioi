// Ba bảng quanh sân của mình: sang nhà bạn kèm xếp hạng trong bang, bảng tin sticker, chọn tướng ra sân.
// data-testid: dorm-visit-sheet, dorm-go-<id>, dorm-rank-<id>, dorm-board-sheet, dorm-unstick-<n>, dorm-crew-sheet, dorm-crew-<tướng>, dorm-crew-save, dorm-crew-auto.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, dormShow, dormVisitView, unreleasedHeroes } from '@nxt/core';
import type { DormBoardInfo, DormRankRow } from '@nxt/core';
import { content, dormData } from '@nxt/data';
import type { FriendCard } from '@nxt/data';
import { t } from '../../../i18n';
import { loadBoard, loadRank } from '../../../net/dorm';
import { friendsLocal, loadFriends } from '../../../net/friends';
import type { FriendsResult } from '../../../net/friends';
import { gameNow, selState, useGame } from '../../store';
import { FitText } from '../FitText';
import { avatarOf } from '../friends/common';
import { Sticker, stickerName } from '../guild/common';
import { HeroPortraitFrame } from '../HeroFrame';
import { Button, Modal, Panel, Portrait, Segmented, uiSfx } from '../ui';

const face = (id: string | undefined): string => (id && content.heroes[id] ? id : 'lu_bo');

export function dayText(at: number, now: number): string {
  const h = Math.floor(Math.max(0, now - at) / 3_600_000);
  return h < 1 ? t('dorm.visit.justNow') : h < 24 ? t('dorm.visit.hoursAgo', { n: h }) : t('dorm.visit.daysAgo', { n: Math.floor(h / 24) });
}

/** Tải một lần khi mở, có nút thử lại. */
function useLoad<T>(load: () => Promise<FriendsResult<T>>): { data?: T; error?: string; retry: () => void } {
  const [n, setN] = useState(0);
  const [got, setGot] = useState<FriendsResult<T> | null>(null);
  useEffect(() => {
    let live = true;
    setGot(null);
    void load().then(r => { if (live) setGot(r); });
    return () => { live = false; };
  }, [n]);
  return { retry: () => setN(n + 1), ...(got?.ok ? { data: got.data } : got ? { error: got.error } : {}) };
}

export function LoadNote({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="dv-note" role="status">
      <p>{error ?? t('dorm.visit.loading')}</p>
      {error && <Button size="sm" className="dm-meal-btn" onClick={retry} data-testid="dorm-retry">{t('dorm.visit.retry')}</Button>}
    </div>
  );
}

function Row({ hero, name, note, n, right, testId }: { hero: string; name: string; note: ReactNode; n?: number; right?: ReactNode; testId?: string }) {
  return (
    <div className="dv-row" data-testid={testId}>
      {n !== undefined && <b className="dv-rank num">{n}</b>}
      <Portrait heroId={hero} className="w-11 shrink-0 rounded-full border-2" />
      <span className="min-w-0 flex-1"><FitText className="dm-job-name">{name}</FitText><span className="dm-note num">{note}</span></span>
      {right}
    </div>
  );
}

export function VisitSheet({ myPoints, onClose }: { myPoints: number; onClose: () => void }) {
  const [tab, setTab] = useState<'friends' | 'guild'>('friends');
  return (
    <Modal onClose={onClose} testId="dorm-visit-sheet">
      <Panel tone="ngoc" title={t('dorm.visit.title')} className="px-3 pb-3">
        <div className="dv-seg"><Segmented value={tab} options={(['friends', 'guild'] as const).map(value => ({ value, label: t(`dorm.visit.tabs.${value}`) }))} onChange={setTab} testId={v => `dorm-visit-tab-${v}`} /></div>
        <div className="dm-sheet dv-list no-scrollbar">{tab === 'friends' ? <FriendRows /> : <RankRows myPoints={myPoints} />}</div>
        <Button block className="mt-2.5" sfx="back" onClick={onClose}>{t('dorm.ui.close')}</Button>
      </Panel>
    </Modal>
  );
}

const Go = ({ id, name }: { id: string; name: string }) => (
  <Button size="sm" tone="ngoc" className="dm-meal-btn" onClick={() => useGame.getState().openDormVisit(id, name)} data-testid={`dorm-go-${id}`}>{t('dorm.visit.go')}</Button>
);

function FriendRows() {
  const v = dormVisitView(useGame(selState), { now: gameNow(), content: defaultContent() });
  const { data, error, retry } = useLoad<FriendCard[]>(async () => {
    if (friendsLocal()) return { ok: false, error: t('dorm.visit.offline') };
    const r = await loadFriends();
    return r.ok ? { ok: true, data: r.data.friends } : r;
  });
  if (!data) return <LoadNote error={error} retry={retry} />;
  if (!data.length) return <div className="dv-note"><p>{t('dorm.visit.noFriends')}</p><Button size="sm" tone="ngoc" className="dm-meal-btn" onClick={() => useGame.getState().go('friends')}>{t('dorm.visit.findFriends')}</Button></div>;
  return (
    <>
      <p className="dm-note">{t('dorm.visit.left', { n: v.left })}</p>
      {data.map(f => <Row key={f.playerId} hero={avatarOf(f)} name={f.name} note={t(v.watered.includes(f.playerId) ? 'dorm.visit.didWater' : 'dorm.visit.notWater')} right={<Go id={f.playerId} name={f.name} />} />)}
    </>
  );
}

function RankRows({ myPoints }: { myPoints: number }) {
  const { data, error, retry } = useLoad<{ items: DormRankRow[] | null }>(loadRank);
  if (!data) return <LoadNote error={error} retry={retry} />;
  if (!data.items) return <div className="dv-note"><p>{t('dorm.visit.noGuild')}</p></div>;
  return (
    <>
      <p className="dm-note">{t('dorm.visit.rankHint', { n: myPoints })}</p>
      {data.items.map((r, i) => (
        <Row key={r.id} n={i + 1} testId={`dorm-rank-${r.id}`} hero={face(r.avatar)} name={r.name} note={t('dorm.decor.points', { n: r.points })}
          right={r.mine ? <b className="dv-me">{t('dorm.visit.me')}</b> : <Go id={r.id} name={r.name} />} />
      ))}
    </>
  );
}

export function BoardSheet({ toast, onClose }: { toast: (s: string) => void; onClose: () => void }) {
  const [gone, setGone] = useState<string[]>([]);
  const { data, error, retry } = useLoad<DormBoardInfo>(async () => {
    const r = await loadBoard();
    if (r.ok) useGame.getState().dispatch({ kind: 'dorm_board_seen' });
    return r;
  });
  const key = (n: DormBoardInfo['notes'][number]) => `${n.id}:${n.at}`;
  const notes = data?.notes.filter(n => !gone.includes(key(n)));
  const off = (n: DormBoardInfo['notes'][number]) => {
    const r = useGame.getState().dispatch({ kind: 'dorm_unstick', by: n.id, at: n.at });
    if (r.ok) setGone([...gone, key(n)]);
    else toast(r.error);
  };
  return (
    <Modal onClose={onClose} testId="dorm-board-sheet">
      <Panel tone="ngoc" title={t('dorm.visit.board')} className="px-3 pb-3">
        <div className="dm-sheet no-scrollbar">
          {!notes ? <LoadNote error={error} retry={retry} /> : (
            <>
              {data!.watered.length > 0 && <p className="dm-note" data-testid="dorm-watered">{t('dorm.visit.wateredBy', { names: data!.watered.join(', ') })}</p>}
              {notes.length === 0 && <div className="dv-note"><p>{t('dorm.visit.boardEmpty')}</p></div>}
              {notes.length > 0 && <p className="dm-note">{t('dorm.visit.boardHint', { n: dormData.visit.board })}</p>}
              <div className="dv-notes">
                {notes.map((n, i) => (
                  <div key={key(n)} className="dv-paper">
                    <Sticker id={n.s} size={76} />
                    <FitText className="dv-paper-name">{n.name}</FitText>
                    <span className="dv-paper-at">{dayText(n.at, gameNow())}</span>
                    <button type="button" className="dv-off" onClick={() => { uiSfx(); off(n); }} aria-label={t('dorm.visit.unstickOf', { sticker: stickerName(n.s), name: n.name })} data-testid={`dorm-unstick-${i}`}>{t('dorm.visit.unstick')}</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <Button block className="mt-2.5" sfx="back" onClick={onClose}>{t('dorm.ui.close')}</Button>
      </Panel>
    </Modal>
  );
}

export function CrewSheet({ toast, onClose }: { toast: (s: string) => void; onClose: () => void }) {
  const state = useGame(selState), c = defaultContent();
  const [picks, setPicks] = useState(() => dormShow(state, { now: gameNow(), content: c }));
  const off = unreleasedHeroes(c, gameNow()), ids = c.heroOrder.filter(h => state.heroes[h] && !off.has(h));
  const toggle = (id: string) => {
    uiSfx();
    if (picks.includes(id)) setPicks(picks.filter(x => x !== id));
    else if (picks.length < dormData.crew) setPicks([...picks, id]);
    else toast(t('dorm.visit.crewFull', { n: dormData.crew }));
  };
  const save = (heroes: string[]) => {
    const r = useGame.getState().dispatch({ kind: 'dorm_show', heroes });
    toast(r.ok ? t(heroes.length ? 'dorm.visit.crewSaved' : 'dorm.visit.crewAutoDone') : r.error);
    if (r.ok) onClose();
  };
  return (
    <Modal onClose={onClose} testId="dorm-crew-sheet">
      <Panel tone="ngoc" title={t('dorm.visit.crew')} className="px-3 pb-3">
        <div className="dm-sheet">
          <p className="dm-note">{t('dorm.visit.crewHint', { n: dormData.crew })}</p>
          <b className="num">{t('dorm.visit.crewCount', { n: picks.length, max: dormData.crew })}</b>
          <div className="dm-faces no-scrollbar">
            {ids.map(id => (
              <button key={id} type="button" className={`dm-face ${picks.includes(id) ? 'is-on' : ''}`} aria-pressed={picks.includes(id)} onClick={() => toggle(id)} data-testid={`dorm-crew-${id}`}>
                <HeroPortraitFrame heroId={id} fx={false} still className="w-full" />
                <FitText className="dm-face-name">{content.heroes[id]?.name ?? id}</FitText>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2.5 flex gap-2">
          <Button className="flex-1" onClick={() => save([])} data-testid="dorm-crew-auto">{t('dorm.visit.crewAuto')}</Button>
          <Button tone="ngoc" className="flex-1" disabled={!picks.length} onClick={() => save(picks)} data-testid="dorm-crew-save">{t('dorm.visit.crewSave')}</Button>
        </div>
      </Panel>
    </Modal>
  );
}
