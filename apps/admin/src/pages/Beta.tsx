// Trang Beta test. Bật tắt chế độ Beta, số Kim Cương khởi đầu mỗi tài khoản, cấp thêm
// Kim Cương thẳng vào kho cho một hoặc nhiều người chơi. Hợp đồng ở @nxt/core net-beta.ts (GET, PUT /v1/admin/beta,
// POST /v1/admin/beta/grant). ?mock=1 dùng dữ liệu mẫu trong file này (mock.ts chung không thuộc task).
// Thu lại Beta theo máy chủ: khung Beta theo máy chủ liệt kê máy chủ đang Beta và bật nhờ đâu (cờ riêng, đặc
// quyền, cờ chung), đồ Beta còn không; nút "Tắt Beta và xóa dữ liệu chơi thử" mở khung xem trước, ô chọn xóa cả log admin, gõ id
// máy chủ, theo dõi việc nền; xong việc máy chủ đóng hẳn
// (GET /v1/admin/beta/servers, GET và POST /v1/admin/beta/:server/off, tiến độ ở /v1/admin/server-ops/:jobId như trang Máy chủ).
import { useEffect, useRef, useState } from 'react';
import type {
  AdminBetaBody,
  AdminBetaGrantBody,
  AdminBetaGrantResponse,
  AdminBetaResetBody,
  AdminBetaServerRow,
  AdminBetaServersResponse,
  AdminBetaView,
  BetaResetPreview,
  BetaSource,
  ServerOpJob
} from '@nxt/core';
import { onlineBeta, onlineServers } from '@nxt/data';
import { adminGet, adminPost, adminPut, mockMode, serverOpsApi } from '../api';
import { fmtNum, fmtTime } from '../format';
import { ErrorBox, Field, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';
import { STATUS_NAMES, opRunning, useCurrentServer } from '../servers';
import { OpCard, TypeId } from './Servers';

const PATH = '/v1/admin/beta';
const GRANT_PATH = '/v1/admin/beta/grant';
const SERVERS_PATH = '/v1/admin/beta/servers';
const offPath = (id: string) => `/v1/admin/beta/${encodeURIComponent(id)}/off`;
const POLL_MS = 2000;

// Dữ liệu mẫu (admin ?mock=1)

const MOCK_PLAYERS = new Set(['u_an', 'u_binh', 'u_chi', 'dev_thu']);
let mockView: AdminBetaView = { enabled: true, startGems: onlineBeta.startGems, welcomed: 128, purchases: 342, at: Date.now() };

async function mockPut(body: AdminBetaBody): Promise<AdminBetaView> {
  mockView = { ...mockView, enabled: body.enabled, ...(body.startGems === undefined ? {} : { startGems: body.startGems }), at: Date.now() };
  return mockView;
}

async function mockGrant(body: AdminBetaGrantBody): Promise<AdminBetaGrantResponse> {
  const failed = body.playerIds.filter(id => !MOCK_PLAYERS.has(id)).map(playerId => ({ playerId, error: 'Không có người chơi này' }));
  return { granted: body.playerIds.length - failed.length, failed };
}

let mockServers: AdminBetaServerRow[] = [
  { id: 'alpha', name: 'Alpha Test', status: 'open', worldId: '', enabled: true, source: 'perks', roles: 412, welcomed: 0, betaPurchases: 980, resetting: false },
  { id: 's1', name: 'Sơn Thủy 1', status: 'open', worldId: 's1', enabled: true, source: 'global', roles: 128, welcomed: 120, betaPurchases: 342, resetting: false },
  { id: 's2', name: 'Sơn Thủy 2', status: 'open', worldId: 's2', enabled: false, source: 'server', roles: 40, welcomed: 31, betaPurchases: 12, resetting: false }
];

function mockPreview(id: string): BetaResetPreview {
  const r = mockServers.find(x => x.id === id) ?? mockServers[0]!;
  return {
    serverId: r.id, name: r.name, status: r.status, worldId: r.worldId, level: 'world', enabled: r.enabled, source: r.source,
    roles: Math.max(0, r.roles - 20), virtual: Math.min(20, r.roles), accounts: Math.max(0, r.roles - 22), guilds: 6, welcomed: r.welcomed,
    betaPurchases: r.betaPurchases, realPurchases: 0, blockers: [], warnings: ['Xong việc máy chủ đóng hẳn: không ai vào được, không tạo nhân vật mới được. Người chơi sang máy chủ khác đang mở.'], ok: true
  };
}

function mockReset(id: string, dropLogs: boolean): ServerOpJob {
  const now = Date.now();
  mockServers = mockServers.filter(x => x.id !== id);
  return {
    id: `beta_reset_${id}_${now.toString(36)}`, kind: 'beta_reset', serverId: id, intoId: '', state: 'done', phase: 'close', phaseLabel: 'Đóng máy chủ',
    step: 12, steps: 12, done: 1, total: 1, counts: { roles: 108, rolesWiped: 108, d1Rows: 0, kvKeys: 0, objects: 0 }, opts: { level: 'world', dropLogs },
    errors: [], leftovers: [], actor: 'mock@test', startedAt: now - 70_000, updatedAt: now, runAt: 0, finishedAt: now
  };
}

const load = () => (mockMode() ? Promise.resolve({ ...mockView, at: Date.now() }) : adminGet<AdminBetaView>(PATH));
const loadServers = () =>
  mockMode() ? Promise.resolve<AdminBetaServersResponse>({ global: mockView.enabled, servers: mockServers, at: Date.now() }) : adminGet<AdminBetaServersResponse>(SERVERS_PATH);
const loadPreview = (id: string) => (mockMode() ? Promise.resolve(mockPreview(id)) : adminGet<BetaResetPreview>(offPath(id)));
const startReset = (id: string, body: AdminBetaResetBody) => (mockMode() ? Promise.resolve(mockReset(id, body.dropLogs === true)) : adminPost<ServerOpJob>(offPath(id), body));
const put = (body: AdminBetaBody) => (mockMode() ? mockPut(body) : adminPut<AdminBetaView>(PATH, body));

/** Cấp Kim Cương Beta (dùng chung với khối trong chi tiết người chơi). */
export const betaGrant = (body: AdminBetaGrantBody) =>
  mockMode() ? mockGrant(body) : adminPost<AdminBetaGrantResponse>(GRANT_PATH, body);

/** Ô số Kim Cương: nguyên dương tới trần data. Trả câu lỗi, rỗng là hợp lệ. */
export function gemsError(n: number, min = 1): string {
  if (!Number.isInteger(n) || n < min || n > onlineBeta.maxGrantGems) return `Số Kim Cương phải là số nguyên từ ${fmtNum(min)} tới ${fmtNum(onlineBeta.maxGrantGems)}`;
  return '';
}

const parseIds = (text: string): string[] => [...new Set(text.split(/[\s,]+/).map(s => s.trim()).filter(Boolean))];

// Khối trong chi tiết người chơi (Players.tsx)

/** Ô số và nút "Cấp Kim Cương (Beta)" cho đúng một người; xong thì onDone để trang tải lại chi tiết. */
export function BetaGrantBox({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const confirm = useConfirm();
  const [text, setText] = useState('1000');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const gems = Number(text);
  const err = gemsError(gems);

  const send = async () => {
    if (err) return;
    if (!(await confirm({ title: 'Cấp Kim Cương (Beta)', lines: [`Tới: ${name || id} (${id})`, `Cộng ${fmtNum(gems)} Kim Cương thẳng vào kho, không qua thư.`], okText: 'Cấp' }))) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await betaGrant({ playerIds: [id], gems });
      if (r.failed.length) setNote({ kind: 'err', text: `Cấp không được: ${r.failed[0]!.error}` });
      else {
        setNote({ kind: 'ok', text: `Đã cộng ${fmtNum(gems)} Kim Cương.` });
        onDone();
      }
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3>Cấp Kim Cương (Beta)</h3>
      <div className="row">
        <Field label="Số Kim Cương" hint={`Tối đa ${fmtNum(onlineBeta.maxGrantGems)} mỗi lần`}>
          <input type="number" min={1} step={1} value={text} onChange={e => setText(e.target.value)} />
        </Field>
        <button type="button" className="primary" disabled={busy || !!err} onClick={() => void send()}>
          {busy ? 'Đang cấp' : 'Cấp Kim Cương (Beta)'}
        </button>
      </div>
      {err && <p className="muted warn-text">{err}</p>}
      <Notice value={note} onClose={() => setNote(null)} />
    </div>
  );
}

// Trang

export function Beta() {
  const view = useLoad(load, []);
  const servers = useLoad(loadServers, []);
  const current = useCurrentServer();
  const confirm = useConfirm();
  const [startText, setStartText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  const [idsText, setIdsText] = useState('');
  const [gemsText, setGemsText] = useState('1000');
  const [grantNote, setGrantNote] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantMsg, setGrantMsg] = useState<NoticeState>(null);
  const [result, setResult] = useState<AdminBetaGrantResponse | null>(null);

  useEffect(() => {
    if (view.data) setStartText(String(view.data.startGems));
  }, [view.data]);

  if (view.loading && !view.data) return <Spinner />;
  if (view.error) return <ErrorBox text={view.error} onRetry={view.reload} />;
  const v = view.data!;

  const startGems = Number(startText);
  const startErr = startText.trim() === '' ? 'Nhập số Kim Cương khởi đầu' : gemsError(startGems, 0);
  const startChanged = !startErr && startGems !== v.startGems;

  const write = async (enabled: boolean) => {
    if (startErr) return;
    const lines: string[] = enabled
      ? [
          'Mọi gói nạp (Kim Cương, Nạp Đầu, Thẻ Tháng, Pass, Quỹ, Bỏ Quảng Cáo, gói kỳ) chỉ cần một lần bấm là có, miễn phí với mọi người chơi.',
          'Mọi quảng cáo thưởng bấm là nhận, không phải xem.',
          `Mỗi tài khoản nhận ${fmtNum(startGems)} Kim Cương một lần khi vào game.`,
          'Biên lai beta không tính doanh thu.'
        ]
      : offLines(current, servers.data);
    if (enabled === v.enabled && startChanged) lines.unshift(`Kim Cương khởi đầu ${fmtNum(v.startGems)} thành ${fmtNum(startGems)}.`);
    const title = enabled === v.enabled ? 'Ghi Kim Cương khởi đầu' : enabled ? 'Bật chế độ Beta' : 'Tắt chế độ Beta';
    if (!(await confirm({ title, lines, okText: enabled === v.enabled ? 'Ghi' : enabled ? 'Bật Beta' : 'Tắt Beta', danger: true, ...(enabled && !v.enabled ? { typeToConfirm: 'BETA' } : {}) }))) return;
    setBusy(true);
    setNote(null);
    try {
      view.setData(await put({ enabled, startGems }));
      servers.reload();
      setNote({
        kind: 'ok',
        text: enabled
          ? 'Đã ghi. Game nhận cờ mới sau tối đa khoảng một phút.'
          : 'Đã tắt Beta. Game nhận cờ mới sau tối đa khoảng một phút. Đồ Beta vẫn còn trong tài khoản người chơi, muốn thu lại thì dùng khung Beta theo máy chủ.'
      });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  const ids = parseIds(idsText);
  const gems = Number(gemsText);
  const grantErr =
    ids.length === 0
      ? 'Nhập ít nhất một id người chơi'
      : ids.length > onlineBeta.maxGrantPlayers
        ? `Tối đa ${onlineBeta.maxGrantPlayers} người mỗi lần`
        : gemsError(gems);

  const grant = async () => {
    if (grantErr) return;
    const ok = await confirm({
      title: 'Cấp Kim Cương (Beta)',
      lines: [`Cộng ${fmtNum(gems)} Kim Cương thẳng vào kho của ${ids.length} người chơi.`, ...(ids.length <= 5 ? [ids.join(', ')] : [`${ids.slice(0, 5).join(', ')} và ${ids.length - 5} người khác`])],
      okText: 'Cấp',
      danger: true
    });
    if (!ok) return;
    setGranting(true);
    setGrantMsg(null);
    setResult(null);
    try {
      const r = await betaGrant({ playerIds: ids, gems, ...(grantNote.trim() ? { note: grantNote.trim() } : {}) });
      setResult(r);
      setGrantMsg({ kind: r.failed.length ? 'info' : 'ok', text: `Đã cấp cho ${r.granted} người${r.failed.length ? `, ${r.failed.length} người lỗi` : ''}.` });
      if (r.failed.length) setIdsText(r.failed.map(f => f.playerId).join('\n'));
    } catch (e) {
      setGrantMsg(errNotice(e));
    } finally {
      setGranting(false);
    }
  };

  return (
    <section className="card narrow">
      <div className="row spread">
        <div>
          <h2>
            Beta test
            <span className={`tag ${v.enabled ? 'warn' : ''}`}>{v.enabled ? 'Đang bật' : 'Đang tắt'}</span>
          </h2>
          <small className="muted">Cờ live beta, beta_gems trong KV live:flags, đọc lúc {fmtTime(v.at)}</small>
        </div>
        <button type="button" onClick={view.reload}>
          Tải lại
        </button>
      </div>
      <p className="muted">
        Khi bật, mọi gói nạp và mọi quảng cáo thưởng đều miễn phí với mọi người chơi: bấm là có, không qua cổng thanh toán, không phải xem
        quảng cáo. Người chơi vẫn đi luồng từ đầu. Mỗi tài khoản nhận Kim Cương khởi đầu một lần.
      </p>

      <div className="card">
        <div className="row spread">
          <h3>Chế độ Beta</h3>
          <label className="switch">
            <input type="checkbox" checked={v.enabled} disabled={busy || !!startErr} onChange={e => void write(e.target.checked)} aria-label="Bật chế độ Beta" />
            <span>{v.enabled ? 'Bật' : 'Tắt'}</span>
          </label>
        </div>
        <div className="grid4">
          <Field label="Kim Cương khởi đầu" hint={`Mỗi tài khoản một lần, tối đa ${fmtNum(onlineBeta.maxGrantGems)}`}>
            <input type="number" min={0} step={1} value={startText} onChange={e => setStartText(e.target.value)} />
          </Field>
          <Field label="Đã nhận quà khởi đầu" hint="Số tài khoản">
            <b>{v.welcomed === null ? 'Chưa có bảng' : fmtNum(v.welcomed)}</b>
          </Field>
          <Field label="Biên lai beta" hint="Lượt nạp miễn phí đã cấp">
            <b>{fmtNum(v.purchases)}</b>
          </Field>
        </div>
        {startErr && <Notice value={{ kind: 'err', text: startErr }} />}
        <Notice value={note} onClose={() => setNote(null)} />
        <div className="row">
          <button type="button" className="primary" disabled={busy || !startChanged} onClick={() => void write(v.enabled)}>
            {busy ? 'Đang ghi' : 'Ghi Kim Cương khởi đầu'}
          </button>
        </div>
      </div>

      <BetaServers
        data={servers.data}
        loading={servers.loading}
        error={servers.error}
        onReload={() => {
          servers.reload();
          view.reload();
        }}
      />

      <div className="card">
        <h3>Cấp thêm Kim Cương</h3>
        <p className="muted">
          Cộng thẳng vào kho, không qua thư; cấp được cả khi Beta đang tắt. Cấp cho mọi người chơi thì dùng trang <a href="#mail">Thư hàng loạt</a>.
        </p>
        <div className="grid2">
          <Field label="Id người chơi" hint={`Mỗi dòng một id, tối đa ${onlineBeta.maxGrantPlayers} người`}>
            <textarea rows={5} className="mono" value={idsText} onChange={e => setIdsText(e.target.value)} placeholder="u_abc123" />
          </Field>
          <div>
            <Field label="Số Kim Cương mỗi người">
              <input type="number" min={1} step={1} value={gemsText} onChange={e => setGemsText(e.target.value)} />
            </Field>
            <Field label="Ghi chú" hint="Ghi vào nhật ký admin">
              <input maxLength={200} value={grantNote} onChange={e => setGrantNote(e.target.value)} />
            </Field>
          </div>
        </div>
        {grantErr && ids.length > 0 && <Notice value={{ kind: 'err', text: grantErr }} />}
        <Notice value={grantMsg} onClose={() => setGrantMsg(null)} />
        {result && result.failed.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Người chơi lỗi</th>
                  <th>Lý do</th>
                </tr>
              </thead>
              <tbody>
                {result.failed.map(f => (
                  <tr key={f.playerId}>
                    <td className="mono">{f.playerId}</td>
                    <td>{f.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row">
          <button type="button" className="primary" disabled={granting || !!grantErr} onClick={() => void grant()}>
            {granting ? 'Đang cấp' : `Cấp cho ${ids.length} người`}
          </button>
        </div>
      </div>
    </section>
  );
}

// Beta theo máy chủ, thu lại

const SOURCE_NAMES: Record<BetaSource, string> = {
  server: 'cờ riêng máy chủ',
  perks: 'đặc quyền máy chủ',
  global: 'nhờ cờ chung',
  none: 'không có gì bật'
};

/** Máy chủ còn đồ Beta (quà khởi đầu Beta, biên lai nạp thử) và còn nhân vật. */
const hasLeftover = (r: AdminBetaServerRow) => r.roles > 0 && r.welcomed + r.betaPurchases > 0;

/** Chữ trong hộp xác nhận khi tắt Beta (cờ chung hay cờ của máy chủ đang chọn). */
function offLines(current: string, data: AdminBetaServersResponse | null): string[] {
  const lines = ['Nạp và quảng cáo về như thường: phải thanh toán thật, phải xem quảng cáo.'];
  if (current) {
    lines.push(
      `Chỉ tắt cờ, không xóa gì: Kim Cương, đồ đã nạp thử, tướng, cấp độ của người chơi ở máy chủ ${current} vẫn giữ nguyên.`,
      'Muốn thu lại toàn bộ thì dùng nút "Tắt Beta và xóa dữ liệu chơi thử" ở khung Beta theo máy chủ.'
    );
    return lines;
  }
  const viaGlobal = (data?.servers ?? []).filter(s => s.enabled && s.source === 'global');
  lines.push(
    viaGlobal.length
      ? `Các máy chủ đang Beta nhờ cờ chung sẽ tắt Beta: ${viaGlobal.map(s => s.id).join(', ')}.`
      : 'Không máy chủ nào đang Beta nhờ cờ chung.',
    'Tắt cờ chung không xóa gì: đồ Beta (Kim Cương, đồ nạp thử, tướng, cấp độ) vẫn còn trong tài khoản người chơi.',
    'Muốn thu lại thì chạy "Tắt Beta và xóa dữ liệu chơi thử" cho từng máy chủ ở khung Beta theo máy chủ.'
  );
  const perks = (data?.servers ?? []).filter(s => s.enabled && s.source !== 'global');
  if (perks.length) lines.push(`Vẫn Beta vì cờ riêng hay đặc quyền máy chủ: ${perks.map(s => s.id).join(', ')}.`);
  return lines;
}

function BetaServers({ data, loading, error, onReload }: { data: AdminBetaServersResponse | null; loading: boolean; error: string; onReload: () => void }) {
  const [open, setOpen] = useState('');
  // Việc vừa xong: máy chủ đã đóng thì rời bảng (cùng khung của nó), nên giữ kết quả ở đây.
  const [finished, setFinished] = useState<ServerOpJob | null>(null);
  const rows = data?.servers ?? [];
  const leftover = rows.filter(r => !r.enabled && hasLeftover(r));
  const viaGlobal = rows.filter(r => r.enabled && r.source === 'global');
  const done = (j: ServerOpJob) => {
    setFinished(j);
    setOpen('');
    onReload();
  };

  return (
    <div className="card">
      <div className="row spread">
        <h3>Beta theo máy chủ</h3>
        <button type="button" onClick={onReload} disabled={loading}>
          Tải lại
        </button>
      </div>
      <p className="muted">
        Tắt Beta ở trên chỉ tắt cờ, đồ người chơi đã nhận vẫn còn. Muốn thu lại thì bấm "Tắt Beta và xóa dữ liệu chơi thử" từng máy chủ: mọi nhân
        vật ở máy chủ đó bị xóa (tướng, đồ, tiền, thư, bang, bảng xếp hạng, ghế Đấu trường, chat, lịch sử nạp thử), chỉ giữ tài khoản đăng nhập.
        Xong việc máy chủ đóng hẳn; người chơi đăng nhập lại bằng tài khoản cũ và tạo nhân vật mới ở máy chủ khác đang mở.
      </p>
      <ErrorBox text={error} onRetry={onReload} />
      {finished && (
        <div className="server-panel">
          <OpCard job={finished} live={false} />
          <div className="row end">
            <button type="button" onClick={() => setFinished(null)}>
              Ẩn kết quả
            </button>
          </div>
        </div>
      )}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <p className="small">
            Cờ chung: <b>{data.global ? 'đang bật' : 'đang tắt'}</b>
            {data.global && (viaGlobal.length ? `, đang làm Beta các máy chủ ${viaGlobal.map(r => r.id).join(', ')}.` : ', không máy chủ nào Beta nhờ cờ này.')}
          </p>
          {leftover.length > 0 && (
            <Notice
              value={{
                kind: 'info',
                text: `Beta đã tắt nhưng đồ Beta vẫn còn ở ${leftover.map(r => r.id).join(', ')}. Thu lại từng máy chủ nếu muốn người chơi bắt đầu lại.`
              }}
            />
          )}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Máy chủ</th>
                  <th>Trạng thái</th>
                  <th>Beta</th>
                  <th>Nhân vật</th>
                  <th>Quà Beta đã cấp</th>
                  <th>Lượt nạp thử</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <BetaServerRow key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(o => (o === r.id ? '' : r.id))} onDone={done} />
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="muted">
                      Chưa có máy chủ nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function BetaServerRow({ r, open, onToggle, onDone }: { r: AdminBetaServerRow; open: boolean; onToggle: () => void; onDone: (j: ServerOpJob) => void }) {
  const can = r.status !== 'merged' && r.status !== 'closed' && (r.status !== 'wiping' || r.resetting);
  return (
    <>
      <tr>
        <td>
          {r.name} <span className="mono muted">({r.id})</span>
        </td>
        <td>{r.resetting ? 'Thu lại dở' : STATUS_NAMES[r.status]}</td>
        <td>
          <span className={`tag ${r.enabled ? 'warn' : ''}`}>{r.enabled ? 'Bật' : 'Tắt'}</span> <small className="muted">{SOURCE_NAMES[r.source]}</small>
          {!r.enabled && hasLeftover(r) && <div className="small warn-text">Đồ Beta vẫn còn</div>}
        </td>
        <td>{fmtNum(r.roles)}</td>
        <td>{fmtNum(r.welcomed)}</td>
        <td>{fmtNum(r.betaPurchases)}</td>
        <td className="nowrap">
          {can && (
            <button type="button" className={open ? '' : 'danger'} onClick={onToggle}>
              {open ? 'Đóng khung' : r.resetting ? 'Chạy lại thu lại Beta' : 'Tắt Beta và xóa dữ liệu chơi thử'}
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7}>
            <ResetPanel r={r} onCancel={onToggle} onDone={onDone} />
          </td>
        </tr>
      )}
    </>
  );
}

function ResetPanel({ r, onCancel, onDone }: { r: AdminBetaServerRow; onCancel: () => void; onDone: (j: ServerOpJob) => void }) {
  const preview = useLoad(() => loadPreview(r.id), [r.id]);
  const [typed, setTyped] = useState('');
  const [dropLogs, setDropLogs] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [job, setJob] = useState<ServerOpJob | null>(null);
  const live = opRunning(job);
  const jobId = job?.id ?? '';
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // Hỏi tiến độ mỗi 2 giây tới khi việc xong, xong thì tải lại bảng.
  useEffect(() => {
    if (!jobId || !live || mockMode()) return;
    const t = setInterval(() => {
      serverOpsApi.get(jobId).then(
        j => {
          setJob(j);
          if (!opRunning(j)) doneRef.current(j);
        },
        e => setNote(errNotice(e))
      );
    }, POLL_MS);
    return () => clearInterval(t);
  }, [jobId, live]);

  const p = preview.data;
  const why = !p ? '' : !p.ok ? 'Chưa chạy được, xem lý do ở trên.' : typed.trim() !== r.id ? `Gõ đúng id ${r.id}.` : '';

  const go = async () => {
    setSending(true);
    setNote(null);
    try {
      const j = await startReset(r.id, { confirm: typed.trim(), dropLogs });
      setJob(j);
      if (!opRunning(j)) onDone(j);
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setSending(false);
    }
  };

  if (job) {
    return (
      <div className="server-panel">
        <OpCard job={job} live={live} />
        <div className="row end">
          <button type="button" onClick={onCancel} disabled={live}>
            {live ? 'Đang chạy, chờ xong' : 'Đóng'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="server-panel danger">
      <h3>
        Tắt Beta và xóa dữ liệu chơi thử ở {r.name} (<span className="mono">{r.id}</span>)
      </h3>
      {preview.loading && !p && <Spinner />}
      <ErrorBox text={preview.error} onRetry={preview.reload} />
      {p && (
        <>
          <p className="small">
            Sẽ xóa <b>{fmtNum(p.roles)}</b> nhân vật của <b>{fmtNum(p.accounts)}</b> tài khoản, <b>{fmtNum(p.virtual)}</b> người ảo,{' '}
            {p.level === 'world' ? (
              <>
                <b>{fmtNum(p.guilds)}</b> bang
              </>
            ) : (
              <>
                <b>{fmtNum(p.guilds)}</b> bang có thành viên ở máy chủ này (thành viên rời bang)
              </>
            )}
            . Quà Beta đã cấp: {fmtNum(p.welcomed)}, lượt nạp thử: {fmtNum(p.betaPurchases)}. Beta hiện {p.enabled ? 'bật' : 'tắt'} ({SOURCE_NAMES[p.source]}).
          </p>
          <ul className="small op-steps">
            <li>
              Tắt Beta riêng máy chủ này ngay, máy chủ sang Đang xóa: không ai vào được. Chờ khoảng {Math.ceil(onlineServers.ops.waitMs / 1000)} giây
              cho hết đệm phiên rồi mới xóa.
            </li>
            <li>Xóa mọi nhân vật: tướng, đồ, tiền, thư, bạn bè, chat riêng, ghế Đấu trường, lịch sử nạp thử, quà Beta.</li>
            {p.level === 'world' ? (
              <li>Xóa dữ liệu chung của máy chủ: bang, bảng xếp hạng, Boss, bậc thang, chat, Bang chiến, Giải Đỉnh Cao.</li>
            ) : (
              <li>Cụm dùng chung với máy chủ khác nên chỉ gỡ nhân vật của máy chủ này khỏi bang và bảng xếp hạng.</li>
            )}
            <li>Đơn nạp và biên lai của nhân vật máy chủ này đều xóa (Beta không có nạp thật).</li>
            <li>Luôn giữ tài khoản đăng nhập (Google, Zalo, khách, khóa thiết bị): người chơi vào lại bằng tài khoản cũ, tạo nhân vật mới ở máy chủ khác đang mở và nhận quà khởi đầu của máy chủ đó.</li>
            <li>Dò rác sạch thì máy chủ <b>đóng hẳn</b>: ẩn với người chơi, không tạo nhân vật mới được, không mở lại được. Còn sót thì máy chủ giữ Đang xóa, chạy lại để dọn tiếp.</li>
            <li>Không hoàn tác được.</li>
          </ul>
          <label className="switch">
            <input type="checkbox" checked={dropLogs} onChange={e => setDropLogs(e.target.checked)} /> Xóa cả log admin của máy chủ này
          </label>
          <p className="small muted">
            {dropLogs
              ? 'Xóa luôn log admin, mã quà và thư hàng loạt riêng của máy chủ này. Chỉ để lại hai dòng chung: lúc bắt đầu và lúc xong, ai làm, bao nhiêu nhân vật.'
              : 'Mặc định tắt: giữ log admin, mã quà và thư hàng loạt riêng của máy chủ này để xem lại sau.'}
          </p>
          {p.warnings.map((w, i) => (
            <p key={i} className="small warn-text">
              {w}
            </p>
          ))}
          {p.blockers.length > 0 && <Notice value={{ kind: 'err', text: p.blockers.join(' ') }} />}
          <TypeId id={r.id} value={typed} onChange={setTyped} />
        </>
      )}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        {why && <small className="muted grow">{why}</small>}
        <button type="button" onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="danger" disabled={!p || !!why || sending} onClick={() => void go()}>
          {sending ? 'Đang giao' : `Tắt Beta và xóa ${r.id}`}
        </button>
      </div>
    </div>
  );
}
