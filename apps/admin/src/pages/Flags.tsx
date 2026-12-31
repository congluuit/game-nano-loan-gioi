// Cờ tính năng (KV live:flags): bật tắt hoặc giá trị số, chuỗi. Game đọc qua GET /v1/live.
// Route: GET /v1/admin/live -> LiveConfig, PUT /v1/admin/live/flags Record<string, LiveFlag> -> LiveConfig.
import { useEffect, useState } from 'react';
import type { LiveConfig, LiveFlag } from '@nxt/core';
import { adminGet, adminPut } from '../api';
import { fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

type Kind = 'boolean' | 'number' | 'string';
interface Row {
  key: string;
  kind: Kind;
  value: LiveFlag;
}

/** Khớp checkLiveFlags (@nxt/core net-admin.ts). */
const KEY_RE = /^[A-Za-z0-9_.-]{1,40}$/;

const toRows = (flags: Record<string, LiveFlag>): Row[] =>
  Object.keys(flags)
    .sort()
    .map(k => ({ key: k, kind: typeof flags[k] as Kind, value: flags[k]! }));

const show = (v: LiveFlag | undefined) => (v === undefined ? 'không có' : typeof v === 'string' ? `"${v}"` : String(v));

export function Flags() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [newKey, setNewKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  useEffect(() => {
    if (live.data) setRows(toRows(live.data.flags));
  }, [live.data]);

  const orig = live.data?.flags ?? {};
  const next: Record<string, LiveFlag> = Object.fromEntries(rows.map(r => [r.key, r.value]));
  const changes = [...new Set([...Object.keys(orig), ...Object.keys(next)])]
    .sort()
    .filter(k => orig[k] !== next[k])
    .map(k => `${k}: ${show(orig[k])} thành ${show(next[k])}`);
  const badNumber = rows.some(r => r.kind === 'number' && !Number.isFinite(r.value as number));

  const set = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setKind = (i: number, kind: Kind) => set(i, { kind, value: kind === 'boolean' ? false : kind === 'number' ? 0 : '' });

  const save = async () => {
    if (!(await confirm({ title: 'Ghi cờ tính năng', lines: changes, okText: 'Ghi', danger: true }))) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPut<LiveConfig>('/v1/admin/live/flags', next);
      live.setData(v);
      setNote({ kind: 'ok', text: 'Đã ghi cờ. Game nhận khi tải lại /v1/live.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;

  const keyOk = KEY_RE.test(newKey) && !rows.some(r => r.key === newKey);

  return (
    <section className="card narrow">
      <div className="row spread">
        <div>
          <h2>Cờ tính năng</h2>
          <small className="muted">KV live:flags, cập nhật {fmtTime(live.data!.at)}</small>
        </div>
        <button type="button" onClick={live.reload}>
          Tải lại
        </button>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Khóa</th>
              <th>Kiểu</th>
              <th>Giá trị</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Chưa có cờ nào.
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={r.key} className={orig[r.key] !== r.value ? 'changed' : ''}>
                <td className="mono">{r.key}</td>
                <td>
                  <select value={r.kind} onChange={e => setKind(i, e.target.value as Kind)} aria-label={`Kiểu ${r.key}`}>
                    <option value="boolean">bật tắt</option>
                    <option value="number">số</option>
                    <option value="string">chuỗi</option>
                  </select>
                </td>
                <td>
                  {r.kind === 'boolean' ? (
                    <label className="switch">
                      <input type="checkbox" checked={r.value === true} onChange={e => set(i, { value: e.target.checked })} />
                      <span>{r.value ? 'Bật' : 'Tắt'}</span>
                    </label>
                  ) : r.kind === 'number' ? (
                    <input type="number" value={Number.isFinite(r.value as number) ? (r.value as number) : ''} onChange={e => set(i, { value: e.target.value === '' ? NaN : Number(e.target.value) })} aria-label={r.key} />
                  ) : (
                    <input value={String(r.value)} onChange={e => set(i, { value: e.target.value })} aria-label={r.key} />
                  )}
                </td>
                <td>
                  <button type="button" className="link danger-text" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}>
                    Bỏ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="row"
        onSubmit={e => {
          e.preventDefault();
          if (!keyOk) return;
          setRows(rs => [...rs, { key: newKey, kind: 'boolean', value: false }]);
          setNewKey('');
        }}
      >
        <input className="mono" placeholder="khoa_moi" value={newKey} onChange={e => setNewKey(e.target.value.trim())} aria-label="Khóa cờ mới" />
        <button type="submit" disabled={!keyOk}>
          Thêm cờ
        </button>
        {newKey && !keyOk && <small className="muted">Tối đa 40 ký tự: chữ, số, gạch dưới, gạch ngang, chấm; không trùng.</small>}
      </form>
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        {changes.length > 0 && <span className="muted">{changes.length} thay đổi</span>}
        <button type="button" disabled={changes.length === 0} onClick={() => setRows(toRows(orig))}>
          Hoàn tác
        </button>
        <button type="button" className="primary" disabled={changes.length === 0 || badNumber || busy} onClick={() => void save()}>
          {busy ? 'Đang ghi' : 'Ghi'}
        </button>
      </div>
    </section>
  );
}
