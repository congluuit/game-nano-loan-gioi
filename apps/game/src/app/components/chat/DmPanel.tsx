// Tab Riêng: danh sách hội thoại (GET /v1/dm, số chưa đọc, tin cuối) và một hội thoại đang mở (vé
// POST /v1/dm/ticket rồi WebSocket như kênh chung). Chỉ bạn bè nhắn được; server từ chối thì báo lý do.
// data-testid: chat-dm-list, chat-dm-loading, chat-dm-error, chat-dm-retry, chat-dm-thread-<playerId>, chat-dm-unread-<playerId>,
// chat-dm-view, chat-dm-back, chat-dm-status.
import { useCallback, useEffect, useState } from 'react';
import type { ChatAttach, DmThread } from '@nxt/core';
import { onlineWorldChat } from '@nxt/data';
import { listDm } from '../../../net/chat';
import { Button } from '../kit';
import { FitText } from '../FitText';
import { BackButton } from '../GameButtons';
import { ct, Face, previewText, stamp } from './common';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import type { ChatPlayer } from './PlayerSheet';
import { useChatConn } from './useChatConn';
import type { Line } from './useChatConn';

/** Danh sách hội thoại; onUnread báo tổng số chưa đọc cho chấm ở tab. */
export function DmList({ onOpen, onUnread, blocked }: { onOpen: (p: ChatPlayer) => void; onUnread: (n: number) => void; blocked: Set<string> }) {
  const [threads, setThreads] = useState<DmThread[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    void listDm().then(r => {
      if (r.ok) { setThreads(r.data); onUnread(r.data.reduce((s, x) => s + x.unread, 0)); } else setErr(r.error);
    });
  }, [onUnread]);
  useEffect(() => { load(); }, [load]);

  if (!threads && !err) return <div className="ch-empty" data-testid="chat-dm-loading">{ct('dm.loading')}</div>;
  if (!threads) {
    return (
      <div className="ch-empty" data-testid="chat-dm-error">
        <div className="font-brush text-[16px]">{ct('dm.error')}</div>
        <p className="mt-1">{err}</p>
        <Button tone="ngoc" size="sm" className="mt-2" onClick={load} data-testid="chat-dm-retry">{ct('dm.retry')}</Button>
      </div>
    );
  }
  const shown = threads.filter(t => !blocked.has(t.with.playerId));
  if (!shown.length) return <div className="ch-empty" data-testid="chat-dm-list">{ct('dm.empty')}</div>;
  const now = Date.now();
  return (
    <div className="ch-dm-list no-scrollbar" data-testid="chat-dm-list">
      {shown.map(t => (
        <button key={t.with.playerId} type="button" className={`ch-dm-row ${t.unread ? 'is-unread' : ''}`} onClick={() => onOpen(t.with)} data-testid={`chat-dm-thread-${t.with.playerId}`}>
          <Face avatar={t.with.avatar} frame={t.with.frame} size={40} />
          <span className="min-w-0 flex-1 text-left">
            <span className="flex items-baseline gap-2">
              <FitText className="min-w-0 flex-1 text-[14px] font-extrabold leading-tight" min={10}>{t.with.name}</FitText>
              {t.last && <span className="num shrink-0 text-[10px] font-bold text-muted">{stamp(t.last.at, now)}</span>}
            </span>
            <span className="ch-dm-last">{previewText(t.last)}</span>
          </span>
          {t.unread > 0 && <span className="ch-unread num" data-testid={`chat-dm-unread-${t.with.playerId}`}>{t.unread > 99 ? 99 : t.unread}</span>}
        </button>
      ))}
    </div>
  );
}

/** Một hội thoại riêng đang mở. */
export function DmView({ peer, me, onBack, onName, attach, setAttach, toast }: {
  peer: ChatPlayer;
  me: string;
  onBack: () => void;
  onName: (m: Line) => void;
  attach: ChatAttach | null;
  setAttach: (a: ChatAttach | null) => void;
  toast: (s: string) => void;
}) {
  const room = useChatConn({ kind: 'dm', with: peer.playerId }, me);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="chat-dm-view">
      <div className="ch-dm-head">
        <BackButton className="ch-dm-back" onClick={onBack} data-testid="chat-dm-back">{ct('dm.back')}</BackButton>
        <Face avatar={peer.avatar} frame={peer.frame} size={30} />
        <FitText className="min-w-0 flex-1 text-[14px] font-extrabold" min={10}>{peer.name}</FitText>
        <span className="ch-dot" data-status={room.status} data-testid="chat-dm-status" />
      </div>
      {room.status === 'closed' && <div className="ch-err">{room.err || ct('dm.friends_only')}</div>}
      <MessageList lines={room.lines} me={me} empty={room.status === 'online' ? ct('empty.dm') : ''} onName={onName} testId="chat-dm-messages"
        onClip={() => toast(ct('card.clip_play'))} />
      {room.err && room.status !== 'closed' && <div className="ch-err">{room.err}</div>}
      <Composer placeholder={ct('composer.hint_dm', { name: peer.name })} maxLen={onlineWorldChat.dmMaxLen} online={room.status === 'online'}
        nextAt={room.nextAt} muteUntil={room.muteUntil} attach={attach} setAttach={setAttach} onSend={room.send} toast={toast} />
    </div>
  );
}
