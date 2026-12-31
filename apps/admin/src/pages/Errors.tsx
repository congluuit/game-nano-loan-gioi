// Trang Lỗi client gom theo stack. Route ở @nxt/core net-errors.ts:
// GET /v1/admin/errors?days=&status=, GET và PUT /v1/admin/errors/:fingerprint. Bảng nhóm sắp theo số lần, lọc trạng thái và số
// ngày, bấm một nhóm xem stack mẫu và các mẫu gần nhất, đánh dấu bỏ qua, đã sửa hoặc mở lại. Nhóm đã sửa tự mở lại khi build mới
// gặp lại lỗi (server làm). ?mock=1 dùng dữ liệu mẫu ngay trong file này (mock.ts chung không thuộc task).
import { useMemo, useState, type ReactNode } from 'react';
import type { AdminErrorDetail, AdminErrorGroup, AdminErrorList, AdminErrorSample, ErrorGroupStatus } from '@nxt/core';
import { adminGet, adminPut, mockMode } from '../api';
import { ago, fmtNum, fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

const STATUS_NAMES: Record<ErrorGroupStatus, string> = { open: 'Đang mở', ignored: 'Bỏ qua', fixed: 'Đã sửa' };
const KIND_NAMES: Record<string, string> = {
  error: 'Lỗi script',
  unhandledrejection: 'Promise',
  react: 'React',
  pixi: 'Pixi',
  net: 'Mạng'
};
const DAYS = [1, 7, 30, 90];

type Filter = ErrorGroupStatus | 'all';

export function Errors() {
  const [status, setStatus] = useState<Filter>('open');
  const [days, setDays] = useState(7);
  const [text, setText] = useState('');
  const [openFp, setOpenFp] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);
  const list = useLoad(() => api.list(days, status), [days, status]);

  const groups = useMemo(() => {
    const f = text.trim().toLowerCase();
    const all = list.data?.groups ?? [];
    return f ? all.filter(g => `${g.message} ${g.fingerprint} ${g.lastBuild} ${g.kind}`.toLowerCase().includes(f)) : all;
  }, [list.data, text]);

  const by = list.data?.byStatus;
  const total = by ? by.open + by.ignored + by.fixed : 0;

  return (
    <div className="split wide-left">
      <section className="card">
        <div className="row spread">
          <h2>Lỗi client</h2>
          <div className="row">
            <div className="seg" role="group" aria-label="Lọc trạng thái">
              {(['open', 'fixed', 'ignored', 'all'] as Filter[]).map(s => (
                <button key={s} type="button" className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
                  {s === 'all' ? 'Tất cả' : STATUS_NAMES[s]} {by ? `(${s === 'all' ? total : by[s]})` : ''}
                </button>
              ))}
            </div>
            <select value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Số ngày">
              {DAYS.map(d => (
                <option key={d} value={d}>
                  {d === 1 ? '24 giờ qua' : `${d} ngày qua`}
                </option>
              ))}
            </select>
            <input placeholder="Lọc message, build" value={text} onChange={e => setText(e.target.value)} aria-label="Lọc nhóm lỗi" />
            <button type="button" onClick={list.reload}>
              Tải lại
            </button>
          </div>
        </div>
        <p className="muted small">
          Mỗi dòng là một nhóm lỗi cùng dấu vân tay (message và vài khung stack đầu, đã bỏ hash file build và số cột). Sắp theo số lần.
          Nhóm đã sửa tự mở lại khi lỗi tới từ build khác build lúc đánh dấu.
        </p>
        <Notice value={notice} onClose={() => setNotice(null)} />
        <ErrorBox text={list.error} onRetry={list.reload} />
        {list.loading && !list.data && <Spinner />}
        {list.data && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Số lần</th>
                  <th>Người</th>
                  <th>Lỗi</th>
                  <th>Gặp cuối</th>
                  <th>Build</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {groups.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">
                      Không có nhóm lỗi nào trong {days === 1 ? '24 giờ' : `${days} ngày`} qua.
                    </td>
                  </tr>
                )}
                {groups.map(g => (
                  <tr key={g.fingerprint} className={openFp === g.fingerprint ? 'on' : ''}>
                    <td className="nowrap">
                      <b>{fmtNum(g.count)}</b>
                    </td>
                    <td>{fmtNum(g.players)}</td>
                    <td className="detail-cell">
                      <button type="button" className="link clip mono" title={g.message} onClick={() => setOpenFp(g.fingerprint)}>
                        {g.message}
                      </button>
                      <small className="muted">
                        {KIND_NAMES[g.kind] ?? g.kind}, {g.platforms.join(', ') || 'web'}
                      </small>
                    </td>
                    <td className="nowrap" title={fmtTime(g.lastSeen)}>
                      {ago(g.lastSeen)}
                    </td>
                    <td className="mono small">{g.lastBuild || 'không rõ'}</td>
                    <td>
                      <StatusTag status={g.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card list-pane">
        {openFp ? (
          <Detail
            key={openFp}
            fingerprint={openFp}
            onChanged={(g, msg) => {
              setNotice({ kind: 'ok', text: msg });
              list.setData({ ...list.data!, groups: list.data!.groups.map(x => (x.fingerprint === g.fingerprint ? g : x)) });
              list.reload();
            }}
            onError={e => setNotice(errNotice(e))}
          />
        ) : (
          <p className="muted">Bấm một dòng lỗi để xem stack và các lần gặp gần nhất.</p>
        )}
      </section>
    </div>
  );
}

function StatusTag({ status }: { status: ErrorGroupStatus }) {
  const cls = status === 'open' ? 'tag danger' : status === 'fixed' ? 'tag ok' : 'tag';
  return <span className={cls}>{STATUS_NAMES[status]}</span>;
}

function Detail({ fingerprint, onChanged, onError }: {
  fingerprint: string;
  onChanged: (g: AdminErrorGroup, msg: string) => void;
  onError: (e: unknown) => void;
}) {
  const detail = useLoad(() => api.detail(fingerprint), [fingerprint]);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [openSample, setOpenSample] = useState<number | null>(null);

  const change = async (status: ErrorGroupStatus) => {
    const g = detail.data!.group;
    const lines =
      status === 'fixed'
        ? [`Build hiện tại: ${g.lastBuild || 'không rõ'}.`, 'Lỗi này tới từ build khác thì nhóm tự mở lại.']
        : status === 'ignored'
          ? ['Nhóm vẫn đếm tiếp nhưng không hiện trong danh sách Đang mở.']
          : ['Đưa nhóm về danh sách Đang mở.'];
    if (!(await confirm({ title: `${STATUS_NAMES[status]}: ${g.message.slice(0, 80)}`, lines, okText: STATUS_NAMES[status] }))) return;
    setBusy(true);
    try {
      const ng = await api.setStatus(fingerprint, status);
      detail.setData({ ...detail.data!, group: ng });
      onChanged(ng, `Đã chuyển nhóm sang ${STATUS_NAMES[status].toLowerCase()}.`);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  if (detail.loading && !detail.data) return <Spinner />;
  if (detail.error) return <ErrorBox text={detail.error} onRetry={detail.reload} />;
  const d = detail.data;
  if (!d) return null;
  const g = d.group;
  return (
    <div className="stack">
      <div>
        <div className="row spread">
          <StatusTag status={g.status} />
          <small className="mono muted">{g.fingerprint}</small>
        </div>
        <h3 className="mono" style={{ wordBreak: 'break-word' }}>
          {g.message}
        </h3>
        <div className="row">
          {g.status !== 'fixed' && (
            <button type="button" className="primary" disabled={busy} onClick={() => void change('fixed')}>
              Đã sửa
            </button>
          )}
          {g.status !== 'ignored' && (
            <button type="button" disabled={busy} onClick={() => void change('ignored')}>
              Bỏ qua
            </button>
          )}
          {g.status !== 'open' && (
            <button type="button" disabled={busy} onClick={() => void change('open')}>
              Mở lại
            </button>
          )}
        </div>
      </div>
      <dl className="kv">
        <Kv k="Loại">{KIND_NAMES[g.kind] ?? g.kind}</Kv>
        <Kv k="Số lần">{fmtNum(g.count)}</Kv>
        <Kv k="Người gặp">{fmtNum(g.players)}</Kv>
        <Kv k="Nền tảng">{g.platforms.join(', ') || 'web'}</Kv>
        <Kv k="Lần đầu">
          {fmtTime(g.firstSeen)} <span className="mono small">{g.firstBuild || 'không rõ build'}</span>
        </Kv>
        <Kv k="Lần cuối">
          {fmtTime(g.lastSeen)} <span className="mono small">{g.lastBuild || 'không rõ build'}</span>
        </Kv>
        {g.status === 'fixed' && (
          <Kv k="Đánh dấu sửa">
            {fmtTime(g.statusAt)} ở build <span className="mono">{g.fixedBuild || 'không rõ'}</span>
          </Kv>
        )}
      </dl>
      <div className="json">
        <small className="muted">Stack mẫu (lần đầu gặp)</small>
        <pre style={{ maxHeight: 280 }}>{g.stack || 'Không có stack.'}</pre>
      </div>
      <div>
        <h4>Lần gặp gần nhất ({d.samples.length})</h4>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Lúc</th>
                <th>Người</th>
                <th>Màn</th>
                <th>Build</th>
              </tr>
            </thead>
            <tbody>
              {d.samples.map(s => (
                <SampleRow key={s.id} s={s} open={openSample === s.id} onToggle={() => setOpenSample(openSample === s.id ? null : s.id)} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Kv({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SampleRow({ s, open, onToggle }: { s: AdminErrorSample; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr>
        <td className="nowrap">
          <button type="button" className="link" onClick={onToggle} title="Xem message và stack của lần này">
            {fmtTime(s.at)}
          </button>
        </td>
        <td className="mono small">{s.player}</td>
        <td>{s.screen || 'không rõ'}</td>
        <td className="mono small">
          {s.build || 'không rõ'} {s.platform}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4} className="detail-cell">
            <pre onClick={onToggle}>{`${s.message}\n\n${s.stack || 'Không có stack.'}`}</pre>
          </td>
        </tr>
      )}
    </>
  );
}

// Gọi API (thật hoặc mẫu)

const api = {
  list: (days: number, status: Filter): Promise<AdminErrorList> =>
    mockMode() ? mock.list(days, status) : adminGet<AdminErrorList>(`/v1/admin/errors?days=${days}&status=${status}`),
  detail: (fp: string): Promise<AdminErrorDetail> =>
    mockMode() ? mock.detail(fp) : adminGet<AdminErrorDetail>(`/v1/admin/errors/${fp}`),
  setStatus: (fp: string, status: ErrorGroupStatus): Promise<AdminErrorGroup> =>
    mockMode() ? mock.setStatus(fp, status) : adminPut<AdminErrorGroup>(`/v1/admin/errors/${fp}`, { status })
};

const mock = (() => {
  const H = 3_600_000;
  const now = Date.now();
  const frames = (fn: string, file: string) =>
    `    at ${fn} (https://game.example.com/assets/${file}-B3xk9_aZ.js:1:48213)\n    at tick (https://game.example.com/assets/pixi-Cq81LmZ2.js:1:9921)\n    at Ticker._tick (https://game.example.com/assets/pixi-Cq81LmZ2.js:1:10544)`;
  const mk = (i: number, kind: AdminErrorGroup['kind'], message: string, stack: string, count: number, players: number, lastH: number, status: ErrorGroupStatus, plats: string[]): AdminErrorGroup => ({
    fingerprint: `${(0x3fa91c27 + i).toString(16)}${(0xd4e6b000 + i * 7919).toString(16)}`,
    kind, message, stack, count, players,
    firstSeen: now - (lastH + 30 + i * 11) * H,
    lastSeen: now - lastH * H,
    firstBuild: 'Dk2x8_Qa',
    lastBuild: i % 2 ? 'Dk2x8_Qa' : 'F7mq1_Zr',
    platforms: plats,
    status,
    fixedBuild: status === 'fixed' ? 'Dk2x8_Qa' : '',
    statusAt: status === 'open' ? 0 : now - 20 * H
  });
  const groups: AdminErrorGroup[] = [
    mk(1, 'error', "TypeError: Cannot read properties of undefined (reading 'hp')", `TypeError: Cannot read properties of undefined (reading 'hp')\n${frames('applyDamage', 'battle')}`, 1843, 211, 0.2, 'open', ['web', 'android']),
    mk(2, 'unhandledrejection', 'AbortError: The user aborted a request.', `AbortError: The user aborted a request.\n${frames('pullState', 'index')}`, 622, 140, 1, 'open', ['android']),
    mk(3, 'net', 'HTTP 503 POST /v1/cmd', '', 377, 96, 3, 'open', ['web', 'android', 'ios']),
    mk(4, 'pixi', 'WebGL context lost', `Error: WebGL context lost\n${frames('onContextLost', 'pixi')}`, 158, 74, 5, 'ignored', ['android']),
    mk(5, 'react', 'Minified React error #185', `Error: Minified React error #185\n${frames('throwIfInfiniteUpdateLoopDetected', 'react')}`, 64, 12, 30, 'fixed', ['web']),
    mk(6, 'error', "ReferenceError: structuredClone is not defined", `ReferenceError: structuredClone is not defined\n${frames('cloneState', 'index')}`, 21, 9, 50, 'open', ['ios'])
  ];
  const screens = ['battle', 'home', 'gacha', 'campaign', 'arena'];
  const samples = (g: AdminErrorGroup): AdminErrorSample[] =>
    Array.from({ length: Math.min(8, g.count) }, (_, i) => ({
      id: 9000 - i,
      at: g.lastSeen - i * 47 * 60_000,
      player: i % 3 ? `anon:K${(i * 7193).toString(36)}x8QaPz` : `p_4a${(i * 331).toString(16)}f1`,
      build: g.lastBuild,
      platform: g.platforms[i % g.platforms.length] ?? 'web',
      screen: screens[i % screens.length]!,
      message: g.message,
      stack: g.stack
    }));
  const wait = <T,>(v: T) => new Promise<T>(r => setTimeout(() => r(structuredClone(v)), 150));
  return {
    list(days: number, status: Filter): Promise<AdminErrorList> {
      const inWin = groups.filter(g => g.lastSeen >= Date.now() - days * 24 * H);
      const byStatus = { open: 0, ignored: 0, fixed: 0 };
      for (const g of inWin) byStatus[g.status]++;
      const out = inWin.filter(g => status === 'all' || g.status === status).sort((a, b) => b.count - a.count);
      return wait({ groups: out, byStatus, days });
    },
    detail(fp: string): Promise<AdminErrorDetail> {
      const g = groups.find(x => x.fingerprint === fp);
      if (!g) return Promise.reject(new Error('Không có nhóm lỗi này'));
      return wait({ group: g, samples: samples(g) });
    },
    setStatus(fp: string, status: ErrorGroupStatus): Promise<AdminErrorGroup> {
      const g = groups.find(x => x.fingerprint === fp);
      if (!g) return Promise.reject(new Error('Không có nhóm lỗi này'));
      g.status = status;
      g.statusAt = Date.now();
      g.fixedBuild = status === 'fixed' ? g.lastBuild : '';
      return wait(g);
    }
  };
})();
