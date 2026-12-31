// Màn nhập tên: sau khi vào game lần đầu (qua màn chào và bảng đăng nhập), trước tutorial. App.tsx hiện màn này khi
// tutorial chưa xong và story.seen chưa có START_NAME_SEEN; đặt tên xong (lệnh name_start) thì tutorial mới chạy.
// Tên theo luật Đổi tên (cleanName, nameError, profile.json rename). Không tiêu lượt đổi tên miễn phí ở Hồ sơ.
// Có máy chủ thì tên không trùng trong cụm (không phân biệt hoa thường). Bấm Bắt đầu thì hỏi /v1/roles/name trước khi
// gửi name_start (server vẫn kiểm lại, trùng thì từ chối và màn này hiện lại); nút tên ngẫu nhiên thử vài tên, lấy tên còn trống.
// name_start là lệnh chờ server (SERVER_RESOLVED): gửi bằng dispatchAsync, hai người đặt cùng một tên cùng lúc thì người
// sau nhận lời báo của server (NAME_TAKEN_ERROR) ngay dưới ô nhập và chọn tên khác.
// data-testid: name-entry, name-input, name-random, name-ok, name-error.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { cleanName, nameError, profileData } from '@nxt/data';
import { useGame } from '../../store';
import { checkRoleName, serverCodeText, serverErrorText, serverMode, suggestFreeName } from '../../../net/servers';
import { Button, Dialog, KnobButton } from '../ui';
import './login.css';

const FIRST = ['Tào Tháo', 'Lữ Bố', 'Trương Phi', 'Quan Vũ', 'Gia Cát', 'Võ Tòng', 'Lý Quỳ', 'Thánh Gióng', 'Thạch Sanh', 'Chí Phèo', 'Tống Giang', 'Điêu Thuyền'];
const LAST = ['Đi Chợ', 'Ngủ Gật', 'Hết Tiền', 'Treo Máy', 'Lạc Đường', 'Mê Gacha', 'Ăn Mì Tôm', 'Đòi Nợ', 'Săn Sale', 'Trốn Việc', 'Bán Trà', 'Học Bài'];

/** Tên ngẫu nhiên kiểu meme, luôn hợp luật độ dài. */
export function randomName(rand: () => number = Math.random): string {
  const max = profileData.rename.max;
  for (let i = 0; i < 20; i++) {
    const n = `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
    if (Array.from(n).length <= max) return n;
  }
  return 'Lữ Bố Đi Chợ';
}

export function NameEntry() {
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const clean = cleanName(text);
  const len = Array.from(clean).length;
  const max = profileData.rename.max;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const bad = clean ? nameError(clean) : 'Sếp chưa nhập tên kìa.';
    if (bad) { setErr(bad); return; }
    if (serverMode()) {
      setBusy(true);
      try {
        const r = await checkRoleName(clean);
        if (!r.available) { setErr(serverCodeText('name_taken')); setBusy(false); return; }
      } catch (ex) {
        setErr(serverErrorText(ex));
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setBusy(true);
    const r = await dispatchAsync({ kind: 'name_start', name: clean });
    setBusy(false);
    if (!r.ok) setErr(r.error);
  };
  const random = async () => {
    setErr('');
    if (!serverMode()) { setText(randomName()); return; }
    setBusy(true);
    const n = await suggestFreeName(() => randomName(), async name => (await checkRoleName(name)).available);
    setBusy(false);
    if (n) setText(n);
    else { setText(randomName()); setErr(serverCodeText('name_taken')); }
  };

  return (
    <div className="name-entry" data-testid="name-entry">
      <form className="name-entry-card animate-pop-in" onSubmit={e => void submit(e)} noValidate>
        <Dialog title="Xưng danh" actions={
          <Button type="submit" tone="ngoc" className="flex-1" disabled={busy} data-testid="name-ok">Bắt đầu</Button>
        }>
          <p className="name-entry-lead">Thiên Thư cần ghi tên chủ nhân mới. Sếp tên gì? Tên này hiện ở bảng xếp hạng, bang và bạn bè.</p>
          <div className="name-entry-row">
            <div className="name-entry-field">
              <input className="login-input" value={text} onChange={e => { setText(e.target.value); setErr(''); }} autoFocus
                autoComplete="off" spellCheck={false} maxLength={max * 2} placeholder={`${profileData.rename.min} đến ${max} ký tự`}
                aria-label="Tên nhân vật" data-testid="name-input" />
              <span className={`name-entry-count num ${len > max ? 'text-son-deep' : ''}`}>{len}/{max}</span>
            </div>
            <KnobButton type="button" icon="refresh" aria-label="Tên ngẫu nhiên" title="Tên ngẫu nhiên"
              disabled={busy} onClick={() => void random()} data-testid="name-random" />
          </div>
          <p className="login-error" data-testid="name-error">{err}</p>
          <p className="login-note">Đổi tên sau ở Hồ sơ, lần đầu miễn phí.</p>
        </Dialog>
      </form>
    </div>
  );
}
