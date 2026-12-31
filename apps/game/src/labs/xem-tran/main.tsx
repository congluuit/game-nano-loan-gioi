// Trang thử xem lại trận Giải Đỉnh Cao (components/summit/ReplayBattle.tsx) không qua màn chào, điều khoản và save: dùng giải giả
// của net/summit.ts (mocksummit, mặc định done là sếp vô địch) rồi mở thẳng một trận.
//   who=other: trận người khác (người xem trung lập: màn kết quả "<tên> thắng", không dập chữ thắng thua, không kêu).
//   who=me: trận của sếp (chấm theo phía của sếp, kể cả khi sếp đứng bên phải).
//   stage=final|semi|quarter|top16|top32: vòng của trận. Chung kết người khác lấy ở bảng tuần trước khi tuần này sếp đá chung kết.
// Rạp và Lưu clip mở từ màn kết quả như trong game: chung kết có tấm tiêu đề Pixi và caption mode summit_final.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { SummitBracket, SummitMatch, SummitMatchReplay } from '@nxt/core';
import '../../app/styles.css';
import '../../app/screens/summit.css';
import { ReplayBattle } from '../../app/components/summit/ReplayBattle';
import { isMe } from '../../app/components/summit/MatchCard';
import { loadSummitBracket, loadSummitMatch, MOCK_ME } from '../../net/summit';

const q = new URLSearchParams(location.search);
if (!q.get('mocksummit')) {
  q.set('mocksummit', 'done');
  location.replace(`${location.pathname}?${q.toString()}`);
}
const who = q.get('who') === 'me' ? 'me' : 'other';
const stage = q.get('stage') ?? 'final';

const weekBefore = (week: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 7)).toISOString().slice(0, 10) : '';
};

function find(b: SummitBracket): SummitMatch | undefined {
  const mine = (m: SummitMatch) => isMe(b.entrants[m.a], MOCK_ME) || isMe(b.entrants[m.b], MOCK_ME);
  return b.matches.find(m => m.stage === stage && m.winner !== null && (who === 'me') === mine(m));
}

async function pick(): Promise<{ replay: SummitMatchReplay; bracket: SummitBracket } | string> {
  const cur = await loadSummitBracket();
  if (!cur.ok) return cur.error;
  let b = cur.data;
  let m = find(b);
  let week: string | undefined;
  if (!m && who === 'other') {
    const last = await loadSummitBracket(weekBefore(b.week));
    if (last.ok) { b = last.data; m = find(b); week = b.week; }
  }
  if (!m) return `Không có trận ${stage} hợp với who=${who} trong giải giả.`;
  const r = await loadSummitMatch(m.id, week);
  return r.ok ? { replay: r.data, bracket: b } : r.error;
}

function Lab() {
  const [got, setGot] = useState<{ replay: SummitMatchReplay; bracket: SummitBracket } | string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { void pick().then(setGot); }, [n]);
  return (
    <div className="fixed inset-0 overflow-hidden bg-ink" data-testid="xem-tran-lab" data-who={who} data-stage={stage}>
      {got === null && <div className="grid h-full place-items-center text-muted">Đang dựng giải giả</div>}
      {typeof got === 'string' && <div className="grid h-full place-items-center p-6 text-center text-lose">{got}</div>}
      {got && typeof got !== 'string' && (
        <ReplayBattle key={n} replay={got.replay} bracket={got.bracket} myId={MOCK_ME} onClose={() => { setGot(null); setN(x => x + 1); }} />
      )}
    </div>
  );
}

// Giữ một root cho trang (Vite nạp lại module khi sửa file thì không gọi createRoot lần nữa).
const host = document.getElementById('root')! as HTMLElement & { __root?: ReturnType<typeof createRoot> };
host.__root ??= createRoot(host);
host.__root.render(<Lab />);
