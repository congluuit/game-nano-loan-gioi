// Hook Đua Top và Boss Sự Kiện (logic ở apps/api/src/events/**).
//   prepare: event_boss_fight, event_boss_claim của sự kiện có boss: điền ctx.ext.eventBoss[event] = { run, pct } (phần trăm máu
//            chung đã mất của cụm). Đánh thì lượt đang chạy (tạo dòng máu chung nếu chưa có); nhận mốc thì lượt của tiến độ trong
//            state (khóa id, rồi id~prev), ưu tiên tiến độ chưa nhận mốc index. Lỗi D1 thì không có ext: core từ chối nhận mốc.
//   publish: (1) mọi lệnh làm đổi điểm (EventProgress.points) của lượt đang chạy có board: gửi điểm mới lên bảng của lượt
//            (SeasonLeaderboard `[<cụm>/]ev:<id>@<ngày>`), kèm hồ sơ và đội chiến dịch như các bảng khác.
//            event_boss_fight, event_boss_sweep thành công: cộng result.meta.damage vào máu chung của lượt (meta.run).
//            Sự kiện có boss.shared 'points' (Gỡ Quảng Cáo) đang chạy mà điểm của lượt vừa tăng: gửi điểm mới vào
//            pointsEventBoss (máu chung trừ phần điểm tăng, chống cộng đôi ở D1); lượt đánh boss của sự kiện này không cộng damage.
//   Nhận mốc của sự kiện shared 'points': lượt của tiến độ có điểm (không cần đã đánh boss).
// Đăng ký: thêm eventsHook vào HOOKS của hooks/index.ts, trước analyticsHook.
import { activeEventsFor, defaultContent } from '@nxt/core';
import type { Command, EventProgress, GameContent, PlayerState } from '@nxt/core';
import { ensureEventBoss, hitEventBoss, pointsEventBoss, readEventBoss, sharedOf } from '../../events/boss';
import { eventBoardStub, hasBoard } from '../../events/board';
import { boardEntryOf } from './leaderboard';
import type { CmdHook } from './types';

const PREV = '~prev';

/**
 * Tiến độ có Boss Sự Kiện của sự kiện id để nhận mốc index: khóa id rồi id~prev, ưu tiên cái chưa nhận mốc đó. byPoints (
 * boss.shared 'points'): tiến độ có điểm thay cho tiến độ đã đánh boss.
 */
export function claimRunOf(state: PlayerState, id: string, index: unknown, byPoints = false): string | null {
  const list = [state.events[id], state.events[`${id}${PREV}`]]
    .filter((p): p is EventProgress => (byPoints ? !!p && p.points > 0 : !!p?.boss));
  const open = list.find(p => !(p.boss?.claimed ?? []).includes(index as number));
  return (open ?? list[0])?.run ?? null;
}

/** Điểm của lượt run sự kiện id trong state (khóa id hay id~prev đúng lượt), 0 khi không có. */
const pointsOf = (s: PlayerState, id: string, run: string): number => {
  for (const p of [s.events?.[id], s.events?.[`${id}${PREV}`]]) if (p && p.run === run) return p.points;
  return 0;
};

/** Lượt đang chạy có boss.shared 'points' mà điểm vừa tăng sau lệnh: điểm mới của lượt. */
export function pointsSharedOf(before: PlayerState, after: PlayerState, now: number, content: GameContent): { event: string; run: string; points: number }[] {
  const out: { event: string; run: string; points: number }[] = [];
  for (const r of activeEventsFor(after, now, content)) {
    if (sharedOf(r.def) !== 'points') continue;
    const pts = pointsOf(after, r.def.id, r.run);
    if (pts > pointsOf(before, r.def.id, r.run)) out.push({ event: r.def.id, run: r.run, points: pts });
  }
  return out;
}

/** Những lượt cần gửi điểm sau lệnh: sự kiện có board đang chạy mà điểm của lượt vừa đổi. */
export function boardSubmitsOf(before: PlayerState, after: PlayerState, now: number, content: GameContent): { event: string; run: string; points: number }[] {
  const changed: { event: string; run: string; points: number }[] = [];
  for (const [id, p] of Object.entries(after.events ?? {})) {
    if (id.includes('~') || !p || !(p.points > 0)) continue;
    const b = before.events?.[id];
    if (b && b.run === p.run && b.points === p.points) continue;
    changed.push({ event: id, run: p.run, points: p.points });
  }
  if (!changed.length) return [];
  const live = activeEventsFor(after, now, content);
  return changed.filter(c => live.some(r => r.def.id === c.event && r.run === c.run && hasBoard(r.def)));
}

const bossDefOf = (content: GameContent, id: unknown) =>
  typeof id === 'string' ? content.events.events.find(e => e.id === id && !!e.boss) : undefined;

/** Hook với nguồn nội dung getContent (test truyền nội dung có sự kiện dựng sẵn). */
export function makeEventsHook(getContent: () => GameContent = defaultContent): CmdHook {
  return {
    name: 'events',

    async prepare(cmd: Command, state, h) {
      if (cmd.kind !== 'event_boss_fight' && cmd.kind !== 'event_boss_sweep' && cmd.kind !== 'event_boss_claim') return undefined;
      if (!h.env.DB) return undefined;
      const content = getContent();
      const def = bossDefOf(content, cmd.event);
      if (!def) return undefined;
      if (cmd.kind === 'event_boss_fight' || cmd.kind === 'event_boss_sweep') {
        const r = activeEventsFor(state, h.now, content).find(x => x.def.id === def.id);
        if (!r) return undefined;
        const st = await ensureEventBoss(h.env, h.worldId, def, r.run, h.now);
        return { eventBoss: { [def.id]: { run: r.run, pct: st.pct } } };
      }
      const run = claimRunOf(state, def.id, cmd.index, sharedOf(def) === 'points');
      if (!run) return undefined;
      const st = await readEventBoss(h.env, h.worldId, def.id, run);
      return { eventBoss: { [def.id]: { run, pct: st?.pct ?? 0 } } };
    },

    async publish(cmd, before, after, result, h) {
      const content = getContent();
      for (const s of boardSubmitsOf(before, after, h.now, content)) {
        await eventBoardStub(h.env, s.event, s.run, h.worldId).submit(boardEntryOf(after, h.playerId, s.points, 'campaign', h.now));
      }
      if (!h.env.DB) return;
      for (const s of pointsSharedOf(before, after, h.now, content)) {
        const def = bossDefOf(content, s.event);
        if (def) await pointsEventBoss(h.env, h.worldId, def, s.run, h.playerId, s.points, h.now);
      }
      // event_boss_sweep cộng tổng sát thương các lượt (meta.damage) như một lượt đánh.
      if (cmd.kind !== 'event_boss_fight' && cmd.kind !== 'event_boss_sweep') return;
      const m = result.meta ?? {};
      const def = bossDefOf(content, m['event']);
      if (sharedOf(def) === 'points') return;
      const run = m['run'];
      const damage = Number(m['damage']);
      if (!def || typeof run !== 'string' || !Number.isFinite(damage) || damage < 0) return;
      await hitEventBoss(h.env, h.worldId, def, run, h.playerId, damage, h.now);
    }
  };
}

export const eventsHook: CmdHook = makeEventsHook();
