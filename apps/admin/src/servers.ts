// Bộ chọn máy chủ cho cả admin. Lựa chọn lưu localStorage (nxt-admin-server), rỗng là mọi máy chủ.
// api.ts tự gắn query server=<id> vào mọi GET /v1/admin/* (trừ servers, me); route nào lọc được thì lọc.
// App.tsx gắn key theo máy chủ cho trang đang mở nên đổi máy chủ là trang nạp lại.
import { useSyncExternalStore } from 'react';
import type { AdminServerRow, AdminServerCreateBody, AdminServerUpdateBody, AdminServersResponse, ServerOpJob, ServerOpKind, ServerOpState } from '@nxt/core';
import { adminGet, adminPost } from './api';

const KEY = 'nxt-admin-server';

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

let current = read();
const listeners = new Set<() => void>();

/** Máy chủ đang chọn; rỗng là mọi máy chủ. */
export function currentServer(): string {
  return current;
}

export function setCurrentServer(id: string): void {
  current = id;
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* trình duyệt chặn lưu trữ thì chỉ giữ trong bộ nhớ */
  }
  listeners.forEach(f => f());
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function useCurrentServer(): string {
  return useSyncExternalStore(subscribe, currentServer);
}

// Danh sách máy chủ (dùng chung cho ô chọn và trang Máy chủ)

let cache: AdminServerRow[] | null = null;
const listListeners = new Set<() => void>();

export function cachedServers(): AdminServerRow[] | null {
  return cache;
}

function setCache(list: AdminServerRow[]): void {
  cache = list;
  listListeners.forEach(f => f());
}

export function useServerList(): AdminServerRow[] | null {
  return useSyncExternalStore(f => {
    listListeners.add(f);
    return () => listListeners.delete(f);
  }, cachedServers);
}

const BASE = '/v1/admin/servers';

export const serversApi = {
  list: async () => {
    const res = await adminGet<AdminServersResponse>(BASE);
    setCache(res.servers);
    return res.servers;
  },
  create: async (b: AdminServerCreateBody) => {
    const row = await adminPost<AdminServerRow>(BASE, b);
    await serversApi.list().catch(() => undefined);
    return row;
  },
  /** Route nhận PATCH và POST; gọi POST vì CORS admin chưa cho PATCH. */
  update: async (id: string, b: AdminServerUpdateBody) => {
    const row = await adminPost<AdminServerRow>(`${BASE}/${encodeURIComponent(id)}`, b);
    await serversApi.list().catch(() => undefined);
    return row;
  }
};

/** Chữ trạng thái cho người vận hành. */
export const STATUS_NAMES: Record<AdminServerRow['status'], string> = {
  soon: 'Sắp mở',
  open: 'Mở',
  full: 'Đầy (khóa tạo mới)',
  maintenance: 'Bảo trì',
  hidden: 'Ẩn',
  merged: 'Đã gộp',
  closed: 'Đã đóng',
  wiping: 'Đang xóa sạch'
};

// Việc nền máy chủ (hợp đồng @nxt/core net-server-ops.ts; hàm gọi ở api.ts serverOpsApi)

export const OP_KIND_NAMES: Record<ServerOpKind, string> = {
  wipe: 'Xóa sạch',
  merge: 'Gộp',
  check: 'Dò rác',
  beta_reset: 'Thu lại Beta'
};

export const OP_STATE_NAMES: Record<ServerOpState, string> = {
  waiting: 'Chờ hết đệm',
  running: 'Đang chạy',
  done: 'Xong',
  leftovers: 'Còn sót',
  failed: 'Lỗi'
};

/** Lớp tag theo trạng thái việc (admin.css .tag). */
export const OP_STATE_TAG: Record<ServerOpState, string> = {
  waiting: 'warn',
  running: '',
  done: 'ok',
  leftovers: 'warn',
  failed: 'danger'
};

/** Chữ cho khóa counts runner hay đặt; khóa lạ hiện nguyên. */
export const OP_COUNT_NAMES: Record<string, string> = {
  roles: 'Nhân vật',
  objects: 'Durable Object',
  d1Rows: 'Dòng D1',
  kvKeys: 'Khóa KV',
  accounts: 'Tài khoản',
  guilds: 'Bang',
  guildsRenamed: 'Bang đổi tên',
  rolesRenamed: 'Nhân vật đổi tên',
  boards: 'Bảng xếp hạng',
  ladderSeats: 'Ghế bậc thang',
  mails: 'Thư',
  logs: 'Dòng log admin',
  rolesWiped: 'Nhân vật đã xóa',
  dmsWiped: 'Chat riêng đã xóa',
  objectsWiped: 'DO đã xóa',
  d1Deleted: 'Dòng D1 đã xóa',
  kvDeleted: 'Khóa KV đã xóa'
};

/** Việc chưa kết thúc (đang chờ đệm hay đang chạy). */
export function opRunning(j: ServerOpJob | null | undefined): boolean {
  return !!j && (j.state === 'waiting' || j.state === 'running');
}

/** Việc có đụng tới máy chủ này (nguồn hay đích gộp). */
export function opTouches(j: ServerOpJob | null | undefined, id: string): boolean {
  return !!j && (j.serverId === id || j.intoId === id);
}
