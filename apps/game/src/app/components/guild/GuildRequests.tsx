// Tab Xin mảnh của màn Bang: mỗi ngày xin một lần mảnh một tướng (bậc có trong
// guild.json request.need), thành viên khác cho tối đa donateMax mảnh mỗi yêu cầu, donatePerDay mảnh mỗi ngày, người cho nhận
// Công Đức. Lệnh guild_request, guild_donate qua dispatchAsync (dữ liệu giả thì chạy trên bang giả).
// data-testid: guild-requests, guild-request-open, guild-request-pick, guild-request-hero-<id>, guild-req-<id>, guild-donate-<id>.
import { useMemo, useState } from 'react';
import { content, guildData } from '@nxt/data';
import { useGame } from '../../store';
import { Bar, Button, Dialog, FitText, fmt, Modal, Portrait } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { RARITY_COLOR } from '../../rarity';
import type { HallProps } from './GuildHall';
import { myId } from './GuildHall';
import { ago, runGuildCmd, ui, useGuildDaily } from './common';

export function GuildRequests({ me, reload, toast }: HallProps) {
  const g = me.guild;
  const mine = myId(me);
  const daily = useGuildDaily();
  const items = useGame(s => s.state.items);
  const heroes = useGame(s => s.state.heroes);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState('');
  const req = guildData.request;
  const donateLeft = Math.max(0, req.donatePerDay - daily.donated);
  const candidates = useMemo(() => Object.keys(heroes)
    .filter(id => content.heroes[id] && req.need[content.heroes[id]!.rarity])
    .sort((a, b) => (items[`manh_${a}`] ?? 0) - (items[`manh_${b}`] ?? 0)), [heroes, items, req.need]);

  const ask = async (heroId: string) => {
    setPicking(false);
    setBusy('ask');
    const r = await runGuildCmd({ kind: 'guild_request', heroId });
    setBusy('');
    if (!r.ok) { toast(r.error); return; }
    toast(ui('request_sent', 'Đã dán giấy xin mảnh lên bảng bang.'));
    reload();
  };
  const give = async (requestId: string, qty: number) => {
    setBusy(requestId);
    const r = await runGuildCmd({ kind: 'guild_donate', requestId, qty });
    setBusy('');
    if (!r.ok) { toast(r.error); return; }
    toast(ui('donate_done', 'Cho mảnh xong. Người tốt được ghi Công Đức.'));
    reload();
  };

  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-requests">
      <section className="gd-box gd-ask">
        <div className="min-w-0 flex-1">
          <div className="font-brush text-[17px] leading-tight">{ui('btn_request', 'Xin mảnh tướng')}</div>
          <p className="gd-hint !mt-0.5">
            Mỗi ngày xin một lần, mỗi người cho tối đa <b className="num">{req.donateMax}</b> mảnh. Hôm nay bạn còn cho được <b className="num">{donateLeft}</b> mảnh.
          </p>
        </div>
        <Button tone="ngoc" disabled={daily.requested || busy !== ''} onClick={() => setPicking(true)} data-testid="guild-request-open">
          {daily.requested ? 'Đã xin' : 'Xin mảnh'}
        </Button>
      </section>

      <ul className="gd-rows mt-2">
        {g.requests.length === 0 && <li className="gd-empty">{ui('empty_request', 'Chưa ai xin gì. Bang này giàu thật.')}</li>}
        {g.requests.map(r => {
          const h = content.heroes[r.heroId];
          const own = r.playerId === mine;
          const have = items[`manh_${r.heroId}`] ?? 0;
          const gave = r.donors.filter(d => d.playerId === mine).reduce((s, d) => s + d.qty, 0);
          const can = Math.min(req.donateMax - gave, r.need - r.got, donateLeft, have);
          const done = r.got >= r.need;
          return (
            <li key={r.id} className={`gd-row gd-req ${own ? 'is-me' : ''}`} data-testid={`guild-req-${r.id}`}>
              <Portrait heroId={r.heroId} className="w-11 rounded-lg border-2" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <FitText className="min-w-0 flex-1 text-[13px] font-extrabold">{own ? 'Bạn' : r.name} xin <span style={{ color: h ? RARITY_COLOR[h.rarity] : undefined }}>{h?.name ?? r.heroId}</span></FitText>
                  <span className="text-[10.5px] text-muted">{ago(r.at).replace('Vừa online', 'Vừa xin')}</span>
                </span>
                <span className="gd-req-bar">
                  <Bar value={r.got / Math.max(1, r.need)} kind={done ? 'gold' : 'hp'} className="h-2.5 flex-1" />
                  <b className="num">{r.got}/{r.need}</b>
                </span>
                {r.donors.length > 0 && (
                  <FitText className="gd-row-sub" min={9}>Đã cho: {r.donors.map(d => `${d.playerId === mine ? 'bạn' : d.name} ${d.qty}`).join(', ')}</FitText>
                )}
              </span>
              {!own && (
                <span className="flex flex-col items-end gap-1">
                  <Button size="sm" tone="ngoc" disabled={done || can <= 0 || busy !== ''} onClick={() => void give(r.id, can)} data-testid={`guild-donate-${r.id}`}>
                    {done ? 'Đủ rồi' : can > 0 ? `Cho ${can}` : 'Cho'}
                  </Button>
                  <span className="text-[10px] text-muted">Có <b className="num">{have}</b> mảnh</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="gd-hint mt-2">
        Cho một mảnh nhận {req.donateReward.map(x => <span key={x.item} className="inline-flex items-center gap-0.5"><ItemIcon item={x.item} size={14} /><b className="num">{fmt(x.qty)}</b></span>)} Công Đức.
        Mảnh tới người xin qua thư.
      </div>

      {picking && (
        <Modal onClose={() => setPicking(false)} testId="guild-request-pick">
          <Dialog title="Xin mảnh tướng nào">
            <p className="gd-hint !mt-0">
              Xin được: {Object.entries(req.need).map(([r, n]) => `${r} tối đa ${n} mảnh`).join(', ')}.
            </p>
            <div className="gd-hero-grid no-scrollbar">
              {candidates.length === 0 && <div className="gd-empty">Chưa có tướng nào xin mảnh được.</div>}
              {candidates.map(id => {
                const h = content.heroes[id]!;
                return (
                  <button key={id} onClick={() => void ask(id)} data-testid={`guild-request-hero-${id}`}>
                    <Portrait heroId={id} className="w-full rounded-lg border-2" />
                    <FitText className="text-[10.5px] font-bold" min={8}>{h.name}</FitText>
                    <span className="num text-[10px]" style={{ color: RARITY_COLOR[h.rarity] }}>{h.rarity}, có {items[`manh_${id}`] ?? 0}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex"><Button className="flex-1" onClick={() => setPicking(false)}>Thôi</Button></div>
          </Dialog>
        </Modal>
      )}
    </div>
  );
}
