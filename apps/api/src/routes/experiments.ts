// Thử nghiệm A/B. Hợp đồng ở @nxt/core net-experiments.ts.
// experimentRoutes: GET /v1/experiments (index.ts gắn requireSession, banCheck) -> ExperimentsResponse, chia nhóm nếu chưa chia.
// adminExperimentRoutes (đã qua adminCors, requireAdmin):
//   GET /v1/admin/experiments  -> AdminExperimentsView
//   PUT /v1/admin/experiments  ExperimentsOverride -> AdminExperimentsView   ({} là bỏ bản KV, về data). Ghi admin_audit.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { EXPERIMENT_IDS, checkExperimentsOverride, experimentActive, experimentDefaults, mergeExperiments } from '@nxt/core';
import type { AdminExperimentsView, ExperimentsResponse } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { errorJson } from './errors';
import { writeAudit } from '../admin/audit';
import { playerExperiments } from '../experiments/assign';
import { readExperimentsOverride, writeExperimentsOverride } from '../experiments/config';

export const experimentRoutes = new Hono<AppEnv>();

experimentRoutes.get('/experiments', async c => {
  const body: ExperimentsResponse = { variants: await playerExperiments(c.env, c.var.playerId) };
  c.header('Cache-Control', 'private, no-store');
  return c.json(body);
});

export const adminExperimentRoutes = new Hono<AppEnv>();

interface CountRow {
  exp: string;
  round: number;
  variant: string;
  n: number;
}

/** Bản admin xem: luôn đọc KV mới nhất (không qua cache của người chơi). */
export async function adminExperimentsView(env: Pick<Env, 'DB' | 'CONTENT'>, now = Date.now()): Promise<AdminExperimentsView> {
  const base = experimentDefaults();
  const over = await readExperimentsOverride(env, false);
  const config = mergeExperiments(base, over);
  let rows: CountRow[] = [];
  try {
    const res = await env.DB.prepare('SELECT exp, round, variant, COUNT(*) AS n FROM experiment_assignments GROUP BY exp, round, variant').all<CountRow>();
    rows = res.results ?? [];
  } catch (e) {
    console.error('experiments: đếm nhóm lỗi', e);
  }
  return {
    at: now,
    experiments: EXPERIMENT_IDS.map(id => {
      const def = config[id];
      const counts: Record<string, number> = Object.fromEntries(def.variants.map(v => [v.id, 0]));
      for (const r of rows) if (r.exp === id && Number(r.round) === def.round) counts[r.variant] = (counts[r.variant] ?? 0) + Number(r.n);
      return { id, def, base: base[id], overridden: !!over?.[id], active: experimentActive(def, now), counts };
    })
  };
}

adminExperimentRoutes.get('/admin/experiments', async c => c.json(await adminExperimentsView(c.env)));

adminExperimentRoutes.put('/admin/experiments', async (c: Context<AppEnv>) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return errorJson(c, 400, 'Thân yêu cầu không phải JSON');
  }
  const r = checkExperimentsOverride(raw);
  if (!r.ok) return errorJson(c, 400, r.error);
  await writeExperimentsOverride(c.env, r.value);
  await writeAudit(c.env.DB, c.var.adminEmail ?? 'unknown', 'experiments', '', r.value);
  return c.json(await adminExperimentsView(c.env));
});
