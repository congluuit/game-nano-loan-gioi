// Nhiều máy chủ..json. Kiểu dây ở @nxt/core net-servers.ts.
import data from './servers.json';
import type { RewardEntry } from '../items';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Đặc quyền của một máy chủ (servers.perks_json). Máy chủ chính thức để trống. */
export interface ServerPerks {
  /** Chế độ Beta (nạp và quảng cáo một bấm) bật riêng cho máy chủ này. */
  beta?: boolean;
  /** Quà khởi đầu khi tạo nhân vật (system_grant grantId `srv:<id>:welcome`). */
  welcome?: RewardEntry[];
  /** Admin đè số tuần Banner Tuần khóa UR của máy chủ này (serverUrOpenAt). Thiếu thì theo servers.json. */
  urOpenWeeks?: number;
}

/** Số liệu việc nền gộp, xóa sạch máy chủ (servers.json ops, nghĩa từng số ở $comment). */
export interface ServerOpsData {
  waitMs: number;
  roleBatch: number;
  objectBatch: number;
  keepJobs: number;
  maxRetries: number;
  retryMs: number;
  /** Ngày game YYYY-MM-DD. */
  legacyFrom: string;
}

export interface OnlineServersData {
  defaultCapacity: number;
  /** Tỉ lệ nhân vật trên sức chứa từ đó trở lên là Đông. */
  busyRatio: number;
  registryCacheMs: number;
  roleCacheMs: number;
  newDays: number;
  /** Số tuần đầu của máy chủ mới Banner Tuần chỉ có SSR tăng tỷ lệ (UR khóa), tính từ giờ mở. */
  urOpenWeeks: number;
  /** Vận hành gộp, xóa sạch máy chủ (ServerOpsActor ở apps/api). */
  ops: ServerOpsData;
  alpha: { id: string; name: string; worldId: string; capacity: number; urOpenWeeks: number; perks: ServerPerks };
}

export const onlineServers = data as unknown as OnlineServersData;

/**
 * Mốc (ms) Banner Tuần của máy chủ bắt đầu ra UR. Số tuần: perks.urOpenWeeks (admin đè), không có thì alpha.urOpenWeeks cho Alpha,
 * còn lại urOpenWeeks. Mốc = (openAt > 0 ? openAt : createdAt) + tuần x 7 ngày. Số tuần hỏng hay âm tính là 0 (không khóa).
 */
export function serverUrOpenAt(
  s: { id: string; openAt: number; createdAt: number; perks: ServerPerks },
  d: OnlineServersData = onlineServers
): number {
  const raw = s.perks?.urOpenWeeks ?? (s.id === d.alpha.id ? d.alpha.urOpenWeeks : d.urOpenWeeks);
  const weeks = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0;
  const base = s.openAt > 0 ? s.openAt : s.createdAt;
  return base + weeks * WEEK_MS;
}
