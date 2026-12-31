// Phần phễu chạy trong PlayerActor. PlayerActor gọi noteFunnel sau getState và sau mỗi lệnh thành công.
// Ghi D1 (store.ts) chạy nền qua waitUntil, không chặn phản hồi; ghi xong mới đánh dấu trong SQLite của DO (bảng funnel_mark)
// nên lỗi D1 thì lần sau thử lại, còn đã ghi thì không tốn thêm dòng: mỗi người 2 dòng mỗi ngày, 1 dòng mỗi bước tutorial.
// Bước tutorial còn ghi sự kiện tutorial_step vào Analytics Engine (analytics.ts) để xem cùng số liệu khác.
// Người chơi ảo (id v_ hoặc state.account.virtual) không vào phễu.
import type { Command, PlayerState } from '@nxt/core';
import { FTUE_DONE } from '@nxt/core';
import { track } from '../analytics';
import { skipAnalytics } from '../objects/hooks/analytics';
import type { HookEnv } from '../objects/hooks/types';
import { utcDay, writeActiveDay, writeFtueSteps } from './store';

const MAX_STEP_LEN = 64;

export interface FunnelWaiter {
  waitUntil(p: Promise<unknown>): void;
}

/** Các bước tutorial mà lệnh này đánh dấu đã tới (hàm thuần). done true thêm bước giả FTUE_DONE. */
export function ftueStepsOf(cmd: Command | null): string[] {
  if (!cmd || cmd.kind !== 'set_tutorial_step') return [];
  const out: string[] = [];
  if (typeof cmd.step === 'string' && cmd.step.length > 0 && cmd.step.length <= MAX_STEP_LEN) out.push(cmd.step);
  if (cmd.done === true) out.push(FTUE_DONE);
  return out;
}

function marked(h: HookEnv, key: string): boolean {
  return h.sql.exec<{ v: string }>('SELECT v FROM funnel_mark WHERE k = ?', key).toArray().length > 0;
}

function mark(h: HookEnv, key: string, v: string): void {
  h.sql.exec('INSERT OR REPLACE INTO funnel_mark (k, v) VALUES (?, ?)', key, v);
}

/**
 * Ghi ngày hoạt động (lần đầu trong ngày UTC) và bước tutorial mới tới. cmd null khi chỉ mở state. Không bao giờ ném lỗi.
 */
export function noteFunnel(h: HookEnv, cmd: Command | null, state: PlayerState, w: FunnelWaiter): void {
  try {
    const db = h.env.DB;
    if (!db || !h.playerId || skipAnalytics(h.playerId, state)) return;
    h.sql.exec('CREATE TABLE IF NOT EXISTS funnel_mark (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    const created = state.profile?.createdAt > 0 ? state.profile.createdAt : h.now;
    const today = utcDay(h.now);
    const dayKey = `day:${today}`;
    if (!marked(h, dayKey)) {
      w.waitUntil(writeActiveDay(db, h.playerId, created, today).then(
        () => {
          h.sql.exec("DELETE FROM funnel_mark WHERE k LIKE 'day:%'");
          mark(h, dayKey, '1');
        },
        e => console.error('funnel day', e)
      ));
    }
    const steps = ftueStepsOf(cmd).filter(s => !marked(h, `step:${s}`));
    if (steps.length > 0) {
      const minutes = Math.max(0, Math.round((h.now - created) / 60_000));
      for (const s of steps) track(h.env, { name: 'tutorial_step', playerId: h.playerId, serverId: h.serverId, tags: [s], values: [minutes] });
      w.waitUntil(writeFtueSteps(db, h.playerId, steps, h.now).then(
        () => { for (const s of steps) mark(h, `step:${s}`, String(h.now)); },
        e => console.error('funnel ftue', e)
      ));
    }
  } catch (e) {
    console.error('funnel', e);
  }
}
