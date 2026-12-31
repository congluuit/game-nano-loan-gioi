// Thẻ người chơi mở khi bấm tên trong chat: chân dung trong khung, tên, mã; Xem hồ sơ (FriendProfile của
// Có Giao Hữu), Kết bạn hay Nhắn riêng (chỉ bạn bè), Chặn (route chặn, tin người đó ẩn khỏi màn), Báo cáo
// tin (POST /v1/chat/report, bốn lý do).
// data-testid: chat-player, chat-player-profile, chat-player-add, chat-player-dm, chat-player-block, chat-player-block-yes,
// chat-player-report, chat-report-<lý do>.
import { useState } from 'react';
import type { ChatMessage, ChatReportBody } from '@nxt/core';
import type { FriendCard } from '@nxt/data';
import { blockPlayer, requestFriend } from '../../../net/friends';
import type { FriendTeam } from '../../../net/friends';
import { reportChat } from '../../../net/chat';
import { useGame } from '../../store';
import { Button, Dialog, Modal } from '../kit';
import { FitText } from '../FitText';
import { FriendProfile } from '../friends/FriendProfile';
import { SparBattle } from '../friends/SparBattle';
import { ft } from '../friends/common';
import { avatarHero, ct, Face } from './common';

const REASONS: ChatReportBody['reason'][] = ['spam', 'abuse', 'scam', 'other'];

export interface ChatPlayer { playerId: string; name: string; avatar?: string; frame?: string; code?: string }

/** Thẻ FriendCard tối thiểu từ một tin (hồ sơ tự tải đội và số liệu thật). */
export function cardOf(p: ChatPlayer, at = Date.now()): FriendCard {
  return { playerId: p.playerId, code: p.code ?? '', name: p.name, avatar: avatarHero(p.avatar), power: 0, stage: 0, lastSeen: at, helpers: [] };
}

export function PlayerSheet({ player, msg, isFriend, onClose, onDm, onBlocked, onChanged, toast }: {
  player: ChatPlayer;
  /** Tin đang xem (để báo cáo); thiếu thì ẩn nút Báo cáo. */
  msg?: ChatMessage;
  isFriend: boolean;
  onClose: () => void;
  onDm: (p: ChatPlayer) => void;
  onBlocked: (playerId: string) => void;
  /** Danh sách bạn đổi (kết bạn, gỡ): màn tải lại. */
  onChanged: () => void;
  toast: (s: string) => void;
}) {
  const [ask, setAsk] = useState<null | 'block' | 'report'>(null);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(false);
  const [spar, setSpar] = useState<FriendTeam | null>(null);

  const add = async () => {
    setBusy(true);
    const r = await requestFriend(player.playerId);
    setBusy(false);
    toast(r.ok ? ct('player.requested') : r.error);
    if (r.ok) onChanged();
  };
  const block = async () => {
    setBusy(true);
    const r = await blockPlayer(player.playerId);
    setBusy(false);
    setAsk(null);
    if (!r.ok) { toast(r.error); return; }
    toast(ct('player.blocked', { name: player.name }));
    onBlocked(player.playerId);
    onClose();
  };
  const report = async (reason: ChatReportBody['reason']) => {
    if (!msg) return;
    setBusy(true);
    const r = await reportChat({ id: msg.id, channel: msg.channel, reason });
    setBusy(false);
    setAsk(null);
    toast(r.ok ? ct('player.reported') : r.error);
  };

  if (spar) return <SparBattle foe={spar} onClose={() => setSpar(null)} />;
  if (profile) {
    return (
      <FriendProfile card={cardOf(player)} isFriend={isFriend} toast={toast} onChanged={onChanged} onClose={() => setProfile(false)}
        onSpar={t => {
          if (useGame.getState().state.lineups.campaign.length === 0) { toast(ft('spar.no_lineup')); return; }
          setSpar(t);
        }} />
    );
  }

  return (
    <Modal onClose={onClose} testId="chat-player">
      <Dialog
        title={<span className="flex items-center justify-center gap-2"><Face avatar={player.avatar} frame={player.frame} size={40} /><FitText className="min-w-0">{player.name}</FitText></span>}
        actions={<Button className="flex-1" sfx="back" onClick={onClose}>{ct('player.close')}</Button>}>
        {player.code && <div className="text-center text-[12px] font-bold">{ct('player.code')} <b className="num select-all">{player.code}</b></div>}
        <div className="mt-2 flex flex-col gap-1.5">
          <Button tone="ngoc" block onClick={() => setProfile(true)} data-testid="chat-player-profile">{ct('player.profile')}</Button>
          {isFriend
            ? <Button tone="ngoc" block onClick={() => onDm(player)} data-testid="chat-player-dm">{ct('player.dm')}</Button>
            : <Button tone="gold" block disabled={busy} onClick={() => void add()} data-testid="chat-player-add">{ct('player.add')}</Button>}
          <div className="flex gap-1.5">
            <Button size="sm" className="flex-1" onClick={() => setAsk('block')} data-testid="chat-player-block">{ct('player.block')}</Button>
            {msg && <Button size="sm" className="flex-1" onClick={() => setAsk('report')} data-testid="chat-player-report">{ct('player.report')}</Button>}
          </div>
          {!isFriend && <p className="text-center text-[11px] font-bold text-muted">{ct('player.dm_need_friend')}</p>}
        </div>
      </Dialog>

      {ask === 'block' && (
        <div className="modal-veil absolute inset-0 z-40 grid place-items-center px-6" onClick={e => { e.stopPropagation(); setAsk(null); }}>
          <div className="w-full max-w-xs animate-pop-in" onClick={e => e.stopPropagation()}>
            <Dialog actions={<>
              <Button className="flex-1" sfx="back" onClick={() => setAsk(null)}>{ct('player.cancel')}</Button>
              <Button tone="son" className="gb-plain flex-1" disabled={busy} onClick={() => void block()} data-testid="chat-player-block-yes">{ct('player.block')}</Button>
            </>}>
              {ct('player.block_ask', { name: player.name })}
            </Dialog>
          </div>
        </div>
      )}
      {ask === 'report' && (
        <div className="modal-veil absolute inset-0 z-40 grid place-items-center px-6" onClick={e => { e.stopPropagation(); setAsk(null); }}>
          <div className="w-full max-w-xs animate-pop-in" onClick={e => e.stopPropagation()}>
            <Dialog title={ct('player.report_title')} actions={<Button className="flex-1" sfx="back" onClick={() => setAsk(null)}>{ct('player.cancel')}</Button>}>
              {msg?.text && <p className="ch-report-quote">{msg.text}</p>}
              <div className="flex flex-col gap-1.5">
                {REASONS.map(r => (
                  <Button key={r} block disabled={busy} onClick={() => void report(r)} data-testid={`chat-report-${r}`}>{ct(`player.reasons.${r}`)}</Button>
                ))}
              </div>
            </Dialog>
          </div>
        </div>
      )}
    </Modal>
  );
}
