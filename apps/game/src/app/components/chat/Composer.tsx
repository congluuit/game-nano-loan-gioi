// Ô soạn tin: đếm ký tự, đồng hồ chờ (cooldown hay retryAt của server), báo đang bị cấm chat (muteUntil),
// nút Kèm (thẻ tướng, đội hình, clip), sticker bang (bộ), khung xem trước đính kèm có nút Bỏ. Tin trống mà có đính
// kèm thì gửi câu mặc định theo loại đính kèm.
// data-testid: chat-input, chat-send, chat-count, chat-wait, chat-muted, chat-readonly, chat-attach-open, chat-attach-menu,
// chat-attach-hero, chat-attach-team, chat-attach-clip, chat-hero-pick, chat-hero-<id>, chat-attach-preview, chat-attach-remove,
// chat-sticker-open, chat-stickers, chat-sticker-<id>.
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ChatAttach } from '@nxt/core';
import { content } from '@nxt/data';
import { heroPower, lineupInput, selState, useGame } from '../../store';
import { Button, Dialog, Modal, short, uiSfx } from '../kit';
import { FitText } from '../FitText';
import { JadeButton } from '../GameButtons';
import { Portrait } from '../Portrait';
import { StickerButtons } from './StickerButtons';
import { AttachCard, ct, useCountdown } from './common';
import { teamAttach } from './share';

export function Composer({ placeholder, maxLen, online, nextAt, muteUntil, attach, setAttach, onSend, canAttach = true, extra, toast }: {
  placeholder: string;
  maxLen: number;
  online: boolean;
  nextAt: number;
  muteUntil: number;
  attach: ChatAttach | null;
  setAttach: (a: ChatAttach | null) => void;
  /** Gửi chữ (kèm đính kèm) hay sticker; false là chưa nối được. */
  onSend: (msg: { text?: string; sticker?: string; attach?: ChatAttach }) => boolean;
  canAttach?: boolean;
  /** Nút thêm ở hàng trên ô soạn (Đăng tin tuyển). */
  extra?: ReactNode;
  toast: (s: string) => void;
}) {
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [pick, setPick] = useState(false);
  const [stickers, setStickers] = useState(false);
  const wait = useCountdown(nextAt);
  const muteLeft = useCountdown(muteUntil);
  const len = [...text].length;

  if (muteLeft > 0) {
    const d = new Date(muteUntil);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${d.getDate()}/${d.getMonth() + 1}`;
    return <div className="ch-muted" data-testid="chat-muted">{ct('composer.muted', { time })}</div>;
  }

  const send = () => {
    const t = text.trim();
    if ((!t && !attach) || wait > 0 || !online) return;
    const body = t || ct(`default_text.${attach!.kind}`);
    if (!onSend({ text: body, ...(attach ? { attach } : {}) })) { toast(ct('composer.no_conn')); return; }
    setText('');
    setAttach(null);
  };
  const sendSticker = (id: string) => {
    uiSfx();
    if (wait > 0) return;
    if (!onSend({ sticker: id })) { toast(ct('composer.no_conn')); return; }
    setStickers(false);
  };
  const blocked = wait > 0 || !online;

  return (
    <div className="ch-compose">
      {extra}
      {attach && (
        <div className="ch-att-preview" data-testid="chat-attach-preview">
          <div className="min-w-0 flex-1"><AttachCard a={attach} /></div>
          <button type="button" className="ch-att-x" onClick={() => { uiSfx('back'); setAttach(null); }} data-sfx="none" data-testid="chat-attach-remove">{ct('composer.remove')}</button>
        </div>
      )}
      {stickers && (
        <div className="gd-sticker-panel ch-stickers" data-testid="chat-stickers">
          <StickerButtons onPick={sendSticker} disabled={blocked} />
        </div>
      )}
      <form className="ch-input-row" onSubmit={e => { e.preventDefault(); send(); }}>
        {canAttach && (
          <button type="button" className="ch-tool" onClick={() => { uiSfx(); setMenu(true); setStickers(false); }} data-sfx="none" data-testid="chat-attach-open">{ct('composer.attach')}</button>
        )}
        <button type="button" className={`ch-tool ${stickers ? 'is-on' : ''}`} onClick={() => { uiSfx(); setStickers(v => !v); }} data-sfx="none" data-testid="chat-sticker-open">{ct('composer.sticker')}</button>
        <span className="ch-field">
          <input value={text} onChange={e => setText([...e.target.value].slice(0, maxLen).join(''))} placeholder={placeholder}
            enterKeyHint="send" data-testid="chat-input" />
          <span className={`ch-count num ${len >= maxLen ? 'is-full' : len >= maxLen * 0.85 ? 'is-near' : ''}`} data-testid="chat-count">{len}/{maxLen}</span>
        </span>
        <JadeButton type="submit" size="sm" className="ch-send" disabled={blocked || (!text.trim() && !attach)} data-testid={wait > 0 ? 'chat-wait' : 'chat-send'}>
          {wait > 0 ? <span className="num">{wait}s</span> : ct('composer.send')}
        </JadeButton>
      </form>
      {wait > 0 && <div className="ch-wait-note">{ct('composer.wait', { s: wait })}</div>}

      {menu && <AttachMenu onClose={() => setMenu(false)} onHero={() => { setMenu(false); setPick(true); }} toast={toast}
        onTeam={a => { setAttach(a); setMenu(false); }} />}
      {pick && <HeroPick onClose={() => setPick(false)} onPick={a => { setAttach(a); setPick(false); }} />}
    </div>
  );
}

function AttachMenu({ onClose, onHero, onTeam, toast }: { onClose: () => void; onHero: () => void; onTeam: (a: ChatAttach) => void; toast: (s: string) => void }) {
  const state = useGame(selState);
  const team = () => {
    const units = lineupInput(state);
    if (!units.length) { toast(ct('attach_menu.no_team')); return; }
    onTeam(teamAttach(units));
  };
  return (
    <Modal onClose={onClose} testId="chat-attach-menu">
      <Dialog title={ct('attach_menu.title')} actions={<Button className="flex-1" sfx="back" onClick={onClose}>{ct('attach_menu.close')}</Button>}>
        <div className="flex flex-col gap-1.5">
          <button type="button" className="ch-menu-item" onClick={onHero} data-testid="chat-attach-hero">
            <b>{ct('attach_menu.hero')}</b><span>{ct('attach_menu.hero_sub')}</span>
          </button>
          <button type="button" className="ch-menu-item" onClick={team} data-testid="chat-attach-team">
            <b>{ct('attach_menu.team')}</b><span>{ct('attach_menu.team_sub')}</span>
          </button>
          <div className="ch-menu-item is-note" data-testid="chat-attach-clip">
            <b>{ct('attach_menu.clip')}</b><span>{ct('attach_menu.clip_sub')}</span>
          </div>
        </div>
      </Dialog>
    </Modal>
  );
}

/** Đính kèm thẻ tướng của mình: cấp, sao, thức tỉnh, lực chiến tính một mình. */
export function heroAttach(heroId: string, state = useGame.getState().state): Extract<ChatAttach, { kind: 'hero' }> | null {
  const h = state.heroes[heroId];
  if (!h) return null;
  return { kind: 'hero', heroId, star: h.star, level: h.level, power: Math.round(heroPower(state, heroId)), ...(h.awakened ? { awakened: true } : {}) };
}

function HeroPick({ onClose, onPick }: { onClose: () => void; onPick: (a: ChatAttach) => void }) {
  const state = useGame(selState);
  const list = useMemo(() => Object.keys(state.heroes).filter(id => content.heroes[id])
    .map(id => ({ id, power: heroPower(state, id) })).sort((a, b) => b.power - a.power).slice(0, 40), [state]);
  return (
    <Modal onClose={onClose} testId="chat-hero-pick">
      <Dialog title={ct('hero_pick.title')} actions={<Button className="flex-1" sfx="back" onClick={onClose}>{ct('hero_pick.close')}</Button>}>
        <div className="ch-hero-grid no-scrollbar">
          {list.map(({ id, power }) => (
            <button key={id} type="button" className="ch-hero-cell" onClick={() => { const a = heroAttach(id, state); if (a) onPick(a); }} data-testid={`chat-hero-${id}`}>
              <Portrait heroId={id} className="w-full rounded-lg border-2" />
              <FitText className="text-[11px] font-extrabold leading-tight" min={8}>{content.heroes[id]!.name}</FitText>
              <span className="num text-[10px] font-bold text-muted">{short(power)}</span>
            </button>
          ))}
        </div>
      </Dialog>
    </Modal>
  );
}
