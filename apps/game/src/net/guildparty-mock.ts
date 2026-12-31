// Phòng Liên Hoan Bang giả để xem giao diện (chỉ bản dev, nạp động từ guildparty.ts). Chạy đúng luật của server ở @nxt/core
// party/room.ts với bảy khách ảo. File duy nhất của client được đọc ngân hàng câu đố, vì có cả đáp án.
import { advanceParty, answerParty, idlePartyView, openParty, partyNextAt, partyView, seatGuest } from '@nxt/core';
import { guildPartyData, partyTimes } from '@nxt/data';
import { pickQuiz } from '@nxt/data/party-quiz';
import type { PartyConn, PartyHandlers } from './guildparty';

const NAMES = [['MuaNayHoiXui', 'lu_bo'], ['TraDaVoHan', 'chu_cuoi'], ['CoBaBanXoi', 'tam'], ['XeOmCongNghe', 'thoi_thien'], ['BunDauMamTom', 'ly_quy'], ['HuTieuGo', 'hoa_da'], ['ThanhNienNghiem', 'trieu_van']] as const;

export function openMockParty(h: PartyHandlers, mode: string): PartyConn {
  const now = Date.now();
  const online = new Set(['me']);
  let timer = 0;
  const speed = mode === 'fast' ? 5 : 1;
  const wait = mode === 'short' ? 0 : mode === 'lobby' ? 240_000 : 8000;
  const run = openParty({
    id: 'dev:mock', dev: true, now, speed, questions: pickQuiz(guildPartyData, new Set(), Math.random),
    times: { startAt: now + wait, lastStart: now + (mode === 'short' ? 0 : wait + 540_000), endAt: now + 3_600_000 }
  }, Math.random);
  run.host = 'ChuTichXomTro';
  seatGuest(run, 'me', 'Bạn', 'gia_cat_luong');
  if (mode !== 'short') NAMES.forEach(([n, a], i) => seatGuest(run, `v${i}`, n, a, now + 500 + i * 800));

  const push = () => {
    const t = Date.now();
    h.onView(mode === 'idle' ? idlePartyView({
      ...run, result: { score: 340, tier: 2, fast: [], fund: 160, lixi: Object.fromEntries(NAMES.map(([n]) => [n, 20])), top: { id: 'v0', name: 'MuaNayHoiXui', qty: 37 } }
    }, partyTimes(t), t) : partyView(run, 'me', t, online));
  };
  const tick = () => {
    const t = Date.now();
    const answered = Object.keys(run.picks).length;
    const moved = advanceParty(run, t, online, Math.random);
    if (moved.length || run.phase === 'lobby') push();
    else if (Object.keys(run.picks).length !== answered) { const v = partyView(run, 'me', t, online); h.onCount(v.here, v.answered, v.n); }
    const next = partyNextAt(run, t);
    if (next !== null && mode !== 'idle') timer = window.setTimeout(tick, Math.max(20, next - Date.now()));
  };
  h.onStatus('online', '');
  push();
  tick();
  return {
    answer: (n, pick) => {
      const res = answerParty(run, 'me', n, pick, Date.now());
      if (res === 'ok') { const v = partyView(run, 'me', Date.now(), online); h.onAck(n, pick); h.onCount(v.here, v.answered, v.n); }
      return res === 'ok';
    },
    retry: push,
    close: () => window.clearTimeout(timer)
  };
}
