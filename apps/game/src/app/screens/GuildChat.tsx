// Chat bang. Vé rồi WebSocket theo giao thức @nxt/core net-guild.ts (net/guild.ts
// openGuildChat: ping, tự nối lại với vé mới). Tin của tôi bên phải trên giấy ngọc, người khác bên trái kèm chân dung và tên,
// câu hệ thống ở giữa. Gửi chữ hoặc sticker meme (guild.json stickers, ảnh public/ui/guild/stickers); tin gửi đi hiện ngay với
// dấu "Đang gửi", server dội lại cùng nonce thì thay, lỗi thì đánh dấu "Không gửi được" và báo lý do (lọc từ cấm, gửi quá nhanh).
// data-testid: guild-chat, guild-chat-status, guild-chat-retry, guild-chat-list, guild-chat-msg-<id>, guild-chat-input,
// guild-chat-send, guild-chat-sticker-open, guild-chat-stickers, guild-chat-sticker-<id>.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GuildChatMessage, GuildInfo } from '@nxt/core';
import { content, onlineGuildChat } from '@nxt/data';
import { FitText, Portrait, uiSfx } from '../components/ui';
import { JadeButton } from '../components/GameButtons';
import { openGuildChat } from '../../net/guild';
import type { ChatStatus, GuildChatConn } from '../../net/guild';
import { clock, roleName, Sticker, ui } from '../components/guild/common';
import { StickerButtons } from '../components/chat/StickerButtons';

interface Line extends GuildChatMessage { nonce?: string; state?: 'sending' | 'failed' }

let nonceSeq = 0;

export function GuildChat({ guild, me }: { guild: GuildInfo; me: string }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [status, setStatus] = useState<ChatStatus>('connecting');
  const [online, setOnline] = useState(0);
  const [text, setText] = useState('');
  const [stickers, setStickers] = useState(false);
  const [err, setErr] = useState('');
  const conn = useRef<GuildChatConn | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const roles = new Map(guild.members.map(m => [m.playerId, m.role]));

  useEffect(() => {
    const c = openGuildChat({
      onHello: (messages, n) => {
        setOnline(n);
        stick.current = true;
        // Giữ tin của tôi còn đang gửi dở khi nối lại.
        setLines(old => [...messages, ...old.filter(l => l.state === 'sending')]);
      },
      onMessage: (m, nonce) => setLines(old => {
        const i = nonce ? old.findIndex(l => l.nonce === nonce) : -1;
        if (i >= 0) { const next = [...old]; next[i] = m; return next; }
        if (old.some(l => l.id === m.id)) return old;
        return [...old, m].slice(-onlineGuildChat.keep);
      }),
      onOnline: setOnline,
      onError: (e, nonce) => {
        if (nonce) setLines(old => old.map(l => (l.nonce === nonce ? { ...l, state: 'failed' } : l)));
        setErr(e);
      },
      onStatus: setStatus
    });
    conn.current = c;
    return () => { c.close(); conn.current = null; };
  }, [guild.id]);

  // Cuộn xuống đáy khi có tin mới nếu đang ở gần đáy (đang đọc tin cũ thì để yên).
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  useEffect(() => { if (!err) return; const t = setTimeout(() => setErr(''), 3500); return () => clearTimeout(t); }, [err]);

  const push = (msg: Pick<Line, 'kind' | 'text' | 'sticker'>) => {
    const nonce = `n${Date.now()}-${++nonceSeq}`;
    const payload = msg.kind === 'sticker' ? { t: 'sticker' as const, sticker: msg.sticker!, nonce } : { t: 'send' as const, text: msg.text!, nonce };
    if (!conn.current?.send(payload)) { setErr(ui('offline_chat', 'Chưa nối được chat, đợi chút rồi gửi lại.')); return false; }
    stick.current = true;
    setLines(old => [...old, { ...msg, id: nonce, at: Date.now(), playerId: me, name: 'Bạn', nonce, state: 'sending' }]);
    return true;
  };
  const sendText = () => {
    const t = text.trim();
    if (!t) return;
    if (push({ kind: 'text', text: t })) setText('');
  };
  const sendSticker = (id: string) => {
    uiSfx();
    if (push({ kind: 'sticker', sticker: id })) setStickers(false);
  };

  return (
    <div className="gd-chat flex min-h-0 flex-1 flex-col" data-testid="guild-chat">
      <div className="gd-chat-status" data-status={status} data-testid="guild-chat-status">
        <span className="gd-dot" />
        {status === 'online' ? <span><b className="num">{online}</b> người đang trong bang</span>
          : status === 'connecting' ? <span>Đang nối chat</span>
          : <span>Mất kết nối, đang nối lại <button className="gd-link" onClick={() => conn.current?.retry()} data-testid="guild-chat-retry">Thử ngay</button></span>}
      </div>
      <div ref={list} className="gd-chat-list no-scrollbar" data-testid="guild-chat-list"
        onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {lines.length === 0 && status === 'online' && <div className="gd-empty">{ui('empty_chat', 'Chưa ai nói gì. Mở lời đi, bang chủ không cắn đâu.')}</div>}
        {lines.map((m, i) => {
          if (m.kind === 'system') return <div key={m.id} className="gd-sys" data-testid={`guild-chat-msg-${m.id}`}>{m.text}</div>;
          const mine = m.playerId === me;
          const prev = lines[i - 1];
          const head = !prev || prev.playerId !== m.playerId || prev.kind === 'system' || m.at - prev.at > 5 * 60000;
          const role = m.playerId ? roles.get(m.playerId) : undefined;
          return (
            <div key={m.id} className={`gd-msg ${mine ? 'is-me' : ''} ${head ? 'has-head' : ''}`} data-testid={`guild-chat-msg-${m.id}`}>
              {!mine && (head
                ? (m.avatar && content.heroes[m.avatar] ? <Portrait heroId={m.avatar} className="gd-msg-ava w-8 rounded-lg border-2" /> : <span className="gd-msg-ava gd-ava-fb">{(m.name ?? '?').slice(0, 1)}</span>)
                : <span className="gd-msg-ava" />)}
              <div className="gd-msg-body">
                {head && (
                  <div className="gd-msg-name">
                    {!mine && <FitText className="min-w-0" min={9}>{m.name ?? ''}</FitText>}
                    {!mine && role && role !== 'member' && <span className="gd-role" data-role={role}>{roleName(role)}</span>}
                    <span className="num text-muted">{clock(m.at)}</span>
                  </div>
                )}
                {m.sticker
                  ? <div className="gd-msg-sticker"><Sticker id={m.sticker} size={96} /></div>
                  : <div className="gd-bubble">{m.text}</div>}
                {m.state && <div className={`gd-msg-state ${m.state === 'failed' ? 'text-lose' : ''}`}>{m.state === 'failed' ? 'Không gửi được' : 'Đang gửi'}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {err && <div className="gd-chat-err">{err}</div>}
      {stickers && (
        <div className="gd-sticker-panel" data-testid="guild-chat-stickers">
          <StickerButtons onPick={sendSticker} size={64} testId="guild-chat-sticker" />
        </div>
      )}
      <form className="gd-chat-input" onSubmit={e => { e.preventDefault(); sendText(); }}>
        <button type="button" className={`gd-sticker-btn ${stickers ? 'is-on' : ''}`} onClick={() => { uiSfx(); setStickers(v => !v); }}
          data-sfx="none" data-testid="guild-chat-sticker-open">Sticker</button>
        <input value={text} onChange={e => setText(e.target.value)} maxLength={onlineGuildChat.maxLen} placeholder={ui('chat_hint', 'Nói gì đó với bang')}
          enterKeyHint="send" data-testid="guild-chat-input" />
        <JadeButton type="submit" size="sm" className="gd-send" disabled={!text.trim() || status !== 'online'} data-testid="guild-chat-send">Gửi</JadeButton>
      </form>
    </div>
  );
}
