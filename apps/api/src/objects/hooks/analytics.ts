// Hook của task analytics: ghi sự kiện phía server vào Workers Analytics Engine sau lệnh (quy ước cột ở
// ../../analytics.ts). Không bao giờ ném lỗi, không gọi mạng (writeDataPoint không chờ).
//   publish: session_day (lần đầu trong ngày), stage_clear, gacha, purchase. Đọc result.events nên đúng cho cả win_stage
//            lẫn submit_battle chế độ chiến dịch (cùng phát stage_cleared).
//   reject:  session_day, battle_reject với lệnh trận.
// Mở state (GET /v1/state) không đi qua hook: bước ghép gọi noteSessionDay(h, state, 'state') trong PlayerActor.getState.
// Người chơi ảo (id v_ hoặc state.account.virtual) không ghi gì (skipAnalytics).
// Mọi điểm đo kèm máy chủ của nhân vật (h.serverId, cột blob9 ở analytics.ts).
import { isVirtualId } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import { track } from '../../analytics';
import type { CmdHook, HookEnv } from './types';

/** Lệnh trận: bị từ chối thì ghi battle_reject (dấu hiệu gian lận hoặc lệch phiên bản). */
const BATTLE_CMDS = new Set<string>([
  'start_battle', 'submit_battle', 'win_stage', 'elite_win', 'tower_win', 'dungeon_win', 'gate_submit', 'boss_submit',
  'arena_submit', 'puzzle_submit', 'battle_end'
]);

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Người chơi ảo không tính vào số liệu (Analytics Engine, phễu, doanh thu). */
export function skipAnalytics(playerId: string, state: Pick<PlayerState, 'account'> | null | undefined): boolean {
  return isVirtualId(playerId) || !!state?.account?.virtual;
}

/**
 * Ghi session_day nếu hôm nay (UTC) PlayerActor này chưa ghi. Nhớ ngày trong bảng SQLite riêng của hook.
 * Trả true khi vừa ghi. via: 'state' (mở game), 'cmd' (lệnh đầu ngày khi state còn trong bộ nhớ client).
 */
export function noteSessionDay(h: HookEnv, state: PlayerState | null, via: 'state' | 'cmd'): boolean {
  if (!h.env.ANALYTICS || skipAnalytics(h.playerId, state)) return false;
  try {
    h.sql.exec('CREATE TABLE IF NOT EXISTS analytics_mark (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    const today = dayOf(h.now);
    const row = h.sql.exec<{ v: string }>("SELECT v FROM analytics_mark WHERE k = 'day'").toArray()[0];
    if (row?.v === today) return false;
    h.sql.exec("INSERT OR REPLACE INTO analytics_mark (k, v) VALUES ('day', ?)", today);
    const created = state?.profile?.createdAt ?? 0;
    const days = created > 0 ? Math.max(0, Math.floor((h.now - created) / 86_400_000)) : 0;
    track(h.env, { name: 'session_day', playerId: h.playerId, serverId: h.serverId, tags: [via], values: [days] });
    return true;
  } catch (e) {
    console.error('analytics session_day', e);
    return false;
  }
}

/** Sự kiện server của một lệnh thành công (hàm thuần trên dữ liệu lệnh, xuất để test). */
export function serverEventsOf(cmd: Command, result: CmdResult): Array<{ name: string; tags: string[]; values: number[] }> {
  const out: Array<{ name: string; tags: string[]; values: number[] }> = [];
  for (const e of result.events ?? []) {
    const t = e.tags ?? {};
    if (e.type === 'stage_cleared') {
      out.push({ name: 'stage_clear', tags: [t['first'] === true ? '1' : '0', String(t['chapter'] ?? '')], values: [Number(t['stage']) || 0] });
    } else if (e.type === 'product_bought') {
      const first = result.meta?.['first'] === true ? '1' : '0';
      out.push({ name: 'purchase', tags: [String(t['product'] ?? ''), String(t['kind'] ?? ''), first], values: [Number(t['price']) || 0] });
    }
  }
  if (cmd.kind === 'gacha_pull') {
    const pulls = result.gacha ?? [];
    const ssr = pulls.filter(p => p.rarity === 'SSR').length;
    const sr = pulls.filter(p => p.rarity === 'SR').length;
    out.push({ name: 'gacha', tags: [cmd.banner, cmd.pay ?? 'gem'], values: [pulls.length || cmd.count, ssr, sr] });
  }
  return out;
}

export const analyticsHook: CmdHook = {
  name: 'analytics',
  async publish(cmd, _before, after, result, h) {
    if (!h.env.ANALYTICS || skipAnalytics(h.playerId, after)) return;
    noteSessionDay(h, after, 'cmd');
    for (const e of serverEventsOf(cmd, result)) track(h.env, { ...e, playerId: h.playerId, serverId: h.serverId });
  },
  async reject(cmd, state, error, h) {
    if (!h.env.ANALYTICS || skipAnalytics(h.playerId, state)) return;
    noteSessionDay(h, state, 'cmd');
    if (BATTLE_CMDS.has(cmd.kind)) {
      track(h.env, { name: 'battle_reject', playerId: h.playerId, serverId: h.serverId, tags: [cmd.kind, String(error).slice(0, 64)], values: [] });
    }
  }
};
