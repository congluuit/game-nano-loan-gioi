// Trang Máy chủ: bảng máy chủ (trạng thái, nhân vật trên sức chứa theo màu serverCrowd, hoạt động,
// người nạp, ngày mở, cụm, gộp vào), mở máy chủ mới một bấm, sửa từng dòng (tên, sức chứa, trạng thái, giờ mở, Gợi ý, đặc quyền).
// Mỗi dòng có Gộp vào (xem trước tên trùng, bang trùng, việc đang dở), Dò rác, Xóa sạch, Đóng hẳn; thao
// tác phá dữ liệu phải gõ lại id máy chủ. Khung Việc nền hỏi GET /v1/admin/server-ops mỗi 2 giây khi có việc đang chạy, việc xong thì
// tải lại bảng.
// Route: GET, POST /v1/admin/servers, PATCH (hoặc POST) /v1/admin/servers/:id; hợp đồng ở @nxt/core net-servers.ts phần Admin.
// Việc máy chủ: api.ts serverOpsApi, hợp đồng @nxt/core net-server-ops.ts. ?mock=1 giả lập ở mockServers.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdminServerCreateBody, AdminServerRow, AdminServerUpdateBody, MergePreview, ServerOpJob, ServerOpsResponse } from '@nxt/core';
import { serverCrowd } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { ErrorBox, Field, Notice, RewardEditor, Spinner, errNotice, rewardError, useConfirm, useLoad, type NoticeState } from '../ui';
import { fmtNum, fmtTime, fromLocalInput, rewardText, toLocalInput } from '../format';
import { errorText, serverOpsApi } from '../api';
import { CrowdDot } from '../ServerPicker';
import {
  OP_COUNT_NAMES,
  OP_KIND_NAMES,
  OP_STATE_NAMES,
  OP_STATE_TAG,
  STATUS_NAMES,
  opRunning,
  opTouches,
  serversApi,
  setCurrentServer,
  useCurrentServer
} from '../servers';

const ID_RE = /^[a-z0-9_]{1,16}$/;
const EDITABLE: ReadonlyArray<NonNullable<AdminServerUpdateBody['status']>> = ['open', 'full', 'maintenance', 'hidden'];
const LOCKED = new Set<AdminServerRow['status']>(['merged', 'closed', 'wiping']);
/** Không làm nguồn hay đích gộp được. */
const NO_MERGE = LOCKED;
const POLL_MS = 2000;

const CROWD_NAMES = { free: 'Thông thoáng', busy: 'Đông', full: 'Đầy', maintenance: 'Bảo trì', soon: 'Sắp mở' } as const;

type PanelKind = 'edit' | 'merge' | 'wipe' | 'close';
type Panel = { id: string; kind: PanelKind } | null;

function crowdOf(s: AdminServerRow) {
  return s.status === 'hidden' || s.status === 'merged' || s.status === 'closed' || s.status === 'wiping' ? 'maintenance' : serverCrowd(s, onlineServers.busyRatio);
}

/** Id gợi ý cho máy chủ mới: s<số lớn nhất + 1>. */
function nextId(list: AdminServerRow[]): string {
  let n = 0;
  for (const s of list) {
    const m = /^s(\d+)$/.exec(s.id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `s${n + 1}`;
}

const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000));

/** Đồng hồ chạy lại mỗi giây khi on (đếm ngược chờ đệm). */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** Việc nền: hỏi một lần lúc mở trang, rồi mỗi 2 giây khi có việc đang chạy; việc chạy xong thì gọi onFinish. */
function useServerOps(onFinish: (job: ServerOpJob | null) => void) {
  const [data, setData] = useState<ServerOpsResponse | null>(null);
  const [error, setError] = useState('');
  const activeRef = useRef('');
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  const refresh = useCallback(async () => {
    try {
      const res = await serverOpsApi.list();
      setError('');
      setData(res);
      const prev = activeRef.current;
      const cur = res.current && opRunning(res.current) ? res.current.id : '';
      activeRef.current = cur;
      if (prev && prev !== cur) finishRef.current(res.current?.id === prev ? res.current : (res.recent.find(j => j.id === prev) ?? null));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = data?.current && opRunning(data.current) ? data.current : null;
  const activeId = active?.id ?? '';
  useEffect(() => {
    if (!activeId) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [activeId, refresh]);

  /** Vừa giao việc: hiện ngay rồi bắt đầu hỏi. */
  const started = useCallback(
    (job: ServerOpJob) => {
      activeRef.current = opRunning(job) ? job.id : '';
      setData(d => ({ current: job, recent: (d?.recent ?? []).filter(j => j.id !== job.id) }));
      void refresh();
    },
    [refresh]
  );

  return { data, error, active, refresh, started };
}

export function Servers() {
  const load = useLoad(() => serversApi.list(), []);
  const [panel, setPanel] = useState<Panel>(null);
  const [note, setNote] = useState<NoticeState>(null);
  const list = load.data ?? [];
  const ops = useServerOps(job => {
    load.reload();
    if (job)
      setNote({ kind: job.state === 'done' ? 'ok' : job.state === 'leftovers' && job.kind === 'check' ? 'info' : 'err', text: `${OP_KIND_NAMES[job.kind]} ${jobTarget(job)}: ${OP_STATE_NAMES[job.state]}. Đã tải lại bảng máy chủ.` });
  });
  const recent = ops.data?.recent ?? [];

  const toggle = (id: string, kind: PanelKind) => setPanel(p => (p?.id === id && p.kind === kind ? null : { id, kind }));
  const onJob = (job: ServerOpJob) => {
    setPanel(null);
    setNote({ kind: 'info', text: `Đã giao việc ${OP_KIND_NAMES[job.kind]} ${jobTarget(job)} (${job.id}). Theo dõi ở khung Việc nền.` });
    ops.started(job);
    load.reload();
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <h2>Máy chủ</h2>
          <div className="row">
            <Legend />
            <button type="button" onClick={load.reload} disabled={load.loading}>
              Tải lại
            </button>
          </div>
        </div>
        <Notice value={note} onClose={() => setNote(null)} />
        {load.loading && !load.data && <Spinner />}
        <ErrorBox text={load.error} onRetry={load.reload} />
        {load.data && (
          <div className="table-wrap">
            <table className="table servers-table">
              <thead>
                <tr>
                  <th>Máy chủ</th>
                  <th>Trạng thái</th>
                  <th>Nhân vật / sức chứa</th>
                  <th>Hoạt động 24 giờ</th>
                  <th>7 ngày</th>
                  <th>Người nạp</th>
                  <th>Ngày mở</th>
                  <th>Cụm</th>
                  <th>Gộp vào</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.map(s => (
                  <ServerRows
                    key={s.id}
                    s={s}
                    list={list}
                    panel={panel?.id === s.id ? panel.kind : null}
                    onPanel={kind => toggle(s.id, kind)}
                    active={ops.active}
                    last={recent.find(j => opTouches(j, s.id)) ?? null}
                    onJob={onJob}
                    onSaved={row => {
                      setPanel(null);
                      setNote({ kind: 'ok', text: `Đã lưu máy chủ ${row.name} (${row.id}).` });
                      load.reload();
                    }}
                    onClosed={row => {
                      setPanel(null);
                      setNote({ kind: 'ok', text: `Đã đóng hẳn máy chủ ${row.name} (${row.id}).` });
                      load.reload();
                    }}
                    onNote={setNote}
                  />
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={10} className="muted">
                      Chưa có máy chủ nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <OpsSection data={ops.data} error={ops.error} onRetry={() => void ops.refresh()} />
      {load.data && (
        <CreateServer
          list={list}
          onCreated={row => {
            setNote({ kind: 'ok', text: `Đã mở máy chủ ${row.name} (${row.id}), trạng thái ${STATUS_NAMES[row.status]}.` });
            load.reload();
          }}
        />
      )}
    </div>
  );
}

function Legend() {
  const items: Array<[string, string]> = [
    ['free', `Thông thoáng (dưới ${Math.round(onlineServers.busyRatio * 100)}%)`],
    ['busy', 'Đông'],
    ['full', 'Đầy'],
    ['maintenance', 'Bảo trì, ẩn'],
    ['soon', 'Sắp mở']
  ];
  return (
    <div className="legend" aria-label="Chú thích màu">
      {items.map(([k, t]) => (
        <span key={k}>
          <i className={`crowd-dot ${k}`} aria-hidden="true" />
          {t}
        </span>
      ))}
    </div>
  );
}

function jobTarget(j: ServerOpJob): string {
  return j.kind === 'merge' ? `${j.serverId} vào ${j.intoId}` : j.serverId;
}

/** Dòng trạng thái việc nền dưới ô Trạng thái của máy chủ. */
function OpStatusLine({ s, active, last }: { s: AdminServerRow; active: ServerOpJob | null; last: ServerOpJob | null }) {
  if (active && opTouches(active, s.id)) {
    const what =
      active.kind === 'wipe'
        ? 'Đang xóa sạch'
        : active.kind === 'beta_reset'
          ? 'Đang thu lại Beta'
          : active.kind === 'merge'
            ? active.serverId === s.id
              ? `Đang gộp vào ${active.intoId}`
              : `Đang nhận ${active.serverId}`
            : 'Đang dò rác';
    return (
      <div className="small op-line">
        {what}: {active.state === 'waiting' ? 'chờ hết đệm phiên' : `${active.phaseLabel} (bước ${active.step}/${active.steps})`}
      </div>
    );
  }
  if (s.status === 'wiping' && last && last.kind === 'beta_reset' && last.serverId === s.id && last.state !== 'done') {
    return <div className="small danger-text">Thu lại Beta chưa xong, chạy lại ở trang Beta để dọn tiếp rồi đóng máy chủ.</div>;
  }
  if (s.status !== 'wiping' || !last || last.kind !== 'wipe' || last.serverId !== s.id) return null;
  if (last.state === 'done') return <div className="small ok-text">Đã xóa sạch, Dò rác sạch. Chờ Đóng hẳn.</div>;
  if (last.state === 'leftovers') return <div className="small danger-text">Dò rác còn sót {fmtNum(last.leftovers.length)} chỗ, chạy lại Xóa sạch.</div>;
  if (last.state === 'failed') return <div className="small danger-text">Xóa sạch dừng vì lỗi, chạy lại Xóa sạch.</div>;
  return null;
}

interface RowProps {
  s: AdminServerRow;
  list: AdminServerRow[];
  panel: PanelKind | null;
  onPanel: (kind: PanelKind) => void;
  active: ServerOpJob | null;
  /** Việc gần nhất đã xong có đụng máy chủ này. */
  last: ServerOpJob | null;
  onJob: (job: ServerOpJob) => void;
  onSaved: (row: AdminServerRow) => void;
  onClosed: (row: AdminServerRow) => void;
  onNote: (n: NoticeState) => void;
}

function ServerRows({ s, list, panel, onPanel, active, last, onJob, onSaved, onClosed, onNote }: RowProps) {
  const current = useCurrentServer();
  const confirm = useConfirm();
  const [checking, setChecking] = useState(false);
  const crowd = crowdOf(s);
  const pct = s.capacity > 0 ? Math.min(100, Math.round((s.roleCount / s.capacity) * 100)) : 100;
  const locked = LOCKED.has(s.status);
  const targetOf = list.filter(x => x.mergedInto === s.id && x.id !== s.id).map(x => x.id);
  const busyTitle = active ? `Đang có việc ${OP_KIND_NAMES[active.kind]} ${jobTarget(active)}, chờ xong` : '';
  const canMerge = !NO_MERGE.has(s.status) && targetOf.length === 0;
  const canWipe = s.status !== 'merged' && s.status !== 'closed';
  const canClose = s.roleCount === 0 && s.status !== 'closed';
  const touched = !!active && opTouches(active, s.id);

  const check = async () => {
    const ok = await confirm({
      title: `Dò rác máy chủ ${s.id}`,
      lines: [
        'Dò mọi bảng D1, khóa KV và Durable Object của máy chủ và cụm, chỉ đọc, không xóa gì.',
        s.roleCount > 0 ? `Máy chủ còn ${fmtNum(s.roleCount)} nhân vật nên kết quả sẽ liệt kê dữ liệu đang dùng.` : 'Máy chủ không còn nhân vật: kết quả phải ra 0.',
        'Chạy nền, xem kết quả ở khung Việc nền.'
      ],
      okText: 'Dò rác'
    });
    if (!ok) return;
    setChecking(true);
    try {
      onJob(await serverOpsApi.check(s.id));
    } catch (e) {
      onNote(errNotice(e));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <tr className={panel ? 'editing' : ''}>
        <td>
          <b>{s.name}</b> <span className="mono small muted">{s.id}</span>
          {s.recommended && <span className="tag ok">Gợi ý</span>}
          {s.perks.beta && <span className="tag warn">Beta</span>}
          {s.perks.welcome && s.perks.welcome.length > 0 && (
            <div className="small muted perk-line" title={rewardText(s.perks.welcome)}>
              Quà khởi đầu: {rewardText(s.perks.welcome)}
            </div>
          )}
        </td>
        <td>
          <span className="st">
            <CrowdDot s={s} />
            {STATUS_NAMES[s.status]}
          </span>
          {s.status === 'merged' ? (
            <div className="small">
              Đã gộp vào <b className="mono">{s.mergedInto}</b>
            </div>
          ) : (
            !LOCKED.has(s.status) && <div className="small muted">{CROWD_NAMES[crowd]}</div>
          )}
          {s.status === 'soon' && <div className="small">Mở lúc {fmtTime(s.openAt)}</div>}
          {targetOf.length > 0 && <div className="small muted">Nhận gộp từ {targetOf.join(', ')}</div>}
          <OpStatusLine s={s} active={active} last={last} />
        </td>
        <td className="cap">
          {fmtNum(s.roleCount)} / {fmtNum(s.capacity)} <span className="muted small">({pct}%)</span>
          <div className={`cap-bar ${crowd}`} role="img" aria-label={`${pct}% sức chứa, ${CROWD_NAMES[crowd]}`}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </td>
        <td>{fmtNum(s.active1d)}</td>
        <td>{fmtNum(s.active7d)}</td>
        <td>{fmtNum(s.payers)}</td>
        <td className="nowrap">{fmtTime(s.openAt || s.createdAt)}</td>
        <td className="mono">{s.worldId === '' ? '(gốc)' : s.worldId}</td>
        <td className="mono">{s.mergedInto || 'không'}</td>
        <td>
          <div className="server-actions">
            <button type="button" onClick={() => onPanel('edit')} disabled={locked || touched}>
              {panel === 'edit' ? 'Thu gọn' : 'Sửa'}
            </button>
            <button type="button" className="link" disabled={current === s.id} onClick={() => setCurrentServer(s.id)}>
              {current === s.id ? 'Đang chọn' : 'Chọn'}
            </button>
            {canMerge && (
              <button type="button" className={panel === 'merge' ? 'on' : ''} disabled={!!active} title={busyTitle || 'Gộp máy chủ này vào máy chủ khác'} onClick={() => onPanel('merge')}>
                Gộp vào
              </button>
            )}
            <button type="button" disabled={!!active || checking} title={busyTitle || 'Dò dữ liệu còn lại của máy chủ, không xóa gì'} onClick={() => void check()}>
              {checking ? 'Đang giao' : 'Dò rác'}
            </button>
            {canWipe && (
              <button
                type="button"
                className="danger-text"
                disabled={!!active || targetOf.length > 0}
                title={busyTitle || (targetOf.length ? `Đang là cụm đích của ${targetOf.join(', ')}` : 'Xóa mọi nhân vật và dữ liệu của máy chủ')}
                onClick={() => onPanel('wipe')}
              >
                {s.status === 'wiping' ? 'Chạy lại Xóa sạch' : 'Xóa sạch'}
              </button>
            )}
            {canClose && (
              <button
                type="button"
                className="danger-text"
                disabled={touched || targetOf.length > 0}
                title={targetOf.length ? `Đang là cụm đích của ${targetOf.join(', ')}` : 'Máy chủ không còn nhân vật, đóng hẳn'}
                onClick={() => onPanel('close')}
              >
                Đóng hẳn
              </button>
            )}
          </div>
        </td>
      </tr>
      {panel && (
        <tr className="editing">
          <td colSpan={10}>
            {panel === 'edit' && <EditServer s={s} onSaved={onSaved} onCancel={() => onPanel('edit')} />}
            {panel === 'merge' && <MergePanel s={s} list={list} busy={!!active} onJob={onJob} onCancel={() => onPanel('merge')} />}
            {panel === 'wipe' && <WipePanel s={s} busy={!!active} onJob={onJob} onCancel={() => onPanel('wipe')} />}
            {panel === 'close' && <ClosePanel s={s} onClosed={onClosed} onCancel={() => onPanel('close')} />}
          </td>
        </tr>
      )}
    </>
  );
}

// Xác nhận gõ id

export function TypeId({ id, value, onChange, label }: { id: string; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <label className="field type-id">
      <span>
        {label ?? 'Gõ id máy chủ'} <b className="mono">{id}</b> để xác nhận
      </span>
      <input className="mono" value={value} autoComplete="off" spellCheck={false} onChange={e => onChange(e.target.value)} />
    </label>
  );
}

// Gộp

function MergePanel({ s, list, busy, onJob, onCancel }: { s: AdminServerRow; list: AdminServerRow[]; busy: boolean; onJob: (j: ServerOpJob) => void; onCancel: () => void }) {
  const targets = list.filter(x => x.id !== s.id && !NO_MERGE.has(x.status) && x.mergedInto === '');
  const [into, setInto] = useState(() => (targets.find(x => x.recommended) ?? targets[0])?.id ?? '');
  const prev = useLoad<MergePreview | null>(() => (into ? serverOpsApi.mergePreview(s.id, into) : Promise.resolve(null)), [s.id, into]);
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const p = prev.data && prev.data.fromId === s.id && prev.data.intoId === into ? prev.data : null;
  const typedOk = typed.trim() === s.id;
  const why = !p ? 'Chờ xem trước.' : !p.ok ? 'Còn việc chặn gộp (đỏ).' : !typedOk ? `Gõ đúng id máy chủ nguồn ${s.id}.` : busy ? 'Đang có việc nền khác.' : '';

  const go = async () => {
    setSending(true);
    setNote(null);
    try {
      onJob(await serverOpsApi.merge({ fromId: s.id, intoId: into, confirm: typed.trim() }));
    } catch (e) {
      setNote(errNotice(e));
      prev.reload();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="server-panel danger">
      <h3>
        Gộp {s.name} (<span className="mono">{s.id}</span>) vào máy chủ khác
      </h3>
      <p className="small muted">
        Người chơi của {s.id} chuyển sang cụm của máy chủ đích, vẫn đăng nhập bằng máy chủ cũ, không tạo được nhân vật mới ở {s.id}. Hai máy chủ vào Bảo
        trì trong lúc chạy. Không hoàn tác được.
      </p>
      {targets.length === 0 ? (
        <p className="warn-text small">Không có máy chủ nào nhận gộp được (máy chủ đích phải đang chạy, chưa gộp, chưa đóng).</p>
      ) : (
        <div className="row">
          <Field label="Máy chủ đích">
            <select value={into} onChange={e => setInto(e.target.value)}>
              {targets.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.id}), {fmtNum(x.roleCount)} nhân vật
                </option>
              ))}
            </select>
          </Field>
          <button type="button" onClick={prev.reload} disabled={prev.loading || !into}>
            Xem trước lại
          </button>
        </div>
      )}
      {prev.loading && <Spinner text="Đang xem trước" />}
      <ErrorBox text={prev.error} onRetry={prev.reload} />
      {p && <MergePreviewView p={p} />}
      {p && (
        <>
          <TypeId id={s.id} value={typed} onChange={setTyped} label="Gõ id máy chủ nguồn" />
          <Notice value={note} onClose={() => setNote(null)} />
          <div className="row end">
            {why && <small className="muted grow">{why}</small>}
            <button type="button" onClick={onCancel}>
              Hủy
            </button>
            <button type="button" className="danger" disabled={!!why || sending} onClick={() => void go()}>
              {sending ? 'Đang giao' : `Gộp ${s.id} vào ${into}`}
            </button>
          </div>
        </>
      )}
      {!p && (
        <div className="row end">
          <button type="button" onClick={onCancel}>
            Hủy
          </button>
        </div>
      )}
    </div>
  );
}

const SHOW_ROWS = 30;

function MergePreviewView({ p }: { p: MergePreview }) {
  return (
    <div className="merge-preview">
      {p.blockers.length > 0 && (
        <div className="op-block err" role="alert">
          <b>Chặn gộp ({p.blockers.length})</b>
          <ul>
            {p.blockers.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>
      )}
      {p.warnings.length > 0 && (
        <div className="op-block warn">
          <b>Lưu ý ({p.warnings.length})</b>
          <ul>
            {p.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {p.ok && <div className="op-block ok">Không có việc nào chặn gộp.</div>}
      <table className="table merge-sides">
        <thead>
          <tr>
            <th />
            <th>
              Nguồn <span className="mono">{p.fromId}</span>
            </th>
            <th>
              Đích <span className="mono">{p.intoId}</span>
            </th>
            <th>
              Sau gộp, cụm <span className="mono">{p.worldId || '(gốc)'}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Trạng thái</th>
            <td>{STATUS_NAMES[p.fromStatus]}</td>
            <td>{STATUS_NAMES[p.intoStatus]}</td>
            <td>
              {STATUS_NAMES.merged} vào {p.intoId}
            </td>
          </tr>
          <tr>
            <th>Nhân vật</th>
            <td>{fmtNum(p.fromRoles)}</td>
            <td>{fmtNum(p.intoRoles)}</td>
            <td>{fmtNum(p.fromRoles + p.intoRoles)}</td>
          </tr>
          <tr>
            <th>Bang</th>
            <td>{fmtNum(p.fromGuilds)}</td>
            <td>{fmtNum(p.intoGuilds)}</td>
            <td>{fmtNum(p.fromGuilds + p.intoGuilds)}</td>
          </tr>
        </tbody>
      </table>
      <p className="small">
        Tài khoản có nhân vật ở cả hai máy chủ: <b>{fmtNum(p.sameAccount)}</b> (giữ cả hai nhân vật, cùng cụm như nhân vật phụ).
      </p>

      <h4>Tên nhân vật trùng ({fmtNum(p.nameClashes.length)})</h4>
      {p.nameClashes.length === 0 ? (
        <p className="small muted">Không có tên trùng.</p>
      ) : (
        <>
          <p className="small muted">Nhân vật của máy chủ nguồn thêm hậu tố, nhận thư đổi tên miễn phí một lần.</p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nhân vật</th>
                  <th>Tên hiện tại</th>
                  <th>Tên mới</th>
                </tr>
              </thead>
              <tbody>
                {p.nameClashes.slice(0, SHOW_ROWS).map(c => (
                  <tr key={c.roleId}>
                    <td className="mono small">
                      {c.roleId} {c.virtual && <span className="tag">Ảo</span>}
                    </td>
                    <td>{c.name}</td>
                    <td>
                      <b>{c.newName}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.nameClashes.length > SHOW_ROWS && <p className="small muted">Và {fmtNum(p.nameClashes.length - SHOW_ROWS)} nhân vật nữa.</p>}
        </>
      )}

      <h4>Bang trùng tên ({fmtNum(p.guildClashes.length)})</h4>
      {p.guildClashes.length === 0 ? (
        <p className="small muted">Không có bang trùng tên.</p>
      ) : (
        <>
          <p className="small muted">Bang ít thành viên hoạt động 7 ngày hơn thêm hậu tố, bang trưởng nhận thư đổi tên bang miễn phí.</p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Giữ tên</th>
                  <th>Đổi tên</th>
                  <th>Tên mới</th>
                </tr>
              </thead>
              <tbody>
                {p.guildClashes.slice(0, SHOW_ROWS).map(g => (
                  <tr key={g.renameId}>
                    <td>{g.name}</td>
                    <td className="small">
                      <span className="mono">{g.keepServerId}</span>, {fmtNum(g.keepActive)} người hoạt động
                      <div className="mono muted">{g.keepId}</div>
                    </td>
                    <td className="small">
                      <span className="mono">{g.renameServerId}</span>, {fmtNum(g.renameActive)} người hoạt động
                      <div className="mono muted">{g.renameId}</div>
                    </td>
                    <td>
                      <b>{g.newName}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.guildClashes.length > SHOW_ROWS && <p className="small muted">Và {fmtNum(p.guildClashes.length - SHOW_ROWS)} bang nữa.</p>}
        </>
      )}

      <h4>Khi chạy</h4>
      <ul className="small op-steps">
        <li>Sổ máy chủ: {p.fromId} sang Đã gộp, cụm thành {p.worldId || '(gốc)'}; hai máy chủ Bảo trì tới khi xong.</li>
        <li>Bang chuyển cụm, bang trùng tên đổi như bảng trên; tên nhân vật trùng thêm hậu tố.</li>
        <li>Bảng xếp hạng kỳ đang chạy dựng lại từ hai cụm; bậc thang Đấu trường xếp xen theo hạng rồi đánh số lại.</li>
        <li>Phòng chat thế giới của {p.fromId} đóng, bỏ lịch sử; Boss thế giới, Bang chiến, Giải Đỉnh Cao dùng chung từ kỳ sau.</li>
        <li>Durable Object cụm cũ của {p.fromId} xóa sau khi dựng xong.</li>
      </ul>
    </div>
  );
}

// Xóa sạch

function WipePanel({ s, busy, onJob, onCancel }: { s: AdminServerRow; busy: boolean; onJob: (j: ServerOpJob) => void; onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const [orphans, setOrphans] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const cluster = s.worldId || '(gốc)';
  const why = typed.trim() !== s.id ? `Gõ đúng id ${s.id}.` : busy ? 'Đang có việc nền khác.' : '';

  const go = async () => {
    setSending(true);
    setNote(null);
    try {
      onJob(await serverOpsApi.wipe(s.id, { confirm: typed.trim(), deleteOrphanAccounts: orphans }));
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="server-panel danger">
      <h3>
        Xóa sạch {s.name} (<span className="mono">{s.id}</span>)
      </h3>
      <p className="small">Dùng để đóng máy chủ thử như Alpha. Xóa mọi dữ liệu game của máy chủ, không hoàn tác được.</p>
      <ul className="small op-steps">
        <li>
          Máy chủ sang <b>Đang xóa sạch</b> ngay: không ai vào được. Chờ khoảng {secs(onlineServers.ops.waitMs)} giây cho hết đệm phiên rồi mới xóa.
        </li>
        <li>Xóa {fmtNum(s.roleCount)} nhân vật (state, alarm, ghế bậc thang, bạn bè, tin nhắn riêng) theo lô, có thanh tiến độ.</li>
        <li>Xóa mọi Durable Object của cụm {cluster}: bang, bảng xếp hạng mọi kỳ, Boss thế giới, bậc thang Đấu trường, phòng chat, Bang chiến, Giải Đỉnh Cao.</li>
        <li>Xóa mọi dòng D1 của máy chủ, kể cả đơn mua thử, số liệu phễu, lỗi client và log admin (chỉ để lại một dòng hệ thống: lúc xóa, ai xóa, số nhân vật).</li>
        <li>
          Xóa KV <span className="mono">srv:{s.id}:*</span> và khóa cron của cụm.
        </li>
        <li>Giữ tài khoản đăng nhập: người chơi đăng nhập lại bằng tài khoản cũ và tạo nhân vật ở máy chủ khác.</li>
        <li>Cuối cùng Dò rác phải ra 0 dòng D1, 0 khóa KV, 0 DO còn dữ liệu. Còn sót thì báo ở khung Việc nền, máy chủ giữ Đang xóa sạch.</li>
        <li>Số đo Analytics Engine không xóa từng dòng được (tự hết hạn sau 3 tháng).</li>
      </ul>
      <label className="switch">
        <input type="checkbox" checked={orphans} onChange={e => setOrphans(e.target.checked)} /> Xóa luôn tài khoản không còn nhân vật
      </label>
      <p className="small muted">
        {orphans
          ? 'Tài khoản chỉ có nhân vật ở máy chủ này cũng bị xóa (phiên, liên kết, thiết bị nhận thông báo). Người chơi phải tạo tài khoản mới.'
          : 'Mặc định tắt: tài khoản còn, chỉ mất nhân vật ở máy chủ này.'}
      </p>
      <TypeId id={s.id} value={typed} onChange={setTyped} />
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        {why && <small className="muted grow">{why}</small>}
        <button type="button" onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="danger" disabled={!!why || sending} onClick={() => void go()}>
          {sending ? 'Đang giao' : `Xóa sạch ${s.id}`}
        </button>
      </div>
    </div>
  );
}

// Đóng hẳn

function ClosePanel({ s, onClosed, onCancel }: { s: AdminServerRow; onClosed: (row: AdminServerRow) => void; onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const ok = typed.trim() === s.id;

  const go = async () => {
    setSending(true);
    setNote(null);
    try {
      onClosed(await serverOpsApi.close(s.id, { confirm: typed.trim() }));
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="server-panel danger">
      <h3>
        Đóng hẳn {s.name} (<span className="mono">{s.id}</span>)
      </h3>
      <ul className="small op-steps">
        <li>Máy chủ không còn nhân vật nào. Sau khi đóng, máy chủ ẩn với mọi người chơi, không mở lại được.</li>
        <li>Dòng máy chủ giữ trong sổ để xem lịch sử; id {s.id} không dùng lại được cho máy chủ mới.</li>
      </ul>
      <TypeId id={s.id} value={typed} onChange={setTyped} />
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="danger" disabled={!ok || sending} onClick={() => void go()}>
          {sending ? 'Đang đóng' : `Đóng hẳn ${s.id}`}
        </button>
      </div>
    </div>
  );
}

// Việc nền

function OpsSection({ data, error, onRetry }: { data: ServerOpsResponse | null; error: string; onRetry: () => void }) {
  const [pick, setPick] = useState('');
  const all = useMemo(() => {
    if (!data) return [];
    const list = data.recent.filter(j => j.id !== data.current?.id);
    return data.current ? [data.current, ...list] : list;
  }, [data]);
  const shown = all.find(j => j.id === pick) ?? all[0] ?? null;
  // Có việc mới thì bỏ việc đang xem cũ để thấy việc mới.
  const curId = data?.current?.id ?? '';
  useEffect(() => {
    if (curId) setPick('');
  }, [curId]);

  return (
    <section className="card">
      <div className="row spread">
        <h2>Việc nền</h2>
        <button type="button" onClick={onRetry}>
          Tải lại
        </button>
      </div>
      <p className="small muted">Gộp, Xóa sạch, Dò rác chạy nền theo lô, mỗi lúc một việc. Trang tự hỏi tiến độ mỗi {POLL_MS / 1000} giây khi có việc đang chạy.</p>
      <ErrorBox text={error} onRetry={onRetry} />
      {!data && !error && <Spinner />}
      {data && !opRunning(data.current) && <p className="small">Không có việc nào đang chạy.</p>}
      {shown && <OpCard job={shown} live={opRunning(shown) && shown.id === data?.current?.id} />}
      {all.length > 0 && (
        <>
          <h3>Việc gần đây</h3>
          <div className="table-wrap">
            <table className="table ops-table">
              <thead>
                <tr>
                  <th>Việc</th>
                  <th>Máy chủ</th>
                  <th>Trạng thái</th>
                  <th>Bắt đầu</th>
                  <th>Xong</th>
                  <th>Kết quả</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {all.map(j => (
                  <tr key={j.id} className={shown?.id === j.id ? 'sel' : ''}>
                    <td>
                      {OP_KIND_NAMES[j.kind]}
                      <div className="mono small muted">{j.id}</div>
                    </td>
                    <td className="mono">{jobTarget(j)}</td>
                    <td>
                      <span className={`tag ${OP_STATE_TAG[j.state]}`}>{OP_STATE_NAMES[j.state]}</span>
                    </td>
                    <td className="nowrap">{fmtTime(j.startedAt)}</td>
                    <td className="nowrap">{fmtTime(j.finishedAt)}</td>
                    <td className="small">{jobSummary(j)}</td>
                    <td className="nowrap">
                      <button type="button" className="link" disabled={shown?.id === j.id} onClick={() => setPick(j.id)}>
                        {shown?.id === j.id ? 'Đang xem' : 'Xem'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function jobSummary(j: ServerOpJob): string {
  if (opRunning(j)) return j.state === 'waiting' ? 'Chờ hết đệm phiên' : `${j.phaseLabel}, bước ${j.step}/${j.steps}`;
  if (j.state === 'failed') return `Lỗi: ${j.errors[j.errors.length - 1] ?? 'không rõ'}`;
  if (j.kind !== 'merge') return j.leftovers.length ? `Dò rác còn sót ${fmtNum(j.leftovers.length)} chỗ` : 'Dò rác sạch';
  return countsText(j.counts) || 'Xong';
}

function countsText(c: Record<string, number>): string {
  return Object.entries(c)
    .map(([k, v]) => `${OP_COUNT_NAMES[k] ?? k} ${fmtNum(v)}`)
    .join(', ');
}

/** Chữ một tùy chọn của việc (OpCard). */
function optText(k: string, v: boolean | number | string): string {
  if (k === 'deleteOrphanAccounts') return v ? 'xóa tài khoản không còn nhân vật' : 'giữ tài khoản';
  if (k === 'level') return v === 'world' ? 'xóa cả dữ liệu cụm' : 'chỉ xóa nhân vật (cụm dùng chung)';
  if (k === 'dropLogs') return v ? 'xóa cả log admin, mã quà, thư hàng loạt của máy chủ' : 'giữ log admin của máy chủ';
  return `${k} ${String(v)}`;
}

export function OpCard({ job, live }: { job: ServerOpJob; live: boolean }) {
  const waiting = job.state === 'waiting';
  const now = useNow(waiting);
  const inStep = job.total > 0 ? Math.min(1, job.done / job.total) : 0;
  const outer = job.state === 'done' ? 100 : job.steps > 0 ? Math.round(((Math.max(0, job.step - 1) + inStep) / job.steps) * 100) : 0;
  const inner = job.state === 'done' ? 100 : Math.round(inStep * 100);
  const finished = !opRunning(job);
  const counts = Object.entries(job.counts);
  const opts = Object.entries(job.opts).filter(([k]) => k !== 'waitMs');
  const scan = job.kind !== 'merge' && (job.state === 'done' || job.state === 'leftovers');

  return (
    <div className={`job op-card ${job.state}`}>
      <div className="row spread">
        <b>
          {OP_KIND_NAMES[job.kind]} <span className="mono">{jobTarget(job)}</span>
        </b>
        <span className={`tag ${OP_STATE_TAG[job.state]}`}>
          {OP_STATE_NAMES[job.state]}
          {live && !waiting ? ', tự cập nhật' : ''}
        </span>
      </div>
      <small className="muted">
        Việc <span className="mono">{job.id}</span>, giao lúc {fmtTime(job.startedAt)} bởi {job.actor || 'không rõ'}
        {job.finishedAt ? `, xong lúc ${fmtTime(job.finishedAt)}` : ''}
      </small>
      {waiting && (
        <p className="op-wait">
          Chờ hết đệm phiên, còn <b>{secs(job.runAt - now)} giây</b>
          {job.runAt - now <= 0 ? ' (sắp chạy)' : ''}. Máy chủ đã khóa vào, người đang chơi văng ra khi hết đệm.
        </p>
      )}
      {!waiting && (
        <>
          <div className="op-bar-label small">
            <span>
              Bước {fmtNum(job.step)} / {fmtNum(job.steps)}: <b>{job.phaseLabel || job.phase}</b>
            </span>
            <span className="muted">{outer}%</span>
          </div>
          <div className="bar" role="progressbar" aria-valuenow={outer} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ cả việc">
            <i style={{ width: `${outer}%` }} />
          </div>
          <div className="op-bar-label small">
            <span>Trong bước: {job.total > 0 ? `${fmtNum(job.done)} / ${fmtNum(job.total)}` : `${fmtNum(job.done)}, chưa biết tổng`}</span>
            <span className="muted">{job.total > 0 ? `${inner}%` : ''}</span>
          </div>
          <div className={`bar inner ${job.total > 0 ? '' : 'unknown'}`} role="progressbar" aria-valuenow={inner} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ trong bước">
            <i style={{ width: `${job.total > 0 ? inner : 0}%` }} />
          </div>
        </>
      )}
      {counts.length > 0 && (
        <div className="op-counts">
          {counts.map(([k, v]) => (
            <span key={k}>
              {OP_COUNT_NAMES[k] ?? k} <b>{fmtNum(v)}</b>
            </span>
          ))}
        </div>
      )}
      {opts.length > 0 && (
        <small className="muted">
          Tùy chọn:{' '}
          {opts.map(([k, v]) => optText(k, v)).join(', ')}
        </small>
      )}
      {scan && <ScanResult job={job} />}
      {finished && job.kind === 'beta_reset' && job.state === 'done' && (
        <div className="op-block ok">
          Đã thu lại Beta ở {job.serverId}: dữ liệu chơi thử đã xóa, Beta tắt, máy chủ đã đóng. Người chơi vào lại tạo nhân vật ở máy chủ khác.
        </div>
      )}
      {finished && job.kind === 'merge' && job.state === 'done' && (
        <div className="op-block ok">
          Đã gộp {job.serverId} vào {job.intoId}.
        </div>
      )}
      {job.state === 'failed' && <div className="op-block err">Việc dừng vì lỗi quá số lần thử. Xem lỗi bên dưới, giao lại việc để chạy tiếp (phần đã xong được bỏ qua).</div>}
      {job.errors.length > 0 && (
        <>
          <small className="danger-text">Lỗi ({fmtNum(job.errors.length)}):</small>
          <ul className="job-errors small">
            {job.errors.map((er, i) => (
              <li key={i}>{er}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Kết quả Dò rác của việc wipe, check đã xong. */
function ScanResult({ job }: { job: ServerOpJob }) {
  if (job.leftovers.length === 0) {
    return (
      <div className="op-block ok">
        <b>Dò rác: Sạch</b>: 0 dòng D1, 0 khóa KV, 0 DO còn dữ liệu.
      </div>
    );
  }
  return (
    <div className="op-block warn">
      <b>Dò rác còn sót {fmtNum(job.leftovers.length)} chỗ</b>
      {job.kind === 'wipe' && <div className="small">Máy chủ giữ Đang xóa sạch, chưa đánh dấu xong. Chạy lại Xóa sạch để dọn tiếp.</div>}
      {job.kind === 'beta_reset' && <div className="small">Máy chủ giữ Đang xóa, chưa đóng. Chạy lại Thu lại Beta ở trang Beta để dọn tiếp.</div>}
      {job.kind === 'check' && <div className="small">Máy chủ còn người thì đây là dữ liệu đang dùng; máy chủ đã xóa sạch thì là rác cần dọn.</div>}
      <ul className="leftovers mono small">
        {job.leftovers.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function EditServer({ s, onSaved, onCancel }: { s: AdminServerRow; onSaved: (row: AdminServerRow) => void; onCancel: () => void }) {
  const confirm = useConfirm();
  const [name, setName] = useState(s.name);
  const [capacity, setCapacity] = useState(s.capacity);
  const [status, setStatus] = useState<string>(s.status === 'soon' ? 'soon' : s.status);
  const [openAt, setOpenAt] = useState(toLocalInput(s.openAt));
  const [recommended, setRecommended] = useState(s.recommended);
  const [beta, setBeta] = useState(!!s.perks.beta);
  const [welcome, setWelcome] = useState<Reward>(s.perks.welcome ?? []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  const openMs = fromLocalInput(openAt);
  const err = !name.trim()
    ? 'Cần tên máy chủ.'
    : !Number.isInteger(capacity) || capacity < 1
      ? 'Sức chứa phải là số nguyên dương.'
      : status === 'soon' && !(openMs > Date.now())
        ? 'Sắp mở thì giờ mở phải ở tương lai.'
        : rewardError(welcome, true);

  const body = useMemo<AdminServerUpdateBody>(() => {
    const b: AdminServerUpdateBody = {};
    if (name.trim() !== s.name) b.name = name.trim();
    if (capacity !== s.capacity) b.capacity = capacity;
    if (status !== s.status && status !== 'soon') b.status = status as AdminServerUpdateBody['status'];
    if (Number.isFinite(openMs) && openMs !== s.openAt) b.openAt = openMs;
    if (status === 'soon' && s.status !== 'soon' && Number.isFinite(openMs)) {
      b.status = 'open';
      b.openAt = openMs;
    }
    if (recommended !== s.recommended) b.recommended = recommended;
    const perks = { ...(beta ? { beta: true } : {}), ...(welcome.length ? { welcome } : {}) };
    if (JSON.stringify(perks) !== JSON.stringify({ ...(s.perks.beta ? { beta: true } : {}), ...(s.perks.welcome?.length ? { welcome: s.perks.welcome } : {}) })) b.perks = perks;
    return b;
  }, [name, capacity, status, openMs, recommended, beta, welcome, s]);

  const changed = Object.keys(body).length > 0;

  const save = async () => {
    const lines: string[] = [];
    if (body.name) lines.push(`Tên: ${s.name} thành ${body.name}`);
    if (body.capacity) lines.push(`Sức chứa: ${fmtNum(s.capacity)} thành ${fmtNum(body.capacity)}`);
    if (body.status) lines.push(`Trạng thái: ${STATUS_NAMES[s.status]} thành ${STATUS_NAMES[body.status]}`);
    if (body.openAt !== undefined) lines.push(`Giờ mở: ${fmtTime(body.openAt)}`);
    if (body.recommended !== undefined) lines.push(body.recommended ? 'Đặt làm Gợi ý (bỏ Gợi ý của máy chủ khác)' : 'Bỏ Gợi ý');
    if (body.perks) lines.push(`Đặc quyền: Beta ${body.perks.beta ? 'bật' : 'tắt'}, quà khởi đầu ${rewardText(body.perks.welcome ?? [])}`);
    if (body.status === 'maintenance') lines.push('Bảo trì: mọi người chơi của máy chủ này bị chặn vào game tới khi mở lại.');
    const ok = await confirm({ title: `Sửa máy chủ ${s.id}`, lines, okText: 'Lưu', danger: body.status === 'maintenance' });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      onSaved(await serversApi.update(s.id, body));
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="server-edit">
        <Field label="Tên">
          <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="Sức chứa (nhân vật)" hint={`Đang có ${fmtNum(s.roleCount)} nhân vật`}>
          <input type="number" min={1} step={100} value={capacity} onChange={e => setCapacity(Math.floor(Number(e.target.value)))} />
        </Field>
        <Field label="Trạng thái">
          <select value={status} onChange={e => setStatus(e.target.value)}>
            {s.status === 'soon' && <option value="soon">{STATUS_NAMES.soon}</option>}
            {EDITABLE.map(x => (
              <option key={x} value={x}>
                {STATUS_NAMES[x]}
              </option>
            ))}
            {s.status !== 'soon' && <option value="soon">Hẹn giờ mở lại (Sắp mở)</option>}
          </select>
        </Field>
        <Field label="Giờ mở (giờ Việt Nam)" hint={status === 'soon' ? 'Tới giờ này máy chủ tự mở' : 'Ngày mở hiện trong danh sách'}>
          <input type="datetime-local" value={openAt} onChange={e => setOpenAt(e.target.value)} />
        </Field>
        <label className="switch">
          <input type="checkbox" checked={recommended} onChange={e => setRecommended(e.target.checked)} /> Máy chủ Gợi ý
        </label>
        <label className="switch">
          <input type="checkbox" checked={beta} onChange={e => setBeta(e.target.checked)} /> Đặc quyền Beta (nạp và quảng cáo một bấm)
        </label>
        <div className="wide">
          <Field label="Quà khởi đầu khi tạo nhân vật" group hint="Để trống là không có quà riêng của máy chủ">
            <RewardEditor value={welcome} onChange={setWelcome} />
          </Field>
        </div>
      </div>
      {err && <p className="warn-text small">{err}</p>}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="primary" disabled={!!err || !changed || busy} onClick={() => void save()}>
          {busy ? 'Đang lưu' : 'Lưu'}
        </button>
      </div>
    </div>
  );
}

function CreateServer({ list, onCreated }: { list: AdminServerRow[]; onCreated: (row: AdminServerRow) => void }) {
  const suggested = nextId(list);
  const [id, setId] = useState(suggested);
  const [name, setName] = useState(suggested.toUpperCase());
  const [capacity, setCapacity] = useState(onlineServers.defaultCapacity);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [openAt, setOpenAt] = useState(() => toLocalInput(Date.now() + 86_400_000));
  const [recommended, setRecommended] = useState(true);
  const [beta, setBeta] = useState(false);
  const [welcome, setWelcome] = useState<Reward>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  // Danh sách đổi (vừa mở máy chủ) thì gợi ý id kế tiếp.
  useEffect(() => {
    setId(suggested);
    setName(suggested.toUpperCase());
  }, [suggested]);

  const openMs = fromLocalInput(openAt);
  const err = !ID_RE.test(id)
    ? 'Id chỉ gồm chữ thường không dấu, số, gạch dưới, 1 tới 16 ký tự.'
    : list.some(s => s.id === id || s.worldId === id)
      ? `Id ${id} đã dùng.`
      : !name.trim()
        ? 'Cần tên máy chủ.'
        : !Number.isInteger(capacity) || capacity < 1
          ? 'Sức chứa phải là số nguyên dương.'
          : when === 'later' && !(openMs > Date.now())
            ? 'Giờ mở phải ở tương lai.'
            : rewardError(welcome, true);

  const create = async () => {
    setBusy(true);
    setNote(null);
    const body: AdminServerCreateBody = {
      id,
      name: name.trim(),
      capacity,
      openAt: when === 'later' ? openMs : 0,
      recommended,
      perks: { ...(beta ? { beta: true } : {}), ...(welcome.length ? { welcome } : {}) }
    };
    try {
      onCreated(await serversApi.create(body));
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>Mở máy chủ mới</h2>
      <p className="muted small">Cụm xã hội mới cùng tên id (bảng xếp hạng, bang, chat, Đấu trường riêng). Một bấm là mở, người chơi thấy ngay ở màn Chọn máy chủ.</p>
      <div className="server-edit">
        <Field label="Id" hint="Ví dụ s1, s2; không đổi được sau khi mở">
          <input className="mono" value={id} maxLength={16} onChange={e => setId(e.target.value.trim().toLowerCase())} />
        </Field>
        <Field label="Tên hiện cho người chơi">
          <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="Sức chứa (nhân vật)" hint={`Mặc định ${fmtNum(onlineServers.defaultCapacity)}`}>
          <input type="number" min={1} step={100} value={capacity} onChange={e => setCapacity(Math.floor(Number(e.target.value)))} />
        </Field>
        <fieldset className="field">
          <legend>Giờ mở</legend>
          <label className="radio">
            <input type="radio" checked={when === 'now'} onChange={() => setWhen('now')} /> Mở ngay
          </label>
          <label className="radio">
            <input type="radio" checked={when === 'later'} onChange={() => setWhen('later')} /> Hẹn giờ
          </label>
          {when === 'later' && <input type="datetime-local" value={openAt} onChange={e => setOpenAt(e.target.value)} aria-label="Giờ mở (giờ Việt Nam)" />}
        </fieldset>
        <label className="switch">
          <input type="checkbox" checked={recommended} onChange={e => setRecommended(e.target.checked)} /> Đặt làm máy chủ Gợi ý
        </label>
        <label className="switch">
          <input type="checkbox" checked={beta} onChange={e => setBeta(e.target.checked)} /> Đặc quyền Beta
        </label>
        <div className="wide">
          <Field label="Quà khởi đầu khi tạo nhân vật" group hint="Để trống là quà như máy chủ chính thức">
            <RewardEditor value={welcome} onChange={setWelcome} />
          </Field>
        </div>
      </div>
      {err && <p className="warn-text small">{err}</p>}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" className="primary" disabled={!!err || busy} onClick={() => void create()}>
          {busy ? 'Đang mở' : when === 'now' ? 'Mở máy chủ' : 'Hẹn mở máy chủ'}
        </button>
      </div>
    </section>
  );
}
