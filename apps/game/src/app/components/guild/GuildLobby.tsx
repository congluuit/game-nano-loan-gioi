// Sảnh khi chưa có bang: tìm theo tên, danh sách bang gợi ý (còn chỗ, hợp ải), xem bang, xin vào,
// tạo bang. Đơn đang chờ duyệt hiện trên đầu; vừa rời bang thì báo giờ được vào bang khác (rejoinAt). Nút nhỏ "Xem xếp hạng
// bang" cạnh tiêu đề Bang gợi ý mở GuildRankSheet.
// data-testid: guild-lobby, guild-lobby-rank, guild-search, guild-search-go, guild-list, guild-card-<id>, guild-more, guild-create-open,
// guild-preview, guild-join, guild-create, guild-create-name, guild-create-suggest, guild-create-badge-<id>, guild-create-submit.
import { useEffect, useState } from 'react';
import type { GuildCreateBody, GuildJoinMode, GuildMeResponse, GuildPublicResponse, GuildSummary } from '@nxt/core';
import { content, guildData, guildText, itemDef } from '@nxt/data';
import { gameNow, useGame } from '../../store';
import { Button, Dialog, FitText, fmt, Modal, Portrait, Segmented, short } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { createGuild, joinGuild, listGuilds, viewGuild } from '../../../net/guild';
import type { GuildResult } from '../../../net/guild';
import { badgeName, GuildBadge, roleName, ui } from './common';
import { GuildRankSheet } from './GuildRank';

const NAME_FALLBACK = ['Hội Ăn Chực', 'Phường Treo Máy', 'Bang Ngủ Trưa', 'Tổ Bào Boss', 'Hội Xin Mảnh', 'Đảng Chốt Đơn', 'Câu Lạc Bộ Quạt Mo'];
const MIN_STAGES = [0, 10, 30, 60, 100, 150];

export function GuildLobby({ me, onMe, toast }: { me: GuildMeResponse; onMe: (r: GuildResult<GuildMeResponse>) => void; toast: (t: string) => void }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState<GuildSummary[] | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [ranking, setRanking] = useState(false);

  useEffect(() => {
    let live = true;
    setList(null);
    setErr('');
    void listGuilds(query, 0).then(r => {
      if (!live) return;
      if (!r.ok) { setErr(r.error); setList([]); return; }
      setList(r.data.guilds); setPage(0); setMore(r.data.more);
    });
    return () => { live = false; };
  }, [query]);

  const loadMore = async () => {
    const r = await listGuilds(query, page + 1);
    if (!r.ok) { toast(r.error); return; }
    setList(l => [...(l ?? []), ...r.data.guilds]); setPage(r.data.page); setMore(r.data.more);
  };
  const waitMs = me.rejoinAt > 0 ? me.rejoinAt - (me.serverNow || gameNow()) : 0;

  return (
    <div className="gd-lobby no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-lobby">
      <div className="gd-hero">
        <div className="title-brush text-[24px] leading-none">{ui('lobby_title', 'Tìm một mái nhà')}</div>
        <p className="gd-hero-sub">{ui('empty_no_guild', 'Vào bang để bào Boss Bang, xin mảnh, đổi Công Đức lấy Tinh Thể Siêu Việt. Một mình thì buồn lắm.')}</p>
        <Button tone="ngoc" onClick={() => setCreating(true)} data-testid="guild-create-open">{ui('create_open', 'Lập bang mới')}</Button>
      </div>

      {waitMs > 0 && (
        <div className="gd-note" data-testid="guild-rejoin">
          {ui('rejoin_wait', 'Vừa rời bang, còn chờ')} <b className="num">{Math.ceil(waitMs / 3600000)}</b> giờ nữa mới vào bang khác được.
        </div>
      )}
      {me.pending && me.pending.length > 0 && (
        <div className="gd-note" data-testid="guild-pending">Đang chờ duyệt đơn ở <b className="num">{me.pending.length}</b> bang. Bang chủ đọc tin nhắn chậm, kiên nhẫn nhé.</div>
      )}

      <form className="gd-search" onSubmit={e => { e.preventDefault(); setQuery(q); }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={ui('search_hint', 'Tìm bang theo tên')} maxLength={guildData.name.max}
          data-testid="guild-search" />
        <Button tone="ngoc" type="submit" data-testid="guild-search-go">Tìm</Button>
      </form>

      <div className="gd-sec-title">
        <span className="font-brush text-[17px]">{query ? `Kết quả cho "${query}"` : ui('suggest_title', 'Bang gợi ý')}</span>
        {query
          ? <button className="gd-link" onClick={() => { setQ(''); setQuery(''); }}>Xóa tìm</button>
          : <button className="gd-link" onClick={() => setRanking(true)} data-testid="guild-lobby-rank">Xem xếp hạng bang</button>}
      </div>
      {list === null && <div className="gd-empty">Đang tìm bang</div>}
      {err && <div className="gd-empty">{err}</div>}
      {list && list.length === 0 && !err && <div className="gd-empty">{ui('empty_search', 'Không thấy bang nào. Tự lập một bang, làm bang chủ cho oai.')}</div>}
      <ul className="gd-list" data-testid="guild-list">
        {list?.map((g, i) => <GuildCard key={g.id} g={g} i={i} pending={!!me.pending?.includes(g.id)} onOpen={() => setPreview(g.id)} />)}
      </ul>
      {more && <div className="mt-2 flex justify-center"><Button onClick={() => void loadMore()} data-testid="guild-more">Xem thêm</Button></div>}

      {preview && <GuildPreview id={preview} pending={!!me.pending?.includes(preview)} onClose={() => setPreview(null)}
        onJoin={async () => {
          const r = await joinGuild(preview);
          if (r.ok && r.data.applied) toast(ui('join_pending', 'Đã gửi đơn. Chờ bang chủ duyệt nhé.'));
          if (r.ok) setPreview(null);
          onMe(r);
        }} />}
      {ranking && <GuildRankSheet onClose={() => setRanking(false)} />}
      {creating && <GuildCreate onClose={() => setCreating(false)} onDone={r => { if (r.ok) setCreating(false); onMe(r); }} />}
    </div>
  );
}

function GuildCard({ g, i, pending, onOpen }: { g: GuildSummary; i: number; pending: boolean; onOpen: () => void }) {
  const stage = useGame(s => s.state.campaign.cleared);
  const full = g.memberCount >= g.maxMembers;
  const low = stage < g.minStage;
  return (
    <li>
      <button className="gd-card" style={{ ['--i' as string]: Math.min(i, 10) }} onClick={onOpen} data-testid={`guild-card-${g.id}`}>
        <GuildBadge id={g.badge} size={52} />
        <span className="min-w-0 flex-1 text-left">
          <span className="flex items-baseline gap-1.5">
            <FitText className="gd-card-name min-w-0 flex-1">{g.name}</FitText>
            <span className="gd-lv num">Cấp {g.level}</span>
          </span>
          <FitText className="gd-card-intro" min={9}>{g.intro || 'Bang chưa viết giới thiệu.'}</FitText>
          <span className="gd-card-meta">
            <span className={full ? 'text-lose' : ''}><b className="num">{g.memberCount}</b>/{g.maxMembers} người</span>
            <span className={low ? 'text-lose' : ''}>Ải {g.minStage > 0 ? `${g.minStage}+` : 'tự do'}</span>
            <span>{g.joinMode === 'open' ? 'Vào ngay' : 'Duyệt đơn'}</span>
            <span className="num">Lực {short(g.power)}</span>
          </span>
        </span>
        {pending && <span className="gd-stamp">Chờ duyệt</span>}
      </button>
    </li>
  );
}

function GuildPreview({ id, pending, onClose, onJoin }: { id: string; pending: boolean; onClose: () => void; onJoin: () => Promise<void> }) {
  const [g, setG] = useState<GuildPublicResponse['guild'] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const stage = useGame(s => s.state.campaign.cleared);
  useEffect(() => {
    void viewGuild(id).then(r => { if (r.ok) setG(r.data.guild); else setErr(r.error); });
  }, [id]);
  const full = !!g && g.memberCount >= g.maxMembers;
  const low = !!g && stage < g.minStage;
  return (
    <Modal onClose={onClose} testId="guild-preview">
      <div className="gd-sheet">
        {!g ? <div className="gd-empty">{err || 'Đang mở bang'}</div> : (
          <>
            <div className="flex items-center gap-3">
              <GuildBadge id={g.badge} size={72} />
              <div className="min-w-0 flex-1">
                <FitText className="title-brush text-[24px] leading-none">{g.name}</FitText>
                <div className="gd-card-meta mt-1">
                  <span className="gd-lv num">Cấp {g.level}</span>
                  <span><b className="num">{g.memberCount}</b>/{g.maxMembers} người</span>
                  <span>{badgeName(g.badge)}</span>
                </div>
                <div className="text-[11.5px] text-muted">Bang chủ <b className="text-cream">{g.leaderName}</b></div>
              </div>
            </div>
            {g.intro && <p className="gd-paper mt-2">{g.intro}</p>}
            {g.notice && <p className="gd-notice-line mt-1.5">{g.notice}</p>}
            <div className="gd-card-meta mt-2">
              <span className={low ? 'text-lose' : ''}>Cần qua ải {g.minStage || 0}</span>
              <span>{g.joinMode === 'open' ? 'Vào ngay không cần duyệt' : 'Bang chủ duyệt đơn'}</span>
            </div>
            <ul className="gd-mini-members no-scrollbar">
              {g.members.slice(0, 12).map(m => (
                <li key={m.playerId}>
                  {m.avatar && content.heroes[m.avatar] ? <Portrait heroId={m.avatar} className="w-8 rounded-lg border-2" /> : <span className="gd-ava-fb">{m.name.slice(0, 1)}</span>}
                  <FitText className="min-w-0 flex-1 text-[12px] font-bold">{m.name}</FitText>
                  {m.role !== 'member' && <span className="gd-role" data-role={m.role}>{roleName(m.role)}</span>}
                  <span className="num text-[11px] text-muted">{short(m.power)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" onClick={onClose}>Đóng</Button>
              <Button className="flex-1" tone="ngoc" disabled={busy || pending || full || low} data-testid="guild-join"
                onClick={async () => { setBusy(true); await onJoin(); setBusy(false); }}>
                {pending ? 'Đã gửi đơn' : full ? 'Bang đã đầy' : low ? `Cần ải ${g.minStage}` : g.joinMode === 'open' ? 'Vào bang' : 'Xin vào'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function GuildCreate({ onClose, onDone }: { onClose: () => void; onDone: (r: GuildResult<GuildMeResponse>) => void }) {
  const names = guildText.names?.length ? guildText.names : NAME_FALLBACK;
  const [name, setName] = useState('');
  const [badge, setBadge] = useState(guildData.badges[0] ?? 'but_long');
  const [intro, setIntro] = useState('');
  const [joinMode, setJoinMode] = useState<GuildJoinMode>('open');
  const [minStage, setMinStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const stage = useGame(s => s.state.campaign.cleared);
  const items = useGame(s => s.state.items);
  const cost = guildData.createCost[0];
  const poor = !!cost && (items[cost.item] ?? 0) < cost.qty;
  const low = stage < guildData.createMinStage;
  const len = [...name.trim()].length;
  const badName = len < guildData.name.min || len > guildData.name.max;
  const submit = async () => {
    setBusy(true); setErr('');
    const body: GuildCreateBody = { name: name.trim(), badge, intro: intro.trim(), joinMode, minStage };
    const r = await createGuild(body);
    setBusy(false);
    if (!r.ok) setErr(r.error);
    onDone(r);
  };
  return (
    <Modal onClose={onClose} testId="guild-create">
      <Dialog title={ui('btn_create', 'Lập bang')}>
        <label className="gd-field">
          <span>Tên bang <i className="num">{len}/{guildData.name.max}</i></span>
          <span className="flex gap-1.5">
            <input value={name} onChange={e => setName(e.target.value)} maxLength={guildData.name.max} placeholder="Đặt cho kêu"
              data-testid="guild-create-name" />
            <button type="button" className="gd-dice" data-testid="guild-create-suggest"
              onClick={() => setName(names[Math.floor(Math.random() * names.length)] ?? '')}>Gợi ý</button>
          </span>
        </label>
        <div className="gd-field">
          <span>Huy hiệu <i>{badgeName(badge)}</i></span>
          <div className="gd-badge-grid">
            {guildData.badges.map(b => (
              <button key={b} type="button" className={b === badge ? 'is-on' : ''} onClick={() => setBadge(b)} data-testid={`guild-create-badge-${b}`}>
                <GuildBadge id={b} size={44} />
              </button>
            ))}
          </div>
        </div>
        <label className="gd-field">
          <span>Giới thiệu <i className="num">{[...intro].length}/{guildData.intro.max}</i></span>
          <textarea rows={2} value={intro} onChange={e => setIntro(e.target.value)} maxLength={guildData.intro.max} placeholder="Bang mình chơi vui là chính" />
        </label>
        <div className="gd-field">
          <span>Cách vào</span>
          <Segmented value={joinMode} onChange={setJoinMode} options={[{ value: 'open', label: 'Vào ngay' }, { value: 'approval', label: 'Duyệt đơn' }]} />
        </div>
        <div className="gd-field">
          <span>Ải tối thiểu</span>
          <Segmented value={minStage} onChange={setMinStage} options={MIN_STAGES.map(v => ({ value: v, label: v ? String(v) : 'Tự do' }))} />
        </div>
        {cost && (
          <div className="gd-cost">
            Phí lập bang <ItemIcon item={cost.item} size={18} /> <b className={`num ${poor ? 'text-lose' : ''}`}>{fmt(cost.qty)}</b> {itemDef(cost.item).name.toLowerCase()}
          </div>
        )}
        {low && <div className="gd-err">Cần qua ải {guildData.createMinStage} mới lập được bang.</div>}
        {err && <div className="gd-err">{err}</div>}
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={onClose}>Thôi</Button>
          <Button className="flex-1" tone="ngoc" disabled={busy || badName || poor || low} onClick={() => void submit()} data-testid="guild-create-submit">
            {busy ? 'Đang lập' : 'Lập bang'}
          </Button>
        </div>
      </Dialog>
    </Modal>
  );
}
