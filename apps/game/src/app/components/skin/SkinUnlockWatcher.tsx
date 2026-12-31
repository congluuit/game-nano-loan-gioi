// Màn mở skin cho mọi nguồn: skin đến qua thư, giftcode, quà Admin, server cấp (Beta mua ở server) không đi
// qua ba chỗ đã gắn SkinUnlock (màn Nạp, Pass, Thức tỉnh ở màn Tướng). Bộ canh này đặt ở App: thấy skin đã sở hữu mà chưa có dấu
// story.seen "skin_new:<id>" thì chiếu SkinUnlock khi rảnh (ngoài trận, đã xong tutorial, không có popup thưởng, không có màn mở
// skin khác đang mở). SkinUnlock tự ghi dấu đã xem lúc hiện nên ba chỗ cũ không bị chiếu lại lần hai.
// Lần đầu chạy (chưa có dấu "skin_new_init") ghi dấu cho mọi skin đang có, không chiếu: save cũ không bật một loạt màn.
import { useEffect, useMemo, useState } from 'react';
import { skinOwned } from '@nxt/core';
import { skinData } from '@nxt/data';
import { selState, useGame } from '../../store';
import { SkinUnlock, skinUnlockOpen, skinSeenId } from './SkinUnlock';

const INIT = 'skin_new_init';

export function SkinUnlockWatcher() {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const screen = useGame(s => s.screen);
  const reward = useGame(s => s.reward);
  const [cur, setCur] = useState<string | null>(null);
  const seen = state.story.seen;
  const owned = useMemo(() => skinData.skins.filter(s => skinOwned(state, s.id)).map(s => s.id), [state]);
  const pending = owned.filter(id => !seen.includes(skinSeenId(id)));
  const key = pending.join(',');
  const busy = screen === 'battle' || !state.story.tutorialDone || !!reward;

  useEffect(() => {
    if (!state.story.tutorialDone) return;
    if (!seen.includes(INIT)) {
      for (const id of owned) dispatch({ kind: 'mark_seen', id: skinSeenId(id) });
      dispatch({ kind: 'mark_seen', id: INIT });
      return;
    }
    if (cur || busy || !key) return;
    // Chờ một nhịp: chỗ vừa nhận (màn Nạp, Pass) có thể đang tự mở SkinUnlock của nó trong cùng lượt dựng.
    const t = setTimeout(() => { if (!skinUnlockOpen()) setCur(key.split(',')[0]!); }, 700);
    return () => clearTimeout(t);
  }, [key, cur, busy, seen, owned, dispatch, state.story.tutorialDone]);

  if (!cur) return null;
  return <SkinUnlock skinId={cur} onDone={() => setCur(null)} />;
}
