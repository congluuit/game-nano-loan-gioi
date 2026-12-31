// Cổng bật Người chơi ảo. Production luôn từ chối dù biến đặt sai.
import type { Env } from '../env';

/** null là được phép; chuỗi là lý do từ chối (tiếng Việt, trả trong 403). */
export function virtualBlocked(env: Pick<Env, 'ENV_NAME' | 'VIRTUAL_PLAYERS'>): string | null {
  if (env.ENV_NAME === 'production') return 'Người chơi ảo không chạy trên production';
  if (env.VIRTUAL_PLAYERS !== '1') return 'Chưa bật VIRTUAL_PLAYERS=1 cho môi trường này';
  return null;
}
