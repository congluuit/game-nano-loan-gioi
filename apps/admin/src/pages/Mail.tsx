// Thư hàng loạt: soạn thư kèm quà, gửi mọi tài khoản hoặc danh sách id, theo dõi tiến độ job (máy chủ gửi theo lô).
// Route: POST /v1/admin/mail -> { jobId, count }, GET /v1/admin/mail/:jobId -> AdminMailJob.
import { useEffect, useRef, useState } from 'react';
import type { AdminMailBody, AdminMailJob } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { adminGet, adminPost, errorText } from '../api';
import { fmtNum, fmtTime, rewardText } from '../format';
import { Field, Notice, RewardEditor, errNotice, rewardError, useConfirm, type NoticeState } from '../ui';
import { ServerScopeSelect, scopeText } from '../ServerPicker';
import { currentServer } from '../servers';

const JOBS_KEY = 'nxt-admin-mail-jobs';

interface JobEntry {
  jobId: string;
  title: string;
  target: string;
  job: AdminMailJob | null;
  error: string;
}

function loadJobs(): JobEntry[] {
  try {
    return JSON.parse(sessionStorage.getItem(JOBS_KEY) ?? '[]') as JobEntry[];
  } catch {
    return [];
  }
}

function saveJobs(list: JobEntry[]): void {
  try {
    sessionStorage.setItem(JOBS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    /* bỏ qua */
  }
}

/** Tách danh sách id: phẩy, chấm phẩy, khoảng trắng, xuống dòng; bỏ trùng. */
function parseIds(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean))];
}

export function Mail() {
  const confirm = useConfirm();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [reward, setReward] = useState<Reward>([{ item: 'kimcuong', qty: 100 }]);
  const [expireDays, setExpireDays] = useState(7);
  const [mode, setMode] = useState<'all' | 'list'>('list');
  const [idsText, setIdsText] = useState('');
  const [serverId, setServerId] = useState(currentServer);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [jobs, setJobs] = useState<JobEntry[]>(loadJobs);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  const ids = parseIds(idsText);
  const err = !title.trim()
    ? 'Cần tiêu đề.'
    : !body.trim()
      ? 'Cần nội dung.'
      : rewardError(reward) || (mode === 'list' && ids.length === 0 ? 'Cần ít nhất một id người chơi.' : '');

  const update = (fn: (l: JobEntry[]) => JobEntry[]) => {
    setJobs(prev => {
      const next = fn(prev);
      saveJobs(next);
      return next;
    });
  };

  // Hỏi tiến độ các job chưa xong mỗi 2 giây.
  useEffect(() => {
    const t = setInterval(() => {
      for (const j of jobsRef.current) {
        if (j.job?.done || j.error) continue;
        adminGet<AdminMailJob>(`/v1/admin/mail/${encodeURIComponent(j.jobId)}`).then(
          job => update(l => l.map(x => (x.jobId === j.jobId ? { ...x, job } : x))),
          e => update(l => l.map(x => (x.jobId === j.jobId ? { ...x, error: errorText(e) } : x)))
        );
      }
    }, 2000);
    return () => clearInterval(t);
  }, []);

  const send = async () => {
    const targetText = mode === 'all' ? `MỌI nhân vật của ${scopeText(serverId)}` : `${ids.length} người chơi`;
    const ok = await confirm({
      title: 'Gửi thư hàng loạt',
      lines: [`Tới: ${targetText}`, `Tiêu đề: ${title}`, `Quà: ${rewardText(reward)}`, `Hết hạn sau ${expireDays} ngày`, 'Thư đã gửi không rút lại được.'],
      okText: 'Gửi',
      danger: mode === 'all',
      typeToConfirm: mode === 'all' ? 'GỬI TẤT CẢ' : undefined
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    const payload: AdminMailBody = {
      title: title.trim(),
      body: body.trim(),
      reward,
      expireDays,
      target: mode === 'all' ? 'all' : { playerIds: ids },
      ...(mode === 'all' && serverId ? { serverId } : {})
    };
    try {
      const res = await adminPost<{ jobId: string; count: number }>('/v1/admin/mail', payload);
      update(l => [{ jobId: res.jobId, title: payload.title, target: targetText, job: null, error: '' }, ...l]);
      setNote({ kind: 'ok', text: `Đã tạo job ${res.jobId}, ${fmtNum(res.count)} thư.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split wide-left">
      <section className="card">
        <h2>Soạn thư hàng loạt</h2>
        <div className="grid2">
          <Field label="Tiêu đề">
            <input value={title} maxLength={60} onChange={e => setTitle(e.target.value)} placeholder="Đền bù bảo trì" />
          </Field>
          <Field label="Hết hạn sau (ngày)">
            <input type="number" min={1} max={90} value={expireDays} onChange={e => setExpireDays(Math.max(1, Math.floor(Number(e.target.value))))} />
          </Field>
        </div>
        <Field label="Nội dung">
          <textarea rows={4} maxLength={500} value={body} onChange={e => setBody(e.target.value)} />
        </Field>
        <Field label="Quà" group>
          <RewardEditor value={reward} onChange={setReward} />
        </Field>
        <fieldset className="field">
          <legend>Người nhận</legend>
          <label className="radio">
            <input type="radio" checked={mode === 'list'} onChange={() => setMode('list')} /> Danh sách id
          </label>
          <label className="radio">
            <input type="radio" checked={mode === 'all'} onChange={() => setMode('all')} /> Mọi nhân vật
          </label>
          {mode === 'all' && (
            <label className="field">
              <span>Của máy chủ</span>
              <ServerScopeSelect value={serverId} onChange={setServerId} />
            </label>
          )}
          {mode === 'list' && (
            <>
              <textarea rows={4} className="mono" placeholder="Mỗi dòng một id, hoặc cách nhau bằng dấu phẩy" value={idsText} onChange={e => setIdsText(e.target.value)} />
              <small className="muted">{ids.length} id</small>
            </>
          )}
        </fieldset>
        {err && <p className="muted warn-text">{err}</p>}
        <Notice value={note} onClose={() => setNote(null)} />
        <div className="row end">
          <button type="button" className={mode === 'all' ? 'danger' : 'primary'} disabled={!!err || busy} onClick={() => void send()}>
            {busy ? 'Đang tạo job' : 'Gửi'}
          </button>
        </div>
      </section>
      <section className="card">
        <div className="row spread">
          <h2>Job gần đây</h2>
          {jobs.length > 0 && (
            <button type="button" className="link" onClick={() => update(l => l.filter(j => !j.job?.done && !j.error))}>
              Bỏ job đã xong
            </button>
          )}
        </div>
        {jobs.length === 0 && <p className="muted">Chưa gửi job nào trong phiên này.</p>}
        <div className="stack">
          {jobs.map(j => (
            <JobCard key={j.jobId} j={j} />
          ))}
        </div>
      </section>
    </div>
  );
}

function JobCard({ j }: { j: JobEntry }) {
  const job = j.job;
  const pct = job && job.total > 0 ? Math.round(((job.sent + job.failed) / job.total) * 100) : job?.done ? 100 : 0;
  return (
    <div className="job">
      <div className="row spread">
        <b>{j.title}</b>
        <span className={`tag ${j.error ? 'danger' : job?.done ? 'ok' : ''}`}>{j.error ? 'Lỗi' : job?.done ? 'Xong' : 'Đang gửi'}</span>
      </div>
      <small className="muted">
        {j.target}, job <span className="mono">{j.jobId}</span>
        {job ? `, tạo ${fmtTime(job.at)}` : ''}
      </small>
      <div className="bar" aria-label={`Tiến độ ${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {job && (
        <small>
          Đã gửi {fmtNum(job.sent)} / {fmtNum(job.total)}
          {job.failed > 0 && <span className="danger-text">, lỗi {fmtNum(job.failed)}</span>}
          {(job.dup ?? 0) > 0 && <span className="muted">, đã có từ trước {fmtNum(job.dup!)}</span>}
        </small>
      )}
      {job?.errors && job.errors.length > 0 && (
        <ul className="job-errors small">
          {job.errors.map((er, i) => (
            <li key={i}>
              <span className="mono">{er.playerId}</span>: {er.error}
            </li>
          ))}
        </ul>
      )}
      {j.error && <small className="danger-text">{j.error}</small>}
    </div>
  );
}
