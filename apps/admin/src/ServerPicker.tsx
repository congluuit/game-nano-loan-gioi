// Ô chọn máy chủ ở đầu mọi trang admin. Lựa chọn ở servers.ts (localStorage), api.ts gắn query server=.
// Mỗi trang ghi rõ đang lọc hay chưa: route nào chưa biết máy chủ thì nói thẳng là đang hiện mọi máy chủ.
import { useEffect } from 'react';
import { serverCrowd } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import { STATUS_NAMES, serversApi, setCurrentServer, useCurrentServer, useServerList } from './servers';
import './servers.css';

/**
 * Trang lọc theo máy chủ ra sao. 'filter': route đã lọc; 'form': chọn máy chủ trong form (mặc định theo bộ chọn); 'pending': route
 * chưa lọc (còn việc của task khác); 'global': việc chung.
 */
export type ServerScope = 'filter' | 'form' | 'pending' | 'global';

export const SERVER_SCOPE: Record<string, ServerScope> = {
  players: 'filter',
  audit: 'filter',
  purchases: 'filter',
  chat: 'filter',
  giftcodes: 'filter',
  metrics: 'filter',
  funnels: 'filter',
  errors: 'filter',
  beta: 'filter',
  mail: 'form',
  virtual: 'pending',
  experiments: 'global',
  events: 'global',
  weekly: 'global',
  seasons: 'global',
  flags: 'global',
  content: 'global',
  labs: 'global',
  servers: 'global'
};

/** Chấm màu theo cột trạng thái */
export function CrowdDot({ s }: { s: { status: Parameters<typeof serverCrowd>[0]['status']; capacity: number; roleCount: number } }) {
  const crowd = s.status === 'hidden' || s.status === 'merged' ? 'maintenance' : serverCrowd(s, onlineServers.busyRatio);
  return <i className={`crowd-dot ${crowd}`} aria-hidden="true" />;
}

export function ServerBar({ tab }: { tab: string }) {
  const server = useCurrentServer();
  const list = useServerList();
  const scope = SERVER_SCOPE[tab] ?? 'global';

  useEffect(() => {
    if (!list) void serversApi.list().catch(() => undefined);
  }, [list]);

  if (tab === 'servers' || tab === 'labs') return null;
  const known = list?.find(s => s.id === server);
  const label = known ? `${known.name} (${known.id})` : server;
  return (
    <div className="server-bar" role="region" aria-label="Bộ chọn máy chủ">
      <label className="server-pick">
        <span>Máy chủ</span>
        <select value={server} onChange={e => setCurrentServer(e.target.value)}>
          <option value="">Mọi máy chủ</option>
          {list?.map(s => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.id}), {STATUS_NAMES[s.status]}
            </option>
          ))}
          {server && !known && <option value={server}>{server}</option>}
        </select>
      </label>
      {known && <CrowdDot s={known} />}
      <small className={server && scope === 'pending' ? 'warn-text' : 'muted'}>
        {!server
          ? 'Đang xem dữ liệu của mọi máy chủ.'
          : scope === 'filter'
            ? `Trang này chỉ hiện dữ liệu của ${label}.`
            : scope === 'form'
              ? `Chọn máy chủ nhận ngay trong form (mặc định ${label}).`
              : scope === 'pending'
                ? 'Trang này chưa lọc được theo máy chủ, vẫn hiện mọi máy chủ.'
                : 'Trang này là việc chung của mọi máy chủ.'}
      </small>
      <a className="server-bar-link" href="#servers">
        Quản lý máy chủ
      </a>
    </div>
  );
}

/** Ô chọn máy chủ áp dụng cho một việc ghi (thư hàng loạt, giftcode): có 'Mọi máy chủ'. Mặc định theo bộ chọn đầu trang. */
export function ServerScopeSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const list = useServerList();
  useEffect(() => {
    if (!list) void serversApi.list().catch(() => undefined);
  }, [list]);
  return (
    <select id={id} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Mọi máy chủ</option>
      {list?.map(s => (
        <option key={s.id} value={s.id}>
          {s.name} ({s.id})
        </option>
      ))}
      {value && !list?.some(s => s.id === value) && <option value={value}>{value}</option>}
    </select>
  );
}

/** Chữ phạm vi máy chủ cho hộp xác nhận. */
export function scopeText(serverId: string): string {
  return serverId ? `máy chủ ${serverId}` : 'mọi máy chủ';
}
