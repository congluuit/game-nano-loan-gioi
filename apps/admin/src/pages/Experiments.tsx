// Trang Thử nghiệm A/B. Sửa bật tắt, ngày bắt đầu kết thúc, round và trọng số biến thể;
// ghi KV live:experiments, người chơi mới vào nhóm theo trọng số mới sau tối đa khoảng một phút, không cần deploy. Người đã
// chia giữ nhóm (D1 experiment_assignments), tăng round là chia lại tất cả. Danh sách biến thể và tham số chỉ đổi ở data.
// Route: GET /v1/admin/experiments -> AdminExperimentsView, PUT /v1/admin/experiments ExperimentsOverride -> AdminExperimentsView.
// ?mock=1 dùng dữ liệu mẫu ngay trong file này (mock.ts chung không thuộc task).
import { useEffect, useState } from 'react';
import { checkExperimentsOverride, experimentActive, experimentDefaults, mergeExperiments } from '@nxt/core';
import type { AdminExperimentRow, AdminExperimentsView, ExperimentId, ExperimentOverride, ExperimentsOverride } from '@nxt/core';
import { adminGet, adminPut, mockMode } from '../api';
import { fmtNum, fmtTime, fromLocalInput, toLocalInput } from '../format';
import { ErrorBox, Field, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

const PATH = '/v1/admin/experiments';

/** Bản đang sửa của một thử nghiệm: ngày để dạng chuỗi input, trọng số dạng số (NaN khi ô hỏng). */
interface Draft {
  enabled: boolean;
  start: string;
  end: string;
  round: number;
  weights: Record<string, number>;
}

const draftOf = (r: AdminExperimentRow): Draft => ({
  enabled: r.def.enabled,
  start: r.def.startAt ? toLocalInput(r.def.startAt) : '',
  end: r.def.endAt ? toLocalInput(r.def.endAt) : '',
  round: r.def.round,
  weights: Object.fromEntries(r.def.variants.map(v => [v.id, v.weight]))
});

const timeOf = (v: string): number | null => (v ? fromLocalInput(v) : null);

const overrideOf = (d: Draft): ExperimentOverride => ({
  enabled: d.enabled,
  startAt: timeOf(d.start),
  endAt: timeOf(d.end),
  round: d.round,
  weights: { ...d.weights }
});

/** Dòng mô tả thay đổi cho hộp xác nhận. */
function changesOf(row: AdminExperimentRow, d: Draft): string[] {
  const out: string[] = [];
  const o = overrideOf(d);
  const name = row.def.name;
  if (o.enabled !== row.def.enabled) out.push(`${name}: ${o.enabled ? 'bật' : 'tắt'}`);
  if (o.startAt !== row.def.startAt) out.push(`${name}: bắt đầu ${fmtTime(row.def.startAt)} thành ${fmtTime(o.startAt)}`);
  if (o.endAt !== row.def.endAt) out.push(`${name}: kết thúc ${fmtTime(row.def.endAt)} thành ${fmtTime(o.endAt)}`);
  if (o.round !== row.def.round) out.push(`${name}: round ${row.def.round} thành ${o.round} (chia lại mọi người)`);
  for (const v of row.def.variants) {
    const w = o.weights[v.id];
    if (w !== v.weight) out.push(`${name}: trọng số ${v.id} ${v.weight} thành ${w}`);
  }
  return out;
}

const paramText = (v: AdminExperimentRow['def']['variants'][number]): string => {
  const parts: string[] = [];
  if (v.skip && v.skip.length > 0) parts.push(`bỏ bước ${v.skip.join(', ')}`);
  if (typeof v.minPrice === 'number') parts.push(`mở Nạp Đầu từ ${fmtNum(v.minPrice)} đ`);
  return parts.join('; ') || 'mặc định';
};

// Dữ liệu mẫu (admin ?mock=1)

let mockOver: ExperimentsOverride = {
  tutorial: { enabled: true, startAt: Date.now() - 3 * 86_400_000, endAt: null, round: 1, weights: { control: 50, ngan: 50 } }
};
const mockCounts: Record<ExperimentId, Record<string, number>> = {
  tutorial: { control: 412, ngan: 398 },
  first_topup_price: { control: 0, cao: 0 }
};

function mockView(): AdminExperimentsView {
  const base = experimentDefaults();
  const config = mergeExperiments(base, mockOver);
  const now = Date.now();
  return {
    at: now,
    experiments: (Object.keys(config) as ExperimentId[]).map(id => ({
      id, def: config[id], base: base[id], overridden: !!mockOver[id], active: experimentActive(config[id], now), counts: { ...mockCounts[id] }
    }))
  };
}

async function mockPut(body: ExperimentsOverride): Promise<AdminExperimentsView> {
  const r = checkExperimentsOverride(body);
  if (!r.ok) throw new Error(r.error);
  mockOver = r.value;
  return mockView();
}

const load = () => (mockMode() ? Promise.resolve(mockView()) : adminGet<AdminExperimentsView>(PATH));
const put = (body: ExperimentsOverride) => (mockMode() ? mockPut(body) : adminPut<AdminExperimentsView>(PATH, body));

// Trang

export function Experiments() {
  const view = useLoad(load, []);
  const confirm = useConfirm();
  const [drafts, setDrafts] = useState<Partial<Record<ExperimentId, Draft>>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  useEffect(() => {
    if (view.data) setDrafts(Object.fromEntries(view.data.experiments.map(r => [r.id, draftOf(r)])));
  }, [view.data]);

  if (view.loading && !view.data) return <Spinner />;
  if (view.error) return <ErrorBox text={view.error} onRetry={view.reload} />;
  const rows = view.data!.experiments;

  const body: ExperimentsOverride = {};
  for (const r of rows) {
    const d = drafts[r.id];
    if (d) body[r.id] = overrideOf(d);
  }
  const check = checkExperimentsOverride(body);
  const changes = rows.flatMap(r => (drafts[r.id] ? changesOf(r, drafts[r.id]!) : []));
  const set = (id: ExperimentId, patch: Partial<Draft>) => setDrafts(ds => ({ ...ds, [id]: { ...ds[id]!, ...patch } }));

  const save = async () => {
    if (!check.ok) return;
    if (!(await confirm({ title: 'Ghi thử nghiệm', lines: changes, okText: 'Ghi', danger: true }))) return;
    setBusy(true);
    setNote(null);
    try {
      view.setData(await put(check.value));
      setNote({ kind: 'ok', text: 'Đã ghi. Người chơi mới vào nhóm theo cấu hình này sau tối đa khoảng một phút.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!(await confirm({ title: 'Về mặc định trong data', lines: ['Xóa bản KV, mọi thử nghiệm theo online/experiments.json.'], okText: 'Về mặc định', danger: true }))) return;
    setBusy(true);
    setNote(null);
    try {
      view.setData(await put({}));
      setNote({ kind: 'ok', text: 'Đã về mặc định trong data.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card narrow">
      <div className="row spread">
        <div>
          <h2>Thử nghiệm A/B</h2>
          <small className="muted">KV live:experiments đè lên data, đọc lúc {fmtTime(view.data!.at)}</small>
        </div>
        <button type="button" onClick={view.reload}>
          Tải lại
        </button>
      </div>
      <p className="muted">
        Người chơi được chia một lần (băm mã người chơi), rồi giữ nhóm. Đổi trọng số chỉ ảnh hưởng người chưa chia; tăng round là chia lại tất cả.
        Phễu lọc theo tag exp:thử_nghiệm=biến_thể.
      </p>
      {rows.map(r => {
        const d = drafts[r.id];
        if (!d) return null;
        const total = r.def.variants.reduce((s, v) => s + (Number.isFinite(d.weights[v.id]) ? d.weights[v.id]! : 0), 0);
        const assigned = Object.values(r.counts).reduce((s, n) => s + n, 0);
        return (
          <div key={r.id} className="card" data-testid={`exp-${r.id}`}>
            <div className="row spread">
              <div>
                <h3>
                  {r.def.name}
                  <span className={`tag ${r.active ? 'ok' : ''}`}>{r.active ? 'Đang chia nhóm' : 'Không chạy'}</span>
                  {r.overridden && <span className="tag warn">Đã sửa trên KV</span>}
                </h3>
                <small className="muted mono">{r.id}</small>
              </div>
              <label className="switch">
                <input type="checkbox" checked={d.enabled} onChange={e => set(r.id, { enabled: e.target.checked })} aria-label={`Bật ${r.id}`} />
                <span>{d.enabled ? 'Bật' : 'Tắt'}</span>
              </label>
            </div>
            <div className="grid4">
              <Field label="Bắt đầu (giờ VN)" hint="Để trống là chạy ngay">
                <input type="datetime-local" value={d.start} onChange={e => set(r.id, { start: e.target.value })} />
              </Field>
              <Field label="Kết thúc (giờ VN)" hint="Để trống là không hạn">
                <input type="datetime-local" value={d.end} onChange={e => set(r.id, { end: e.target.value })} />
              </Field>
              <Field label="Round" hint="Tăng lên là chia lại mọi người">
                <input type="number" min={1} step={1} value={d.round} onChange={e => set(r.id, { round: Math.floor(Number(e.target.value)) })} />
              </Field>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Biến thể</th>
                    <th>Nội dung</th>
                    <th>Trọng số</th>
                    <th>Tỷ lệ</th>
                    <th>Đã chia (round {r.def.round})</th>
                  </tr>
                </thead>
                <tbody>
                  {r.def.variants.map(v => {
                    const w = d.weights[v.id]!;
                    const pct = total > 0 && Number.isFinite(w) ? Math.round((w / total) * 1000) / 10 : 0;
                    const n = r.counts[v.id] ?? 0;
                    return (
                      <tr key={v.id} className={w !== v.weight ? 'changed' : ''}>
                        <td className="mono">{v.id}</td>
                        <td>
                          {v.note ?? ''}
                          <br />
                          <small className="muted">{paramText(v)}</small>
                        </td>
                        <td>
                          <input type="number" min={0} step={1} value={Number.isFinite(w) ? w : ''} aria-label={`Trọng số ${r.id} ${v.id}`}
                            onChange={e => set(r.id, { weights: { ...d.weights, [v.id]: e.target.value === '' ? NaN : Number(e.target.value) } })} />
                        </td>
                        <td>{pct}%</td>
                        <td>
                          {fmtNum(n)}
                          {assigned > 0 && <small className="muted"> ({Math.round((n / assigned) * 1000) / 10}%)</small>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {!check.ok && <Notice value={{ kind: 'err', text: check.error }} />}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row">
        <button type="button" onClick={reset} disabled={busy}>
          Về mặc định data
        </button>
        <button type="button" className="primary" onClick={save} disabled={busy || !check.ok || changes.length === 0}>
          {busy ? 'Đang ghi' : `Ghi ${changes.length} thay đổi`}
        </button>
      </div>
    </section>
  );
}
