// Danh sách tin của một kênh. Tin mới ở dưới; đang ở gần đáy thì tự cuộn theo, đang đọc tin cũ thì giữ
// nguyên chỗ và hiện nút "N tin mới" để xuống đáy. Tin của mình bên phải trên giấy, người khác bên trái kèm chân dung, khung và
// tên (bấm tên mở thẻ người chơi); tin Hệ Thống là dải kim nhũ ở giữa có nhãn riêng; tin bị che từ cấm có ghi chú nhỏ.
// data-testid: chat-list, chat-msg-<id>, chat-name-<id>, chat-new-below.
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Sticker } from '../guild/common';
import { FitText } from '../FitText';
import { AttachCard, ct, Face, stamp } from './common';
import type { JoinState } from './common';
import type { Line } from './useChatConn';

export function MessageList({ lines, me, empty, onName, join, onClip, testId = 'chat-list', footer }: {
  lines: Line[];
  me: string;
  /** Chữ khi chưa có tin; rỗng là không hiện (đang nối). */
  empty: string;
  onName?: (m: Line) => void;
  join?: JoinState;
  onClip?: () => void;
  testId?: string;
  footer?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const seen = useRef(0);
  const [unseen, setUnseen] = useState(0);
  const now = Date.now();

  // Đang ở gần đáy thì theo tin mới; đang đọc tin cũ thì để yên và đếm tin mới.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const added = Math.max(0, lines.length - seen.current);
    seen.current = lines.length;
    // Tin mình vừa gửi thì luôn xuống đáy.
    if (lines[lines.length - 1]?.state === 'sending') stick.current = true;
    if (stick.current) { el.scrollTop = el.scrollHeight; setUnseen(0); }
    else if (added > 0) setUnseen(n => n + added);
  }, [lines]);

  const toBottom = () => {
    const el = list.current;
    if (!el) return;
    stick.current = true;
    el.scrollTop = el.scrollHeight;
    setUnseen(0);
  };

  return (
    <div className="ch-list-wrap">
      <div ref={list} className="ch-list no-scrollbar" data-testid={testId}
        onScroll={e => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          if (stick.current && unseen) setUnseen(0);
        }}>
        {lines.length === 0 && empty && <div className="ch-empty">{empty}</div>}
        {lines.map((m, i) => {
          if (m.kind === 'system') {
            return (
              <div key={m.id} className="ch-sys" data-testid={`chat-msg-${m.id}`}>
                <span className="ch-sys-tag">{ct('system_tag')}</span>
                <span className="ch-sys-text">{m.text}</span>
                <span className="ch-sys-time num">{stamp(m.at, now)}</span>
              </div>
            );
          }
          const mine = !!me && m.playerId === me;
          const prev = lines[i - 1];
          const head = !prev || prev.playerId !== m.playerId || prev.kind === 'system' || m.at - prev.at > 5 * 60000;
          return (
            <div key={m.id} className={`ch-msg ${mine ? 'is-me' : ''} ${head ? 'has-head' : ''}`} data-testid={`chat-msg-${m.id}`}>
              {!mine && (head
                ? <button type="button" className="ch-msg-ava" onClick={() => onName?.(m)} data-sfx="none" aria-label={m.name}><Face avatar={m.avatar} frame={m.frame} size={34} /></button>
                : <span className="ch-msg-ava" />)}
              <div className="ch-msg-body">
                {head && (
                  <div className="ch-msg-name">
                    {!mine && (
                      <button type="button" className="ch-name-btn" onClick={() => onName?.(m)} data-testid={`chat-name-${m.id}`}>
                        <FitText className="min-w-0" min={9}>{m.name ?? ''}</FitText>
                      </button>
                    )}
                    <span className="num ch-time">{stamp(m.at, now)}</span>
                  </div>
                )}
                {m.sticker
                  ? <div className="ch-msg-sticker"><Sticker id={m.sticker} size={88} /></div>
                  : (
                    <div className={`ch-bubble ${m.attach ? 'has-att' : ''}`}>
                      {m.text && <div className="ch-text">{m.text}</div>}
                      {m.attach && <AttachCard a={m.attach} join={join} onClip={onClip} mine={mine} />}
                    </div>
                  )}
                {m.masked && <div className="ch-msg-note">{ct('masked')}</div>}
                {m.state && <div className={`ch-msg-note ${m.state === 'failed' ? 'is-fail' : ''}`}>{m.state === 'failed' ? ct('failed') : ct('sending')}</div>}
              </div>
            </div>
          );
        })}
        {footer}
      </div>
      {unseen > 0 && (
        <button type="button" className="ch-new-below" onClick={toBottom} data-testid="chat-new-below">{ct('new_below', { n: unseen })}</button>
      )}
    </div>
  );
}
