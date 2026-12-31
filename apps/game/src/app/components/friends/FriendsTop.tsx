// Đầu màn Bạn bè: hộp Tim (chờ nhận, Nhận hết, còn nhận được bao nhiêu hôm nay, lối sang Tiệm Tình
// Bạn) và ô tướng trợ giúp (friend_set_helpers; có Thẻ Tháng thì thêm ô). Chạm ô mở bảng chọn tướng sở hữu.
// data-testid: fr-hearts, fr-hearts-claim, fr-shop, fr-helper-<i>, fr-helper-pick, fr-helper-opt-<heroId>, fr-helper-clear.
import { useMemo, useState } from 'react';
import { defaultContent, monthlyActive } from '@nxt/core';
import { content, friendsData, helperSlots } from '@nxt/data';
import { gameNow, heroPower, selState, useGame } from '../../store';
import { heartBox } from '../../../net/friends';
import { Button, Dialog, Modal } from '../kit';
import { FitText } from '../FitText';
import { ItemIcon } from '../ItemIcon';
import { Portrait } from '../Portrait';
import { RedDot } from '../RedDot';
import { short } from '../kit';
import { ft, runFriendCmd } from './common';

export function FriendsTop({ toast }: { toast: (s: string) => void }) {
  const state = useGame(selState);
  const now = gameNow();
  const box = heartBox(state, now);
  const owned = state.items[friendsData.heart.item] ?? 0;
  const monthly = monthlyActive(state, now);
  const slots = helperSlots(monthly);
  const helpers = state.friends?.helpers ?? [];
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const hasShop = useMemo(() => defaultContent().shops.shops.some(s => s.id === friendsData.shop), []);

  const claim = async () => {
    if (busy) return;
    setBusy(true);
    const r = await runFriendCmd({ kind: 'friend_heart_claim' });
    setBusy(false);
    if (r.error) { toast(r.error); return; }
    const n = r.reward.filter(x => x.item === friendsData.heart.item).reduce((a, x) => a + x.qty, 0);
    if (r.reward.length) useGame.getState().showReward(r.reward);
    else if (n) toast(ft('hearts.claimed', { n }));
  };

  const setHelper = async (i: number, heroId: string | null) => {
    const next = helpers.slice(0, slots);
    if (heroId === null) next.splice(i, 1);
    else {
      const at = next.indexOf(heroId);
      if (at >= 0) next.splice(at, 1);
      if (i < next.length) next[i] = heroId; else next.push(heroId);
    }
    setPick(null);
    const r = await runFriendCmd({ kind: 'friend_set_helpers', heroIds: next.filter(Boolean) });
    toast(r.error ?? ft('helpers.saved'));
  };

  return (
    <div className="fr-top mx-3 grid grid-cols-[1fr_1.15fr] gap-2">
      <div className="fr-box fr-hearts" data-testid="fr-hearts">
        <div className="flex items-center gap-2">
          <span className="relative">
            <ItemIcon item={friendsData.heart.item} size={40} qty={owned} showQty />
            <RedDot on={box.claimable > 0} />
          </span>
          <span className="min-w-0 flex-1">
            <FitText className="font-brush text-[15px] leading-tight">{ft('hearts.title')}</FitText>
            <span className="block text-[11px] font-bold text-muted">
              {ft('hearts.pending')} <b className="num text-[13px] text-cream">{box.pending}</b>
            </span>
          </span>
        </div>
        <div className="fr-hint mt-1">
          {box.pending === 0 ? ft('hearts.empty') : box.left > 0 ? ft('hearts.left_today', { n: box.left }) : ft('hearts.cap_full', { cap: box.cap })}
        </div>
        <div className="mt-1.5 flex flex-col gap-1.5">
          <Button tone="gold" size="sm" block disabled={busy || box.claimable === 0} onClick={claim} data-testid="fr-hearts-claim">
            {ft('hearts.claim_all')}
          </Button>
          {hasShop && (
            <Button size="sm" block onClick={() => useGame.getState().openShop(friendsData.shop)} data-testid="fr-shop">
              {ft('hearts.shop')}
            </Button>
          )}
        </div>
      </div>

      <div className="fr-box" data-testid="fr-helpers">
        <FitText className="font-brush text-[15px] leading-tight">{ft('helpers.title')}</FitText>
        <div className="mt-1 flex gap-1.5">
          {Array.from({ length: friendsData.helper.slotsMonthly }, (_, i) => {
            const id = i < slots ? helpers[i] : undefined;
            const locked = i >= slots;
            return (
              <button key={i} type="button" className={`fr-slot ${locked ? 'is-locked' : id ? 'is-filled' : ''}`} data-testid={`fr-helper-${i}`}
                onClick={() => (locked ? toast(ft('helpers.monthly')) : setPick(i))}>
                {id && content.heroes[id] ? <Portrait heroId={id} className="w-full rounded-lg" /> : <span className="fr-slot-plus">{locked ? ft('helpers.locked') : ft('helpers.empty')}</span>}
              </button>
            );
          })}
        </div>
        <div className="fr-hint mt-1">{ft('helpers.hint')}</div>
      </div>

      {pick !== null && <HelperPicker current={helpers[pick] ?? null} onPick={id => void setHelper(pick, id)} onClose={() => setPick(null)} />}
    </div>
  );
}

function HelperPicker({ current, onPick, onClose }: { current: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  const state = useGame(selState);
  const owned = useMemo(() => Object.keys(state.heroes).filter(id => !!content.heroes[id])
    .map(id => ({ id, power: heroPower(state, id), level: state.heroes[id]!.level }))
    .sort((a, b) => b.power - a.power), [state.heroes]);
  return (
    <Modal onClose={onClose} testId="fr-helper-pick">
      <Dialog title={ft('helpers.pick_title')}
        actions={<>
          {current && <Button className="flex-1" onClick={() => onPick(null)} data-testid="fr-helper-clear">{ft('helpers.remove')}</Button>}
          <Button className="flex-1" sfx="back" onClick={onClose}>{ft('profile.close')}</Button>
        </>}>
        {owned.length === 0 ? <p className="py-4 text-center">{ft('helpers.none_owned')}</p> : (
          <div className="fr-pick-grid">
            {owned.map(h => (
              <button key={h.id} type="button" className={`fr-pick ${h.id === current ? 'is-on' : ''}`} onClick={() => onPick(h.id)} data-testid={`fr-helper-opt-${h.id}`}>
                <Portrait heroId={h.id} className="w-full rounded-lg border-2" />
                <FitText className="mt-0.5 text-[11px] font-extrabold leading-tight">{content.heroes[h.id]!.name}</FitText>
                <span className="num text-[10px] font-bold text-inkmuted">{short(h.power)}</span>
              </button>
            ))}
          </div>
        )}
      </Dialog>
    </Modal>
  );
}
