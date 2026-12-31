// Trang đầu admin: khối "Sự kiện tự chạy 7 ngày tới". Lễ, sự kiện cố định, ô vòng tuần, Banner
// Tuần, nội dung mùa tới ngày ra mắt đều tự chạy; admin soát trước: mở lượt sự kiện để sửa thưởng (trang LivePatch, hash
// #home/patch/<khóa>), hay bấm Đã soát. Mục còn dưới 48 giờ mà chưa soát thì tô đỏ. Không soát thì vẫn chạy với thưởng mặc định.
// Route: GET /v1/admin/live/upcoming?days=7, POST /v1/admin/live/review.
import { useEffect, useMemo, useState } from 'react';
import { defaultContent, type UpcomingLiveItem } from '@nxt/core';
import { fmtTime } from '../format';
import { KIND_LABEL, REVIEW_WARN_HOURS, isEventItem, itemTitle, liveReviewApi } from '../liveReview';
import { ErrorBox, Notice, Spinner, errNotice, useLoad, type NoticeState } from '../ui';
import { LivePatch } from './LivePatch';

const HOUR = 3_600_000;
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Khóa đang mở ở hash #home/patch/<khóa>; không có thì rỗng. */
function patchKeyFromHash(): string {
  const m = /^#home\/patch\/(.+)$/.exec(location.hash);
  return m ? decodeURIComponent(m[1]!) : '';
}

export function Home() {
  const [patchKey, setPatchKey] = useState(patchKeyFromHash);
  useEffect(() => {
    const on = () => setPatchKey(patchKeyFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (patchKey) return <LivePatch runKey={patchKey} onBack={() => (location.hash = '#home')} />;
  return <Upcoming />;
}

/** Còn bao lâu tới mốc, gọn: "còn 5 giờ", "còn 3 ngày 4 giờ", "đã chạy". */
function until(ms: number, now: number): string {
  const h = Math.floor((ms - now) / HOUR);
  if (ms <= now) return 'đã chạy';
  if (h < 1) return 'còn dưới 1 giờ';
  if (h < 24) return `còn ${h} giờ`;
  const d = Math.floor(h / 24);
  return h % 24 ? `còn ${d} ngày ${h % 24} giờ` : `còn ${d} ngày`;
}

function Upcoming() {
  const data = useLoad(() => liveReviewApi.upcoming(7), []);
  const content = useMemo(() => defaultContent(), []);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<NoticeState>(null);

  const review = async (it: UpcomingLiveItem) => {
    setBusy(it.key);
    setNote(null);
    try {
      await liveReviewApi.review(it.key);
      setNote({ kind: 'ok', text: `Đã đánh dấu soát: ${itemTitle(content, it)}.` });
      data.reload();
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy('');
    }
  };

  if (data.loading && !data.data) return <Spinner />;
  if (data.error) return <ErrorBox text={data.error} onRetry={data.reload} />;
  const res = data.data!;
  const now = res.now;
  const items = [...res.items].sort((a, b) => a.startAt - b.startAt);
  const late = items.filter(it => !it.reviewed && it.startAt - now < REVIEW_WARN_HOURS * HOUR);
  const pending = items.filter(it => !it.reviewed).length;

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Sự kiện tự chạy {res.days} ngày tới</h2>
            <small className="muted">
              Tính tới {fmtTime(now + res.days * 24 * HOUR)} (giờ máy chủ {fmtTime(now)}). Mục không soát vẫn chạy với thưởng mặc định. {items.length} mục, chưa soát{' '}
              {pending}.
            </small>
          </div>
          <div className="row">
            <button type="button" onClick={data.reload}>
              Tải lại
            </button>
          </div>
        </div>
        {late.length > 0 && (
          <p className="warn-text up-late-note">
            {late.length} mục chạy trong {REVIEW_WARN_HOURS} giờ tới mà chưa soát (tô đỏ).
          </p>
        )}
        <Notice value={note} onClose={() => setNote(null)} />
        {items.length === 0 ? (
          <p className="muted">Không có gì tự chạy trong {res.days} ngày tới.</p>
        ) : (
          <div className="table-wrap">
            <table className="table clickable upcoming">
              <thead>
                <tr>
                  <th>Bắt đầu</th>
                  <th>Tên</th>
                  <th>Loại</th>
                  <th>Thưởng chính</th>
                  <th>Thưởng</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map(it => {
                  const hot = !it.reviewed && it.startAt - now < REVIEW_WARN_HOURS * HOUR;
                  const editable = isEventItem(it);
                  const open = () => {
                    if (editable) location.hash = `#home/patch/${encodeURIComponent(it.key)}`;
                  };
                  return (
                    <tr key={it.key} className={hot ? 'late' : ''} onClick={open} title={editable ? 'Mở để sửa thưởng lượt này' : undefined}>
                      <td className="nowrap">
                        <div>
                          {WEEKDAY[new Date(it.startAt + 7 * HOUR).getUTCDay()]} {fmtTime(it.startAt)}
                        </div>
                        <small className={hot ? 'danger-text' : 'muted'}>{until(it.startAt, now)}</small>
                      </td>
                      <td>
                        <b>{itemTitle(content, it)}</b>
                        <div className="small muted mono">{it.key}</div>
                      </td>
                      <td className="nowrap">{KIND_LABEL[it.kind] ?? it.kind}</td>
                      <td className="small">{it.summary || <span className="muted">không có</span>}</td>
                      <td className="nowrap">
                        {!editable ? <span className="muted small">không sửa</span> : it.patched ? <span className="tag warn">đã sửa thưởng</span> : <span className="tag">mặc định</span>}
                      </td>
                      <td className="nowrap">
                        {it.reviewed ? (
                          <>
                            <span className="tag ok">Đã soát</span>
                            <div className="small muted">
                              bởi {it.reviewed.by}
                              <br />
                              lúc {fmtTime(it.reviewed.at)}
                            </div>
                          </>
                        ) : (
                          <span className={hot ? 'tag danger' : 'tag'}>Chưa soát</span>
                        )}
                      </td>
                      <td className="nowrap" onClick={e => e.stopPropagation()}>
                        {editable && (
                          <button type="button" onClick={open}>
                            Mở
                          </button>
                        )}{' '}
                        {!it.reviewed && (
                          <button type="button" disabled={busy === it.key} onClick={() => void review(it)}>
                            {busy === it.key ? 'Đang ghi' : 'Đã soát'}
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
        <small className="muted">
          Bấm một lượt sự kiện để sửa quà đăng nhập, thưởng mốc, món và giá cửa hàng xu, mốc máu Boss Sự Kiện, thưởng hạng Đua Top. Lượt đã bắt đầu không sửa được nữa.
          Ngày ra mắt nội dung đổi ở trang Lịch mùa, Banner Tuần ở trang Lịch tuần.
        </small>
      </section>
    </div>
  );
}
