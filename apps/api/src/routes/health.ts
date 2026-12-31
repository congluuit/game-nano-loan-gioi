import { Hono } from 'hono';
import type { AppEnv } from '../env';

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get('/health', c => c.json({ ok: true, env: c.env.ENV_NAME, sha: c.env.BUILD_SHA ?? '', time: Date.now() }));
