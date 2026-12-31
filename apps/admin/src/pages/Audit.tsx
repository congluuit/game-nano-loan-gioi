// Nhật ký admin (D1 admin_audit): ai làm gì, lúc nào. Route: GET /v1/admin/audit?limit=, DELETE /v1/admin/audit xóa hết (production chỉ xóa dòng cũ hơn 90 ngày, cần quyền cấp cao).
import { useMemo, useState } from 'react';
import type { AdminAuditRow } from '@nxt/core';
import { adminDelete, adminGet } from '../api';
import { csvCell, downloadText, fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

/** Việc ghi trong admin_audit (apps/api routes/admin.ts). */
const ACTIONS: Array<[string, string]> = [
  ['grant', 'Cấp thưởng'],
  ['ban', 'Khóa'],
  ['unban', 'Mở khóa'],
  ['dev_cmd', 'Cheat thử'],
  ['mail', 'Thư hàng loạt'],
  ['giftcode_create', 'Tạo giftcode'],
  ['giftcode_disable', 'Tắt giftcode'],
  ['live_events', 'Sửa lịch sự kiện'],
  ['live_events_reset', 'Bỏ lịch đặt tay'],
  ['live_flags', 'Sửa cờ'],
  ['content_activate', 'Đổi version nội dung'],
  ['audit_clear', 'Xóa nhật ký']
];

export function Audit() {
  const [limit, setLimit] = useState(200);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [action, setAction] = useState('');
  const confirm = useConfirm();
  const [note, setNote] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const list = useLoad(() => adminGet<{ rows: AdminAuditRow[] }>(`/v1/admin/audit?limit=${limit}${action ? `&action=${encodeURIComponent(action)}` : ''}`), [limit, action]);

  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const all = list.data?.rows ?? [];
    return f ? all.filter(r => `${r.actor} ${r.action} ${r.target} ${r.detail}`.toLowerCase().includes(f)) : all;
  }, [list.data, filter]);

  const exportCsv = () => {
    const head = 'id,at,actor,action,target,detail';
    const body = rows.map(r => [r.id, fmtTime(r.at), r.actor, r.action, r.target, r.detail].map(csvCell).join(','));
    downloadText(`admin-audit-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...body].join('\r\n'));
  };

  const clearAll = async () => {
    const ok = await confirm({
      title: 'Xóa toàn bộ nhật ký admin',
      lines: ['Mọi dòng nhật ký trên máy chủ sẽ mất, không khôi phục được. Nên Xuất CSV trước nếu cần giữ.', 'Bản production chỉ xóa dòng cũ hơn 90 ngày và chỉ quản trị viên cấp cao làm được.', 'Sau khi xóa còn lại một dòng ghi ai đã xóa và xóa bao nhiêu dòng.'],
      okText: 'Xóa toàn bộ',
      danger: true,
      typeToConfirm: 'XOA'
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await adminDelete<{ deleted: number; keepDays?: number }>('/v1/admin/audit');
      setNote({ kind: 'ok', text: `Đã xóa ${res.deleted} dòng nhật ký${res.keepDays ? `, giữ lại ${res.keepDays} ngày gần nhất` : ''}.` });
      setOpen(null);
      list.reload();
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="row spread">
        <h2>Nhật ký admin</h2>
        <div className="row">
          <input placeholder="Lọc người, việc, đích" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Lọc nhật ký" />
          <select value={action} onChange={e => setAction(e.target.value)} aria-label="Lọc việc">
            <option value="">Mọi việc</option>
            {ACTIONS.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          <select value={limit} onChange={e => setLimit(Number(e.target.value))} aria-label="Số dòng">
            {[50, 200, 1000].map(n => (
              <option key={n} value={n}>
                {n} dòng gần nhất
              </option>
            ))}
          </select>
          <button type="button" disabled={rows.length === 0} onClick={exportCsv}>
            Xuất CSV
          </button>
          <button type="button" onClick={list.reload}>
            Tải lại
          </button>
          <button type="button" className="danger" disabled={busy} onClick={clearAll}>
            Xóa toàn bộ
          </button>
        </div>
      </div>
      <Notice value={note} onClose={() => setNote(null)} />
      <ErrorBox text={list.error} onRetry={list.reload} />
      {list.loading && <Spinner />}
      {list.data && (
        <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Lúc</th>
              <th>Người làm</th>
              <th>Việc</th>
              <th>Đích</th>
              <th>Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  Chưa có dòng nào.
                </td>
              </tr>
            )}
            {rows.map(r => (
              <tr key={r.id}>
                <td className="nowrap">{fmtTime(r.at)}</td>
                <td>{r.actor}</td>
                <td className="mono">{r.action}</td>
                <td className="mono">{r.target}</td>
                <td className="detail-cell">
                  {open === r.id ? (
                    <pre onClick={() => setOpen(null)}>{pretty(r.detail)}</pre>
                  ) : (
                    <button type="button" className="link mono clip" onClick={() => setOpen(r.id)} title="Xem đủ">
                      {r.detail}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}

function pretty(s: string): string {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}
