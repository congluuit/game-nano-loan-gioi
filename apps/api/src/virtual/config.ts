// Cấu hình lịch tự chạy của người ảo ở KV VIRTUAL_CONFIG_KEY. Thiếu hay hỏng thì
// lấy virtualData.defaults; số kẹp trong khoảng route admin nhận (chatPerHour 0 đến 120, arenaPerDay 0 đến 10).
import { VIRTUAL_CONFIG_KEY } from '@nxt/core';
import type { VirtualConfig } from '@nxt/core';
import { virtualData } from '@nxt/data';
import type { Env } from '../env';

const clampInt = (v: unknown, lo: number, hi: number, dflt: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : dflt;

export function cleanVirtualConfig(raw: Partial<VirtualConfig> | null | undefined): VirtualConfig {
  const d = virtualData.defaults;
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : d.enabled,
    chatPerHour: clampInt(raw?.chatPerHour, 0, 120, d.chatPerHour),
    arenaPerDay: clampInt(raw?.arenaPerDay, 0, 10, d.arenaPerDay)
  };
}

export async function readVirtualConfig(env: Env): Promise<VirtualConfig> {
  let raw: Partial<VirtualConfig> | null = null;
  try {
    raw = await env.CONTENT.get<Partial<VirtualConfig>>(VIRTUAL_CONFIG_KEY, 'json');
  } catch (e) {
    console.error(`virtual config hỏng: ${e instanceof Error ? e.message : String(e)}`);
  }
  return cleanVirtualConfig(raw);
}

export async function writeVirtualConfig(env: Env, c: VirtualConfig): Promise<VirtualConfig> {
  const clean = cleanVirtualConfig(c);
  await env.CONTENT.put(VIRTUAL_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}
