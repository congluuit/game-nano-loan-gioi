// Hook nhân vật (8).  Truy vấn D1 ở servers/roles.ts.
//   prepare: name_start, set_profile có name: giữ tên trước khi core chạy (servers/roles.ts holdRoleName: ghi name, name_key vào
//            dòng roles, UNIQUE roles_world_name chặn). Tên đã có nhân vật khác trong cụm, kể cả hai người đặt cùng lúc (người ghi
//            sau vấp UNIQUE), thì trả { nameTaken: true }: core từ chối bằng NAME_TAKEN_ERROR, người chơi chọn tên khác. Không có
//            dòng roles (nhân vật dev cũ) thì chỉ tra trùng như trước. Tên giữ nguyên (chỉ đổi hoa thường của chính mình) thì không tra.
//   reject:  lệnh đổi tên đã giữ tên mà core từ chối (đã đặt tên rồi, thiếu kim cương...) thì nhả tên, trả tên cũ (releaseRoleName).
//   publish: đồng bộ bản chụp nhân vật vào D1 roles (name, name_key, stage, power, tutorial_done, last_seen_at), thưa: tên, ải,
//            tutorial đổi thì ghi ngay; còn lại (lực chiến, last_seen) tối đa một lần mỗi SYNC_EVERY_MS, và chỉ với lệnh của người chơi.
//            Vân tay lần ghi cuối ở bảng role_pub trong SQLite của PlayerActor. Tên lệch dòng roles của người khác (dữ liệu cũ) thì
//            ghi tên không kèm name_key và log.
// Worker không có D1 (test cũ dựng PlayerActor riêng) thì bỏ qua.
import { arenaPower, defaultContent, roleNameKey } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { holdRoleName, nameTakenIn, releaseRoleName, writeRoleSnapshot } from '../../servers/roles';
import type { NameHold } from '../../servers/roles';
import type { CmdHook, HookEnv } from './types';

/** Lực chiến và lần chơi cuối ghi D1 không dày hơn chừng này. */
export const SYNC_EVERY_MS = 10 * 60_000;

/** Lệnh hệ thống: không tính là người chơi online. */
const SYSTEM_KINDS = new Set<string>([
  'system_mail', 'arena_defended', 'system_grant', 'guild_sync', 'friend_heart_in', 'grant_product', 'role_init', 'merge_rename', 'market_robbed', 'market_watched', 'dorm_watered', 'dorm_stuck'
]);

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;

interface RolePub {
  name: string;
  stage: number;
  tut: number;
  at: number;
}

function readPub(sql: SqlStorage): RolePub | null {
  sql.exec('CREATE TABLE IF NOT EXISTS role_pub (id INTEGER PRIMARY KEY, name TEXT NOT NULL, stage INTEGER NOT NULL, tut INTEGER NOT NULL, at INTEGER NOT NULL)');
  return sql.exec<{ name: string; stage: number; tut: number; at: number }>('SELECT name, stage, tut, at FROM role_pub WHERE id = 1').toArray()[0] ?? null;
}

function writePub(sql: SqlStorage, p: RolePub): void {
  sql.exec('INSERT OR REPLACE INTO role_pub (id, name, stage, tut, at) VALUES (1, ?, ?, ?, ?)', p.name, p.stage, p.tut, p.at);
}

function powerOf(state: PlayerState): number {
  try {
    return arenaPower(state, defaultContent());
  } catch {
    return 0;
  }
}

/** Tên đã giữ ở prepare của từng lệnh (cùng object lệnh tới publish hay reject), để nhả khi core từ chối. */
const held = new WeakMap<object, { key: string; prev: NameHold }>();

/** Tên mới cần tra trùng của lệnh (undefined là lệnh không đổi tên). */
export function nameOfCmd(cmd: { kind: string; name?: unknown }): string | undefined {
  if (cmd.kind !== 'name_start' && cmd.kind !== 'set_profile') return undefined;
  return typeof cmd.name === 'string' ? cmd.name : undefined;
}

export const roleHook: CmdHook = {
  name: 'role',

  async prepare(cmd, state, h) {
    if (!hasDb(h)) return undefined;
    const name = nameOfCmd(cmd as { kind: string; name?: unknown });
    if (name === undefined) return undefined;
    const key = roleNameKey(name);
    if (!key || key === roleNameKey(state.profile.name ?? '')) return undefined;
    const hold = await holdRoleName(h.env, h.playerId, name);
    if (hold === 'taken') return { nameTaken: true };
    if (hold) {
      held.set(cmd, { key, prev: hold });
      return undefined;
    }
    return (await nameTakenIn(h.env, h.worldId, key, h.playerId)) ? { nameTaken: true } : undefined;
  },

  async reject(cmd, _state, _error, h) {
    const x = held.get(cmd);
    if (!x) return;
    held.delete(cmd);
    await releaseRoleName(h.env, h.playerId, x.key, x.prev);
  },

  async publish(cmd, _before, after, _result, h) {
    held.delete(cmd);
    if (!hasDb(h)) return;
    const system = SYSTEM_KINDS.has(cmd.kind);
    const prev = readPub(h.sql);
    const name = after.profile.name ?? '';
    const stage = after.campaign.cleared ?? 0;
    const tut = after.story.tutorialDone ? 1 : 0;
    const changed = !prev || prev.name !== name || prev.stage !== stage || prev.tut !== tut;
    const due = !system && (!prev || h.now - prev.at >= SYNC_EVERY_MS);
    if (!changed && !due) return;
    const ok = await writeRoleSnapshot(h.env, h.playerId, {
      name, stage, power: powerOf(after), tutorialDone: !!tut, ...(system ? {} : { seenAt: h.now })
    });
    if (!ok) console.warn(`role ${h.playerId}: tên "${name}" đã có người khác trong cụm "${h.worldId}", bỏ name_key`);
    writePub(h.sql, { name, stage, tut, at: system ? (prev?.at ?? 0) : h.now });
  }
};
