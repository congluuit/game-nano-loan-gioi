// Giftcode: tạo một mã hoặc sinh nhiều mã có tiền tố, số lượt toàn server, hạn, tắt mã, xuất CSV.
// Route: GET /v1/admin/giftcodes, POST /v1/admin/giftcodes, POST /v1/admin/giftcodes/:code/disable.
import { useMemo, useState } from 'react';
import type { AdminGiftcode, AdminGiftcodeBody } from '@nxt/core';
import { onlineAdmin, type Reward } from '@nxt/data';
import { adminGet, adminPost } from '../api';
import { csvCell, downloadText, fmtNum, fmtTime, fromLocalInput, rewardText, toLocalInput } from '../format';
import { ErrorBox, Field, Notice, RewardEditor, RewardLine, Spinner, errNotice, rewardError, useConfirm, useLoad, type NoticeState } from '../ui';
import { ServerScopeSelect, scopeText } from '../ServerPicker';
import { currentServer } from '../servers';

const DAY = 86_400_000;
const CODE_RE = /^[A-Z0-9]{4,24}$/;
const PREFIX_RE = /^[A-Z0-9]{0,12}$/;

type Status = 'live' | 'pending' | 'expired' | 'disabled' | 'used_up';
const STATUS_NAME: Record<Status, string> = {
  live: 'Đang chạy',
  pending: 'Chưa mở',
  expired: 'Hết hạn',
  disabled: 'Đã tắt',
  used_up: 'Hết lượt'
};

function statusOf(c: AdminGiftcode, now: number): Status {
  if (c.disabled) return 'disabled';
  if (c.expiresAt && now >= c.expiresAt) return 'expired';
  if (c.maxUses > 0 && c.used >= c.maxUses) return 'used_up';
  if (c.startsAt && now < c.startsAt) return 'pending';
  return 'live';
}

function toCsv(list: AdminGiftcode[]): string {
  const now = Date.now();
  const head = ['code', 'reward', 'max_uses', 'used', 'starts_at', 'expires_at', 'status', 'note', 'title', 'created_by', 'created_at'];
  const rows = list.map(c =>
    [c.code, rewardText(c.reward), c.maxUses, c.used, fmtTime(c.startsAt), fmtTime(c.expiresAt), STATUS_NAME[statusOf(c, now)], c.note, c.title ?? '', c.createdBy, fmtTime(c.createdAt)]
      .map(csvCell)
      .join(',')
  );
  return [head.join(','), ...rows].join('\r\n');
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

export function Giftcodes() {
  const list = useLoad(() => adminGet<{ codes: AdminGiftcode[] }>('/v1/admin/giftcodes'), []);
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [made, setMade] = useState<AdminGiftcode[]>([]);
  const confirm = useConfirm();
  const [note, setNote] = useState<NoticeState>(null);

  const now = Date.now();
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return (list.data?.codes ?? []).filter(c => (!f || c.code.includes(f) || c.note.toUpperCase().includes(f)) && (!status || statusOf(c, now) === status));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data, filter, status]);

  const disable = async (c: AdminGiftcode) => {
    const ok = await confirm({ title: `Tắt mã ${c.code}`, lines: ['Người chơi nhập mã này sẽ bị từ chối. Không bật lại được.', `Đã dùng ${fmtNum(c.used)} lượt.`], okText: 'Tắt mã', danger: true });
    if (!ok) return;
    try {
      const v = await adminPost<AdminGiftcode>(`/v1/admin/giftcodes/${encodeURIComponent(c.code)}/disable`);
      list.setData({ codes: (list.data?.codes ?? []).map(x => (x.code === v.code ? v : x)) });
      setNote({ kind: 'ok', text: `Đã tắt ${c.code}.` });
    } catch (e) {
      setNote(errNotice(e));
    }
  };

  return (
    <div className="stack">
      <CreateForm
        onMade={codes => {
          setMade(codes);
          list.setData({ codes: [...codes, ...(list.data?.codes ?? [])] });
        }}
      />
      {made.length > 0 && (
        <div className="card">
          <div className="row spread">
            <h3>Vừa tạo {made.length} mã</h3>
            <button type="button" onClick={() => downloadText(`giftcode-moi-${stamp()}.csv`, toCsv(made))}>
              Xuất CSV mã vừa tạo
            </button>
          </div>
          <p className="mono codes">{made.map(c => c.code).join('  ')}</p>
        </div>
      )}
      <section className="card">
        <div className="row spread">
          <h2>Danh sách mã</h2>
          <div className="row">
            <input placeholder="Lọc mã hay ghi chú" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Lọc mã" />
            <select value={status} onChange={e => setStatus(e.target.value as Status | '')} aria-label="Lọc trạng thái">
              <option value="">Mọi trạng thái</option>
              {(Object.keys(STATUS_NAME) as Status[]).map(s => (
                <option key={s} value={s}>
                  {STATUS_NAME[s]}
                </option>
              ))}
            </select>
            <button type="button" disabled={shown.length === 0} onClick={() => downloadText(`giftcode-${stamp()}.csv`, toCsv(shown))}>
              Xuất CSV ({shown.length})
            </button>
            <button type="button" onClick={list.reload}>
              Tải lại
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
                  <th>Mã</th>
                  <th>Quà</th>
                  <th>Đã dùng</th>
                  <th>Mở</th>
                  <th>Hạn</th>
                  <th>Trạng thái</th>
                  <th>Ghi chú</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={8} className="muted">
                      Không có mã nào.
                    </td>
                  </tr>
                )}
                {shown.map(c => {
                  const st = statusOf(c, now);
                  return (
                    <tr key={c.code}>
                      <td className="mono">
                        {c.code}
                        {c.serverId && <span className="tag">{c.serverId}</span>}
                      </td>
                      <td>
                        <RewardLine value={c.reward} />
                      </td>
                      <td>
                        {fmtNum(c.used)} / {c.maxUses > 0 ? fmtNum(c.maxUses) : 'không giới hạn'}
                      </td>
                      <td>{fmtTime(c.startsAt)}</td>
                      <td>{fmtTime(c.expiresAt)}</td>
                      <td>
                        <span className={`tag ${st === 'live' ? 'ok' : st === 'disabled' ? 'danger' : ''}`}>{STATUS_NAME[st]}</span>
                      </td>
                      <td>
                        {c.note}
                        {c.title && <div className="muted small">Thư: {c.title}</div>}
                      </td>
                      <td>
                        {!c.disabled && (
                          <button type="button" className="link danger-text" onClick={() => void disable(c)}>
                            Tắt
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function CreateForm({ onMade }: { onMade: (codes: AdminGiftcode[]) => void }) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<'one' | 'many'>('one');
  const [code, setCode] = useState('');
  const [prefix, setPrefix] = useState('NXT');
  const [count, setCount] = useState(100);
  const [reward, setReward] = useState<Reward>([{ item: 'kimcuong', qty: 100 }]);
  const [maxUses, setMaxUses] = useState(0);
  const [startsAt, setStartsAt] = useState(() => toLocalInput(Date.now()));
  const [expiresAt, setExpiresAt] = useState(() => toLocalInput(Date.now() + 14 * DAY));
  const [noteText, setNoteText] = useState('');
  const [title, setTitle] = useState('');
  const [serverId, setServerId] = useState(currentServer);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  const s = fromLocalInput(startsAt);
  const e = fromLocalInput(expiresAt);
  const maxCount = onlineAdmin.giftcodeMaxCount;
  const err =
    mode === 'one' && !CODE_RE.test(code)
      ? 'Mã gồm 4 đến 24 chữ in hoa hoặc số, không dấu.'
      : mode === 'many' && !PREFIX_RE.test(prefix)
        ? 'Tiền tố tối đa 12 chữ in hoa hoặc số.'
        : mode === 'many' && !(count >= 1 && count <= maxCount)
          ? `Số mã từ 1 tới ${maxCount}.`
          : rewardError(reward) ||
            (!(maxUses >= 0) ? 'Số lượt không âm.' : '') ||
            (!Number.isFinite(e) ? 'Cần hạn dùng.' : Number.isFinite(s) && e <= s ? 'Hạn phải sau lúc mở.' : e <= Date.now() ? 'Hạn đã qua.' : '');

  const create = async () => {
    const lines = [
      mode === 'one' ? `Mã: ${code}` : `Sinh ${count} mã tiền tố ${prefix || '(không)'}`,
      `Quà: ${rewardText(reward)}`,
      `Lượt toàn server: ${maxUses > 0 ? fmtNum(maxUses) : 'không giới hạn'}${mode === 'many' ? ' mỗi mã' : ''}, mỗi tài khoản một lần`,
      `Mở ${fmtTime(Number.isFinite(s) ? s : Date.now())}, hạn ${fmtTime(e)}`,
      `Dùng được ở: ${scopeText(serverId)}`
    ];
    if (!(await confirm({ title: 'Tạo giftcode', lines, okText: 'Tạo' }))) return;
    setBusy(true);
    setNote(null);
    const body: AdminGiftcodeBody = {
      reward,
      maxUses,
      expiresAt: e,
      ...(Number.isFinite(s) ? { startsAt: s } : {}),
      ...(noteText.trim() ? { note: noteText.trim() } : {}),
      ...(title.trim() ? { title: title.trim() } : {}),
      ...(mode === 'one' ? { code } : { prefix, count }),
      ...(serverId ? { serverId } : {})
    };
    try {
      const res = await adminPost<{ codes: AdminGiftcode[] }>('/v1/admin/giftcodes', body);
      onMade(res.codes);
      setNote({ kind: 'ok', text: `Đã tạo ${res.codes.length} mã.` });
      if (mode === 'one') setCode('');
    } catch (er) {
      setNote(errNotice(er));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="row spread">
        <h2>Tạo giftcode</h2>
        <div className="seg" role="tablist">
          <button type="button" className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>
            Một mã
          </button>
          <button type="button" className={mode === 'many' ? 'on' : ''} onClick={() => setMode('many')}>
            Sinh nhiều mã
          </button>
        </div>
      </div>
      <div className="grid4">
        {mode === 'one' ? (
          <Field label="Mã" hint="Chữ in hoa và số">
            <input className="mono" value={code} maxLength={24} onChange={ev => setCode(ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="RAMATNATRA" />
          </Field>
        ) : (
          <>
            <Field label="Tiền tố">
              <input className="mono" value={prefix} maxLength={12} onChange={ev => setPrefix(ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </Field>
            <Field label="Số mã" hint={`Tối đa ${maxCount}`}>
              <input type="number" min={1} max={maxCount} value={count} onChange={ev => setCount(Math.floor(Number(ev.target.value)))} />
            </Field>
          </>
        )}
        <Field label="Lượt toàn server" hint="0 là không giới hạn">
          <input type="number" min={0} value={maxUses} onChange={ev => setMaxUses(Math.floor(Number(ev.target.value)))} />
        </Field>
        <Field label="Mở lúc (giờ VN)">
          <input type="datetime-local" value={startsAt} onChange={ev => setStartsAt(ev.target.value)} />
        </Field>
        <Field label="Hạn (giờ VN)">
          <input type="datetime-local" value={expiresAt} onChange={ev => setExpiresAt(ev.target.value)} />
        </Field>
        <Field label="Tiêu đề thư quà" hint="Trống thì là Quà mã <mã>">
          <input value={title} maxLength={60} onChange={ev => setTitle(ev.target.value)} />
        </Field>
        <Field label="Ghi chú">
          <input value={noteText} maxLength={100} onChange={ev => setNoteText(ev.target.value)} placeholder="Dịp phát mã" />
        </Field>
        <Field label="Máy chủ dùng được" hint="Mọi máy chủ hoặc chỉ một máy chủ">
          <ServerScopeSelect value={serverId} onChange={setServerId} />
        </Field>
      </div>
      <Field label="Quà" group>
        <RewardEditor value={reward} onChange={setReward} />
      </Field>
      {err && <p className="muted warn-text">{err}</p>}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" className="primary" disabled={!!err || busy} onClick={() => void create()}>
          {busy ? 'Đang tạo' : mode === 'one' ? 'Tạo mã' : `Sinh ${count} mã`}
        </button>
      </div>
    </section>
  );
}
