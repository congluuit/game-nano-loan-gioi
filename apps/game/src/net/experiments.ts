// Nhóm thử nghiệm A/B của người chơi. Hợp đồng ở @nxt/core net-experiments.ts.
// loadExperiments hỏi GET /v1/experiments (cần phiên; App gọi lúc mở app sau khi có phiên, cạnh loadLive). Bản nhận
// được nhớ ở localStorage để lần mở sau khi mất mạng vẫn cùng nhóm. Không có backend, chưa tải được hay thử nghiệm không có
// trong bản đã nhận thì mọi thử nghiệm là 'control'. Nhóm chỉ để hiện (tutorial, chữ giá Nạp Đầu); giá thật server quyết.
import { CONTROL_VARIANT, checkExperimentVariants, experimentTags } from '@nxt/core';
import type { ExperimentId, ExperimentVariants } from '@nxt/core';
import { API_URL, apiEnabled, authHeaders } from './api';
import { currentSession } from './sync';

export const EXPERIMENTS_KEY = 'nxt-experiments';
const TIMEOUT_MS = 8000;

function readStored(): ExperimentVariants {
  if (!apiEnabled()) return {};
  try {
    const s = localStorage.getItem(EXPERIMENTS_KEY);
    return s ? checkExperimentVariants(JSON.parse(s)) : {};
  } catch {
    return {};
  }
}

let current: ExperimentVariants = readStored();
const listeners = new Set<(v: ExperimentVariants) => void>();

/** Đặt nhóm (từ server, hoặc test). Báo người nghe khi đổi. */
export function setExperiments(raw: unknown): ExperimentVariants {
  const next = checkExperimentVariants(raw);
  const changed = JSON.stringify(next) !== JSON.stringify(current);
  current = next;
  try { localStorage.setItem(EXPERIMENTS_KEY, JSON.stringify(next)); } catch { /* đầy bộ nhớ thì thôi */ }
  if (changed) for (const fn of listeners) fn(next);
  return next;
}

/** Hỏi server; lỗi mạng hay chưa có phiên thì giữ bản đang có. */
export async function loadExperiments(fetchFn: typeof fetch = fetch): Promise<void> {
  if (!apiEnabled()) return;
  const s = await currentSession();
  if (!s) return;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(`${API_URL}/v1/experiments`, { headers: { Accept: 'application/json', ...authHeaders(s, '/v1/experiments') }, signal: ctl.signal });
    if (!res.ok) return;
    const body = (await res.json()) as { variants?: unknown };
    setExperiments(body?.variants);
  } catch {
    /* giữ bản cũ */
  } finally {
    clearTimeout(timer);
  }
}

export function variantOf(id: ExperimentId): string {
  return current[id] ?? CONTROL_VARIANT;
}

/** Nhóm đang tham gia (để đưa vào topupView qua ext, hoặc gắn số liệu). */
export function experimentVariants(): ExperimentVariants {
  return current;
}

/** Tag số liệu `exp:<id>=<biến thể>` của người chơi này. */
export function experimentTagList(): string[] {
  return experimentTags(current);
}

/** Nghe khi nhóm đổi (tải xong lần đầu). Trả hàm hủy. */
export function onExperiments(fn: (v: ExperimentVariants) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
