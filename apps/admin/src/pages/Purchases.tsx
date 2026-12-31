// Biên lai: biên lai IAP (RevenueCat) và đơn thanh toán web, lọc theo trạng thái, người chơi, số ngày, nguồn; xem chi tiết; cấp lại
// khi cấp lỗi; hoàn tiền tay (thu hồi quyền lợi).
// Route (@nxt/core net-receipts.ts): GET /v1/admin/purchases, GET /v1/admin/purchases/:txId, POST .../regrant, POST .../refund.
// ?mock=1: dữ liệu giả sống trong file này (mock.ts chung chưa có route biên lai).
import { useEffect, useMemo, useState } from 'react';
import type { AdminAuditRow, AdminPurchaseAction, AdminPurchaseDetail, AdminPurchaseList, AdminPurchaseRow, AdminPurchaseSource, AdminPurchaseStatus } from '@nxt/core';
import { monetizeTextOf } from '@nxt/data';
import { AdminApiError, adminGet, adminPost, mockMode } from '../api';
import { csvCell, downloadText, fmtNum, fmtTime, rewardText } from '../format';
import { ErrorBox, Field, JsonView, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

const STATUS_NAME: Record<AdminPurchaseStatus, string> = {
  granted: 'Đã cấp',
  pending: 'Chờ cấp',
  failed: 'Cấp lỗi',
  refunded: 'Hoàn tiền',
  unpaid: 'Chưa trả'
};
const STATUS_TAG: Record<AdminPurchaseStatus, string> = { granted: 'ok', pending: '', failed: 'danger', refunded: 'warn', unpaid: '' };
const SOURCE_NAME: Record<AdminPurchaseSource, string> = { iap: 'Cửa hàng', web: 'Web', beta: 'Beta' };
const DAY_OPTIONS = [1, 7, 30, 90];

const productName = (id: string) => monetizeTextOf().products[id]?.name ?? id;
const vnd = (n: number) => `${fmtNum(n)} đ`;

interface Filter {
  status: AdminPurchaseStatus | '';
  source: AdminPurchaseSource | '';
  player: string;
  days: number;
}

function query(f: Filter): string {
  const q = new URLSearchParams({ days: String(f.days) });
  if (f.status) q.set('status', f.status);
  if (f.source) q.set('source', f.source);
  if (f.player) q.set('player', f.player);
  return q.toString();
}

const api = {
  list: (f: Filter) => (mockMode() ? mock.list(f) : adminGet<AdminPurchaseList>(`/v1/admin/purchases?${query(f)}`)),
  detail: (tx: string) => (mockMode() ? mock.detail(tx) : adminGet<AdminPurchaseDetail>(`/v1/admin/purchases/${encodeURIComponent(tx)}`)),
  regrant: (tx: string, reason: string) =>
    mockMode() ? mock.regrant(tx, reason) : adminPost<AdminPurchaseAction>(`/v1/admin/purchases/${encodeURIComponent(tx)}/regrant`, reason ? { reason } : {}),
  refund: (tx: string, reason: string) => (mockMode() ? mock.refund(tx, reason) : adminPost<AdminPurchaseAction>(`/v1/admin/purchases/${encodeURIComponent(tx)}/refund`, { reason }))
};

function toCsv(rows: AdminPurchaseRow[]): string {
  const head = ['tx_id', 'source', 'player_id', 'product', 'amount_vnd', 'at', 'status', 'error', 'refunded_at', 'debt', 'order_id', 'regrant_tx'];
  const lines = rows.map(r =>
    [r.txId, r.rawSource, r.playerId, r.product, r.amountVnd, fmtTime(r.at), STATUS_NAME[r.status], r.error, fmtTime(r.refundedAt), rewardText(r.refund?.shortfall ?? []), r.orderId ?? '', r.regrantTxId ?? '']
      .map(csvCell)
      .join(',')
  );
  return [head.join(','), ...lines].join('\r\n');
}

function selectedFromHash(): string {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return parts[0] === 'purchases' && parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : '';
}

export function Purchases() {
  const [filter, setFilter] = useState<Filter>({ status: '', source: '', player: '', days: 7 });
  const [playerText, setPlayerText] = useState('');
  const [selected, setSelected] = useState(selectedFromHash);
  const list = useLoad(() => api.list(filter), [filter]);

  const pick = (tx: string) => {
    setSelected(tx);
    history.replaceState(null, '', `#purchases/${encodeURIComponent(tx)}`);
  };

  const rows = list.data?.rows ?? [];
  const sum = useMemo(() => {
    const by: Record<AdminPurchaseStatus, number> = { granted: 0, pending: 0, failed: 0, refunded: 0, unpaid: 0 };
    let revenue = 0;
    for (const r of rows) {
      by[r.status]++;
      if (r.status === 'granted') revenue += r.amountVnd;
    }
    return { by, revenue, debt: rows.filter(r => (r.refund?.shortfall.length ?? 0) > 0).length };
  }, [rows]);

  const replaceRow = (row: AdminPurchaseRow, oldTx: string) => {
    if (!list.data) return;
    list.setData({ ...list.data, rows: list.data.rows.map(r => (r.txId === oldTx ? row : r)) });
  };

  return (
    <div className="stack">
      <section className="card">
        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            setFilter({ ...filter, player: playerText.trim() });
          }}
        >
          <select value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value as Filter['status'] })} aria-label="Lọc trạng thái">
            <option value="">Mọi trạng thái</option>
            {(Object.keys(STATUS_NAME) as AdminPurchaseStatus[]).map(s => (
              <option key={s} value={s}>
                {STATUS_NAME[s]}
              </option>
            ))}
          </select>
          <select value={filter.source} onChange={e => setFilter({ ...filter, source: e.target.value as Filter['source'] })} aria-label="Lọc nguồn">
            <option value="">Mọi nguồn</option>
            <option value="iap">Cửa hàng (IAP)</option>
            <option value="web">Thanh toán web</option>
          </select>
          <select value={filter.days} onChange={e => setFilter({ ...filter, days: Number(e.target.value) })} aria-label="Số ngày">
            {DAY_OPTIONS.map(d => (
              <option key={d} value={d}>
                {d === 1 ? 'Hôm nay và hôm qua' : `${d} ngày gần nhất`}
              </option>
            ))}
          </select>
          <input placeholder="Id người chơi" value={playerText} onChange={e => setPlayerText(e.target.value)} aria-label="Lọc theo người chơi" />
          <button type="submit" className="primary">
            Lọc
          </button>
          <button type="button" onClick={list.reload}>
            Tải lại
          </button>
          <button type="button" disabled={rows.length === 0} onClick={() => downloadText(`bien-lai-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows))}>
            Xuất CSV ({rows.length})
          </button>
        </form>
        {list.data && (
          <p className="muted small">
            Từ {fmtTime(list.data.since)}: {rows.length} dòng, đã cấp {sum.by.granted} ({vnd(sum.revenue)}), chờ {sum.by.pending}, lỗi {sum.by.failed}, hoàn tiền{' '}
            {sum.by.refunded}
            {sum.debt > 0 && <span className="warn-text">, {sum.debt} biên lai có nợ</span>}
            {list.data.truncated && <span className="warn-text">. Còn dòng chưa hiện, thu hẹp bộ lọc.</span>}
          </p>
        )}
      </section>
      <div className="split">
        <section className="card list-pane">
          <h2>Biên lai</h2>
          <ErrorBox text={list.error} onRetry={list.reload} />
          {list.loading && <Spinner />}
          {list.data && (
            <div className="table-wrap">
              <table className="table clickable">
                <thead>
                  <tr>
                    <th>Lúc</th>
                    <th>Gói</th>
                    <th>Tiền</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Không có biên lai nào.
                      </td>
                    </tr>
                  )}
                  {rows.map(r => (
                    <tr key={r.txId} className={r.txId === selected ? 'sel' : ''} onClick={() => pick(r.txId)}>
                      <td className="nowrap">{fmtTime(r.at)}</td>
                      <td>
                        {productName(r.product)}
                        <div className="muted small">
                          {SOURCE_NAME[r.source]}, <span className="mono">{r.playerId}</span>
                        </div>
                      </td>
                      <td className="nowrap">{vnd(r.amountVnd)}</td>
                      <td className="nowrap">
                        <span className={`tag ${STATUS_TAG[r.status]}`}>{STATUS_NAME[r.status]}</span>
                        {r.regrantTxId && r.regrantStatus === 'granted' && <div className="muted small">đã cấp lại</div>}
                        {(r.refund?.shortfall.length ?? 0) > 0 && <div className="warn-text small">có nợ</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card">
          {selected ? <Detail key={selected} txId={selected} onChanged={replaceRow} /> : <p className="muted">Chọn một biên lai để xem chi tiết.</p>}
        </section>
      </div>
    </div>
  );
}

function Detail({ txId, onChanged }: { txId: string; onChanged: (row: AdminPurchaseRow, oldTx: string) => void }) {
  const d = useLoad(() => api.detail(txId), [txId]);
  const confirm = useConfirm();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  useEffect(() => setNote(null), [txId]);

  if (d.loading) return <Spinner />;
  if (d.error) return <ErrorBox text={d.error} onRetry={d.reload} />;
  if (!d.data) return null;
  const r = d.data.row;

  const run = async (kind: 'regrant' | 'refund') => {
    const isRefund = kind === 'refund';
    if (isRefund && !reason.trim()) {
      setNote({ kind: 'err', text: 'Hoàn tiền cần ghi lý do.' });
      return;
    }
    const ok = await confirm(
      isRefund
        ? {
            title: `Hoàn tiền ${productName(r.product)}`,
            lines: [
              `Người chơi ${r.playerId}, ${vnd(r.amountVnd)}.`,
              'Thu hồi quyền lợi theo luật: trừ vật phẩm còn lại (không âm, thiếu thì ghi nợ), tắt thẻ, quỹ, pass, bỏ quảng cáo.',
              'Chỉ ghi trong game, không trả tiền qua cổng. Tiền thật hoàn ở cửa hàng hoặc cổng thanh toán.',
              `Lý do: ${reason.trim()}`
            ],
            okText: 'Hoàn tiền và thu hồi',
            danger: true
          }
        : {
            title: `Cấp lại ${productName(r.product)}`,
            lines: [
              `Người chơi ${r.playerId}.`,
              r.error ? `Lỗi lần trước: ${r.error}` : 'Biên lai đang chờ cấp.',
              'Mỗi biên lai chỉ được cấp một lần, bấm lặp không cấp thêm.'
            ],
            okText: 'Cấp lại'
          }
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = isRefund ? await api.refund(r.txId, reason.trim()) : await api.regrant(r.txId, reason.trim());
      onChanged(res.row, r.txId);
      d.reload();
      setNote({
        kind: res.duplicate ? 'info' : 'ok',
        text: res.duplicate
          ? isRefund
            ? 'Biên lai đã hoàn và thu hồi từ trước, không làm thêm.'
            : 'Biên lai đã được cấp từ trước, không cấp thêm.'
          : isRefund
            ? `Đã hoàn tiền. Thu ${rewardText(res.row.refund?.revoked)}${res.row.refund?.shortfall.length ? `, nợ ${rewardText(res.row.refund.shortfall)}` : ''}.`
            : `Đã cấp lại bằng mã ${res.regrantTxId ?? r.txId}.`
      });
    } catch (e) {
      setNote(errNotice(e));
      d.reload();
    } finally {
      setBusy(false);
    }
  };

  const pairs: Array<[string, string]> = [
    ['Mã biên lai', r.txId],
    ['Người chơi', r.playerId],
    ['Gói', `${productName(r.product)} (${r.product})`],
    ['Nguồn', `${SOURCE_NAME[r.source]} (${r.rawSource})`],
    ['Số tiền', vnd(r.amountVnd)],
    ['Lúc trả', fmtTime(r.at)],
    ['Trạng thái', STATUS_NAME[r.status]]
  ];
  if (r.error) pairs.push(['Lỗi', r.error]);
  if (r.orderId) pairs.push(['Đơn web', `${r.orderId} (${r.gateway ?? ''}, ${r.orderStatus ?? ''})`]);
  if (r.regrantTxId) pairs.push(['Cấp lại', `${r.regrantTxId}: ${r.regrantStatus === 'granted' ? 'đã cấp' : r.regrantStatus === 'failed' ? `lỗi${r.regrantError ? `, ${r.regrantError}` : ''}` : 'chờ'}`]);
  if (r.refundedAt) pairs.push(['Hoàn tiền lúc', fmtTime(r.refundedAt)]);

  return (
    <div className="stack">
      <div className="row spread">
        <h2>{productName(r.product)}</h2>
        <span className={`tag ${STATUS_TAG[r.status]}`}>{STATUS_NAME[r.status]}</span>
      </div>
      <dl className="kv">
        {pairs.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={k === 'Mã biên lai' || k === 'Người chơi' ? 'mono' : ''}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="small">
        <a href={`#players/${encodeURIComponent(r.playerId)}`}>Mở người chơi này</a>
      </p>
      {r.refund && <RefundBox info={r.refund} />}
      <Notice value={note} onClose={() => setNote(null)} />
      {(r.canRegrant || r.canRefund) && (
        <div className="stack">
          <Field label="Lý do (bắt buộc khi hoàn tiền, ghi vào nhật ký)">
            <input value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder="Ví dụ: khách báo mất quà, mã hỗ trợ 1234" />
          </Field>
          <div className="row">
            {r.canRegrant && (
              <button type="button" className="primary" disabled={busy} onClick={() => void run('regrant')}>
                Cấp lại
              </button>
            )}
            {r.canRefund && (
              <button type="button" className="danger" disabled={busy} onClick={() => void run('refund')}>
                Hoàn tiền và thu hồi
              </button>
            )}
          </div>
        </div>
      )}
      <h3>Nhật ký</h3>
      <AuditList rows={d.data.audit} />
      <h3>Dòng gốc</h3>
      <JsonView value={d.data.raw} maxHeight={320} />
    </div>
  );
}

function RefundBox({ info }: { info: NonNullable<AdminPurchaseRow['refund']> }) {
  return (
    <div className={`notice ${info.shortfall.length > 0 ? 'err' : 'info'}`}>
      <div className="stack">
        <span>
          Hoàn tiền lúc {fmtTime(info.at)} bởi {info.by === 'store' ? 'cửa hàng' : info.by}: {info.reason || 'không ghi lý do'}.{' '}
          {info.outcome === 'revoked' ? 'Đã thu hồi quyền lợi.' : 'Chưa từng cấp, đã chặn cấp về sau.'}
        </span>
        {info.revoked.length > 0 && <span>Đã thu: {rewardText(info.revoked)}</span>}
        {info.shortfall.length > 0 && <span>Nợ (người chơi đã tiêu): {rewardText(info.shortfall)}</span>}
        {info.notes.length > 0 && <span className="small">{info.notes.join('; ')}</span>}
      </div>
    </div>
  );
}

function AuditList({ rows }: { rows: AdminAuditRow[] }) {
  if (rows.length === 0) return <p className="muted">Chưa có thao tác nào của admin.</p>;
  return (
    <div className="table-wrap">
      <table className="table">
        <tbody>
          {rows.map(a => (
            <tr key={a.id}>
              <td className="nowrap">{fmtTime(a.at)}</td>
              <td>{a.actor}</td>
              <td>{a.action === 'purchase_regrant' ? 'Cấp lại' : a.action === 'purchase_refund' ? 'Hoàn tiền' : a.action}</td>
              <td className="mono small">{a.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Dữ liệu giả cho ?mock=1

const mock = (() => {
  const DAY = 86_400_000;
  const now0 = Date.now();
  const ME = 'dev@nanoxeptran.local';
  const players = ['p_4a3f190', 'p_4a5d361', 'p_4a7b4b2', 'p_4a9963'];
  const audit: AdminAuditRow[] = [];
  let auditId = 1;
  const price: Record<string, number> = { the_thang: 99000, kc_60: 25000, kc_300: 99000, goi_ngay: 25000, pass_mua: 149000, quy_truong_thanh: 199000, bo_quang_cao: 99000 };
  const base = (i: number, over: Partial<AdminPurchaseRow>): AdminPurchaseRow => {
    const product = over.product ?? 'kc_60';
    return {
      txId: `rc:GPA.3301-${1000 + i}`,
      source: 'iap',
      rawSource: 'revenuecat',
      playerId: players[i % players.length]!,
      product,
      amountVnd: price[product] ?? 25000,
      at: now0 - i * 0.37 * DAY,
      status: 'granted',
      error: '',
      refundedAt: null,
      refund: null,
      canRegrant: false,
      canRefund: true,
      ...over
    };
  };
  const rows: AdminPurchaseRow[] = [
    base(0, { product: 'the_thang' }),
    base(1, { product: 'goi_ngay', status: 'failed', error: 'Hết lượt mua kỳ này', canRegrant: true }),
    base(2, { product: 'kc_300' }),
    base(3, {
      product: 'kc_300',
      status: 'refunded',
      refundedAt: now0 - 0.5 * DAY,
      canRefund: false,
      refund: {
        outcome: 'revoked',
        revoked: [{ item: 'kimcuong', qty: 1340 }, { item: 'vip_exp', qty: 99 }],
        shortfall: [{ item: 'kimcuong', qty: 660 }],
        notes: ['người chơi đã tiêu một phần, ghi nợ'],
        reason: 'cửa hàng hoàn tiền',
        by: 'store',
        at: now0 - 0.5 * DAY
      }
    }),
    base(4, { txId: 'web:VNP-88213', source: 'web', rawSource: 'web', product: 'pass_mua', orderId: 'po_8a1c', orderStatus: 'paid', gateway: 'web' }),
    base(5, { txId: 'order:po_77f2', source: 'web', rawSource: 'web', product: 'kc_60', status: 'failed', error: 'DO lỗi tạm', orderId: 'po_77f2', orderStatus: 'paid', gateway: 'web', canRefund: false, canRegrant: true }),
    base(6, { product: 'quy_truong_thanh', status: 'pending', canRegrant: true }),
    base(7, { txId: 'order:po_51d0', source: 'web', rawSource: 'web', product: 'goi_ngay', status: 'unpaid', error: 'đơn expired', orderId: 'po_51d0', orderStatus: 'expired', gateway: 'web', canRefund: false }),
    base(8, { product: 'bo_quang_cao', status: 'failed', error: 'không có người chơi', canRegrant: true }),
    base(10, { product: 'kc_60' }),
    base(13, {
      product: 'the_thang',
      status: 'refunded',
      refundedAt: now0 - 4 * DAY,
      canRefund: false,
      refund: { outcome: 'revoked', revoked: [{ item: 'kimcuong', qty: 300 }, { item: 'vip_exp', qty: 99 }], shortfall: [], notes: ['tắt Thẻ Tháng'], reason: 'khách mua nhầm', by: ME, at: now0 - 4 * DAY }
    }),
    base(20, { product: 'kc_300' }),
    base(40, { product: 'pass_mua' })
  ];
  const wait = <T,>(v: T) => new Promise<T>(res => setTimeout(() => res(structuredClone(v)), 150));
  const find = (tx: string) => {
    const r = rows.find(x => x.txId === tx);
    if (!r) throw new AdminApiError(404, 'Không có biên lai này', `/v1/admin/purchases/${tx}`);
    return r;
  };
  const log = (action: string, target: string, detail: unknown) => audit.unshift({ id: auditId++, at: Date.now(), actor: ME, action, target, detail: JSON.stringify(detail) });

  return {
    list(f: Filter): Promise<AdminPurchaseList> {
      const since = Date.now() - f.days * DAY;
      return wait({
        rows: rows.filter(r => r.at >= since && (!f.status || r.status === f.status) && (!f.source || r.source === f.source) && (!f.player || r.playerId === f.player)),
        since,
        truncated: false
      });
    },
    detail(tx: string): Promise<AdminPurchaseDetail> {
      const r = find(tx);
      return wait({ row: r, raw: { purchase: { tx_id: r.txId, player_id: r.playerId, product: r.product, status: r.status, error: r.error } }, audit: audit.filter(a => a.target === tx) });
    },
    async regrant(tx: string, reason: string): Promise<AdminPurchaseAction> {
      const r = find(tx);
      if (r.status === 'refunded') throw new AdminApiError(409, 'Biên lai đã hoàn tiền, không cấp lại', tx);
      if (r.status === 'granted') return wait({ ok: true as const, row: r, duplicate: true });
      if (r.error === 'không có người chơi') {
        log('purchase_regrant', tx, { regrantTxId: `admin:re1:${tx}`, ok: false, error: r.error });
        throw new AdminApiError(409, `Cấp lại không được: ${r.error}`, tx);
      }
      const regrantTxId = r.txId.startsWith('order:') ? `web:VNP-${r.orderId}` : r.status === 'pending' ? r.txId : `admin:re1:${tx}`;
      Object.assign(r, { status: 'granted', canRegrant: false, ...(r.status === 'failed' && !r.txId.startsWith('order:') ? { regrantTxId, regrantStatus: 'granted' } : {}) });
      log('purchase_regrant', tx, { regrantTxId, ok: true, ...(reason ? { reason } : {}) });
      return wait({ ok: true as const, row: r, regrantTxId });
    },
    async refund(tx: string, reason: string): Promise<AdminPurchaseAction> {
      const r = find(tx);
      if (r.status === 'refunded') return wait({ ok: true as const, row: r, duplicate: true });
      const granted = r.status === 'granted';
      const gems = Math.round(r.amountVnd / 100);
      Object.assign(r, {
        status: 'refunded',
        refundedAt: Date.now(),
        canRefund: false,
        canRegrant: false,
        refund: {
          outcome: granted ? 'revoked' : 'not_granted',
          revoked: granted ? [{ item: 'kimcuong', qty: gems }] : [],
          shortfall: [],
          notes: granted ? ['trả lại một lượt mua của kỳ'] : ['chưa cấp, chặn cấp về sau'],
          reason,
          by: ME,
          at: Date.now()
        }
      });
      log('purchase_refund', tx, { reason, revokedTx: [tx] });
      return wait({ ok: true as const, row: r });
    }
  };
})();
