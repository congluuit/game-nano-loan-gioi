// Worker tối thiểu cho auth.test.ts: route /v1/auth và một route sau requireSession, không kéo PlayerActor, KV.
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { authRoutes, requireSession } from '../src/auth';

const app = new Hono<AppEnv>();
app.route('/v1/auth', authRoutes);
app.use('/v1/whoami', requireSession);
app.get('/v1/whoami', c => c.json({ playerId: c.var.playerId }));

export default app;
