// Khối "Cheat thử" ở trang Người chơi: chạy lệnh dev_* (packages/core/src/commands.ts) cho một người chơi trên server dev và
// staging, để thử tính năng mà không phải cày. Route: POST /v1/admin/players/:id/dev { cmd } -> AdminPlayerDetail (task
// api-admin-routes; production trả 403). Lệnh bị apply từ chối thì 400 { error }.
import { useState, type ReactNode } from 'react';
import type { AdminDevBody, AdminPlayerDetail } from '@nxt/core';
import {
  MAX_STAGE,
  MAIN_TOWER,
  bossData,
  eventTextOf,
  eventsData,
  factionTowerData,
  gateData,
  gateTextOf,
  heroes,
  towerTextOf,
  items,
  type Reward
} from '@nxt/data';
import { adminPost } from '../api';
import { rewardText } from '../format';
import { ItemIcon, Notice, RewardEditor, errNotice, rewardError, useConfirm, type NoticeState } from '../ui';

type DevCommand = AdminDevBody['cmd'];

const HOUR = 3_600_000;

const towerName = (id: string) => (id === MAIN_TOWER ? 'Tháp chính' : towerTextOf().factions[id]?.name ?? id);
const gateName = (id: string) => gateTextOf().difficulties[id]?.name ?? id;
const bossName = (id: string) => heroes[id]?.name ?? id;
const eventName = (id: string) => {
  try {
    return eventTextOf(id).name || id;
  } catch {
    return id;
  }
};

/** Gói cấp nhanh hay dùng khi thử (bấm là điền vào ô Cấp vật phẩm, chưa chạy). */
const QUICK_GRANTS: Reward = [
  { item: 'kimcuong', qty: 10_000 },
  { item: 'vang', qty: 1_000_000 },
  { item: 'phu_thienthu', qty: 100 },
  { item: 'phu_phe', qty: 50 },
  { item: 'phu_thuong', qty: 100 },
  { item: 'da_cuonghoa', qty: 1000 },
  { item: 'da_dotpha', qty: 500 },
  { item: 'manh_ssr', qty: 100 }
].filter(e => items[e.item]);

/** Số nguyên không âm từ ô nhập; hỏng thì NaN. */
const int = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cheat">
      <span className="cheat-label">{label}</span>
      <div className="row">{children}</div>
    </div>
  );
}

export function PlayerCheats({ id, name, onDone }: { id: string; name: string; onDone: (d: AdminPlayerDetail) => void }) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);

  const [grant, setGrant] = useState<Reward>([{ item: 'kimcuong', qty: 10000 }]);
  const [stage, setStage] = useState('100');
  const [vip, setVip] = useState('5000');
  const [passExp, setPassExp] = useState('1000');
  const [eventId, setEventId] = useState(eventsData.events[0]?.id ?? '');
  const [eventPts, setEventPts] = useState('500');
  const [tower, setTower] = useState(MAIN_TOWER);
  const [floor, setFloor] = useState('50');
  const [boss, setBoss] = useState(bossData.bosses[0]?.id ?? '');
  const [bossDmg, setBossDmg] = useState('1000000');
  const [arenaPts, setArenaPts] = useState('2000');
  const [arenaSeason, setArenaSeason] = useState('1');
  const [gate, setGate] = useState(gateData.difficulties[0]?.id ?? '');
  const [gateBest, setGateBest] = useState('5000');
  const [gateWaves, setGateWaves] = useState('10');
  const [monthDays, setMonthDays] = useState('30');
  const [equipCount, setEquipCount] = useState('10');
  const [raw, setRaw] = useState('{ "kind": "dev_mail", "title": "Thư thử" }');

  const run = async (label: string, cmd: DevCommand) => {
    const ok = await confirm({ title: 'Chạy lệnh cheat', lines: [`${name || id} (${id})`, label, <code key="c">{JSON.stringify(cmd)}</code>], okText: 'Chạy' });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const d = await adminPost<AdminPlayerDetail>(`/v1/admin/players/${encodeURIComponent(id)}/dev`, { cmd } satisfies AdminDevBody);
      onDone(d);
      setNote({ kind: 'ok', text: `Xong: ${label}` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  /** Chạy khi số hợp lệ, không thì báo lỗi ngay. */
  const withInt = (v: string, what: string, fn: (n: number) => void) => {
    const n = int(v);
    if (Number.isNaN(n)) setNote({ kind: 'err', text: `${what} phải là số nguyên không âm.` });
    else fn(n);
  };

  const runRaw = () => {
    let cmd: unknown;
    try {
      cmd = JSON.parse(raw);
    } catch {
      setNote({ kind: 'err', text: 'JSON không đọc được.' });
      return;
    }
    const kind = (cmd as { kind?: unknown } | null)?.kind;
    if (typeof kind !== 'string' || !kind.startsWith('dev_')) {
      setNote({ kind: 'err', text: 'Chỉ chạy lệnh có kind bắt đầu bằng dev_.' });
      return;
    }
    void run(`Lệnh ${kind}`, cmd as DevCommand);
  };

  const grantErr = rewardError(grant);
  const b = busy;

  return (
    <div className="card">
      <h3>Cheat thử</h3>
      <p className="muted small">
        Lệnh dev_* chạy thẳng trên state của người chơi, chỉ server dev và staging nhận (production trả 403). Mỗi lệnh ghi nhật ký admin.
      </p>
      <div className="cheats">
        <Row label="Cấp vật phẩm">
          <div className="quick-grants" aria-label="Thêm nhanh">
            {QUICK_GRANTS.map(q => (
              <button
                type="button"
                key={q.item}
                className="quick-grant"
                title={`Thêm ${items[q.item]!.name} x${q.qty.toLocaleString('vi-VN')} vào danh sách cấp`}
                onClick={() => setGrant(cur => (cur.some(e => e.item === q.item) ? cur.map(e => (e.item === q.item ? { ...e, qty: q.qty } : e)) : [...cur, q]))}
              >
                <ItemIcon id={q.item} qty={q.qty} size={36} />
                <small>{items[q.item]!.name}</small>
                <small className="muted">x{q.qty.toLocaleString('vi-VN')}</small>
              </button>
            ))}
          </div>
          <RewardEditor value={grant} onChange={setGrant} />
          <button type="button" disabled={b || !!grantErr} onClick={() => void run(`Cấp ${rewardText(grant)}`, { kind: 'dev_grant', reward: grant })}>
            Cấp
          </button>
        </Row>
        <Row label="Ải đã qua">
          <input className="num" value={stage} onChange={e => setStage(e.target.value)} aria-label="Ải đã qua" />
          <small className="muted">tối đa {MAX_STAGE}</small>
          <button type="button" disabled={b} onClick={() => withInt(stage, 'Ải', n => void run(`Ải đã qua = ${n}`, { kind: 'dev_set_cleared', stage: Math.min(n, MAX_STAGE) }))}>
            Đặt ải
          </button>
        </Row>
        <Row label="Nhảy giờ treo máy">
          {[
            ['+1 giờ', HOUR],
            ['+12 giờ', 12 * HOUR],
            ['+1 ngày', 24 * HOUR],
            ['+3 ngày', 72 * HOUR]
          ].map(([l, ms]) => (
            <button type="button" key={l} disabled={b} onClick={() => void run(`Lùi mốc treo máy ${l}`, { kind: 'dev_skip_time', ms: ms as number })}>
              {l}
            </button>
          ))}
        </Row>
        <Row label="Điểm VIP">
          <input className="num" value={vip} onChange={e => setVip(e.target.value)} aria-label="Điểm VIP" />
          <button type="button" disabled={b} onClick={() => withInt(vip, 'Điểm VIP', n => void run(`Điểm VIP = ${n}`, { kind: 'dev_set_vip', exp: n }))}>
            Đặt VIP
          </button>
        </Row>
        <Row label="Pass mùa">
          <input className="num" value={passExp} onChange={e => setPassExp(e.target.value)} aria-label="Điểm pass" />
          <button type="button" disabled={b} onClick={() => withInt(passExp, 'Điểm pass', n => void run(`Điểm pass = ${n}`, { kind: 'dev_set_pass', exp: n }))}>
            Đặt điểm
          </button>
          <button type="button" disabled={b} onClick={() => void run('Pass mở trả phí', { kind: 'dev_set_pass', premium: true })}>
            Mở trả phí
          </button>
          <button type="button" disabled={b} onClick={() => void run('Pass tắt trả phí', { kind: 'dev_set_pass', premium: false })}>
            Tắt trả phí
          </button>
          <button type="button" className="link danger-text" disabled={b} onClick={() => void run('Xóa pass mùa', { kind: 'dev_set_pass', reset: true })}>
            Xóa
          </button>
        </Row>
        <Row label="Quyền lợi">
          <input className="num" value={monthDays} onChange={e => setMonthDays(e.target.value)} aria-label="Số ngày Thẻ Tháng" />
          <button type="button" disabled={b} onClick={() => withInt(monthDays, 'Số ngày', n => void run(`Thẻ Tháng còn ${n} ngày`, { kind: 'dev_entitlement', monthlyDays: n }))}>
            Đặt Thẻ Tháng
          </button>
          <button type="button" disabled={b} onClick={() => void run('Bật Không Quảng Cáo', { kind: 'dev_entitlement', noAds: true })}>
            Không QC
          </button>
          <button type="button" className="link danger-text" disabled={b} onClick={() => void run('Xóa mọi quyền lợi', { kind: 'dev_entitlement', reset: true })}>
            Xóa
          </button>
        </Row>
        <Row label="Sự kiện">
          <select value={eventId} onChange={e => setEventId(e.target.value)} aria-label="Sự kiện">
            {eventsData.events.map(ev => (
              <option key={ev.id} value={ev.id}>
                {eventName(ev.id)}
              </option>
            ))}
          </select>
          <input className="num" value={eventPts} onChange={e => setEventPts(e.target.value)} aria-label="Điểm sự kiện" />
          <button type="button" disabled={b} onClick={() => withInt(eventPts, 'Điểm', n => void run(`${eventName(eventId)}: điểm = ${n}`, { kind: 'dev_event', event: eventId, points: n }))}>
            Đặt điểm
          </button>
          <button type="button" className="link danger-text" disabled={b} onClick={() => void run(`${eventName(eventId)}: xóa tiến độ`, { kind: 'dev_event', event: eventId, reset: true })}>
            Xóa tiến độ
          </button>
        </Row>
        <Row label="Tướng">
          <button type="button" disabled={b} onClick={() => void run('Mở mọi tướng', { kind: 'dev_unlock_all_heroes' })}>
            Mở mọi tướng
          </button>
          <input className="num" value={equipCount} onChange={e => setEquipCount(e.target.value)} aria-label="Số món trang bị" />
          <button type="button" disabled={b} onClick={() => withInt(equipCount, 'Số món', n => void run(`Cấp ${n} món trang bị ngẫu nhiên`, { kind: 'dev_grant_equip', count: n }))}>
            Cấp trang bị
          </button>
        </Row>
        <Row label="Tháp">
          <select value={tower} onChange={e => setTower(e.target.value)} aria-label="Tháp">
            {[MAIN_TOWER, ...factionTowerData.towers.map(t => t.faction)].map(t => (
              <option key={t} value={t}>
                {towerName(t)}
              </option>
            ))}
          </select>
          <input className="num" value={floor} onChange={e => setFloor(e.target.value)} aria-label="Tầng đã qua" />
          <button type="button" disabled={b} onClick={() => withInt(floor, 'Tầng', n => void run(`${towerName(tower)}: tầng đã qua = ${n}`, { kind: 'dev_set_tower', tower, floor: n }))}>
            Đặt tầng
          </button>
          <button type="button" disabled={b} onClick={() => withInt(floor, 'Tầng', n => void run(`Ải Vô Tận mùa này: tầng = ${n}`, { kind: 'dev_set_endless', floor: n }))}>
            Đặt tầng Ải Vô Tận
          </button>
        </Row>
        <Row label="Săn Boss">
          <select value={boss} onChange={e => setBoss(e.target.value)} aria-label="Boss">
            {bossData.bosses.map(bs => (
              <option key={bs.id} value={bs.id}>
                {bossName(bs.id)}
              </option>
            ))}
          </select>
          <button type="button" disabled={b} onClick={() => void run(`Boss hôm nay = ${bossName(boss)}`, { kind: 'dev_set_boss', boss })}>
            Đổi boss hôm nay
          </button>
          <input className="num" value={bossDmg} onChange={e => setBossDmg(e.target.value)} aria-label="Sát thương cộng dồn" />
          <button type="button" disabled={b} onClick={() => withInt(bossDmg, 'Sát thương', n => void run(`Sát thương cộng dồn = ${n}`, { kind: 'dev_set_boss', damage: n }))}>
            Đặt sát thương
          </button>
          <button type="button" disabled={b} onClick={() => void run('Săn Boss: xóa ngày', { kind: 'dev_set_boss', resetDay: true })}>
            Xóa ngày
          </button>
          <button type="button" disabled={b} onClick={() => void run('Đóng lượt Săn Boss', { kind: 'dev_set_boss', clearRun: true })}>
            Đóng lượt
          </button>
        </Row>
        <Row label="Đấu trường">
          <input className="num" value={arenaPts} onChange={e => setArenaPts(e.target.value)} aria-label="Điểm Đấu trường" />
          <button type="button" disabled={b} onClick={() => withInt(arenaPts, 'Điểm', n => void run(`Đấu trường: điểm = ${n}`, { kind: 'dev_set_arena', points: n }))}>
            Đặt điểm
          </button>
          <input className="num" value={arenaSeason} onChange={e => setArenaSeason(e.target.value)} aria-label="Mùa Đấu trường" />
          <button type="button" disabled={b} onClick={() => withInt(arenaSeason, 'Mùa', n => void run(`Đấu trường: đặt mùa ${n}`, { kind: 'dev_set_arena', season: Math.max(1, n) }))}>
            Đặt mùa
          </button>
          <button type="button" disabled={b} onClick={() => void run('Đóng lượt Đấu trường', { kind: 'dev_set_arena', clearRun: true })}>
            Đóng lượt
          </button>
        </Row>
        <Row label="Giữ Cổng">
          <select value={gate} onChange={e => setGate(e.target.value)} aria-label="Độ khó Giữ Cổng">
            {gateData.difficulties.map(d => (
              <option key={d.id} value={d.id}>
                {gateName(d.id)}
              </option>
            ))}
          </select>
          <input className="num" value={gateBest} onChange={e => setGateBest(e.target.value)} aria-label="Kỷ lục điểm" title="Kỷ lục điểm" />
          <input className="num" value={gateWaves} onChange={e => setGateWaves(e.target.value)} aria-label="Sóng xa nhất" title="Sóng xa nhất" />
          <button
            type="button"
            disabled={b}
            onClick={() =>
              withInt(gateBest, 'Kỷ lục', best =>
                withInt(gateWaves, 'Sóng', waves => void run(`Giữ Cổng ${gateName(gate)}: kỷ lục ${best}, sóng ${waves}`, { kind: 'dev_set_gate', difficulty: gate, best, waves }))
              )
            }
          >
            Đặt kỷ lục, sóng
          </button>
          <button type="button" disabled={b} onClick={() => void run('Đóng lượt Giữ Cổng', { kind: 'dev_set_gate', difficulty: gate, clearRun: true })}>
            Đóng lượt
          </button>
        </Row>
        <Row label="Lệnh khác (JSON)">
          <textarea className="mono" rows={2} value={raw} onChange={e => setRaw(e.target.value)} aria-label="Lệnh dev JSON" />
          <button type="button" disabled={b} onClick={runRaw}>
            Chạy
          </button>
          <small className="muted">Mọi lệnh dev_* trong packages/core/src/commands.ts, ví dụ dev_set_dungeon, dev_set_elite, dev_set_expedition, dev_set_hero_extra, dev_quest.</small>
        </Row>
      </div>
      <Notice value={note} onClose={() => setNote(null)} />
    </div>
  );
}
