// Chia nhóm thử nghiệm cho một người chơi. Luật chia ở @nxt/core net-experiments.ts (resolveVariant):
// băm playerId lần đầu, ghi D1 experiment_assignments (migration 0014), lần sau đọc lại bản đã ghi nên đổi trọng số không xáo
// người đã chia. Gọi từ GET /v1/experiments và PlayerActor (cấp gói nạp: giá Nạp Đầu theo nhóm, không tin client).
// Không bao giờ ném: lỗi D1 hay KV thì trả {} (mọi thử nghiệm là control) và ghi log.
// Chia theo nhân vật (playerId là roleId), dòng ghi kèm server_id của nhân vật (bảng roles).
import { EXPERIMENT_IDS, experimentActive, isExperimentId, resolveVariant } from '@nxt/core';
import type { ExperimentId, ExperimentVariants, StoredAssignment } from '@nxt/core';
import type { Env } from '../env';
import { roleServerSql } from '../account/roles';
import { recordVariants } from '../funnels/store';
import { readExperimentsConfig } from './config';

interface Row {
  exp: string;
  variant: string;
  round: number;
}

async function storedOf(db: D1Database, playerId: string): Promise<Map<ExperimentId, StoredAssignment>> {
  const res = await db.prepare('SELECT exp, variant, round FROM experiment_assignments WHERE player_id = ?1').bind(playerId).all<Row>();
  const out = new Map<ExperimentId, StoredAssignment>();
  for (const r of res.results ?? []) if (isExperimentId(r.exp)) out.set(r.exp, { variant: r.variant, round: Number(r.round) });
  return out;
}

/** Nhóm của người chơi ở mọi thử nghiệm đang chạy; chưa chia thì chia và ghi. */
export async function playerExperiments(env: Pick<Env, 'DB' | 'CONTENT'>, playerId: string, now = Date.now()): Promise<ExperimentVariants> {
  if (!playerId) return {};
  try {
    const config = await readExperimentsConfig(env, now);
    const active = EXPERIMENT_IDS.filter(id => experimentActive(config[id], now));
    if (active.length === 0) return {};
    const stored = await storedOf(env.DB, playerId);
    const out: ExperimentVariants = {};
    const fresh: ExperimentVariants = {};
    for (const id of active) {
      const r = resolveVariant(id, config[id], playerId, stored.get(id), now);
      if (r.variant === null) continue;
      out[id] = r.variant;
      if (r.write) fresh[id] = r.variant;
    }
    const ids = Object.keys(fresh) as ExperimentId[];
    if (ids.length > 0) {
      await env.DB.batch(ids.map(id => env.DB.prepare(
        `INSERT INTO experiment_assignments (player_id, exp, variant, round, assigned_at, server_id) VALUES (?1, ?2, ?3, ?4, ?5, ${roleServerSql('?1')}) ` +
        'ON CONFLICT (player_id, exp) DO UPDATE SET variant = excluded.variant, round = excluded.round, assigned_at = excluded.assigned_at'
      ).bind(playerId, id, fresh[id]!, config[id].round, now)));
      // Phễu (funnels) lọc FTUE, giữ chân theo nhóm ở bảng riêng; lỗi ở đó không làm hỏng việc chia.
      try {
        await recordVariants(env.DB, playerId, fresh);
      } catch (e) {
        console.error('experiments: ghi funnel_exps lỗi', e);
      }
    }
    return out;
  } catch (e) {
    console.error('experiments: chia nhóm lỗi, dùng control', e);
    return {};
  }
}

/**
 * Tag số liệu `exp:<id>=<biến thể>` của người chơi, chỉ đọc (không chia thêm): dùng khi ghi sự kiện Analytics Engine
 * (TrackEvent.exp). Người chưa chia hay thử nghiệm không chạy thì không có tag.
 */
export async function playerExperimentsReadOnly(env: Pick<Env, 'DB' | 'CONTENT'>, playerId: string, now = Date.now()): Promise<ExperimentVariants> {
  if (!playerId) return {};
  try {
    const config = await readExperimentsConfig(env, now);
    if (!EXPERIMENT_IDS.some(id => experimentActive(config[id], now))) return {};
    const stored = await storedOf(env.DB, playerId);
    const out: ExperimentVariants = {};
    for (const id of EXPERIMENT_IDS) {
      const s = stored.get(id);
      if (s && experimentActive(config[id], now) && s.round === config[id].round && config[id].variants.some(v => v.id === s.variant)) out[id] = s.variant;
    }
    return out;
  } catch (e) {
    console.error('experiments: đọc nhóm lỗi', e);
    return {};
  }
}
