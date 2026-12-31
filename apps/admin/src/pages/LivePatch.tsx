// Sửa thưởng một lượt sắp chạy, mở từ khối "Sự kiện tự chạy 7 ngày tới" ở trang đầu.
// Sửa được quà đăng nhập, thưởng mốc, món và giá cửa hàng xu, mốc máu Boss Sự Kiện, thưởng hạng Đua Top; không đổi luật điểm, ngày,
// boss, số ô hay số mốc. Xem trước liệt kê từng chỗ đổi (gốc và mới). Lưu ghi PUT /v1/admin/live/patches rồi POST
// /v1/admin/live/review; "Đã soát, giữ nguyên" chỉ đánh dấu soát. Lượt đã bắt đầu (theo giờ máy chủ) thì chỉ xem.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { defaultContent, validateLivePatch, type LiveConfig } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { adminGet } from '../api';
import { fmtNum, fmtTime, itemName } from '../format';
import {
  KIND_LABEL, buildPatch, contentFor, eventName, liveReviewApi, patchBase, patchedBase, runEventId, runStartAt, type PatchBase
} from '../liveReview';
import { ErrorBox, Notice, RewardEditor, RewardLine, Spinner, errNotice, rewardError, useConfirm, useLoad, type NoticeState } from '../ui';

interface Loaded {
  live: LiveConfig;
  now: number;
  item: { startAt: number; summary: string; kind: keyof typeof KIND_LABEL } | null;
}

interface Change {
  where: string;
  from: ReactNode;
  to: ReactNode;
}

const rewardEq = (a: Reward, b: Reward) => JSON.stringify(a) === JSON.stringify(b);
/** Tên món cửa hàng: vật phẩm đầu của thưởng gốc, rỗng thì id món. */
const goodName = (g: { id: string; reward: Reward }) => (g.reward[0] ? itemName(g.reward[0].item) : g.id);

/** Danh sách chỗ đổi giữa thưởng gốc và bản nháp để xem trước và hỏi xác nhận. */
function changesOf(base: PatchBase, draft: PatchBase): Change[] {
  const out: Change[] = [];
  const rw = (r: Reward) => (r.length ? <RewardLine value={r} /> : <span className="muted">trống</span>);
  draft.login.forEach((r, i) => !rewardEq(r, base.login[i]!) && out.push({ where: `Quà đăng nhập ngày ${i + 1}`, from: rw(base.login[i]!), to: rw(r) }));
  draft.milestones.forEach((m, i) => !rewardEq(m.reward, base.milestones[i]!.reward) && out.push({ where: `Mốc ${fmtNum(m.at)} điểm`, from: rw(base.milestones[i]!.reward), to: rw(m.reward) }));
  draft.shop.forEach((g, i) => {
    const o = base.shop[i]!;
    const n = goodName(o);
    if (!rewardEq(g.reward, o.reward)) out.push({ where: `Cửa hàng, ${n}: món`, from: rw(o.reward), to: rw(g.reward) });
    if (!rewardEq(g.cost, o.cost)) out.push({ where: `Cửa hàng, ${n}: giá`, from: rw(o.cost), to: rw(g.cost) });
    if (g.limit !== o.limit) out.push({ where: `Cửa hàng, ${n}: giới hạn`, from: `${o.limit} lượt`, to: `${g.limit} lượt` });
  });
  draft.boss.forEach((m, i) => !rewardEq(m.reward, base.boss[i]!.reward) && out.push({ where: `Boss Sự Kiện mất ${m.pct}% máu`, from: rw(base.boss[i]!.reward), to: rw(m.reward) }));
  draft.board.forEach((m, i) => !rewardEq(m.reward, base.board[i]!.reward) && out.push({ where: `Đua Top tới hạng ${m.upTo}`, from: rw(base.board[i]!.reward), to: rw(m.reward) }));
  return out;
}

/** Lỗi nhập của bản nháp (dòng thưởng, giới hạn) theo chỗ. */
function draftErrors(d: PatchBase): string[] {
  const errs: string[] = [];
  const chk = (r: Reward, where: string, allowEmpty = false) => {
    const e = rewardError(r, allowEmpty);
    if (e) errs.push(`${where}: ${e}`);
  };
  d.login.forEach((r, i) => chk(r, `Quà đăng nhập ngày ${i + 1}`));
  d.milestones.forEach(m => chk(m.reward, `Mốc ${m.at} điểm`));
  d.shop.forEach(g => {
    chk(g.reward, `Cửa hàng ${g.id} món`, true);
    chk(g.cost, `Cửa hàng ${g.id} giá`);
    if (!Number.isInteger(g.limit) || g.limit <= 0) errs.push(`Cửa hàng ${g.id}: giới hạn phải là số nguyên dương`);
  });
  d.boss.forEach(m => chk(m.reward, `Boss Sự Kiện ${m.pct}%`));
  d.board.forEach(m => chk(m.reward, `Đua Top hạng ${m.upTo}`));
  return errs;
}

export function LivePatch({ runKey, onBack }: { runKey: string; onBack: () => void }) {
  const confirm = useConfirm();
  const data = useLoad<Loaded>(async () => {
    const [live, up] = await Promise.all([adminGet<LiveConfig>('/v1/admin/live'), liveReviewApi.upcoming(31)]);
    const it = up.items.find(x => x.key === runKey);
    return { live, now: up.now, item: it ? { startAt: it.startAt, summary: it.summary, kind: it.kind } : null };
  }, [runKey]);
  const base0 = useMemo(() => defaultContent(), []);
  const content = useMemo(() => contentFor(base0, data.data?.live.events), [base0, data.data]);
  const id = runEventId(runKey);
  const def = content.events.events.find(e => e.id === id);
  const base = useMemo(() => (def ? patchBase(def) : null), [def]);
  const saved = data.data?.live.events?.patches?.[runKey];
  const current = useMemo(() => (base ? patchedBase(base, saved) : null), [base, saved]);
  const [draft, setDraft] = useState<PatchBase | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  useEffect(() => setDraft(current), [current]);

  if (data.loading && !data.data) return <Spinner />;
  if (data.error) return <ErrorBox text={data.error} onRetry={data.reload} />;
  const back = (
    <button type="button" onClick={onBack}>
      Về danh sách
    </button>
  );
  if (!def || !base || !draft || !current) {
    return (
      <section className="card">
        <div className="row spread">
          <h2>Không tìm thấy sự kiện {id}</h2>
          {back}
        </div>
      </section>
    );
  }

  const { live, now, item } = data.data!;
  const startAt = item?.startAt ?? runStartAt(runKey, def);
  const started = Number.isFinite(startAt) && now >= startAt;
  const review = live.events?.reviews?.[runKey];
  const vsBase = changesOf(base, draft);
  const vsSaved = changesOf(current, draft);
  const errs = draftErrors(draft);
  const patch = buildPatch(base, draft);
  const coreErrs = patch ? validateLivePatch(runKey, patch, content) : [];
  const allErrs = [...errs, ...coreErrs];
  const empty = !base.login.length && !base.milestones.length && !base.shop.length && !base.boss.length && !base.board.length;

  const set = (fn: (d: PatchBase) => PatchBase) => setDraft(d => (d ? fn(structuredClone(d)) : d));

  const save = async () => {
    const lines = vsSaved.length
      ? [`${vsBase.length} chỗ khác thưởng mặc định sau khi lưu.`, ...vsSaved.slice(0, 12).map(c => c.where), ...(vsSaved.length > 12 ? [`và ${vsSaved.length - 12} chỗ khác`] : [])]
      : ['Không đổi thưởng, chỉ đánh dấu đã soát.'];
    const ok = await confirm({ title: `Lưu thưởng lượt ${runKey} và đánh dấu đã soát`, lines, okText: 'Lưu' });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      if (vsSaved.length) await liveReviewApi.patch(runKey, patch);
      await liveReviewApi.review(runKey);
      setNote({ kind: 'ok', text: patch ? `Đã lưu ${vsBase.length} chỗ sửa thưởng và đánh dấu đã soát.` : 'Đã về thưởng mặc định và đánh dấu đã soát.' });
      setPreview(false);
      data.reload();
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  const keep = async () => {
    setBusy(true);
    setNote(null);
    try {
      await liveReviewApi.review(runKey);
      setNote({ kind: 'ok', text: 'Đã đánh dấu soát, thưởng giữ nguyên.' });
      data.reload();
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  const slotLabel = (orig: Reward, cur: Reward) => (rewardEq(orig, cur) ? null : <span className="tag warn">đã sửa</span>);

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>
              Sửa thưởng: {eventName(id)} <span className="mono small muted">{runKey}</span>
            </h2>
            <small className="muted">
              {item ? KIND_LABEL[item.kind] : def.holiday ? 'Lễ' : 'Sự kiện'}, bắt đầu {fmtTime(startAt)}
              {def.end ? `, kết thúc ${fmtTime(Date.parse(def.end))}` : ''}. {item?.summary}
            </small>
            <div>
              {saved ? <span className="tag warn">đang có sửa thưởng</span> : <span className="tag">thưởng mặc định</span>}
              {review ? (
                <span className="tag ok">
                  Đã soát bởi {review.by} lúc {fmtTime(review.at)}
                </span>
              ) : (
                <span className="tag danger">Chưa soát</span>
              )}
            </div>
          </div>
          {back}
        </div>
        {started && <p className="warn-text">Lượt này đã bắt đầu lúc {fmtTime(startAt)}: không sửa thưởng được nữa (người chơi đã nhận theo thưởng cũ).</p>}
        {empty && <p className="muted">Lượt này không có quà đăng nhập, mốc, cửa hàng, Boss Sự Kiện hay Đua Top để sửa.</p>}
        <Notice value={note} onClose={() => setNote(null)} />
      </section>

      <fieldset className="patch-form" disabled={started || busy}>
        {draft.login.length > 0 && (
          <section className="card">
            <h3>Quà đăng nhập ({draft.login.length} ngày)</h3>
            <div className="patch-grid">
              {draft.login.map((r, i) => (
                <div key={i} className="patch-slot">
                  <div className="patch-slot-head">
                    Ngày {i + 1} {slotLabel(base.login[i]!, r)}
                  </div>
                  <RewardEditor value={r} onChange={v => set(d => ((d.login[i] = v), d))} />
                </div>
              ))}
            </div>
          </section>
        )}

        {draft.milestones.length > 0 && (
          <section className="card">
            <h3>Thưởng mốc điểm ({draft.milestones.length} mốc)</h3>
            <div className="patch-grid">
              {draft.milestones.map((m, i) => (
                <div key={i} className="patch-slot">
                  <div className="patch-slot-head">
                    Mốc {fmtNum(m.at)} điểm {slotLabel(base.milestones[i]!.reward, m.reward)}
                  </div>
                  <RewardEditor value={m.reward} onChange={v => set(d => ((d.milestones[i]!.reward = v), d))} />
                </div>
              ))}
            </div>
          </section>
        )}

        {draft.shop.length > 0 && (
          <section className="card">
            <h3>Cửa hàng xu {def.shop ? `(${itemName(def.shop.currency)})` : ''}</h3>
            <div className="patch-grid">
              {draft.shop.map((g, i) => {
                const o = base.shop[i]!;
                const changed = !rewardEq(o.reward, g.reward) || !rewardEq(o.cost, g.cost) || o.limit !== g.limit;
                return (
                  <div key={g.id} className="patch-slot">
                    <div className="patch-slot-head">
                      {goodName(o)} <span className="mono small muted">{g.id}</span> {changed && <span className="tag warn">đã sửa</span>}
                    </div>
                    <div className="small muted">Món</div>
                    <RewardEditor value={g.reward} onChange={v => set(d => ((d.shop[i]!.reward = v), d))} />
                    <div className="small muted">Giá</div>
                    <RewardEditor value={g.cost} onChange={v => set(d => ((d.shop[i]!.cost = v), d))} />
                    <label className="row small">
                      Giới hạn mỗi lượt
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className="qty"
                        value={Number.isFinite(g.limit) ? g.limit : ''}
                        onChange={e => set(d => ((d.shop[i]!.limit = Math.floor(Number(e.target.value))), d))}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {draft.boss.length > 0 && (
          <section className="card">
            <h3>Boss Sự Kiện: thưởng mốc máu chung</h3>
            <div className="patch-grid">
              {draft.boss.map((m, i) => (
                <div key={i} className="patch-slot">
                  <div className="patch-slot-head">
                    Mất {m.pct}% máu {slotLabel(base.boss[i]!.reward, m.reward)}
                  </div>
                  <RewardEditor value={m.reward} onChange={v => set(d => ((d.boss[i]!.reward = v), d))} />
                </div>
              ))}
            </div>
          </section>
        )}

        {draft.board.length > 0 && (
          <section className="card">
            <h3>Đua Top: thưởng hạng</h3>
            <div className="patch-grid">
              {draft.board.map((m, i) => (
                <div key={i} className="patch-slot">
                  <div className="patch-slot-head">
                    {i === 0 ? `Hạng 1${m.upTo > 1 ? ` tới ${m.upTo}` : ''}` : `Hạng ${draft.board[i - 1]!.upTo + 1} tới ${m.upTo}`}{' '}
                    {slotLabel(base.board[i]!.reward, m.reward)}
                  </div>
                  <RewardEditor value={m.reward} onChange={v => set(d => ((d.board[i]!.reward = v), d))} />
                </div>
              ))}
            </div>
          </section>
        )}
      </fieldset>

      <section className="card">
        {allErrs.length > 0 && (
          <ul className="def-errors">
            {allErrs.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
        {preview && (
          <div className="stack tight">
            <h3>Xem trước ({vsBase.length} chỗ khác thưởng mặc định)</h3>
            {vsBase.length === 0 ? (
              <p className="muted">Giống thưởng mặc định của dữ liệu.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Chỗ</th>
                      <th>Mặc định</th>
                      <th>Sau khi lưu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vsBase.map((c, i) => (
                      <tr key={i}>
                        <td>{c.where}</td>
                        <td>{c.from}</td>
                        <td>{c.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        <div className="row end">
          {vsSaved.length > 0 && <span className="muted">Có {vsSaved.length} chỗ chưa lưu</span>}
          <button type="button" disabled={busy || vsSaved.length === 0} onClick={() => setDraft(current)}>
            Hoàn tác
          </button>
          <button type="button" disabled={busy || started || vsBase.length === 0} onClick={() => setDraft(structuredClone(base))}>
            Về mặc định
          </button>
          <button type="button" onClick={() => setPreview(p => !p)}>
            {preview ? 'Ẩn xem trước' : 'Xem trước'}
          </button>
          <button type="button" disabled={busy || started} onClick={() => void keep()}>
            Đã soát, giữ nguyên
          </button>
          <button type="button" className="primary" disabled={busy || started || allErrs.length > 0} onClick={() => void save()}>
            {busy ? 'Đang ghi' : 'Lưu'}
          </button>
        </div>
      </section>
    </div>
  );
}
