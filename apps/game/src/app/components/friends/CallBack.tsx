// Nút Gọi đi làm lại cho bạn bè, người cùng bang vắng từ 7 ngày. Không gọi được thì không hiện.
// data-testid: cb-call-<id>.
import { useState } from 'react';
import { comebackAway, comebackCalls, defaultContent } from '@nxt/core';
import { t } from '../../../i18n';
import { gameNow, selState, useGame } from '../../store';
import { Button } from '../kit';

export function CallBackButton({ id, name, lastSeen, toast, block }: { id: string; name: string; lastSeen: number; toast: (s: string) => void; block?: boolean }) {
  const state = useGame(selState);
  const [busy, setBusy] = useState(false);
  const now = gameNow();
  if (!comebackAway(lastSeen, now)) return null;
  const calls = comebackCalls(state, now, defaultContent());
  const sent = calls.waiting.includes(id);
  const call = async () => {
    setBusy(true);
    const r = await useGame.getState().dispatchAsync({ kind: 'comeback_call', to: id });
    setBusy(false);
    toast(r.ok ? t('comeback.call.done', { name }) : r.error);
  };
  return (
    <Button tone="ngoc" size="sm" block={block} disabled={sent || busy || calls.left <= 0} onClick={() => void call()} data-testid={`cb-call-${id}`}>
      {sent ? t('comeback.call.sent') : t('comeback.call.button')}
    </Button>
  );
}

/** Câu giải thích và số lượt gọi còn trong tuần, chỉ hiện khi danh sách có người gọi được. */
export function CallBackHint({ seen }: { seen: number[] }) {
  const state = useGame(selState);
  const now = gameNow();
  if (!seen.some(x => comebackAway(x, now))) return null;
  return <p className="fr-hint mt-2">{t('comeback.call.hint')} {t('comeback.call.left', { n: comebackCalls(state, now, defaultContent()).left })}.</p>;
}
