// Màn Bạn bè (friends.css, components/friends/**, net/friends.ts).
// Đầu màn: hộp Tim và ô tướng trợ giúp (components/friends/FriendsTop.tsx). Bốn tab: Bạn bè (thẻ bạn có lực chiến, ải, online gần
// nhất, Tặng Tim, đã tặng thì mờ, Tặng hết), Lời mời (đến và đi, chặn), Tìm (mã hay tên, mã của mình để chép), Gợi ý.
// Chạm thẻ mở hồ sơ (FriendProfile) có Giao Hữu (SparBattle). Online gọi route qua net/friends.ts; offline hay `?mockfriends=1`
// dùng bạn giả `mock:`. Tặng Tim, nhận Tim, tướng trợ giúp là lệnh core friend_* qua store.
// Tab Tuyển Dụng (components/friends/ReferralTab.tsx, tự tải mã nên không phụ thuộc danh sách bạn), nút Gọi đi làm
// (CallBack.tsx) ở dòng bạn vắng từ 7 ngày.
// data-testid: friends, fr-mock, fr-tab-<tab>, fr-loading, fr-error, fr-retry, fr-card-<playerId>, fr-send-<playerId>, fr-send-all,
// fr-accept-<id>, fr-decline-<id>, fr-unblock-<id>, fr-code, fr-copy, fr-search-input, fr-search-go, fr-add-<id>, fr-suggest-refresh.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, referralView } from '@nxt/core';
import { friendsData } from '@nxt/data';
import type { FriendCard, FriendsList } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { IconKnob } from '../components/IconKnob';
import {
  acceptFriend, declineFriend, friendsLocal, loadFriends, mockFriends, requestFriend, searchPlayers, sentToday, suggestPlayers, unblockPlayer
} from '../../net/friends';
import type { FriendTeam, FriendsResult } from '../../net/friends';
import { FriendsTop } from '../components/friends/FriendsTop';
import { FriendProfile } from '../components/friends/FriendProfile';
import { SparBattle } from '../components/friends/SparBattle';
import { CallBackButton, CallBackHint } from '../components/friends/CallBack';
import { rt } from '../components/friends/ReferralBind';
import { ReferralTab } from '../components/friends/ReferralTab';
import { ft, PlayerRow, runFriendCmd, seenText } from '../components/friends/common';
import './friends.css';

type Tab = 'list' | 'invites' | 'find' | 'suggest' | 'referral';
const TABS: Tab[] = ['list', 'invites', 'find', 'suggest', 'referral'];
const DAY = 86400000;

export function Friends() {
  const [list, setList] = useState<FriendsList | null>(null);
  const [err, setErr] = useState<{ error: string; net?: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>(() => {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('friendstab') : null;
    return (TABS as string[]).includes(q ?? '') ? (q as Tab) : 'list';
  });
  const [open, setOpen] = useState<{ card: FriendCard; friend: boolean } | null>(null);
  const [spar, setSpar] = useState<FriendTeam | null>(null);
  const toastRef = useRef<ToastHandle>(null);
  const toast = useCallback((s: string) => toastRef.current?.show(s, 2400), []);

  const reload = useCallback(() => {
    void loadFriends().then(r => { if (r.ok) { setList(r.data); setErr(null); } else setErr({ error: r.error, net: r.net }); });
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const friendIds = useMemo(() => new Set(list?.friends.map(f => f.playerId) ?? []), [list]);
  const refDot = useGame(s => referralView(s.state, defaultContent()).claimable > 0);
  const openCard = (card: FriendCard) => setOpen({ card, friend: friendIds.has(card.playerId) });

  return (
    // Khung màn con; tab Bạn bè, Lời mời, Tìm, Gợi ý xuống hàng đáy cạnh nút Về.
    <ScreenShell testId="friends" className="fr-screen" title={ft('title')} scroll={false}
      tabs={TABS.map(v => ({ id: v, label: v === 'referral' ? rt('tab') : ft(`tabs.${v}`), dot: v === 'referral' ? refDot : v === 'invites' && !!list?.incoming.length, testId: `fr-tab-${v}` }))}
      tab={tab} onTab={v => setTab(v as Tab)}>
      {mockFriends() ? <div className="fr-mock" data-testid="fr-mock">{ft('mock')}</div>
        : friendsLocal() ? <div className="fr-mock" data-testid="fr-mock">{ft('offline_note')}</div> : null}
      {tab !== 'referral' && <FriendsTop toast={toast} />}

      <div className="fr-body paper mx-3 mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
        {tab === 'referral' ? <ReferralTab toast={toast} /> : !list && !err ? <div className="fr-empty" data-testid="fr-loading">{ft('loading')}</div>
          : !list && err ? (
            <div className="fr-empty" data-testid="fr-error">
              <div className="font-brush text-[17px]">{ft('error_title')}</div>
              <p className="mt-1">{err.error}</p>
              <Button tone="ngoc" className="mt-2" onClick={reload} data-testid="fr-retry">{ft('retry')}</Button>
            </div>
          ) : list && tab === 'list' ? <ListTab list={list} onOpen={openCard} toast={toast} />
          : list && tab === 'invites' ? <InvitesTab list={list} onOpen={openCard} toast={toast} reload={reload} />
          : list && tab === 'find' ? <FindTab list={list} onOpen={openCard} toast={toast} reload={reload} />
          : list ? <SuggestTab list={list} onOpen={openCard} toast={toast} reload={reload} /> : null}
      </div>

      {open && (
        <FriendProfile card={open.card} isFriend={open.friend} toast={toast} onChanged={reload}
          onClose={() => setOpen(null)} onSpar={t => {
            if (useGame.getState().state.lineups.campaign.length === 0) { toast(ft('spar.no_lineup')); return; }
            setSpar(t);
          }} />
      )}
      {spar && <SparBattle foe={spar} onClose={() => setSpar(null)} />}
      <Toast ref={toastRef} />
    </ScreenShell>
  );
}

interface TabProps { list: FriendsList; onOpen: (c: FriendCard) => void; toast: (s: string) => void; reload?: () => void }

function ListTab({ list, onOpen, toast }: TabProps) {
  const state = useGame(selState);
  const now = gameNow();
  const sent = sentToday(state, now);
  const [busy, setBusy] = useState(false);
  const isSent = (id: string) => sent.includes(id) || !!list.friends.find(f => f.playerId === id)?.sentToday;
  const todo = list.friends.filter(f => !isSent(f.playerId));

  const send = async (ids: string[]) => {
    if (busy || ids.length === 0) { if (!ids.length) toast(ft('list.nothing_to_send')); return; }
    setBusy(true);
    let n = 0;
    let error: string | null = null;
    for (const to of ids) {
      const r = await runFriendCmd({ kind: 'friend_heart_send', to });
      if (r.error) { error = r.error; break; }
      n++;
    }
    setBusy(false);
    if (error && n === 0) toast(error);
    else if (ids.length === 1) toast(ft('list.sent_one', { name: list.friends.find(f => f.playerId === ids[0])?.name ?? '' }));
    else toast(ft('list.sent_all', { n }));
  };

  return (
    <>
      <div className="fr-head">
        <span className="font-brush text-[15px] text-inkbrown">{ft('list.count', { n: list.friends.length, max: friendsData.maxFriends })}</span>
        {/* Tặng hết là núm nhiều tim, Tặng Tim từng người là núm một tim; chữ của việc nằm ở aria-label. */}
        <IconKnob icon="/ui/buttons/tim_nhieu.webp" label={ft('list.send_all')} size="lg" sfx="confirm" disabled={busy || todo.length === 0}
          onClick={() => void send(todo.map(f => f.playerId))} data-testid="fr-send-all" />
      </div>
      {list.friends.length === 0 ? <div className="fr-empty">{ft('list.empty')}</div> : (
        <div className="flex flex-col gap-1.5">
          {list.friends.map(f => {
            const done = isSent(f.playerId);
            return (
              <PlayerRow key={f.playerId} card={f} onOpen={() => onOpen(f)} testId={`fr-card-${f.playerId}`}
                sub={<span className={now - f.lastSeen < 5 * 60000 ? 'fr-online' : undefined}>{seenText(f.lastSeen, now)}</span>}
                right={<>
                  <CallBackButton id={f.playerId} name={f.name} lastSeen={f.lastSeen} toast={toast} />
                  <IconKnob icon="/ui/items/tim.webp" label={done ? ft('list.sent') : ft('list.send')} sfx="confirm" className={done ? 'fr-sent' : undefined}
                    disabled={done || busy} onClick={() => void send([f.playerId])} data-testid={`fr-send-${f.playerId}`} />
                </>} />
            );
          })}
        </div>
      )}
      <CallBackHint seen={list.friends.map(f => f.lastSeen)} />
    </>
  );
}

/** Chạy một thao tác danh sách, báo kết quả, tải lại. */
function useAct(toast: (s: string) => void, reload?: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (key: string, p: () => Promise<FriendsResult<unknown>>, ok: string) => {
    if (busy) return;
    setBusy(key);
    const r = await p();
    setBusy(null);
    toast(r.ok ? ok : r.error);
    if (r.ok) reload?.();
  };
  return { busy, act };
}

function InvitesTab({ list, onOpen, toast, reload }: TabProps) {
  const { busy, act } = useAct(toast, reload);
  const now = gameNow();
  const left = (at: number) => Math.max(1, Math.ceil((at + friendsData.inviteDays * DAY - now) / DAY));
  return (
    <>
      <div className="fr-sec-title">{ft('invites.incoming')}</div>
      {list.incoming.length === 0 ? <div className="fr-empty">{ft('invites.empty_in')}</div> : (
        <div className="flex flex-col gap-1.5">
          {list.incoming.map(c => (
            <PlayerRow key={c.playerId} card={c} onOpen={() => onOpen(c)} testId={`fr-in-${c.playerId}`}
              sub={ft('invites.expire', { n: left(c.at) })}
              right={<>
                <Button size="sm" disabled={!!busy} onClick={() => void act(c.playerId, () => declineFriend(c.playerId), ft('invites.declined'))} data-testid={`fr-decline-${c.playerId}`}>{ft('invites.decline')}</Button>
                <Button tone="ngoc" size="sm" disabled={!!busy || list.friends.length >= friendsData.maxFriends}
                  onClick={() => void act(c.playerId, () => acceptFriend(c.playerId), ft('invites.accepted', { name: c.name }))} data-testid={`fr-accept-${c.playerId}`}>{ft('invites.accept')}</Button>
              </>} />
          ))}
        </div>
      )}
      <div className="fr-sec-title mt-3">{ft('invites.outgoing')}</div>
      {list.outgoing.length === 0 ? <div className="fr-empty">{ft('invites.empty_out')}</div> : (
        <div className="flex flex-col gap-1.5">
          {list.outgoing.map(c => (
            <PlayerRow key={c.playerId} card={c} onOpen={() => onOpen(c)} testId={`fr-out-${c.playerId}`}
              sub={ft('invites.expire', { n: left(c.at) })}
              right={<span className="fr-tag">{ft('invites.pending')}</span>} />
          ))}
        </div>
      )}
      {list.blocked.length > 0 && <>
        <div className="fr-sec-title mt-3">{ft('invites.blocked')}</div>
        <div className="flex flex-col gap-1.5">
          {list.blocked.map(c => (
            <PlayerRow key={c.playerId} card={c} dim testId={`fr-blocked-${c.playerId}`}
              right={<Button size="sm" disabled={!!busy} onClick={() => void act(c.playerId, () => unblockPlayer(c.playerId), ft('invites.unblocked', { name: c.name }))} data-testid={`fr-unblock-${c.playerId}`}>{ft('invites.unblock')}</Button>} />
          ))}
        </div>
      </>}
    </>
  );
}

/** Nút cạnh người lạ: Kết bạn, Đã gửi lời mời, Đã là bạn. */
function AddButton({ c, list, busy, onAdd }: { c: FriendCard; list: FriendsList; busy: boolean; onAdd: () => void }) {
  if (list.friends.some(f => f.playerId === c.playerId)) return <span className="fr-tag">{ft('find.is_friend')}</span>;
  if (list.outgoing.some(f => f.playerId === c.playerId)) return <span className="fr-tag">{ft('find.requested')}</span>;
  if (c.code && c.code === list.me.code) return <span className="fr-tag">{ft('find.is_me')}</span>;
  return <Button tone="ngoc" size="sm" disabled={busy} onClick={onAdd} data-testid={`fr-add-${c.playerId}`}>{ft('find.add')}</Button>;
}

function useAdd(list: FriendsList, toast: (s: string) => void, reload?: () => void) {
  const { busy, act } = useAct(toast, reload);
  const add = (c: FriendCard) => {
    if (list.friends.length >= friendsData.maxFriends) { toast(ft('find.full', { max: friendsData.maxFriends })); return; }
    void act(c.playerId, () => requestFriend(c.playerId), ft('find.requested'));
  };
  return { busy: !!busy, add };
}

function FindTab({ list, onOpen, toast, reload }: TabProps) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FriendCard[] | null>(null);
  const [loading, setLoading] = useState(false);
  const { busy, add } = useAdd(list, toast, reload);
  const now = gameNow();

  const search = async () => {
    const s = q.trim();
    if (s.length < 2) { toast(ft('find.short')); return; }
    setLoading(true);
    const r = await searchPlayers(s);
    setLoading(false);
    if (r.ok) setFound(r.data); else toast(r.error);
  };
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(list.me.code);
      toast(ft('find.copied'));
    } catch { toast(ft('find.copy_fail')); }
  };

  return (
    <>
      <div className="fr-code-box">
        <span className="text-[12px] font-bold text-inkmuted">{ft('find.my_code')}</span>
        <b className="fr-code num select-all" data-testid="fr-code">{list.me.code}</b>
        <Button size="sm" disabled={!list.me.code} onClick={() => void copy()} data-testid="fr-copy">{ft('find.copy')}</Button>
      </div>
      <form className="mt-2 flex gap-1.5" onSubmit={e => { e.preventDefault(); void search(); }}>
        <input className="fr-input min-w-0 flex-1" value={q} maxLength={24} placeholder={ft('find.placeholder')} onChange={e => setQ(e.target.value)}
          autoCapitalize="off" autoCorrect="off" spellCheck={false} data-testid="fr-search-input" />
        <Button tone="ngoc" type="submit" disabled={loading} data-testid="fr-search-go">{ft('find.search')}</Button>
      </form>
      <div className="mt-2 flex flex-col gap-1.5">
        {found && found.length === 0 && <div className="fr-empty">{ft('find.none')}</div>}
        {found?.map(c => (
          <PlayerRow key={c.playerId} card={c} onOpen={() => onOpen(c)} testId={`fr-found-${c.playerId}`} sub={seenText(c.lastSeen, now)}
            right={<AddButton c={c} list={list} busy={busy} onAdd={() => add(c)} />} />
        ))}
      </div>
    </>
  );
}

function SuggestTab({ list, onOpen, toast, reload }: TabProps) {
  const [items, setItems] = useState<FriendCard[] | null>(null);
  const { busy, add } = useAdd(list, toast, reload);
  const now = gameNow();
  const load = useCallback(() => {
    setItems(null);
    void suggestPlayers().then(r => { if (r.ok) setItems(r.data); else { setItems([]); toast(r.error); } });
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <div className="fr-head">
        <span className="text-[12px] font-bold text-inkmuted">{ft('suggest.hint', { n: friendsData.onlineDays })}</span>
        <Button size="sm" onClick={load} data-testid="fr-suggest-refresh">{ft('suggest.refresh')}</Button>
      </div>
      {!items ? <div className="fr-empty">{ft('loading')}</div> : items.length === 0 ? <div className="fr-empty">{ft('suggest.empty')}</div> : (
        <div className="flex flex-col gap-1.5">
          {items.map(c => (
            <PlayerRow key={c.playerId} card={c} onOpen={() => onOpen(c)} testId={`fr-sug-${c.playerId}`} sub={seenText(c.lastSeen, now)}
              right={<AddButton c={c} list={list} busy={busy} onAdd={() => add(c)} />} />
          ))}
        </div>
      )}
    </>
  );
}
