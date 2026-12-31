// Phần dùng chung của màn Chat: chữ, giờ, chân dung người nói, thẻ đính kèm (tướng, đội, clip, bang).
// Chữ ở packages/data/src/text/chat.vi.json, đọc qua t('chat.<khóa>').
import { useEffect, useState } from 'react';
import type { ChatAttach, ChatMessage } from '@nxt/core';
import { content } from '@nxt/data';
import { t } from '../../../i18n';
import { short } from '../kit';
import { FitText } from '../FitText';
import { JadeButton } from '../GameButtons';
import { Portrait } from '../Portrait';
import { FramedPortrait } from '../../screens/Profile';
import { GuildBadge } from '../guild/common';

/** Chữ màn Chat. */
export const ct = (key: string, vars?: Record<string, string | number>) => t(`chat.${key}`, vars);

/** Giờ:phút; khác ngày thì thêm ngày/tháng. */
export function stamp(at: number, now = Date.now()): string {
  const d = new Date(at);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const n = new Date(now);
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return hm;
  return `${hm} ${d.getDate()}/${d.getMonth() + 1}`;
}

/** Tướng làm chân dung: avatar của tin nếu là tướng có thật, không thì Lữ Bố. */
export function avatarHero(id?: string): string {
  return id && content.heroes[id] ? id : 'lu_bo';
}

/** Chân dung người nói: có khung thì đóng khung (khung ở profile.json), không thì ô chân dung tròn. */
export function Face({ avatar, frame, size = 34 }: { avatar?: string; frame?: string; size?: number }) {
  if (frame) return <FramedPortrait heroId={avatarHero(avatar)} frame={frame} size={size} className="ch-face" />;
  return <Portrait heroId={avatarHero(avatar)} className="ch-face rounded-full border-2" style={{ width: size }} />;
}

/** Một dòng tóm tắt đính kèm (danh sách hội thoại, bóng chat). */
export function attachLabel(a: ChatAttach): string {
  switch (a.kind) {
    case 'hero': return `${ct('attach_menu.hero')}: ${content.heroes[a.heroId]?.name ?? a.heroId}`;
    case 'team': return ct('attach_menu.team');
    case 'clip': return ct('attach_menu.clip');
    case 'guild': return a.name;
  }
}

/** Dòng xem trước của một tin (danh sách hội thoại). */
export function previewText(m?: ChatMessage): string {
  if (!m) return ct('dm.no_last');
  if (m.kind === 'sticker' || m.sticker) return ct('composer.sticker');
  return m.text || (m.attach ? attachLabel(m.attach) : '');
}

/** Tên trận pháp theo id. */
function formationName(id?: string): string {
  if (!id) return '';
  return content.formations.find(f => f.id === id)?.name ?? '';
}

export interface JoinState { inGuild: boolean; stage: number; applied: Set<string>; onJoin: (a: Extract<ChatAttach, { kind: 'guild' }>) => void; busy: boolean }

/** Thẻ đính kèm trong bong bóng tin. */
/** mine: tin của mình (thẻ bang của mình thì không có nút Xin vào). */
export function AttachCard({ a, join, onClip, mine }: { a: ChatAttach; join?: JoinState; onClip?: () => void; mine?: boolean }) {
  if (a.kind === 'hero') {
    const h = content.heroes[a.heroId];
    return (
      <div className="ch-att ch-att-hero" data-testid="chat-att-hero">
        <Portrait heroId={avatarHero(a.heroId)} className="w-11 shrink-0 rounded-lg border-2" />
        <span className="min-w-0 flex-1">
          <FitText className="text-[13px] font-extrabold leading-tight" min={10}>{h?.name ?? a.heroId}</FitText>
          <span className="ch-att-meta">
            <span className="num">{ct('card.level', { n: a.level })}</span>
            <span className="num">{ct('card.star', { n: a.star })}</span>
            {a.awakened && <span className="ch-att-tag">Thức tỉnh</span>}
          </span>
          <span className="ch-att-meta">{ct('card.power')} <b className="num">{short(a.power)}</b></span>
        </span>
      </div>
    );
  }
  if (a.kind === 'team') {
    const fname = formationName(a.formation);
    return (
      <div className="ch-att ch-att-team" data-testid="chat-att-team">
        <div className="ch-att-row">
          {a.units.slice(0, 5).map(u => (
            <Portrait key={`${u.heroId}-${u.cell}`} heroId={avatarHero(u.heroId)} className="ch-att-unit rounded-md border-2">
              <span className="ch-att-lv num">{u.level}</span>
            </Portrait>
          ))}
        </div>
        <div className="ch-att-meta mt-1">
          <span>{fname || ct('card.team')}</span>
          <span>{ct('card.power')} <b className="num">{short(a.power)}</b></span>
        </div>
      </div>
    );
  }
  if (a.kind === 'clip') {
    return (
      <button type="button" className="ch-att ch-att-clip" onClick={onClip} data-testid="chat-att-clip">
        <span className="ch-clip-film" aria-hidden="true"><span className="ch-clip-play" /></span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-[12px] font-extrabold">{ct('card.clip')}</span>
          {a.caption && <span className="block text-[12px] font-semibold leading-snug opacity-90">{a.caption}</span>}
        </span>
      </button>
    );
  }
  const applied = !!join?.applied.has(a.guildId);
  const tooLow = !!join && join.stage < a.minStage;
  return (
    <div className="ch-att ch-att-guild" data-testid={`chat-att-guild-${a.guildId}`}>
      <GuildBadge id={a.badge || 'but_long'} size={44} />
      <span className="min-w-0 flex-1">
        <FitText className="font-brush text-[15px] leading-tight" min={11}>{a.name}</FitText>
        <span className="ch-att-meta">
          <span className="num">{ct('card.members', { n: a.members })}</span>
          <span className="num">{ct('card.min_stage', { n: a.minStage })}</span>
        </span>
      </span>
      {join && !mine && (
        <JadeButton size="sm" className="ch-join" data-testid={`chat-join-${a.guildId}`}
          disabled={applied || join.inGuild || tooLow || join.busy} onClick={() => join.onJoin(a)}>
          {applied ? ct('card.joined') : join.inGuild ? ct('card.in_guild') : tooLow ? ct('card.need_stage', { n: a.minStage }) : ct('card.join')}
        </JadeButton>
      )}
    </div>
  );
}

/** Đếm lùi theo giây tới mốc at (0 khi đã qua). Vẽ lại mỗi giây khi còn chờ. */
export function useCountdown(at: number): number {
  const [, setTick] = useState(0);
  const left = Math.max(0, Math.ceil((at - Date.now()) / 1000));
  const on = left > 0;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(id);
  }, [on]);
  return left;
}
