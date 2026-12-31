// Nội dung: version dữ liệu game đang chạy (KV content:version) và các version đã đẩy (pnpm publish-content), chọn version khác.
// Route: GET /v1/admin/content -> { active, versions }, POST /v1/admin/content/activate { version } -> { active }.
import { useState } from 'react';
import type { AdminContentList as ContentList } from '@nxt/core';
import { adminGet, adminPost } from '../api';
import { fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

export function ContentPage() {
  const list = useLoad(() => adminGet<ContentList>('/v1/admin/content'), []);
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<NoticeState>(null);

  const activate = async (version: string) => {
    const ok = await confirm({
      title: `Chạy version ${version}`,
      lines: [`Đang chạy: ${list.data?.active ?? 'không rõ'}`, 'Người chơi nhận dữ liệu mới khi tải lại nội dung. Số liệu lệch giữa máy và server có thể làm lệnh bị từ chối tới lúc đó.'],
      okText: 'Chạy version này',
      danger: true
    });
    if (!ok) return;
    setBusy(version);
    setNote(null);
    try {
      const r = await adminPost<{ active: string }>('/v1/admin/content/activate', { version });
      if (list.data) list.setData({ ...list.data, active: r.active });
      setNote({ kind: 'ok', text: `Đang chạy ${r.active}.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy('');
    }
  };

  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorBox text={list.error} onRetry={list.reload} />;
  const d = list.data!;
  const sorted = [...d.versions].sort((a, b) => b.at - a.at);

  return (
    <section className="card narrow">
      <div className="row spread">
        <div>
          <h2>Nội dung</h2>
          <small className="muted">
            Đang chạy <b className="mono">{d.active || 'chưa có'}</b>. Đẩy version mới bằng <code>pnpm publish-content</code>.
          </small>
        </div>
        <button type="button" onClick={list.reload}>
          Tải lại
        </button>
      </div>
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Version</th>
              <th>Đẩy lúc</th>
              <th>Cỡ</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Chưa có version nào trong KV.
                </td>
              </tr>
            )}
            {sorted.map(v => (
              <tr key={v.version} className={v.version === d.active ? 'sel' : ''}>
                <td className="mono">{v.version}</td>
                <td>{fmtTime(v.at)}</td>
                <td>{(v.size / 1024).toFixed(0)} KB</td>
                <td>
                  {v.version === d.active ? (
                    <span className="tag ok">Đang chạy</span>
                  ) : (
                    <button type="button" disabled={!!busy} onClick={() => void activate(v.version)}>
                      {busy === v.version ? 'Đang đổi' : 'Chạy version này'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
