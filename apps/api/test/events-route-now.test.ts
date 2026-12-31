// Giờ của GET /v1/events/board/:event và /v1/events/boss/:event cộng DEV_NOW_OFFSET_MS ở bản dev như
// PlayerActor.now(), để thử stunt Gỡ Quảng Cáo, Boss Sự Kiện Tết trước ngày trên wrangler dev. Staging, production giữ Date.now().
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { routeNow } from '../src/routes/events';

const env = (vars: Partial<Env>): Env => vars as Env;

describe('routeNow', () => {
  it('bản dev cộng DEV_NOW_OFFSET_MS', () => {
    const t = Date.now();
    const now = routeNow(env({ ENV_NAME: 'dev', DEV_NOW_OFFSET_MS: '86400000' }));
    expect(now - t).toBeGreaterThanOrEqual(86_400_000);
    expect(now - t).toBeLessThan(86_400_000 + 5_000);
  });

  it('staging, production bỏ qua độ lệch', () => {
    for (const name of ['staging', 'production'] as const) {
      const t = Date.now();
      expect(routeNow(env({ ENV_NAME: name, DEV_NOW_OFFSET_MS: '86400000' })) - t).toBeLessThan(5_000);
    }
  });

  it('độ lệch hỏng hay thiếu thì như giờ thật', () => {
    for (const v of ['abc', undefined]) {
      const t = Date.now();
      expect(routeNow(env({ ENV_NAME: 'dev', DEV_NOW_OFFSET_MS: v })) - t).toBeLessThan(5_000);
    }
  });
});
