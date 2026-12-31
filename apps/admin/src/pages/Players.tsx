// Người chơi: tìm theo id hoặc tên, xem state gọn và JSON, cấp vật phẩm bằng thư hệ thống, khóa và mở khóa kèm lý do, xóa hẳn
// tài khoản (dọn tài khoản test). Route: GET /v1/admin/players?q=, GET /v1/admin/players/:id, POST .../grant, POST .../ban,
// POST .../delete (@nxt/core net-admin.ts). Chưa chọn máy chủ thì tìm cả tên nhân vật ở mọi máy chủ, dòng ghi máy chủ.
import { useEffect, useState } from 'react';
import type { AdminDeleteBody, AdminDeleteResponse, AdminPlayerDetail, AdminPlayerRow } from '@nxt/core';
import { items, itemOrder, type Reward } from '@nxt/data';
import { adminGet, adminPost } from '../api';
import { useCurrentServer } from '../servers';
import { ago, fmtNum, fmtTime, itemName, rewardText } from '../format';
import { PlayerCheats } from './PlayerCheats';
import { BetaGrantBox } from './Beta';
import { ErrorBox, Field, ItemIcon, JsonView, Notice, RewardEditor, Spinner, errNotice, rewardError, useConfirm, useLoad, type NoticeState } from '../ui';

function selectedFromHash(): string {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return parts[0] === 'players' && parts[1] ? decodeURIComponent(parts[1]) : '';
}

export function Players() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(selectedFromHash);
  const list = useLoad(() => adminGet<{ players: AdminPlayerRow[] }>(`/v1/admin/players?q=${encodeURIComponent(term)}`), [term]);
  // Chưa chọn máy chủ thì kết quả trộn mọi máy chủ: ghi máy chủ của từng nhân vật.
  const allServers = !useCurrentServer();

  const pick = (id: string) => {
    setSelected(id);
    history.replaceState(null, '', `#players/${encodeURIComponent(id)}`);
  };

  return (
    <div className="split">
      <section className="card list-pane">
        <h2>Người chơi</h2>
        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            setTerm(q.trim());
          }}
        >
          <input placeholder="Id hoặc tên" value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm người chơi" />
          <button type="submit" className="primary">
            Tìm
          </button>
        </form>
        <ErrorBox text={list.error} onRetry={list.reload} />
        {list.loading && <Spinner />}
        {list.data && (
          <div className="table-wrap">
            <table className="table clickable">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Ải</th>
                  <th>Vào gần nhất</th>
                </tr>
              </thead>
              <tbody>
                {list.data.players.length === 0 && (
                  <tr>
                    <td colSpan={3} className="muted">
                      Không thấy ai.
                    </td>
                  </tr>
                )}
                {list.data.players.map(p => (
                  <tr key={p.playerId} className={p.playerId === selected ? 'sel' : ''} onClick={() => pick(p.playerId)}>
                    <td>
                      <div>
                        {p.name || 'Chưa đặt tên'}
                        {p.banned && <span className="tag danger">Khóa</span>}
                        {p.isGuest && <span className="tag">Khách</span>}
                        {p.virtual && <span className="tag">Ảo</span>}
                        {allServers && p.serverId && <span className="tag">{p.serverId}</span>}
                      </div>
                      <small className="muted mono">{p.playerId}</small>
                    </td>
                    <td>{p.stage}</td>
                    <td>{ago(p.lastSeen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="detail-pane">
        {selected ? (
          <PlayerDetail
            key={selected}
            id={selected}
            onChanged={list.reload}
            onDeleted={() => {
              setSelected('');
              history.replaceState(null, '', '#players');
              list.reload();
            }}
          />
        ) : (
          <p className="muted card">Chọn một người chơi ở danh sách.</p>
        )}
      </section>
    </div>
  );
}

function PlayerDetail({ id, onChanged, onDeleted }: { id: string; onChanged: () => void; onDeleted: () => void }) {
  const det = useLoad(() => adminGet<AdminPlayerDetail>(`/v1/admin/players/${encodeURIComponent(id)}`), [id]);
  const [view, setView] = useState<'summary' | 'json'>('summary');
  if (det.loading && !det.data) return <Spinner />;
  if (det.error) return <ErrorBox text={det.error} onRetry={det.reload} />;
  const d = det.data!;
  return (
    <div className="stack">
      <div className="card">
        <div className="row spread">
          <div>
            <h2>
              {d.row.name || 'Chưa đặt tên'} {d.row.banned && <span className="tag danger">Đang khóa</span>}
            </h2>
            <small className="mono muted">{d.row.playerId}</small>
          </div>
          <div className="seg" role="tablist">
            <button type="button" className={view === 'summary' ? 'on' : ''} onClick={() => setView('summary')}>
              Tóm tắt
            </button>
            <button type="button" className={view === 'json' ? 'on' : ''} onClick={() => setView('json')}>
              JSON
            </button>
          </div>
        </div>
        {view === 'summary' ? <Summary d={d} /> : <JsonView value={d.state} />}
      </div>
      <GrantForm id={id} name={d.row.name} />
      <BetaGrantBox id={id} name={d.row.name} onDone={det.reload} />
      <PlayerCheats id={id} name={d.row.name} onDone={v => det.setData(v)} />
      <BanForm d={d} onDone={v => (det.setData(v), onChanged())} />
      <DeleteForm d={d} onDone={onDeleted} />
    </div>
  );
}

function Summary({ d }: { d: AdminPlayerDetail }) {
  const s = d.state;
  const heroCount = Object.keys(s.heroes ?? {}).length;
  const equipCount = Object.keys(s.equipment ?? {}).length;
  const unread = s.mail?.inbox?.length ?? 0;
  const owned = itemOrder.filter(i => (s.items?.[i] ?? 0) > 0 && items[i]!.type !== 'shard');
  const shards = Object.entries(s.items ?? {}).filter(([i, n]) => n > 0 && items[i]?.type === 'shard').length;
  const pairs: Array<[string, string]> = [
    ['Loại', d.row.isGuest ? 'Khách' : `Liên kết ${d.providers.join(', ') || 'không'}`],
    ['Tạo lúc', fmtTime(d.row.createdAt)],
    ['Vào gần nhất', `${fmtTime(d.row.lastSeen)} (${ago(d.row.lastSeen)})`],
    ['Ải cao nhất', String(d.row.stage)],
    ['Tướng', String(heroCount)],
    ['Trang bị', String(equipCount)],
    ['Thư trong hộp', String(unread)],
    ['Giftcode đã nhập', String(s.mail?.redeemed?.length ?? 0)],
    ['Bang', s.guild?.id ? `${s.guild.name} (${s.guild.role || 'thành viên'})` : 'chưa vào'],
    ['Phiên bản state', `v${s.v}`],
    ['Chuyển save', s.account?.importedAt ? `${fmtTime(s.account.importedAt)} ${s.account.importFlags.join(', ')}` : 'chưa']
  ];
  return (
    <div className="stack">
      {d.ban && (
        <div className="notice err">
          <span>
            Khóa lúc {fmtTime(d.ban.at)} bởi {d.ban.by}: {d.ban.reason}
          </span>
        </div>
      )}
      <dl className="kv">
        {pairs.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h3>Vật phẩm</h3>
      <div className="chips">
        {owned.map(i => (
          <span className="chip with-icon" key={i}>
            <ItemIcon id={i} qty={s.items[i]!} size={24} />
            {itemName(i)} <b>{fmtNum(s.items[i]!)}</b>
          </span>
        ))}
        {shards > 0 && <span className="chip muted">Mảnh tướng: {shards} loại</span>}
        {owned.length === 0 && <span className="muted">Không có gì.</span>}
      </div>
    </div>
  );
}

function GrantForm({ id, name }: { id: string; name: string }) {
  const confirm = useConfirm();
  const [title, setTitle] = useState('Quà từ ban quản trị');
  const [body, setBody] = useState('Gửi bạn chút quà, chơi vui nhé.');
  const [reward, setReward] = useState<Reward>([{ item: 'kimcuong', qty: 100 }]);
  const [expireDays, setExpireDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const err = rewardError(reward) || (!title.trim() ? 'Cần tiêu đề thư.' : '');

  const send = async () => {
    const ok = await confirm({
      title: 'Gửi thư kèm quà',
      lines: [`Tới: ${name || id} (${id})`, `Tiêu đề: ${title}`, `Quà: ${rewardText(reward)}`, `Hết hạn sau ${expireDays} ngày`],
      okText: 'Gửi'
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      await adminPost(`/v1/admin/players/${encodeURIComponent(id)}/grant`, { reward, title: title.trim(), body: body.trim(), expireDays });
      setNote({ kind: 'ok', text: `Đã gửi thư cho ${name || id}.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3>Cấp vật phẩm bằng thư</h3>
      <div className="grid2">
        <Field label="Tiêu đề">
          <input value={title} maxLength={60} onChange={e => setTitle(e.target.value)} />
        </Field>
        <Field label="Hết hạn sau (ngày)">
          <input type="number" min={1} max={90} value={expireDays} onChange={e => setExpireDays(Math.max(1, Math.floor(Number(e.target.value))))} />
        </Field>
      </div>
      <Field label="Nội dung">
        <textarea rows={2} maxLength={500} value={body} onChange={e => setBody(e.target.value)} />
      </Field>
      <Field label="Quà" group>
        <RewardEditor value={reward} onChange={setReward} />
      </Field>
      {err && <p className="muted warn-text">{err}</p>}
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" className="primary" disabled={!!err || busy} onClick={() => void send()}>
          {busy ? 'Đang gửi' : 'Gửi thư'}
        </button>
      </div>
    </div>
  );
}

function BanForm({ d, onDone }: { d: AdminPlayerDetail; onDone: (v: AdminPlayerDetail) => void }) {
  const confirm = useConfirm();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const banned = d.row.banned;
  useEffect(() => setReason(''), [banned]);

  const go = async () => {
    const ok = await confirm({
      title: banned ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
      lines: [`${d.row.name || d.row.playerId} (${d.row.playerId})`, `Lý do: ${reason}`],
      okText: banned ? 'Mở khóa' : 'Khóa',
      danger: !banned
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPost<AdminPlayerDetail>(`/v1/admin/players/${encodeURIComponent(d.row.playerId)}/ban`, { banned: !banned, reason: reason.trim() });
      onDone(v);
      setNote({ kind: 'ok', text: banned ? 'Đã mở khóa.' : 'Đã khóa.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3>{banned ? 'Mở khóa' : 'Khóa tài khoản'}</h3>
      <Field label="Lý do" hint="Ghi vào nhật ký admin. Người chơi bị khóa không gửi được lệnh nào.">
        <textarea rows={2} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
      </Field>
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" className={banned ? 'primary' : 'danger'} disabled={!reason.trim() || busy} onClick={() => void go()}>
          {busy ? 'Đang ghi' : banned ? 'Mở khóa' : 'Khóa'}
        </button>
      </div>
    </div>
  );
}

function DeleteForm({ d, onDone }: { d: AdminPlayerDetail; onDone: () => void }) {
  const confirm = useConfirm();
  const [reason, setReason] = useState('Tài khoản test');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const id = d.row.playerId;
  const linked = d.providers.filter(p => p !== 'guest' && p !== 'dev');

  const go = async () => {
    const ok = await confirm({
      title: 'Xóa hẳn tài khoản',
      lines: [
        `${d.row.name || id} (${id}), ải ${d.row.stage}`,
        linked.length ? `Đã liên kết ${linked.join(', ')}: không phải tài khoản khách, kiểm lại cho chắc.` : 'Tài khoản khách.',
        'Xóa state, phiên đăng nhập, liên kết, khóa, thiết bị nhận thông báo. Không hoàn tác được. Biên lai nạp giữ lại để đối soát.',
        `Lý do: ${reason}`
      ],
      okText: 'Xóa hẳn',
      danger: true,
      typeToConfirm: id
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await adminPost<AdminDeleteResponse>(`/v1/admin/players/${encodeURIComponent(id)}/delete`, { confirm: id, reason: reason.trim() } satisfies AdminDeleteBody);
      if (r.guildError) window.alert(`Đã xóa. Rời bang ${r.guild} lỗi (bỏ qua): ${r.guildError}`);
      onDone();
    } catch (e) {
      setNote(errNotice(e));
      setBusy(false);
    }
  };

  return (
    <div className="card danger-zone">
      <h3>Xóa tài khoản</h3>
      <p className="muted small">
        Dùng để dọn tài khoản test. Xóa ngay, không chờ hẹn như khi người chơi tự xóa. Máy còn giữ phiên cũ sẽ vào lại thành khách mới.
      </p>
      <Field label="Lý do" hint="Ghi vào nhật ký admin.">
        <input value={reason} maxLength={200} onChange={e => setReason(e.target.value)} />
      </Field>
      <Notice value={note} onClose={() => setNote(null)} />
      <div className="row end">
        <button type="button" className="danger" disabled={!reason.trim() || busy} onClick={() => void go()}>
          {busy ? 'Đang xóa' : 'Xóa hẳn'}
        </button>
      </div>
    </div>
  );
}
