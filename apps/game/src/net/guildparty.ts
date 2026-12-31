// Kết nối phòng Liên Hoan Bang. Vé POST /v1/guild/party/ticket rồi WebSocket, giao thức ở @nxt/core party/room.ts.
// Rớt mạng thì tự nối lại; server gửi lại đúng trạng thái đang chạy nên client không giữ gì. Đóng mã 4001 là đã rời bang.
// Bản dev: ?mockparty=1|fast|idle|short|offline chạy phòng giả tại máy (guildparty-mock.ts); ?partydev=1 xin server mở buổi thử.
import type { PartyClientMsg, PartyServerMsg, PartyTicket, PartyView } from '@nxt/core';
import { API_URL, apiEnabled, authHeaders } from './api';
import { currentSession, NEED_NET, NET_FAIL } from './sync';

export type PartyStatus = 'connecting' | 'online' | 'offline' | 'out';

export interface PartyHandlers {
  onView: (v: PartyView) => void;
  onCount: (here: number, answered: number, n: number) => void;
  onAck: (n: number, pick: number) => void;
  /** error rỗng là chỉ rớt kết nối, đang nối lại. */
  onStatus: (s: PartyStatus, error: string) => void;
  onError: (error: string) => void;
}

export interface PartyConn {
  answer: (n: number, pick: number) => boolean;
  retry: () => void;
  close: () => void;
}

const BACKOFF = [1000, 2000, 4000, 8000, 15000];
const PING_MS = 25000;
const CLOSE_EVICTED = 4001;

export function partyMockMode(): string {
  if (!import.meta.env.DEV) return '';
  try {
    const q = new URLSearchParams(location.search).get('mockparty');
    if (q !== null) sessionStorage.setItem('nxt-mockparty', q);
    const v = sessionStorage.getItem('nxt-mockparty') ?? '';
    return v === '0' ? '' : v;
  } catch { return ''; }
}

export function partyOnline(): boolean {
  const m = partyMockMode();
  return m ? m !== 'offline' : apiEnabled();
}

async function post<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string; out: boolean }> {
  const s = await currentSession();
  if (!s) return { ok: false, error: NEED_NET, out: false };
  try {
    const res = await fetch(API_URL + path, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders(s, path) }, body: JSON.stringify(body), signal: AbortSignal.timeout(12000)
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (res.ok && data) return { ok: true, data };
    return { ok: false, error: data?.error || NET_FAIL, out: res.status === 403 };
  } catch {
    return { ok: false, error: NET_FAIL, out: false };
  }
}

export function dispatchPartyMsg(raw: unknown, h: PartyHandlers): void {
  let m: PartyServerMsg;
  try { m = JSON.parse(String(raw)) as PartyServerMsg; } catch { return; }
  if (m.t === 'state') h.onView(m.view);
  else if (m.t === 'count') h.onCount(m.here, m.answered, m.n);
  else if (m.t === 'ack') h.onAck(m.n, m.pick);
  else if (m.t === 'error') h.onError(m.error);
}

export function openPartyRoom(h: PartyHandlers): PartyConn {
  if (import.meta.env.DEV && partyMockMode()) {
    let conn: PartyConn | null = null;
    let closed = false;
    h.onStatus('connecting', '');
    void import('./guildparty-mock').then(m => { if (!closed) conn = m.openMockParty(h, partyMockMode()); });
    return { answer: (n, p) => conn?.answer(n, p) ?? false, retry: () => conn?.retry(), close: () => { closed = true; conn?.close(); } };
  }

  let ws: WebSocket | null = null;
  let closed = false;
  let busy = false;
  let devAsked = false;
  let attempt = 0;
  let timer = 0;
  let ping = 0;

  const later = (error: string) => {
    if (closed) return;
    h.onStatus('offline', error);
    timer = window.setTimeout(() => void connect(), BACKOFF[Math.min(attempt++, BACKOFF.length - 1)]);
  };

  async function connect(): Promise<void> {
    if (closed || ws || busy) return;
    busy = true;
    h.onStatus('connecting', '');
    const t = await post<PartyTicket>('/v1/guild/party/ticket', {});
    busy = false;
    if (closed) return;
    if (!t.ok) {
      if (t.out) h.onStatus('out', t.error);
      else later(t.error);
      return;
    }
    const sock = new WebSocket(t.data.url);
    ws = sock;
    sock.onopen = () => {
      attempt = 0;
      h.onStatus('online', '');
      ping = window.setInterval(() => { if (sock.readyState === WebSocket.OPEN) sock.send('{"t":"ping"}'); }, PING_MS);
      if (import.meta.env.DEV && !devAsked && new URLSearchParams(location.search).has('partydev')) {
        devAsked = true;
        void post('/v1/guild/party/dev', { extras: 5 }).then(r => { if (!r.ok) h.onError(r.error); });
      }
    };
    sock.onmessage = e => dispatchPartyMsg(e.data, h);
    sock.onclose = e => {
      window.clearInterval(ping);
      if (ws !== sock) return;
      ws = null;
      if (e.code === CLOSE_EVICTED) { h.onStatus('out', ''); return; }
      later('');
    };
  }

  void connect();
  return {
    answer: (n, pick) => {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ t: 'answer', n, pick } satisfies PartyClientMsg));
      return true;
    },
    retry: () => { window.clearTimeout(timer); attempt = 0; void connect(); },
    close: () => {
      closed = true;
      window.clearTimeout(timer);
      window.clearInterval(ping);
      const s = ws;
      ws = null;
      s?.close();
    }
  };
}
