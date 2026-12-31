// Mượn tướng trước trận chiến dịch. Màn Chiến dịch chèn <BorrowButton stage={n} /> cạnh nút Vào ải:
// chỉ hiện ở ải đang kẹt (ải kế chưa qua) khi đã mở tính năng friends. Bấm mở bảng: danh sách GET /v1/friends/helpers (offline là
// bạn giả `mock:`), bạn trước, người lạ sau; chọn tướng rồi chọn ô trên lưới 3x3 của đội chiến dịch (ô có tướng thì tướng mượn thay
// chỗ trong trận này). Vào ải gửi start_battle với spec.borrow (BorrowPick) như store.startBattle, rồi dựng trận bằng battleInputFor
// trên state sau lệnh (core chèn tướng mượn). Hiện số lượt mượn còn hôm nay (friends.json borrow.perDay).
// Store chưa có startBattle(stage, borrow): startBorrowBattle dưới làm đúng các bước của store.startBattle và openBattle (khóa âm để
// không trùng khóa của store). Session chính thêm tham số borrow vào store thì thay bằng lời gọi store.
// data-testid: fr-borrow-btn, fr-borrow, fr-borrow-left, fr-borrow-offer-<ownerId>-<heroId>, fr-borrow-cell-<n>, fr-borrow-go.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { apply, battleInputFor, defaultContent, freeBorrowFrom, isUnlocked } from '@nxt/core';
import type { BattleSpec, BorrowPick } from '@nxt/core';
import { content, friendsData } from '@nxt/data';
import type { BorrowOffer } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import { gameNow, selState, useGame } from '../../store';
import { borrowLeft, loadHelpers } from '../../../net/friends';
import { cmdCtx } from '../../../net/sync';
import { Button, Dialog, Modal, short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { ft } from './common';
import { rt } from './ReferralBind';
import '../../screens/friends.css';

let borrowSeq = 0;

/** Vào trận chiến dịch có tướng mượn. Lỗi chắc chắn (hết lượt, ải không kẹt) trả về ngay để báo ở bảng, không rời màn. */
export function startBorrowBattle(stage: number, borrow: BorrowPick): string | null {
  const spec: BattleSpec = { mode: 'campaign', stage, borrow };
  const g = useGame;
  const now = gameNow();
  const dry = apply(g.getState().state, { kind: 'start_battle', spec }, cmdCtx({ now, seed: hashSeed(now, Math.random()) }, import.meta.env.DEV));
  if (!dry.ok) return dry.error;
  const key = -(++borrowSeq);
  g.setState({
    screen: 'battle', battleStage: stage, battleFrom: 'campaign',
    battleDungeon: null, battleTower: null, battlePuzzle: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null,
    battleOpen: { key, spec, status: 'pending' }
  });
  const fail = (error: string) => { if (g.getState().battleOpen?.key === key) g.setState({ battleOpen: { key, spec, status: 'error', error } }); };
  g.getState().dispatchAsync({ kind: 'start_battle', spec }).then(r => {
    if (g.getState().battleOpen?.key !== key) return;
    if (!r.ok) { fail(r.error); return; }
    const session = r.state.battle.session;
    if (!session) { fail('Máy chủ chưa mở phiên trận'); return; }
    try {
      const input = battleInputFor(r.state, session, defaultContent());
      g.setState({ battleOpen: { key, spec, status: 'ready', session, input } });
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  }, (e: unknown) => fail(e instanceof Error ? e.message : String(e)));
  return null;
}

/** Nút Mượn tướng ở khung xem trước ải. Không hiện khi chưa mở Bạn bè hay ải không phải ải đang kẹt. */
export function BorrowButton({ stage, onError }: { stage: number; onError?: (s: string) => void }) {
  const state = useGame(selState);
  const [open, setOpen] = useState(false);
  const gc = useMemo(() => defaultContent(), []);
  if (!isUnlocked(friendsData.feature as never, state, gc) || stage !== state.campaign.cleared + 1) return null;
  const left = borrowLeft(state);
  const boss = state.referral?.by?.id;
  const free = !!boss && freeBorrowFrom(state, boss, gameNow());
  return (
    <>
      <Button size="sm" className="fr-borrow-btn shrink-0" disabled={state.lineups.campaign.length === 0}
        onClick={() => (left > 0 || free ? setOpen(true) : onError?.(ft('borrow.none_left')))} data-testid="fr-borrow-btn">
        <span className="flex flex-col leading-none">
          <span>{ft('borrow.button')}</span>
          <span className="num mt-0.5 text-[10px] text-muted">{left}/{friendsData.borrow.perDay}</span>
        </span>
      </Button>
      {/* Khung xem trước ải là Panel có position: đưa bảng ra body bằng portal để phủ cả màn. */}
      {open && createPortal(<div className="fr-portal"><BorrowSheet stage={stage} onClose={() => setOpen(false)} /></div>, document.body)}
    </>
  );
}

export function BorrowSheet({ stage, onClose }: { stage: number; onClose: () => void }) {
  const state = useGame(selState);
  const left = borrowLeft(state);
  const [offers, setOffers] = useState<BorrowOffer[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<BorrowOffer | null>(null);
  const lineup = state.lineups.campaign;
  const firstFree = useMemo(() => {
    const used = new Set(lineup.map(s => s.cell));
    for (const c of [3, 4, 5, 6, 7, 8, 0, 1, 2]) if (!used.has(c)) return c;
    return lineup[lineup.length - 1]?.cell ?? 4;
  }, [lineup]);
  const [cell, setCell] = useState(firstFree);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void loadHelpers().then(r => { if (!live) return; if (r.ok) setOffers(r.data); else setErr(r.error); });
    return () => { live = false; };
  }, []);

  const go = () => {
    if (!pick) { setErr(ft('borrow.pick_first')); return; }
    setBusy(true);
    const e = startBorrowBattle(stage, { ownerId: pick.ownerId, heroId: pick.helper.heroId, cell });
    setBusy(false);
    if (e) setErr(e); else onClose();
  };

  const friends = offers?.filter(o => o.friend) ?? [];
  const strangers = offers?.filter(o => !o.friend) ?? [];
  const at = lineup.find(s => s.cell === cell);
  const isFree = (o: BorrowOffer) => freeBorrowFrom(state, o.ownerId, gameNow());
  const row = (o: BorrowOffer) => {
    const on = pick?.ownerId === o.ownerId && pick.helper.heroId === o.helper.heroId;
    return (
      <button key={`${o.ownerId}-${o.helper.heroId}`} type="button" className={`fr-offer ${on ? 'is-on' : ''}`} onClick={() => { setPick(o); setErr(null); }}
        data-testid={`fr-borrow-offer-${o.ownerId}-${o.helper.heroId}`}>
        <Portrait heroId={o.helper.heroId} className="w-10 rounded-lg border-2" />
        <span className="min-w-0 flex-1 text-left">
          <FitText className="text-[13px] font-extrabold leading-tight">{content.heroes[o.helper.heroId]?.name ?? o.helper.heroId}</FitText>
          <span className="block text-[10.5px] font-bold text-inkmuted">Cấp {o.helper.level}, {o.helper.star} sao, {ft('borrow.owner', { name: o.ownerName })}</span>
          {isFree(o) && <span className="block text-[11px] font-extrabold text-ngoc-deep">{rt('borrow_free')}</span>}
        </span>
        <span className="num shrink-0 text-[12px] font-extrabold text-gold-deep">{short(o.helper.power)}</span>
      </button>
    );
  };

  return (
    <Modal onClose={onClose} testId="fr-borrow">
      <Dialog title={ft('borrow.title')}
        actions={<>
          <Button className="flex-1" sfx="back" onClick={onClose}>{ft('borrow.cancel')}</Button>
          <Button tone="son" className="flex-1" disabled={busy || !pick || (left === 0 && !isFree(pick))} onClick={go} data-testid="fr-borrow-go">{ft('borrow.go')}</Button>
        </>}>
        <div className="text-center text-[12px] font-bold" data-testid="fr-borrow-left">{left > 0 ? ft('borrow.left', { n: left }) : ft('borrow.none_left')}</div>
        <div className="fr-offer-list mt-1.5">
          {!offers && !err && <div className="fr-empty">{ft('borrow.loading')}</div>}
          {offers && offers.length === 0 && <div className="fr-empty">{ft('borrow.empty')}</div>}
          {friends.length > 0 && <><div className="fr-sec-title">{ft('borrow.friends')}</div>{friends.map(row)}</>}
          {strangers.length > 0 && <><div className="fr-sec-title mt-1.5">{ft('borrow.strangers')}</div>{strangers.map(row)}</>}
        </div>
        {pick && <>
          <div className="fr-sec-title mt-2">{ft('borrow.pick_cell')}</div>
          <div className="fr-grid fr-grid-sm">
            {Array.from({ length: 9 }, (_, c) => {
              const s = lineup.find(x => x.cell === c);
              const on = c === cell;
              return (
                <button key={c} type="button" className={`fr-cell ${s ? 'is-filled' : ''} ${on ? 'is-on' : ''}`} onClick={() => setCell(c)} data-testid={`fr-borrow-cell-${c}`}>
                  {on ? <Portrait heroId={pick.helper.heroId} className="w-full rounded-lg border-2" />
                    : s && content.heroes[s.heroId] ? <Portrait heroId={s.heroId} className="w-full rounded-lg border-2 opacity-70" /> : null}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-center text-[11.5px] font-bold">
            {ft('borrow.picked', { hero: content.heroes[pick.helper.heroId]?.name ?? '', name: pick.ownerName })},{' '}
            {at ? ft('borrow.replace', { name: content.heroes[at.heroId]?.name ?? at.heroId }) : ft('borrow.empty_cell')}
          </div>
        </>}
        {err && <div className="fr-err mt-1.5">{err}</div>}
        <p className="mt-1.5 text-center text-[10.5px] font-bold text-inkmuted">{ft('borrow.hint')}</p>
      </Dialog>
    </Modal>
  );
}
