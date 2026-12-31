// Bảng nội dung hẹn giờ ở trang Lịch mùa: tướng, chương, skin, gói có ngày ra mắt trong
// release.json (cộng mục admin đã đè), ngày theo dữ liệu, đè ngày, bỏ đè. Ghi PUT /v1/admin/live/release (LiveReleaseBody: khóa
// `<loại>:<id>`, ISO giờ Việt Nam hoặc null là bỏ đè), máy chủ kiểm nội dung có thật.
import { useMemo, useState } from 'react';
import type { GameContent, LiveConfig } from '@nxt/core';
import { RELEASE_KINDS, type ReleaseKind } from '@nxt/data';
import { fmtTime, fromLocalInput, toLocalInput } from '../format';
import { RELEASE_LABEL, liveReviewApi, releaseName } from '../liveReview';
import { Notice, errNotice, useConfirm, type NoticeState } from '../ui';

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO có múi giờ +07:00 từ ms (như release.json). */
function isoVn(ms: number): string {
  const d = new Date(ms + 7 * 3_600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+07:00`;
}

interface Row {
  key: string;
  kind: ReleaseKind;
  id: string;
  name: string;
  /** Ngày trong release.json, null là dữ liệu không hẹn giờ (chỉ có đè). */
  data: number | null;
  override: number | null;
}

export function ReleaseTable({ base, live, now, onSaved }: { base: GameContent; live: LiveConfig; now: number; onSaved: (v: LiveConfig) => void }) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<NoticeState>(null);
  const overrides = live.events?.release ?? {};

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const keys = new Set<string>();
    for (const kind of RELEASE_KINDS) for (const id of Object.keys(base.release[kind])) keys.add(`${kind}:${id}`);
    for (const k of Object.keys(overrides)) keys.add(k);
    for (const key of keys) {
      const i = key.indexOf(':');
      const kind = key.slice(0, i) as ReleaseKind;
      const id = key.slice(i + 1);
      if (!RELEASE_KINDS.includes(kind)) continue;
      const iso = base.release[kind][id];
      const ov = overrides[key];
      out.push({
        key,
        kind,
        id,
        name: releaseName(base, kind, id),
        data: iso ? Date.parse(iso) : null,
        override: ov ? Date.parse(ov) : null
      });
    }
    const at = (r: Row) => r.override ?? r.data ?? 0;
    return out.sort((a, b) => at(a) - at(b) || RELEASE_KINDS.indexOf(a.kind) - RELEASE_KINDS.indexOf(b.kind) || a.id.localeCompare(b.id));
  }, [base, overrides]);

  const write = async (r: Row, value: string | null) => {
    const lines =
      value === null
        ? [`Bỏ đè, về ngày dữ liệu ${r.data ? fmtTime(r.data) : '(không hẹn giờ, ra mắt ngay)'}`]
        : [`Ra mắt lúc ${fmtTime(Date.parse(value))} (giờ Việt Nam)`, ...(Date.parse(value) <= now ? ['Mốc này đã qua: nội dung ra mắt ngay khi ghi.'] : [])];
    const ok = await confirm({ title: `${RELEASE_LABEL[r.kind]} ${r.name}`, lines, okText: 'Ghi' });
    if (!ok) return;
    setBusy(r.key);
    setNote(null);
    try {
      const v = await liveReviewApi.release({ [r.key]: value });
      onSaved(v);
      setDraft(d => {
        const { [r.key]: _x, ...rest } = d;
        return rest;
      });
      setNote({ kind: 'ok', text: value === null ? `Đã bỏ đè ${r.name}.` : `Đã đè ngày ra mắt ${r.name}.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card">
      <h2>Nội dung hẹn giờ</h2>
      <small className="muted">
        Tướng, chương, skin, gói ra mắt theo release.json; trước giờ đó tướng không vào hồ chiêu mộ, chương khóa, skin và gói ẩn ở màn Nạp. Đè ngày áp cho mọi máy chủ.
      </small>
      <Notice value={note} onClose={() => setNote(null)} />
      {rows.length === 0 ? (
        <p className="muted">Dữ liệu chưa có nội dung hẹn giờ.</p>
      ) : (
        <div className="table-wrap">
          <table className="table release">
            <thead>
              <tr>
                <th>Loại</th>
                <th>Nội dung</th>
                <th>Ngày theo dữ liệu</th>
                <th>Ngày đang dùng</th>
                <th>Đè ngày (giờ Việt Nam)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const eff = r.override ?? r.data;
                const released = eff === null || eff <= now;
                const val = draft[r.key] ?? (r.override ? toLocalInput(r.override) : '');
                const ms = fromLocalInput(val);
                const dirty = r.key in draft && Number.isFinite(ms) && ms !== r.override;
                return (
                  <tr key={r.key} className={r.override ? 'changed' : ''}>
                    <td className="nowrap">{RELEASE_LABEL[r.kind]}</td>
                    <td>
                      <b>{r.name}</b>
                      <div className="small muted mono">{r.key}</div>
                    </td>
                    <td className="nowrap">{r.data ? fmtTime(r.data) : <span className="muted">không hẹn giờ</span>}</td>
                    <td className="nowrap">
                      {eff ? fmtTime(eff) : <span className="muted">đã có</span>}
                      <div>
                        {released ? <span className="tag ok">đã ra mắt</span> : <span className="tag">sắp ra mắt</span>}
                        {r.override !== null && <span className="tag warn">đè tay</span>}
                      </div>
                    </td>
                    <td className="nowrap">
                      <div className="row">
                        <input
                          type="datetime-local"
                          value={val}
                          aria-label={`Đè ngày ra mắt ${r.name}`}
                          onChange={e => setDraft(d => ({ ...d, [r.key]: e.target.value }))}
                        />
                        <button type="button" disabled={!dirty || busy === r.key} onClick={() => void write(r, isoVn(ms))}>
                          Đè ngày
                        </button>
                        <button type="button" disabled={r.override === null || busy === r.key} onClick={() => void write(r, null)}>
                          Bỏ đè
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
