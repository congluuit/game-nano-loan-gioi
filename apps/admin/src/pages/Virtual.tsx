// Người chơi ảo. Tạo lô người ảo theo ngày chơi, lọc theo lô, ra lệnh (bang, chat, đội phòng thủ,
// Đấu trường, kết bạn, bang chiến, Boss Sự Kiện và điểm sự kiện từ Mùa 2 con-lai), lịch tự chạy, xóa và dò rác. Route và kiểu ở @nxt/core net-virtual.ts, hàm gọi virtualApi
// trong api.ts, ?mock=1 dùng mock.ts (?mockvirtual=off giả máy chủ chưa bật VIRTUAL_PLAYERS).
// Máy chủ trả allowed false (production, hoặc chưa đặt VIRTUAL_PLAYERS = "1") thì trang hiện lý do và khóa mọi nút.
// Lô mới tạo ở máy chủ đang chọn ở bộ chọn máy chủ (chưa chọn thì Alpha, như API mặc định).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AdminVirtualActionBody, AdminVirtualListResponse, AdminVirtualRow, VirtualActionKind, VirtualConfig, VirtualFail } from '@nxt/core';
import { MAX_STAGE, virtualChat, virtualData } from '@nxt/data';
import { virtualApi } from '../api';
import { useCurrentServer } from '../servers';
import { heroImg } from '../art';
import { ago, fmtNum, fmtTime } from '../format';
import { ErrorBox, Field, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

const ACTIONS: { id: VirtualActionKind; name: string; hint: string }[] = [
  { id: 'guild_join', name: 'Vào bang', hint: 'Bang mở hoặc bang ảo thì vào ngay; bang duyệt tay thì gửi đơn.' },
  { id: 'guild_create', name: 'Lập bang', hint: 'Mỗi người được chọn lập một bang, nhiều người thì tên thêm số.' },
  { id: 'guild_leave', name: 'Rời bang', hint: 'Người là bang chủ thì trao bang cho thành viên khác.' },
  { id: 'chat', name: 'Nói trong chat bang', hint: 'Mỗi người nói một câu ở chat bang của mình; người chưa vào bang bị bỏ qua.' },
  { id: 'set_defense', name: 'Đặt đội phòng thủ', hint: 'Dùng đội mạnh nhất của từng người.' },
  { id: 'arena_fight', name: 'Đánh Đấu trường', hint: 'Đánh ngay, trừ vé như người thật.' },
  { id: 'friend_invite', name: 'Mời kết bạn', hint: 'Gửi lời mời kết bạn từ người ảo.' },
  { id: 'guild_war_signup', name: 'Ghi danh bang chiến', hint: 'Bang ảo của nhóm ghi danh Bang chiến tuần này (chỉ giai đoạn ghi danh, bang đủ 10 người).' },
  { id: 'event_boss_fight', name: 'Đánh Boss Sự Kiện', hint: 'Đánh như người thật, cộng máu chung và điểm của lượt. Để trống sự kiện thì đánh mọi Boss Sự Kiện đang chạy; hết lượt ngày thì dừng.' },
  { id: 'event_points', name: 'Cộng điểm sự kiện', hint: 'Cộng điểm vào lượt đang chạy (Đua Top, máu chung theo điểm như Gỡ Quảng Cáo). Chỉ người ảo, chỉ dev và staging.' }
];
const actionName = (a: VirtualActionKind) => ACTIONS.find(x => x.id === a)?.name ?? a;

const TOPICS = Object.keys(virtualChat.topics);
const LEVEL_DAYS = virtualData.levels.map(l => l.day);
const CHAT_MAX = 80;
const BIG_BATCH = 50;

type Target = 'sel' | 'batch' | 'all';

/** Kết quả thao tác gần nhất. */
interface Result {
  kind: 'ok' | 'err' | 'info';
  title: string;
  lines: string[];
  failed: VirtualFail[];
}

const intIn = (text: string, lo: number, hi: number): number | null => {
  const n = Number(text);
  return text.trim() !== '' && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

export function Virtual() {
  const [fBatch, setFBatch] = useState('');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const list = useLoad(() => virtualApi.list({ batch: fBatch || undefined, q: term || undefined }), [fBatch, term]);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  // Bỏ chọn người không còn trong danh sách (đã xóa, đổi bộ lọc).
  useEffect(() => {
    if (!list.data) return;
    const ids = new Set(list.data.rows.map(r => r.playerId));
    setSel(s => {
      const next = new Set([...s].filter(id => ids.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [list.data]);

  if (list.loading && !list.data) return <Spinner />;
  if (!list.data) return <ErrorBox text={list.error} onRetry={list.reload} />;
  const d = list.data;
  const locked = !d.allowed;

  /** Chạy một thao tác ghi: khóa nút, bắt lỗi, tải lại danh sách. */
  const run = async (fn: () => Promise<Result | null>) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await fn();
      if (r) setResult(r);
    } catch (e) {
      setResult(null);
      setNote(errNotice(e));
    } finally {
      setBusy(false);
      list.reload();
    }
  };

  const removeOne = async (row: AdminVirtualRow) => {
    if (!(await confirm({ title: 'Xóa người ảo', lines: [`${row.name} (${row.playerId}), lô ${row.batch}.`, 'Gỡ khỏi bang, bảng xếp hạng, xóa state.'], okText: 'Xóa', danger: true }))) return;
    await run(async () => deleteResult(await virtualApi.remove({ id: row.playerId }), `Xóa ${row.name}`));
  };

  const ctx: Ctx = { data: d, busy: busy || locked, run, confirm, sel };

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>
              Người chơi ảo
              <span className={`tag ${locked ? 'danger' : 'ok'}`}>{locked ? 'Bị chặn' : 'Đang bật'}</span>
              {d.config.enabled && !locked && <span className="tag warn">Lịch tự chạy bật</span>}
            </h2>
            <small className="muted">
              {fmtNum(d.total)} trên {fmtNum(virtualData.maxTotal)} người ảo, {d.batches.length} lô, {d.guilds.filter(g => g.virtualMembers > 0).length} bang có người ảo. Người ảo
              không đăng nhập được và không tính vào Số liệu, Phễu, Biên lai.
            </small>
          </div>
          <button type="button" onClick={list.reload} disabled={busy}>
            Tải lại
          </button>
        </div>
        {locked && (
          <Notice value={{ kind: 'err', text: `Máy chủ từ chối người chơi ảo: ${d.reason || 'không rõ lý do'}. Chỉ bật ở dev và staging với VIRTUAL_PLAYERS = "1".` }} />
        )}
        <ErrorBox text={list.error} onRetry={list.reload} />
        <Notice value={note} onClose={() => setNote(null)} />
        {result && <ResultBox value={result} onClose={() => setResult(null)} />}
      </section>

      <div className="split wide-left">
        <section className="card">
          <div className="row spread">
            <h3>Danh sách</h3>
            <small className="muted">
              {d.rows.length < d.total && !fBatch && !term ? `Hiện ${fmtNum(d.rows.length)} trên ${fmtNum(d.total)}` : `${fmtNum(d.rows.length)} người`}
              {sel.size > 0 && `, đã chọn ${sel.size}`}
            </small>
          </div>
          <form
            className="row"
            onSubmit={e => {
              e.preventDefault();
              setTerm(q.trim());
            }}
          >
            <select value={fBatch} onChange={e => setFBatch(e.target.value)} aria-label="Lọc theo lô">
              <option value="">Mọi lô</option>
              {d.batches.map(b => (
                <option key={b.batch} value={b.batch}>
                  {b.batch} ({b.count})
                </option>
              ))}
            </select>
            <input placeholder="Tên hoặc id" value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm người ảo" />
            <button type="submit" className="primary">
              Tìm
            </button>
            {sel.size > 0 && (
              <button type="button" className="link" onClick={() => setSel(new Set())}>
                Bỏ chọn
              </button>
            )}
          </form>
          <VirtualTable rows={d.rows} sel={sel} setSel={setSel} locked={busy || locked} onRemove={row => void removeOne(row)} />
        </section>

        <div className="stack">
          <CreateCard {...ctx} />
          <CommandCard {...ctx} />
          <ScheduleCard {...ctx} />
          <CleanupCard {...ctx} />
        </div>
      </div>
    </div>
  );
}

interface Ctx {
  data: AdminVirtualListResponse;
  /** Đang chạy thao tác hoặc máy chủ chặn: khóa mọi nút ghi. */
  busy: boolean;
  run: (fn: () => Promise<Result | null>) => Promise<void>;
  confirm: ReturnType<typeof useConfirm>;
  sel: Set<string>;
}

function deleteResult(r: { deleted: number; guildsDissolved: number; guildsHandedOver: number; failed: VirtualFail[] }, title: string): Result {
  const lines = [`Đã xóa ${fmtNum(r.deleted)} người ảo.`];
  if (r.guildsDissolved) lines.push(`Giải tán ${r.guildsDissolved} bang ảo.`);
  if (r.guildsHandedOver) lines.push(`Trao bang chủ cho người thật ở ${r.guildsHandedOver} bang ảo.`);
  return { kind: r.failed.length ? 'info' : 'ok', title, lines, failed: r.failed };
}

// Bảng

function VirtualTable({
  rows,
  sel,
  setSel,
  locked,
  onRemove
}: {
  rows: AdminVirtualRow[];
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  locked: boolean;
  onRemove: (r: AdminVirtualRow) => void;
}) {
  const allOn = rows.length > 0 && rows.every(r => sel.has(r.playerId));
  const toggle = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next);
  };
  return (
    <div className="v-table-wrap">
      <table className="table v-table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                checked={allOn}
                disabled={rows.length === 0}
                onChange={() => setSel(allOn ? new Set() : new Set(rows.map(r => r.playerId)))}
                aria-label="Chọn mọi dòng đang hiện"
              />
            </th>
            <th>Tên</th>
            <th>Lô</th>
            <th>Ngày</th>
            <th>Ải</th>
            <th>Lực chiến</th>
            <th>Bang</th>
            <th>Làm cuối</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={9} className="muted">
                Chưa có người ảo nào khớp.
              </td>
            </tr>
          )}
          {rows.map(r => (
            <tr key={r.playerId} className={sel.has(r.playerId) ? 'sel' : ''}>
              <td>
                <input type="checkbox" checked={sel.has(r.playerId)} onChange={() => toggle(r.playerId)} aria-label={`Chọn ${r.name}`} />
              </td>
              <td>
                <div className="v-name">
                  <Avatar hero={r.avatar} />
                  <div>
                    <div>{r.name}</div>
                    <small className="muted mono">{r.playerId}</small>
                  </div>
                </div>
              </td>
              <td className="mono">{r.batch}</td>
              <td>{r.day}</td>
              <td>{r.stage}</td>
              <td className="nowrap">{fmtNum(r.power)}</td>
              <td>{r.guildName || <span className="muted">không</span>}</td>
              <td className="nowrap" title={r.lastActAt ? fmtTime(r.lastActAt) : undefined}>
                {ago(r.lastActAt)}
              </td>
              <td>
                <button type="button" className="link danger-text" disabled={locked} onClick={() => onRemove(r)}>
                  Xóa
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Avatar({ hero }: { hero: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !hero) return <span className="v-ava empty" />;
  return <img className="v-ava" src={heroImg(hero)} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

// Tạo lô

function CreateCard({ data, busy, run, confirm }: Ctx) {
  const [countText, setCountText] = useState('20');
  const [dayMode, setDayMode] = useState<'one' | 'mix'>('one');
  const [dayText, setDayText] = useState('7');
  const [days, setDays] = useState<number[]>([3, 7, 14]);
  const [stageText, setStageText] = useState('');
  const [guildMode, setGuildMode] = useState<'none' | 'new' | 'existing'>('new');
  const [guildsText, setGuildsText] = useState('2');
  const [guildIds, setGuildIds] = useState<string[]>([]);
  const [batch, setBatch] = useState('');
  const [friendTo, setFriendTo] = useState('');
  const serverId = useCurrentServer();
  const serverText = serverId ? `máy chủ ${serverId}` : 'máy chủ alpha (chưa chọn máy chủ)';

  const count = intIn(countText, 1, virtualData.maxBatch);
  const day = intIn(dayText, 1, 60);
  const stage = stageText.trim() ? intIn(stageText, 1, MAX_STAGE) : undefined;
  const guilds = intIn(guildsText, 1, 50);
  const room = virtualData.maxTotal - data.total;
  const err =
    count === null
      ? `Số người phải từ 1 tới ${virtualData.maxBatch}`
      : dayMode === 'one' && day === null
        ? 'Ngày chơi phải từ 1 tới 60'
        : dayMode === 'mix' && days.length === 0
          ? 'Chọn ít nhất một ngày để trộn'
          : stage === null
            ? `Ải phải từ 1 tới ${MAX_STAGE}`
            : guildMode === 'new' && guilds === null
              ? 'Số bang ảo phải từ 1 tới 50'
              : guildMode === 'existing' && guildIds.length === 0
                ? 'Chọn ít nhất một bang'
                : batch && !/^[a-z0-9]{1,12}$/.test(batch)
                  ? 'Mã lô chỉ gồm chữ thường, số, 1 đến 12 ký tự'
                  : '';

  const create = async () => {
    if (err || count === null) return;
    const body = {
      count,
      ...(dayMode === 'one' ? { day: day! } : { days }),
      ...(stage != null ? { stage } : {}),
      ...(guildMode === 'new' ? { guilds: guilds! } : guildMode === 'existing' ? { guildIds } : {}),
      ...(batch ? { batch } : {}),
      ...(friendTo.trim() ? { friendTo: friendTo.trim() } : {}),
      ...(serverId ? { serverId } : {})
    };
    if (count > BIG_BATCH) {
      const ok = await confirm({
        title: `Tạo ${count} người ảo`,
        lines: [
          `Tạo ở ${serverText}.`,
          `Mức ${dayMode === 'one' ? `ngày ${day}` : `trộn ngày ${days.join(', ')}`}${stage !== undefined ? `, đè ải ${stage}` : ''}.`,
          guildMode === 'new' ? `Lập ${guilds} bang ảo, chia đều người vào.` : guildMode === 'existing' ? `Chia vào ${guildIds.length} bang có sẵn.` : 'Không vào bang.',
          'Mỗi người là một PlayerActor thật, có trên bảng xếp hạng.'
        ],
        okText: 'Tạo'
      });
      if (!ok) return;
    }
    await run(async () => {
      const r = await virtualApi.create(body);
      setBatch('');
      const lines = [`Đã tạo ${fmtNum(r.created.length)} người ở lô ${r.batch}, ${serverText}.`];
      if (r.guilds.length) lines.push(`Lập ${r.guilds.length} bang ảo: ${r.guilds.join(', ')}.`);
      return { kind: r.failed.length ? 'info' : 'ok', title: 'Tạo lô', lines, failed: r.failed };
    });
  };

  const toggleDay = (n: number) => setDays(ds => (ds.includes(n) ? ds.filter(x => x !== n) : [...ds, n].sort((a, b) => a - b)));
  const toggleGuild = (id: string) => setGuildIds(gs => (gs.includes(id) ? gs.filter(x => x !== id) : [...gs, id]));

  return (
    <section className="card">
      <h3>Tạo lô</h3>
      <p className="muted">Người ảo mới thuộc {serverText}. Đổi ở bộ chọn máy chủ trên cùng.</p>
      <fieldset className="plain" disabled={busy}>
        <div className="v-grid">
          <Field label="Số người" hint={`1 tới ${virtualData.maxBatch}, còn chỗ ${fmtNum(Math.max(0, room))}`}>
            <input type="number" min={1} max={virtualData.maxBatch} value={countText} onChange={e => setCountText(e.target.value)} />
          </Field>
          <Field label="Mã lô" hint="Tùy chọn, chữ thường và số">
            <input maxLength={12} className="mono" placeholder="tự sinh" value={batch} onChange={e => setBatch(e.target.value.toLowerCase())} />
          </Field>
          <Field label="Mời kết bạn" hint="Tùy chọn, mã hay id người chơi thật; cả lô gửi lời mời">
            <input maxLength={64} className="mono" placeholder="mã 8 ký tự" value={friendTo} onChange={e => setFriendTo(e.target.value.trim())} />
          </Field>
        </div>
        <fieldset className="field">
          <legend>Mức tiến độ</legend>
          <div className="seg">
            <button type="button" className={dayMode === 'one' ? 'on' : ''} onClick={() => setDayMode('one')}>
              Một ngày
            </button>
            <button type="button" className={dayMode === 'mix' ? 'on' : ''} onClick={() => setDayMode('mix')}>
              Trộn nhiều ngày
            </button>
          </div>
          {dayMode === 'one' ? (
            <div className="row v-sub">
              <input type="number" min={1} max={60} className="v-num" value={dayText} onChange={e => setDayText(e.target.value)} aria-label="Ngày chơi" />
              <small className="muted">ngày chơi 1 tới 60, lấy mức gần nhất trong {LEVEL_DAYS.join(', ')}</small>
            </div>
          ) : (
            <div className="checks v-sub">
              {LEVEL_DAYS.map(n => (
                <label key={n} className="radio">
                  <input type="checkbox" checked={days.includes(n)} onChange={() => toggleDay(n)} />
                  Ngày {n}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <Field label="Đè ải đã qua" hint={`Để trống thì theo mức ngày; 1 tới ${MAX_STAGE}`}>
          <input type="number" min={1} max={MAX_STAGE} placeholder="theo mức ngày" value={stageText} onChange={e => setStageText(e.target.value)} />
        </Field>
        <fieldset className="field">
          <legend>Bang</legend>
          <div className="seg">
            <button type="button" className={guildMode === 'none' ? 'on' : ''} onClick={() => setGuildMode('none')}>
              Không vào
            </button>
            <button type="button" className={guildMode === 'new' ? 'on' : ''} onClick={() => setGuildMode('new')}>
              Lập bang ảo
            </button>
            <button type="button" className={guildMode === 'existing' ? 'on' : ''} onClick={() => setGuildMode('existing')}>
              Bang có sẵn
            </button>
          </div>
          {guildMode === 'new' && (
            <div className="row v-sub">
              <input type="number" min={1} max={50} className="v-num" value={guildsText} onChange={e => setGuildsText(e.target.value)} aria-label="Số bang ảo" />
              <small className="muted">bang ảo, chia đều người vào</small>
            </div>
          )}
          {guildMode === 'existing' && <GuildChecks data={data} value={guildIds} onToggle={toggleGuild} />}
        </fieldset>
        {err && <p className="muted warn-text">{err}</p>}
        <div className="row">
          <button type="button" className="primary" disabled={!!err} onClick={() => void create()}>
            {count !== null ? `Tạo ${count} người` : 'Tạo'}
          </button>
        </div>
      </fieldset>
    </section>
  );
}

function GuildChecks({ data, value, onToggle }: { data: AdminVirtualListResponse; value: string[]; onToggle: (id: string) => void }) {
  if (data.guilds.length === 0) return <p className="muted v-sub">Chưa có bang nào. Nhập id bang ở ô Ra lệnh, Vào bang.</p>;
  return (
    <div className="checks v-sub v-guilds">
      {data.guilds.map(g => (
        <label key={g.id} className="radio">
          <input type="checkbox" checked={value.includes(g.id)} onChange={() => onToggle(g.id)} />
          {g.name}
          <small className="muted">
            {g.members}/30{g.virtualOwned ? ', ảo' : ''}
          </small>
        </label>
      ))}
    </div>
  );
}

// Ra lệnh

function CommandCard({ data, busy, run, confirm, sel }: Ctx) {
  const [target, setTarget] = useState<Target>('sel');
  const [tBatch, setTBatch] = useState('');
  const [action, setAction] = useState<VirtualActionKind>('chat');
  const [guildId, setGuildId] = useState('');
  const [guildName, setGuildName] = useState('');
  const [chatMode, setChatMode] = useState<'topic' | 'text'>('topic');
  const [topic, setTopic] = useState('');
  const [text, setText] = useState('');
  const [countText, setCountText] = useState('3');
  const [toPlayerId, setToPlayerId] = useState('');
  const [eventId, setEventId] = useState('');
  const [pointsText, setPointsText] = useState('100');

  const batchOf = tBatch || data.batches[0]?.batch || '';
  const who = useMemo(() => {
    if (target === 'sel') return { n: sel.size, label: `${sel.size} người đã chọn` };
    if (target === 'batch') {
      const b = data.batches.find(x => x.batch === batchOf);
      return { n: b?.count ?? 0, label: `lô ${batchOf} (${b?.count ?? 0} người)` };
    }
    return { n: data.total, label: `mọi người ảo (${data.total})` };
  }, [target, sel, batchOf, data]);

  const count = intIn(countText, 1, 10);
  const points = intIn(pointsText, 1, 100_000);
  const err =
    who.n === 0
      ? target === 'sel'
        ? 'Chọn người ở bảng danh sách'
        : 'Không có người nào'
      : action === 'guild_join' && !guildId.trim()
        ? 'Chọn bang để vào'
        : action === 'chat' && chatMode === 'text' && !text.trim()
          ? 'Gõ câu để nói thay'
          : action === 'arena_fight' && count === null
            ? 'Số trận từ 1 tới 10'
            : action === 'friend_invite' && !toPlayerId.trim()
              ? 'Nhập id người chơi thật nhận lời mời'
              : action === 'event_boss_fight' && count === null
                ? 'Số lượt từ 1 tới 10'
                : action === 'event_points' && !eventId.trim()
                  ? 'Nhập id sự kiện (ví dụ go_quang_cao_2027)'
                  : action === 'event_points' && points === null
                    ? 'Điểm từ 1 tới 100.000'
                    : '';

  const send = async () => {
    if (err) return;
    const body: AdminVirtualActionBody = {
      action,
      target: target === 'sel' ? { ids: [...sel] } : target === 'batch' ? { batch: batchOf } : { all: true },
      ...(action === 'guild_join' ? { guildId: guildId.trim() } : {}),
      ...(action === 'guild_create' && guildName.trim() ? { guildName: guildName.trim() } : {}),
      ...(action === 'chat' && chatMode === 'text' ? { text: text.trim() } : {}),
      ...(action === 'chat' && chatMode === 'topic' && topic ? { topic } : {}),
      ...(action === 'arena_fight' ? { count: count! } : {}),
      ...(action === 'friend_invite' ? { toPlayerId: toPlayerId.trim() } : {}),
      ...(action === 'event_boss_fight' ? { count: count!, ...(eventId.trim() ? { event: eventId.trim() } : {}) } : {}),
      ...(action === 'event_points' ? { event: eventId.trim(), points: points! } : {})
    };
    if (target === 'all' || who.n > BIG_BATCH) {
      if (!(await confirm({ title: actionName(action), lines: [`Cho ${who.label}.`], okText: 'Ra lệnh' }))) return;
    }
    await run(async () => {
      const r = await virtualApi.action(body);
      const lines = [`Xong ${fmtNum(r.done)} người${r.failed.length ? `, lỗi ${r.failed.length}` : ''}.`, ...r.notes];
      return { kind: r.failed.length || r.done === 0 ? 'info' : 'ok', title: `${actionName(r.action)}, ${who.label}`, lines, failed: r.failed };
    });
  };

  const hint = ACTIONS.find(a => a.id === action)!.hint;

  return (
    <section className="card">
      <h3>Ra lệnh</h3>
      <fieldset className="plain" disabled={busy}>
        <fieldset className="field">
          <legend>Cho ai</legend>
          <div className="seg">
            <button type="button" className={target === 'sel' ? 'on' : ''} onClick={() => setTarget('sel')}>
              Đã chọn ({sel.size})
            </button>
            <button type="button" className={target === 'batch' ? 'on' : ''} onClick={() => setTarget('batch')}>
              Cả lô
            </button>
            <button type="button" className={target === 'all' ? 'on' : ''} onClick={() => setTarget('all')}>
              Tất cả
            </button>
          </div>
          {target === 'batch' && (
            <select className="v-sub" value={batchOf} onChange={e => setTBatch(e.target.value)} aria-label="Lô nhận lệnh">
              {data.batches.length === 0 && <option value="">Chưa có lô</option>}
              {data.batches.map(b => (
                <option key={b.batch} value={b.batch}>
                  {b.batch} ({b.count} người, tạo {fmtTime(b.createdAt)})
                </option>
              ))}
            </select>
          )}
        </fieldset>
        <Field label="Lệnh" hint={hint}>
          <select value={action} onChange={e => setAction(e.target.value as VirtualActionKind)}>
            {ACTIONS.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>

        {action === 'guild_join' && (
          <Field label="Bang" hint="Chọn bang trong danh sách hoặc nhập id bang">
            <input list="v-guild-ids" className="mono" placeholder="id bang" value={guildId} onChange={e => setGuildId(e.target.value)} />
            <datalist id="v-guild-ids">
              {data.guilds.map(g => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.members}/30)
                </option>
              ))}
            </datalist>
          </Field>
        )}
        {action === 'guild_create' && (
          <Field label="Tên bang" hint="Để trống thì lấy tên bang ảo ngẫu nhiên">
            <input maxLength={24} placeholder={virtualChat.guildNames[0]} value={guildName} onChange={e => setGuildName(e.target.value)} />
          </Field>
        )}
        {action === 'chat' && (
          <fieldset className="field">
            <legend>Câu nói</legend>
            <div className="seg">
              <button type="button" className={chatMode === 'topic' ? 'on' : ''} onClick={() => setChatMode('topic')}>
                Theo chủ đề
              </button>
              <button type="button" className={chatMode === 'text' ? 'on' : ''} onClick={() => setChatMode('text')}>
                Nói thay
              </button>
            </div>
            {chatMode === 'topic' ? (
              <select className="v-sub" value={topic} onChange={e => setTopic(e.target.value)} aria-label="Chủ đề">
                <option value="">Ngẫu nhiên</option>
                {TOPICS.map(t => (
                  <option key={t} value={t}>
                    {t}: {virtualChat.topics[t]![0]}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input className="v-sub" maxLength={CHAT_MAX} placeholder="Câu mọi người được chọn cùng nói" value={text} onChange={e => setText(e.target.value)} aria-label="Câu nói thay" />
                <small className="muted">
                  {text.length}/{CHAT_MAX} ký tự
                </small>
              </>
            )}
          </fieldset>
        )}
        {action === 'arena_fight' && (
          <Field label="Số trận mỗi người" hint="1 tới 10, hết vé thì dừng">
            <input type="number" min={1} max={10} value={countText} onChange={e => setCountText(e.target.value)} />
          </Field>
        )}
        {(action === 'event_boss_fight' || action === 'event_points') && (
          <Field label="Sự kiện" hint={action === 'event_boss_fight' ? 'Id lượt sự kiện, để trống là mọi Boss Sự Kiện đang chạy' : 'Id lượt sự kiện đang chạy'}>
            <input className="mono" placeholder="noel_2026" value={eventId} onChange={e => setEventId(e.target.value)} />
          </Field>
        )}
        {action === 'event_boss_fight' && (
          <Field label="Số lượt mỗi người" hint="1 tới 10, hết lượt ngày thì dừng">
            <input type="number" min={1} max={10} value={countText} onChange={e => setCountText(e.target.value)} />
          </Field>
        )}
        {action === 'event_points' && (
          <Field label="Điểm mỗi người" hint="1 tới 100.000">
            <input type="number" min={1} max={100000} value={pointsText} onChange={e => setPointsText(e.target.value)} />
          </Field>
        )}
        {action === 'friend_invite' && (
          <Field label="Gửi tới người chơi" hint="Id người chơi thật">
            <input className="mono" placeholder="u_abc123" value={toPlayerId} onChange={e => setToPlayerId(e.target.value)} />
          </Field>
        )}
        {err && <p className="muted warn-text">{err}</p>}
        <div className="row">
          <button type="button" className="primary" disabled={!!err} onClick={() => void send()}>
            {actionName(action)}
          </button>
        </div>
      </fieldset>
    </section>
  );
}

// Lịch tự chạy

function ScheduleCard({ data, busy, run }: Ctx) {
  const [draft, setDraft] = useState<{ enabled: boolean; chat: string; arena: string }>(() => fromConfig(data.config));
  const cfgKey = JSON.stringify(data.config);
  useEffect(() => setDraft(fromConfig(data.config)), [cfgKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const chat = intIn(draft.chat, 0, 120);
  const arena = intIn(draft.arena, 0, 10);
  const err = chat === null ? 'Số câu mỗi giờ từ 0 tới 120' : arena === null ? 'Số trận mỗi ngày từ 0 tới 10' : '';
  const changed = !err && (draft.enabled !== data.config.enabled || chat !== data.config.chatPerHour || arena !== data.config.arenaPerDay);

  const save = () =>
    run(async () => {
      const c: VirtualConfig = await virtualApi.config({ enabled: draft.enabled, chatPerHour: chat!, arenaPerDay: arena! });
      return {
        kind: 'ok',
        title: 'Lịch tự chạy',
        lines: [`${c.enabled ? 'Bật' : 'Tắt'}, ${c.chatPerHour} câu mỗi giờ mỗi bang, ${c.arenaPerDay} trận Đấu trường mỗi ngày mỗi người.`],
        failed: []
      };
    });

  return (
    <section className="card">
      <div className="row spread">
        <h3>Lịch tự chạy</h3>
        <span className={`tag ${data.config.enabled ? 'warn' : ''}`}>{data.config.enabled ? 'Đang bật' : 'Đang tắt'}</span>
      </div>
      <p className="muted small">Cron 10 phút một lần. Tắt thì người ảo chỉ làm khi admin ra lệnh.</p>
      <fieldset className="plain" disabled={busy}>
        <label className="switch v-sub">
          <input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
          <span>Bật lịch tự chạy</span>
        </label>
        <div className="v-grid">
          <Field label="Câu chat mỗi giờ" hint="Mỗi bang có người ảo, 0 là im">
            <input type="number" min={0} max={120} value={draft.chat} onChange={e => setDraft({ ...draft, chat: e.target.value })} />
          </Field>
          <Field label="Trận Đấu trường mỗi ngày" hint="Mỗi người ảo, 0 tới 10">
            <input type="number" min={0} max={10} value={draft.arena} onChange={e => setDraft({ ...draft, arena: e.target.value })} />
          </Field>
        </div>
        {err && <p className="muted warn-text">{err}</p>}
        <div className="row">
          <button type="button" className="primary" disabled={!changed} onClick={() => void save()}>
            Ghi lịch
          </button>
        </div>
      </fieldset>
    </section>
  );
}

const fromConfig = (c: VirtualConfig) => ({ enabled: c.enabled, chat: String(c.chatPerHour), arena: String(c.arenaPerDay) });

// Xóa, dò rác

function CleanupCard({ data, busy, run, confirm }: Ctx) {
  const [dBatch, setDBatch] = useState('');
  const batchOf = dBatch || data.batches[0]?.batch || '';
  const count = data.batches.find(b => b.batch === batchOf)?.count ?? 0;

  const delBatch = async () => {
    if (!batchOf) return;
    if (!(await confirm({ title: `Xóa lô ${batchOf}`, lines: [`Xóa ${count} người ảo của lô này.`, 'Bang ảo không còn ai thì giải tán; bang ảo có người thật thì trao bang chủ.'], okText: 'Xóa lô', danger: true }))) return;
    await run(async () => deleteResult(await virtualApi.remove({ batch: batchOf }), `Xóa lô ${batchOf}`));
  };

  const delAll = async () => {
    if (!(await confirm({ title: 'Xóa hết người ảo', lines: [`Xóa ${fmtNum(data.total)} người ảo ở mọi lô, gỡ khỏi bang, bảng xếp hạng, D1, KV.`], okText: 'Xóa hết', danger: true, typeToConfirm: 'XOA' }))) return;
    await run(async () => deleteResult(await virtualApi.remove(), 'Xóa hết người ảo'));
  };

  const check = () =>
    run(async () => {
      const r = await virtualApi.check();
      return r.leftovers.length
        ? { kind: 'info', title: `Dò rác lúc ${fmtTime(r.at)}: còn ${r.leftovers.length} chỗ sót`, lines: r.leftovers, failed: [] }
        : { kind: 'ok', title: `Dò rác lúc ${fmtTime(r.at)}`, lines: ['Sạch, không còn dấu vết người ảo trong D1, KV, bảng xếp hạng, bang.'], failed: [] };
    });

  return (
    <section className="card danger-zone">
      <h3>Xóa và dò rác</h3>
      <fieldset className="plain" disabled={busy}>
        <div className="row">
          <select value={batchOf} onChange={e => setDBatch(e.target.value)} aria-label="Lô cần xóa">
            {data.batches.length === 0 && <option value="">Chưa có lô</option>}
            {data.batches.map(b => (
              <option key={b.batch} value={b.batch}>
                {b.batch} ({b.count})
              </option>
            ))}
          </select>
          <button type="button" className="danger" disabled={!batchOf} onClick={() => void delBatch()}>
            Xóa lô
          </button>
        </div>
        <div className="row v-sub">
          <button type="button" className="danger" disabled={data.total === 0} onClick={() => void delAll()}>
            Xóa hết
          </button>
          <button type="button" onClick={() => void check()}>
            Dò rác
          </button>
        </div>
      </fieldset>
    </section>
  );
}

// Kết quả

function ResultBox({ value, onClose }: { value: Result; onClose: () => void }): ReactNode {
  const shown = value.failed.slice(0, 20);
  return (
    <div className={`notice ${value.kind} v-result`} role="status">
      <div>
        <b>{value.title}</b>
        <ul>
          {value.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        {shown.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Người ảo lỗi</th>
                  <th>Lý do</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f, i) => (
                  <tr key={`${f.id ?? ''}-${i}`}>
                    <td className="mono">{f.id ?? 'chung'}</td>
                    <td>{f.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {value.failed.length > shown.length && <small className="muted">và {value.failed.length - shown.length} lỗi khác</small>}
      </div>
      <button type="button" className="link" onClick={onClose} aria-label="Đóng kết quả">
        Đóng
      </button>
    </div>
  );
}
