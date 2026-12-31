// Truy vấn D1 roles dùng chung giữa route (servers/routes.ts), hook nhân vật (objects/hooks/role.ts) và người chơi ảo (virtual/**).
// Không import Hono hay better-auth để PlayerActor và test chỉ dựng DO kéo vào nhẹ.
import { roleNameKey } from '@nxt/core';
import type { Env } from '../env';

/** Tên (đã qua roleNameKey) đã thuộc nhân vật khác trong cụm worldId chưa. */
export async function nameTakenIn(env: Env, worldId: string, key: string, exceptRoleId: string): Promise<boolean> {
  if (!key) return false;
  const row = await env.DB.prepare('SELECT 1 AS x FROM roles WHERE world_id = ?1 AND name_key = ?2 AND role_id <> ?3 LIMIT 1')
    .bind(worldId, key, exceptRoleId).first();
  return !!row;
}

const isUnique = (e: unknown): boolean => /UNIQUE/i.test(e instanceof Error ? e.message : String(e));

/** Tên và name_key của nhân vật trước khi giữ tên mới (để trả lại khi lệnh đổi tên bị từ chối). */
export interface NameHold {
  name: string;
  key: string;
}

/**
 * Giữ tên cho nhân vật trước khi core chạy lệnh đổi tên (hook role prepare): ghi name, name_key vào roles bằng một câu UPDATE.
 * UNIQUE roles_world_name chặn khi nhân vật khác trong cụm đã giữ tên đó (kể cả hai người đặt cùng lúc: D1 chạy lần lượt, người
 * sau vấp UNIQUE), trả 'taken'. Giữ được thì trả tên cũ để nhả lại; không có dòng roles thì null (gọi nameTakenIn như cũ).
 */
export async function holdRoleName(env: Env, roleId: string, name: string): Promise<NameHold | 'taken' | null> {
  const key = roleNameKey(name);
  if (!key) return null;
  const prev = await env.DB.prepare('SELECT name, name_key FROM roles WHERE role_id = ?1').bind(roleId).first<{ name: string; name_key: string }>();
  if (!prev) return null;
  try {
    await env.DB.prepare('UPDATE roles SET name = ?2, name_key = ?3 WHERE role_id = ?1').bind(roleId, name, key).run();
  } catch (e) {
    if (isUnique(e)) return 'taken';
    throw e;
  }
  return { name: prev.name, key: prev.name_key };
}

/**
 * Nhả tên đã giữ (lệnh đổi tên bị core từ chối): trả tên cũ, chỉ khi dòng còn giữ đúng heldKey. Tên cũ vừa bị người khác lấy
 * mất trong lúc chờ thì để name_key rỗng (người chơi đặt lại ở lần đổi tên sau).
 */
export async function releaseRoleName(env: Env, roleId: string, heldKey: string, prev: NameHold): Promise<void> {
  const sql = 'UPDATE roles SET name = ?2, name_key = ?3 WHERE role_id = ?1 AND name_key = ?4';
  try {
    await env.DB.prepare(sql).bind(roleId, prev.name, prev.key, heldKey).run();
  } catch (e) {
    if (!isUnique(e)) throw e;
    await env.DB.prepare(sql).bind(roleId, prev.name, '', heldKey).run();
  }
}

export interface RoleSnapshot {
  name: string;
  stage: number;
  power: number;
  tutorialDone: boolean;
  /** Có thì ghi last_seen_at (lệnh của người chơi); thiếu là lệnh hệ thống, giữ nguyên. */
  seenAt?: number;
}

/**
 * Ghi bản chụp nhân vật vào roles. name_key theo roleNameKey; tên đã có người khác trong cụm thì vẫn ghi tên nhưng bỏ name_key và
 * trả false. Từ lệnh đổi tên giữ tên trước (holdRoleName) nên nhánh này chỉ còn cho dữ liệu cũ lệch. Không có dòng roles (nhân vật dev cũ chưa có dòng) thì không làm gì.
 */
export async function writeRoleSnapshot(env: Env, roleId: string, s: RoleSnapshot): Promise<boolean> {
  const seen = s.seenAt ?? null;
  const sql = `UPDATE roles SET name = ?2, name_key = ?3, stage = ?4, power = ?5, tutorial_done = ?6,
      last_seen_at = COALESCE(?7, last_seen_at) WHERE role_id = ?1`;
  const args = [roleId, s.name, roleNameKey(s.name), s.stage, s.power, s.tutorialDone ? 1 : 0, seen] as const;
  try {
    await env.DB.prepare(sql).bind(...args).run();
    return true;
  } catch (e) {
    if (!isUnique(e)) throw e;
    await env.DB.prepare(sql).bind(args[0], args[1], '', args[3], args[4], args[5], args[6]).run();
    return false;
  }
}
