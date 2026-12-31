// Phần dùng chung của màn Bạn bè: chữ, giờ online, ảnh đại diện, thẻ người chơi, chạy lệnh friend_*.
// Chữ ở packages/data/src/text/friends.vi.json, đọc qua t('friends.<khóa>').
import type { ReactNode } from 'react';
import type { Command } from '@nxt/core';
import { content } from '@nxt/data';
import type { FriendCard, Reward } from '@nxt/data';
import { t } from '../../../i18n';
import { fmt, short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { useGame } from '../../store';

/** Chữ màn Bạn bè. */
export const ft = (key: string, vars?: Record<string, string | number>) => t(`friends.${key}`, vars);

/** "Đang online", "5 phút trước", "3 giờ trước", "2 ngày trước". */
export function seenText(lastSeen: number, now: number): string {
  const min = Math.max(0, Math.floor((now - lastSeen) / 60000));
  if (min < 5) return ft('list.online_now');
  if (min < 60) return ft('list.seen_min', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return ft('list.seen_hour', { n: h });
  return ft('list.seen_day', { n: Math.floor(h / 24) });
}

/** Ảnh đại diện: chân dung tướng người đó chọn; chưa có thì tướng trợ giúp đầu, không thì Lữ Bố. */
export function avatarOf(c: FriendCard): string {
  const pick = [c.avatar, c.helpers[0]?.heroId].find(id => !!id && !!content.heroes[id]);
  return pick ?? 'lu_bo';
}

/** Một dòng người chơi trên đá mực: chân dung, tên, lực chiến, ải, dòng phụ; nút bên phải. */
export function PlayerRow({ card, sub, right, onOpen, dim, testId }: {
  card: FriendCard; sub?: ReactNode; right?: ReactNode; onOpen?: () => void; dim?: boolean; testId?: string;
}) {
  return (
    <div className={`fr-row ${dim ? 'is-dim' : ''}`} data-testid={testId}>
      <button type="button" className="fr-row-main" onClick={onOpen} disabled={!onOpen} data-sfx={onOpen ? undefined : 'none'}>
        <Portrait heroId={avatarOf(card)} className="fr-avatar w-11 rounded-full border-2" />
        <span className="min-w-0 flex-1">
          <FitText className="text-[14px] font-extrabold leading-tight">{card.name}</FitText>
          <span className="fr-meta">
            <span><b className="num">{short(card.power)}</b> {ft('list.power')}</span>
            {card.stage > 0 && <span className="num">{ft('list.stage', { n: fmt(card.stage) })}</span>}
          </span>
          {sub && <span className="fr-sub">{sub}</span>}
        </span>
      </button>
      {right && <span className="flex shrink-0 items-center gap-1.5">{right}</span>}
    </div>
  );
}

/** Chạy lệnh friend_* của core qua store (online đi /v1/cmd). Trả lỗi hay null. */
export async function runFriendCmd(cmd: Command): Promise<{ error: string | null; reward: Reward }> {
  const r = await useGame.getState().dispatchAsync(cmd);
  return r.ok ? { error: null, reward: r.result.reward } : { error: r.error, reward: [] };
}
