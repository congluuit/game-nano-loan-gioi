// Bảng ghế Đấu trường bậc thang: GET /v1/arena/seats trả ArenaSeatsBoard (top bảng, quanh mình, hạng và
// kỷ lục của mình). Offline (không có VITE_API_URL, chưa có phiên) hay lỗi mạng thì trả null, màn Đấu trường dùng view.top của core.
import type { ArenaSeatRow, ArenaSeatsBoard } from '@nxt/data';
import { API_URL, apiEnabled, authHeaders } from './api';
import { currentSession } from './sync';

const TIMEOUT_MS = 12000;

const isRow = (r: unknown): r is ArenaSeatRow => {
  const x = r as Partial<ArenaSeatRow> | null;
  return !!x && typeof x.rank === 'number' && typeof x.name === 'string' && typeof x.power === 'number' && (x.kind === 'bot' || x.kind === 'player');
};

/** Kiểm hình dạng trả lời; dòng hỏng bị bỏ, thiếu khung thì null. */
export function parseSeatsBoard(data: unknown): ArenaSeatsBoard | null {
  const d = data as Partial<ArenaSeatsBoard> | null;
  if (!d || !Array.isArray(d.top) || !Array.isArray(d.around)) return null;
  const me = d.me && typeof d.me.rank === 'number' ? { rank: d.me.rank, bestRank: typeof d.me.bestRank === 'number' ? d.me.bestRank : 0 } : { rank: 0, bestRank: 0 };
  return { top: d.top.filter(isRow), around: d.around.filter(isRow), me };
}

export async function loadArenaSeats(fetchFn: typeof fetch = (i, r) => fetch(i, r)): Promise<ArenaSeatsBoard | null> {
  if (!apiEnabled()) return null;
  const s = await currentSession();
  if (!s) return null;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetchFn(`${API_URL}/v1/arena/seats`, {
      headers: { Accept: 'application/json', ...authHeaders(s, '/v1/arena/seats') }, signal: ctl?.signal
    });
    if (!res.ok) return null;
    return parseSeatsBoard(await res.json());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
