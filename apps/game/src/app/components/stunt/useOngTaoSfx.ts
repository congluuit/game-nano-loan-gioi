// Tiếng lễ Ông Táo (nối âm): StuntLayer gọi hook này cho mọi màn. Không sửa màn
// Sự kiện: nghe thay đổi của save trong lúc lượt lễ ong_tao chạy.
//   - vào màn Sự kiện khi lễ đang chạy: ongTaoSfx.open() (nước chảy, cá chép quẫy, khánh);
//   - Xu Cá Chép (xu_ong_tao) tăng: ongTaoSfx.coin();
//   - nhận thêm một mốc điểm ("trang báo cáo"): ongTaoSfx.page(); mốc cuối là tiễn Táo về trời: ongTaoSfx.send().
import { useEffect, useRef } from 'react';
import { activeEventsFor, defaultContent } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { ongTaoSfx } from '../../../audio';
import { gameNow, useGame } from '../../store';
import type { Screen } from '../../store';

export const ONG_TAO = 'ong_tao';
export const ONG_TAO_COIN = 'xu_ong_tao';

/** Lượt lễ Ông Táo đang chạy (def.holiday ong_tao), null khi không. */
export function ongTaoRun(state: PlayerState, now: number) {
  return activeEventsFor(state, now, defaultContent()).find(r => (r.def as { holiday?: string }).holiday === ONG_TAO) ?? null;
}

/** Âm cần phát khi save đổi từ trước sang sau (thuần, test dùng). */
export function ongTaoCues(before: PlayerState, after: PlayerState, eventId: string, milestones: number): ('coin' | 'page' | 'send')[] {
  const out: ('coin' | 'page' | 'send')[] = [];
  if ((after.items[ONG_TAO_COIN] ?? 0) > (before.items[ONG_TAO_COIN] ?? 0)) out.push('coin');
  const was = before.events[eventId]?.claimed ?? [];
  const now = after.events[eventId]?.claimed ?? [];
  const fresh = now.filter(i => !was.includes(i));
  if (fresh.length) out.push(milestones > 0 && fresh.includes(milestones - 1) ? 'send' : 'page');
  return out;
}

export function useOngTaoSfx(screen: Screen) {
  const state = useGame(s => s.state);
  const prev = useRef(state);
  const run = ongTaoRun(state, gameNow());
  const id = run?.def.id ?? null;

  useEffect(() => {
    if (screen === 'events' && id) ongTaoSfx.open();
  }, [screen, id]);

  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!run || before === state) return;
    for (const c of ongTaoCues(before, state, run.def.id, run.def.points?.milestones?.length ?? 0)) ongTaoSfx[c]();
  }, [state]);
}
