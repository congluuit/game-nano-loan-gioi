// Cấu hình thử nghiệm A/B (giữ apps/api/src/experiments/**): data (@nxt/data online/experiments.json)
// đè bởi KV `live:experiments` (admin ghi). Đọc cho người chơi thì giữ trong isolate KEEP_MS và dùng cacheTtl của KV, nên admin
// đổi trọng số thì người mới vào nhóm mới sau tối đa khoảng một phút, không cần deploy. Admin đọc bản mới nhất.
// Bản KV hỏng (không qua checkExperimentsOverride) coi như không có, ghi log.
import { EXPERIMENTS_KV_KEY, checkExperimentsOverride, experimentDefaults, mergeExperiments } from '@nxt/core';
import type { ExperimentsConfig, ExperimentsOverride } from '@nxt/core';
import type { Env } from '../env';

const KEEP_MS = 30_000;
const KV_TTL_SEC = 30;

let cache: { at: number; config: ExperimentsConfig } | null = null;

/** Bản KV đã kiểm (null khi chưa có hoặc hỏng). */
export async function readExperimentsOverride(env: Pick<Env, 'CONTENT'>, cached: boolean): Promise<ExperimentsOverride | null> {
  const raw = await env.CONTENT.get(EXPERIMENTS_KV_KEY, cached ? { cacheTtl: KV_TTL_SEC } : undefined);
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error('live:experiments không phải JSON');
    return null;
  }
  const r = checkExperimentsOverride(parsed);
  if (!r.ok) {
    console.error(`live:experiments hỏng: ${r.error}`);
    return null;
  }
  return r.value;
}

/** Cấu hình đang dùng. Lỗi đọc KV thì dùng bản isolate đang giữ, chưa có thì data. */
export async function readExperimentsConfig(env: Pick<Env, 'CONTENT'>, now = Date.now()): Promise<ExperimentsConfig> {
  if (cache && now - cache.at < KEEP_MS) return cache.config;
  let config: ExperimentsConfig;
  try {
    config = mergeExperiments(experimentDefaults(), await readExperimentsOverride(env, true));
  } catch (e) {
    console.error('live:experiments đọc lỗi', e);
    config = cache?.config ?? experimentDefaults();
  }
  cache = { at: now, config };
  return config;
}

/** Admin vừa ghi: bỏ bản giữ trong isolate này (isolate khác hết hạn sau KEEP_MS). */
export function forgetExperimentsConfig(): void {
  cache = null;
}

/** Ghi bản KV (đã kiểm). Rỗng thì xóa khóa, về data. */
export async function writeExperimentsOverride(env: Pick<Env, 'CONTENT'>, value: ExperimentsOverride): Promise<void> {
  if (Object.keys(value).length === 0) await env.CONTENT.delete(EXPERIMENTS_KV_KEY);
  else await env.CONTENT.put(EXPERIMENTS_KV_KEY, JSON.stringify(value));
  forgetExperimentsConfig();
}
