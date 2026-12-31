// Hook nối một kênh chat: giữ danh sách tin, trạng thái nối, số người, cấm chat, đồng hồ chờ gửi.
// Tin gửi đi hiện ngay với dấu "Đang gửi", server dội lại cùng nonce thì thay, lỗi thì đánh dấu "Không gửi được" và báo lý do;
// lỗi có retryAt thì ô soạn đếm lùi tới mốc đó. Kênh Thế Giới và Tuyển Bang dùng chung một đồng hồ chờ (một tin mỗi cooldownSec
// giây mỗi người), chat riêng chỉ theo retryAt của server.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatAttach, ChatClientMsg, ChatMessage } from '@nxt/core';
import { onlineWorldChat } from '@nxt/data';
import { openChat, rememberWorld } from '../../../net/chat';
import type { ChatConn, ChatStatus, ChatTarget } from '../../../net/chat';
import { useGame } from '../../store';

export interface Line extends ChatMessage { nonce?: string; state?: 'sending' | 'failed' }

/** Mốc được gửi tin kế ở Thế Giới và Tuyển Bang (chung, sống trong tab). */
let publicNextAt = 0;

let nonceSeq = 0;

export interface ChatRoom {
  lines: Line[];
  status: ChatStatus;
  online: number;
  room: number;
  muteUntil: number;
  /** Mốc được gửi tin kế (0 là gửi ngay được). */
  nextAt: number;
  err: string;
  clearErr: () => void;
  send: (msg: { text?: string; sticker?: string; attach?: ChatAttach }) => boolean;
  retry: () => void;
}

const keyOf = (t: ChatTarget | null) => (t ? (t.kind === 'dm' ? `dm:${t.with}` : t.kind) : '');

export function useChatConn(target: ChatTarget | null, me: string): ChatRoom {
  const [lines, setLines] = useState<Line[]>([]);
  const [status, setStatus] = useState<ChatStatus>('connecting');
  const [online, setOnline] = useState(0);
  const [room, setRoom] = useState(0);
  const [muteUntil, setMuteUntil] = useState(0);
  const [nextAt, setNextAt] = useState(() => (target && target.kind !== 'dm' ? publicNextAt : 0));
  const [err, setErr] = useState('');
  const conn = useRef<ChatConn | null>(null);
  const key = keyOf(target);
  const isPublic = !!target && target.kind !== 'dm';
  const keep = isPublic ? onlineWorldChat.keep : onlineWorldChat.dmKeep;

  useEffect(() => {
    if (!target) return;
    setLines([]);
    setStatus('connecting');
    const c = openChat(target, {
      onHello: (messages, info) => {
        setOnline(info.online);
        setRoom(info.room);
        setMuteUntil(info.muteUntil && info.muteUntil > Date.now() ? info.muteUntil : 0);
        rememberWorld(messages);
        // Giữ tin của tôi còn đang gửi dở khi nối lại.
        setLines(old => [...messages, ...old.filter(l => l.state === 'sending')]);
      },
      onMessage: (m, nonce) => {
        rememberWorld([m]);
        setLines(old => {
          const i = nonce ? old.findIndex(l => l.nonce === nonce) : -1;
          if (i >= 0) {
            const next = [...old];
            next[i] = m;
            return next;
          }
          if (old.some(l => l.id === m.id)) return old;
          return [...old, m].slice(-keep);
        });
        if (nonce && isPublic) {
          publicNextAt = Math.max(publicNextAt, Date.now() + onlineWorldChat.cooldownSec * 1000);
          setNextAt(publicNextAt);
        }
      },
      onDeleted: id => setLines(old => old.filter(l => l.id !== id)),
      onOnline: setOnline,
      onError: (e, nonce, retryAt) => {
        if (nonce) setLines(old => old.map(l => (l.nonce === nonce ? { ...l, state: 'failed' } : l)));
        if (retryAt && retryAt > Date.now()) {
          if (isPublic) publicNextAt = Math.max(publicNextAt, retryAt);
          setNextAt(isPublic ? publicNextAt : retryAt);
        }
        setErr(e);
      },
      onStatus: setStatus
    });
    conn.current = c;
    return () => { c.close(); conn.current = null; };
    // target đổi theo key, không theo đối tượng mới mỗi lần vẽ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(''), 3500);
    return () => clearTimeout(t);
  }, [err]);

  const send = useCallback((msg: { text?: string; sticker?: string; attach?: ChatAttach }) => {
    if (!target) return false;
    const nonce = `n${Date.now()}-${++nonceSeq}`;
    const channel = target.kind;
    const payload: ChatClientMsg = msg.sticker
      ? { t: 'sticker', channel, sticker: msg.sticker, nonce }
      : { t: 'send', channel, text: msg.text ?? '', ...(msg.attach ? { attach: msg.attach } : {}), nonce };
    if (!conn.current?.send(payload)) return false;
    const p = useGame.getState().state.profile;
    setLines(old => [...old, {
      id: nonce, at: Date.now(), channel, kind: msg.sticker ? 'sticker' : 'text', playerId: me, name: p.name, avatar: p.avatar, frame: p.frame,
      ...(msg.sticker ? { sticker: msg.sticker } : { text: msg.text ?? '' }), ...(msg.attach ? { attach: msg.attach } : {}), nonce, state: 'sending'
    }]);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, me]);

  return {
    lines, status, online, room, muteUntil, nextAt, err,
    clearErr: () => setErr(''),
    send,
    retry: () => conn.current?.retry()
  };
}
