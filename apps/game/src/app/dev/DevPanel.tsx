// Panel dev: cấp item bất kỳ, nhảy thời gian, mở khóa ải, reset save, xuất và nhập JSON save.
// Mở bằng ?dev=1 hoặc chạm 5 lần vào ô vàng (CurrencyBar onSecret). Chỉ build dev (App chỉ gắn khi import.meta.env.DEV).
// Không đọc store, mọi thứ qua props: panel chỉ gọi dispatch đúng lệnh và hiện ApplyResult trả về ở dòng trạng thái.
// Trang thử riêng: /dev.html (dev-lab.tsx) dựng state bằng freshState và apply thẳng, không cần save thật. Mục launch.json: devpanel.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { activeEventsFor, arenaView, defaultContent, expeditionView, passOf, vipLevel } from '@nxt/core';
import {
  arenaData, arenaRankName, arenaRankOf, artifactData, artifactName, artifactOf, bossData, expeditionData, bossTextOf, dungeonData, dungeonTextOf, ELITE_IDS, eliteData, equipment, factionTowerData, gateData, gateTextOf, heroOrder, heroes, MAIN_TOWER, MAX_STAGE, itemOrder,
  items, progression, puzzleData, puzzleTextOf, stageDef, towerTextOf, unlockById
} from '@nxt/data';
import { dormData, eventsData, eventTextOf, mazeSeasonData, mazeText, monetizeTextOf } from '@nxt/data';
import type { EquipRarity, ItemId, ItemType } from '@nxt/data';
import { Button, Segmented, fmt } from '../components/kit';
import { ItemIcon } from '../components/ItemIcon';
import { gameNow, useGame } from '../store';
import './dev.css';

export interface DevPanelProps {
  open: boolean;
  onClose: () => void;
  state: PlayerState;
  /** dispatch của store; lệnh dev_* chạy được vì store bật ctx.dev ở bản dev. opts.purchased: thanh toán giả cho grant_product. */
  dispatch: (cmd: Command, opts?: { purchased?: boolean }) => ApplyResult;
  /** Xóa save, về trạng thái mới. */
  onReset: () => void;
  /** Chuỗi JSON của save hiện tại (để sao chép hoặc tải xuống). */
  exportJson: () => string;
  /** Nạp JSON save (v1 hoặc v2, qua migrate). Trả thông báo lỗi hoặc null nếu ổn. */
  importJson: (json: string) => string | null;
  /** Đồng hồ game dev: độ lệch hiện tại so với giờ máy và hàm đặt độ lệch (ms), để thử reset ngày, tuần, lịch đăng nhập. */
  clockOffset?: number;
  setClock?: (ms: number) => void;
}

/** Có ?dev=1 trên URL không. */
export function devRequested(): boolean {
  if (typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('dev') === '1';
}

const HOUR = 3_600_000;
const SAVE_FILE = 'nxt-save.json';

type TypeFilter = 'all' | ItemType;
const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'currency', label: 'Tiền' },
  { value: 'material', label: 'Vật liệu' },
  { value: 'ticket', label: 'Vé' },
  { value: 'shard', label: 'Mảnh' },
  { value: 'chest', label: 'Rương' }
];

interface Status { ok: boolean; text: string }

const itemName = (id: ItemId) => items[id]?.name ?? id;

/** Diễn giải ApplyResult thành một dòng: thưởng, chi phí, meta; hoặc lỗi. */
function describe(r: ApplyResult): string {
  if (!r.ok) return r.error;
  const parts: string[] = [];
  for (const e of r.result.reward) parts.push(`+${fmt(e.qty)} ${itemName(e.item)}`);
  for (const e of r.result.cost) parts.push(`-${fmt(e.qty)} ${itemName(e.item)}`);
  if (r.result.equips?.length) parts.push(`+${fmt(r.result.equips.length)} món trang bị`);
  for (const [k, v] of Object.entries(r.result.meta ?? {})) parts.push(`${k} = ${String(v)}`);
  return parts.length ? parts.join(', ') : 'xong, không đổi vật phẩm';
}

export function DevPanel({ open, onClose, state, dispatch, onReset, exportJson, importJson, clockOffset = 0, setClock }: DevPanelProps) {
  const [status, setStatus] = useState<Status | null>(null);
  const [clock, setClockView] = useState(clockOffset);
  const [filter, setFilter] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [item, setItem] = useState<ItemId>('kimcuong');
  const [qty, setQty] = useState('100');
  const [stage, setStage] = useState(String(state.campaign.cleared));
  const [json, setJson] = useState('');
  const [heroId, setHeroId] = useState(heroOrder[0] ?? '');
  const [eqCount, setEqCount] = useState('50');
  const [eqTier, setEqTier] = useState(0);
  const [eqRarity, setEqRarity] = useState<EquipRarity | ''>('');
  const [eqSet, setEqSet] = useState('');
  const [dgId, setDgId] = useState(dungeonData.dungeons[0]?.id ?? '');
  const [dgTier, setDgTier] = useState('0');
  const [twId, setTwId] = useState(MAIN_TOWER);
  const [twFloor, setTwFloor] = useState('0');
  const [pzId, setPzId] = useState('');
  const [elId, setElId] = useState(ELITE_IDS[0] ?? '');
  const [elStars, setElStars] = useState(3);
  const [gtId, setGtId] = useState(gateData.difficulties[0]?.id ?? '');
  const [gtBest, setGtBest] = useState('1500');
  const [gtWaves, setGtWaves] = useState(String(gateData.waves.count));
  const [bsId, setBsId] = useState(bossData.rotation[0] ?? '');
  const [bsDamage, setBsDamage] = useState('0');
  const [bsBest, setBsBest] = useState('0');
  const [arPoints, setArPoints] = useState('1190');
  const [hxArt, setHxArt] = useState('0');
  const [hxTc, setHxTc] = useState('0');
  const [hxStar, setHxStar] = useState('');
  /** Người dùng đã sửa textarea: không tự ghi đè bằng exportJson nữa cho tới khi bấm Làm mới hoặc nhập xong. */
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // JSON xuất theo kịp state mới sau mỗi lệnh, trừ khi đang sửa tay.
  useEffect(() => { if (open && !dirty) setJson(exportJson()); }, [open, dirty, state, exportJson]);
  useEffect(() => { if (open) setStage(String(state.campaign.cleared)); }, [open, state.campaign.cleared]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return itemOrder.filter(id => {
      const d = items[id]!;
      if (type !== 'all' && d.type !== type) return false;
      return !q || id.includes(q) || d.name.toLowerCase().includes(q);
    });
  }, [filter, type]);

  if (!open) return null;

  const say = (ok: boolean, text: string) => setStatus({ ok, text });
  // Đặt độ lệch đồng hồ game rồi sang ngày mới theo đồng hồ đó (nhiệm vụ ngày, lịch đăng nhập đổi theo).
  const moveClock = (ms: number, label: string) => {
    setClock?.(ms);
    setClockView(ms);
    run(label, { kind: 'daily_reset' });
  };
  const run = (label: string, cmd: Command) => {
    const r = dispatch(cmd);
    say(r.ok, `${label}: ${describe(r)}`);
  };

  // Cấp vật phẩm
  const grant = (id: ItemId, n: number) => {
    if (!Number.isFinite(n) || n === 0) { say(false, 'Số lượng phải là số khác 0'); return; }
    run(`Cấp ${itemName(id)}`, { kind: 'dev_grant', reward: [{ item: id, qty: Math.trunc(n) }] });
  };

  // Tướng
  /** Bộ tài nguyên đủ để đưa một SSR từ cấp 1 lên 5 sao cấp 100 rồi thức tỉnh và đặt lại. */
  const grantHeroKit = () => run('Cấp bộ nâng tướng', { kind: 'dev_grant', reward: [
    { item: 'vang', qty: 5_000_000 }, { item: 'kinhnghiem', qty: 3_000_000 }, { item: 'da_dotpha', qty: 500 },
    { item: `manh_${heroId}`, qty: 500 }, { item: 'manh_ssr', qty: 200 }, { item: 'manh_sr', qty: 200 }, { item: 'manh_r', qty: 200 },
    { item: 'linh_thucthinh', qty: 50 }, { item: 'kimcuong', qty: 2_000 }
  ] });
  const removeHero = () => run(`Bỏ sở hữu ${heroes[heroId]?.name ?? heroId}`, { kind: 'dev_remove_hero', heroId });
  // Bảo Vật, Siêu Việt, sao: dev_set_hero_extra bỏ qua điều kiện sao và chi phí.
  const heroNow = state.heroes[heroId];
  const heroArt = artifactOf(heroId);
  const setHeroExtra = (patch: { artifactLv?: number; transcend?: number; star?: number }, label: string) =>
    run(`${heroes[heroId]?.name ?? heroId}: ${label}`, { kind: 'dev_set_hero_extra', heroId, ...patch });
  const setHeroStar = () => {
    const n = Math.floor(Number(hxStar));
    if (!(n >= 1)) { say(false, 'Sao phải từ 1'); return; }
    setHeroExtra({ star: n }, `sao = ${n}`);
  };

  // Trang bị
  const grantEquip = () => {
    const n = Math.floor(Number(eqCount));
    if (!(n > 0)) { say(false, 'Số món phải lớn hơn 0'); return; }
    run(`Cấp ${n} món trang bị`, {
      kind: 'dev_grant_equip', count: n, ...(eqTier ? { tier: eqTier } : {}), ...(eqRarity ? { rarity: eqRarity } : {}), ...(eqSet ? { set: eqSet } : {})
    });
  };
  const grantEquipKit = () => run('Cấp đồ nghề rèn', { kind: 'dev_grant', reward: [
    { item: 'vang', qty: 1_000_000 }, { item: 'da_cuonghoa', qty: 500 }, { item: 'kimcuong', qty: 1_000 },
    ...equipment.tiers.map(t => ({ item: `ban_ve_t${t.tier}`, qty: 10 }))
  ] });

  // Phó bản và cửa hàng
  const tickets = dungeonData.dungeons.map(d => d.ticket);
  const grantTickets = (n: number) => run(`Cấp ${n} vé mỗi phó bản`, { kind: 'dev_grant', reward: tickets.map(item => ({ item, qty: n })) });
  const setDungeon = () => {
    const n = Math.floor(Number(dgTier));
    run(`${dungeonTextOf(dgId).name}: bậc đã thắng = ${n}`, { kind: 'dev_set_dungeon', dungeon: dgId, topTier: n });
  };

  // Tháp và câu đố
  const towerLabel = (id: string) => (id === MAIN_TOWER ? 'Tháp chính' : towerTextOf().factions[id]?.name ?? id);
  const setTower = () => {
    const n = Math.floor(Number(twFloor));
    run(`${towerLabel(twId)}: tầng đã qua = ${n}`, { kind: 'dev_set_tower', tower: twId, floor: n });
  };
  const pickPuzzle = () => run(pzId ? `Câu đố hôm nay = ${pzId}` : 'Câu đố theo ngày', { kind: 'dev_puzzle', pick: pzId });

  // Tinh Anh
  const eliteStarsTotal = Object.values(state.campaign.eliteStars).reduce((sum, n) => sum + n, 0);
  const setElite = () => run(`Tinh Anh ${elId}: sao = ${elStars}`, { kind: 'dev_set_elite', elite: elId, stars: elStars });
  const grantEliteTickets = (n: number) => run(`Cấp ${n} ${items[eliteData.ticket]?.name ?? eliteData.ticket}`, { kind: 'dev_grant', reward: [{ item: eliteData.ticket, qty: n }] });

  // Giữ Cổng
  const gateName = (id: string) => gateTextOf().difficulties[id]?.name ?? id;
  const grantGateTickets = (n: number) => run(`Cấp ${n} ${items[gateData.ticket]?.name ?? gateData.ticket}`, { kind: 'dev_grant', reward: [{ item: gateData.ticket, qty: n }] });
  const setGate = () => {
    const best = Math.floor(Number(gtBest));
    const waves = Math.floor(Number(gtWaves));
    run(`Giữ Cổng ${gateName(gtId)}: kỷ lục ${best}, sóng ${waves}`, { kind: 'dev_set_gate', difficulty: gtId, best, waves });
  };
  const closeGateRun = () => {
    const id = state.gate.run?.difficulty ?? gtId;
    run('Đóng lượt Giữ Cổng', { kind: 'dev_set_gate', difficulty: id, clearRun: true });
  };

  // Săn Boss
  // Lệnh dev_set_boss do core-boss viết; chưa có thì dòng trạng thái báo lỗi của lệnh là đúng.
  const bossName = (id: string) => heroes[id]?.name ?? id;
  const grantBossTickets = (n: number) => run(`Cấp ${n} ${items[bossData.ticket]?.name ?? bossData.ticket}`, { kind: 'dev_grant', reward: [{ item: bossData.ticket, qty: n }] });
  const setBossDamage = (damage: number) => {
    if (!(damage >= 0)) { say(false, 'Sát thương phải từ 0'); return; }
    run(`Săn Boss: sát thương cộng dồn = ${fmt(damage)}`, { kind: 'dev_set_boss', damage });
  };
  const setBossBest = () => {
    const best = Math.floor(Number(bsBest));
    if (!(best >= 0)) { say(false, 'Kỷ lục phải từ 0'); return; }
    run(`Săn Boss: kỷ lục boss đang chọn = ${fmt(best)}`, { kind: 'dev_set_boss', best });
  };

  // Đấu trường
  // Lệnh dev_set_arena do core-arena viết; chưa có thì dòng trạng thái báo lỗi của lệnh là đúng. Mùa hiện tại theo đồng hồ game dev.
  const arenaNow = arenaView(state, { now: Date.now() + clock, content: defaultContent() });
  const grantArenaTickets = (n: number) => run(`Cấp ${n} ${items[arenaData.ticket]?.name ?? arenaData.ticket}`, { kind: 'dev_grant', reward: [{ item: arenaData.ticket, qty: n }] });
  const setArenaPoints = (points: number) => {
    if (!(points >= 0)) { say(false, 'Điểm phải từ 0'); return; }
    run(`Đấu trường: điểm = ${fmt(points)} (${arenaRankName(arenaRankOf(points).id)})`, { kind: 'dev_set_arena', points });
  };
  const setArenaOldSeason = () => {
    const season = arenaNow.season - 1;
    if (season < 1) { say(false, 'Đang ở mùa 1, không lùi được'); return; }
    run(`Đấu trường: đặt mùa ${season} (mùa cũ, mở màn Đấu trường để chốt)`, { kind: 'dev_set_arena', season });
  };

  // Đi Công Tác
  // Lệnh dev_set_expedition (core-expedition): finish đặt hạn mọi lượt về bây giờ, resetDay xóa đổi đơn và đơn đã nhận hôm nay.
  const expNow = expeditionView(state, { now: Date.now() + clock, content: defaultContent() });

  // Ải
  const setCleared = () => {
    const n = Math.floor(Number(stage));
    if (!(n >= 0 && n <= MAX_STAGE)) { say(false, `Số ải phải từ 0 tới ${MAX_STAGE}`); return; }
    run(`Đặt ải đã qua = ${n}`, { kind: 'dev_set_cleared', stage: n });
  };

  // Reset
  const reset = () => {
    if (!window.confirm('Xóa save hiện tại và về trạng thái mới?')) return;
    onReset();
    setDirty(false);
    say(true, 'Đã reset save');
  };

  // JSON
  const refreshJson = () => { setDirty(false); setJson(exportJson()); say(true, 'Đã làm mới JSON từ state hiện tại'); };
  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(json);
      say(true, `Đã sao chép ${fmt(json.length)} ký tự JSON`);
    } catch (e) {
      say(false, `Không sao chép được: ${String(e)}`);
    }
  };
  const downloadJson = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = SAVE_FILE;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(true, `Đã tải xuống ${SAVE_FILE}`);
  };
  const doImport = (text: string) => {
    const err = importJson(text);
    if (err) { say(false, `Nhập JSON: ${err}`); return; }
    setDirty(false);
    say(true, 'Đã nạp save từ JSON');
  };
  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const text = await f.text();
    setJson(text);
    setDirty(true);
    doImport(text);
  };

  const kinds = Object.values(state.items).filter(n => n > 0).length;
  const selected = items[item];

  return (
    <div className="dev-backdrop" onClick={onClose}>
      <div className="dev-box" onClick={e => e.stopPropagation()} data-testid="dev-panel" role="dialog" aria-label="Panel dev">
        <div className="dev-head">
          <div className="dev-title font-display">Panel dev</div>
          <Button tone="ghost" size="sm" sfx="back" onClick={onClose} data-testid="dev-close">Đóng</Button>
        </div>
        <div className={`dev-status ${status ? (status.ok ? 'is-ok' : 'is-err') : ''}`} data-testid="dev-status" aria-live="polite">
          {status?.text ?? 'Sẵn sàng. Kết quả hoặc lỗi của mỗi lệnh hiện ở đây.'}
        </div>

        <div className="dev-scroll">
          {/* 6. Tóm tắt state */}
          <section className="dev-sec">
            <h3 className="dev-h">Tóm tắt</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Vàng</span><b className="num" data-testid="dev-sum-vang">{fmt(state.items['vang'] ?? 0)}</b></div>
              <div className="dev-stat"><span>Kim cương</span><b className="num" data-testid="dev-sum-kimcuong">{fmt(state.items['kimcuong'] ?? 0)}</b></div>
              <div className="dev-stat"><span>Ải đã qua</span><b className="num">{state.campaign.cleared} / {MAX_STAGE}</b></div>
              <div className="dev-stat"><span>Ngày game</span><b className="num">{state.daily.date || 'chưa reset'}</b></div>
              <div className="dev-stat"><span>Loại item đang có</span><b className="num">{kinds}</b></div>
              <div className="dev-stat"><span>Save v</span><b className="num">{state.v}</b></div>
            </div>
          </section>

          {/* 1. Cấp vật phẩm */}
          <section className="dev-sec">
            <h3 className="dev-h">Cấp vật phẩm</h3>
            <div className="dev-row">
              <Button tone="cyan" size="sm" data-testid="dev-gem-1000" onClick={() => grant('kimcuong', 1000)}>1.000 kim cương</Button>
              <Button tone="gold" size="sm" sfx="click" data-testid="dev-gold-100k" onClick={() => grant('vang', 100_000)}>100.000 vàng</Button>
            </div>
            {/* Chiêu Mộ: phù mỗi loại, điểm Ước Nguyện, đẩy pity Thiên Thư tới sát bảo đảm. */}
            <div className="dev-row">
              <Button tone="pink" size="sm" data-testid="dev-phu-30" onClick={() => run('Cấp 30 phù mỗi loại', { kind: 'dev_grant', reward: [{ item: 'phu_thienthu', qty: 30 }, { item: 'phu_phe', qty: 30 }, { item: 'phu_thuong', qty: 30 }] })}>30 phù mỗi loại</Button>
              <Button tone="dark" size="sm" data-testid="dev-wish-3" onClick={() => run('Ước Nguyện 3 điểm', { kind: 'dev_set_gacha', wish: 3 })}>Ước Nguyện 3 điểm</Button>
              <Button tone="dark" size="sm" data-testid="dev-pity-58" onClick={() => run('Pity Thiên Thư 58', { kind: 'dev_set_gacha', pity: { group: 'thienthu', ssr: 58 } })}>Pity 58</Button>
            </div>
            <input className="dev-input" placeholder="Lọc theo tên hoặc id" value={filter} onChange={e => setFilter(e.target.value)} data-testid="dev-item-filter" />
            <div className="dev-row">
              <Segmented value={type} options={TYPE_OPTIONS} onChange={setType} />
            </div>
            <div className="dev-items" data-testid="dev-item-list">
              {list.map(id => {
                const d = items[id]!;
                const have = state.items[id] ?? 0;
                return (
                  <button key={id} type="button" className={`dev-item ${id === item ? 'is-on' : ''}`} onClick={() => setItem(id)} data-testid={`dev-item-${id}`} aria-label={`${d.name} (${id})`}>
                    <ItemIcon item={id} qty={Math.max(1, have)} size={28} />
                    <span className="dev-item-name">{d.name}</span>
                    <span className="dev-item-id">{id}</span>
                    <span className="dev-item-have num">{fmt(have)}</span>
                  </button>
                );
              })}
              {list.length === 0 && <div className="dev-empty">Không có vật phẩm khớp</div>}
            </div>
            <div className="dev-row">
              <span className="dev-picked">
                {selected ? <><ItemIcon item={item} size={24} /> {selected.name}</> : item}
              </span>
              <input className="dev-input dev-input-num" type="number" inputMode="numeric" value={qty} onChange={e => setQty(e.target.value)} data-testid="dev-item-qty" aria-label="Số lượng" />
              <Button tone="gold" size="sm" onClick={() => grant(item, Number(qty))} data-testid="dev-item-grant">Cấp</Button>
            </div>
          </section>

          {}
          <section className="dev-sec">
            <h3 className="dev-h">Đi Làm Lại, Tuyển Dụng</h3>
            <div className="dev-row">
              <Button size="sm" onClick={() => run('Vắng 8 ngày', { kind: 'dev_comeback', action: 'start', days: 8 })} data-testid="dev-comeback-start">Vắng 8 ngày</Button>
              <Button tone="ghost" size="sm" onClick={() => run('Xóa đợt đi làm lại', { kind: 'dev_comeback', action: 'reset' })} data-testid="dev-comeback-reset">Xóa đợt</Button>
            </div>
            <div className="dev-row">
              <Button size="sm" onClick={() => run('Thêm người được mời', { kind: 'dev_referral', action: 'seed', n: 11 })} data-testid="dev-referral-seed">Mời giả 11 người</Button>
              <Button size="sm" onClick={() => run('Nhập mã giả', { kind: 'dev_referral', action: 'bind' })} data-testid="dev-referral-bind">Nhập mã giả</Button>
              <Button tone="ghost" size="sm" onClick={() => run('Xóa tuyển dụng', { kind: 'dev_referral', action: 'reset' })} data-testid="dev-referral-reset">Xóa</Button>
            </div>
          </section>

          {/* 2. Nhảy thời gian */}
          <section className="dev-sec">
            <h3 className="dev-h">Nhảy thời gian</h3>
            <div className="dev-row">
              <Button size="sm" onClick={() => run('+1 giờ', { kind: 'dev_skip_time', ms: HOUR })} data-testid="dev-skip-1h">+1 giờ</Button>
              <Button size="sm" onClick={() => run('+12 giờ', { kind: 'dev_skip_time', ms: 12 * HOUR })} data-testid="dev-skip-12h">+12 giờ</Button>
              <Button size="sm" onClick={() => run('+1 ngày', { kind: 'dev_skip_time', ms: 24 * HOUR })} data-testid="dev-skip-1d">+1 ngày</Button>
            </div>
            <div className="dev-row">
              <Button tone="cyan" size="sm" onClick={() => run('Nhận treo máy', { kind: 'claim_idle' })} data-testid="dev-claim-idle">Nhận treo máy</Button>
              <Button tone="pink" size="sm" onClick={() => run('Sang ngày mới', { kind: 'daily_reset' })} data-testid="dev-daily-reset">Sang ngày mới</Button>
            </div>
            <div className="dev-note">Nhảy thời gian lùi mốc treo máy; Sang ngày mới chỉ đổi khi đã qua 05:00 giờ Việt Nam.</div>
            {setClock && (
              <>
                <div className="dev-row">
                  <Button size="sm" onClick={() => moveClock(clock + 24 * HOUR, 'Đồng hồ +1 ngày')} data-testid="dev-clock-1d">Đồng hồ +1 ngày</Button>
                  <Button size="sm" onClick={() => moveClock(clock + 7 * 24 * HOUR, 'Đồng hồ +7 ngày')} data-testid="dev-clock-7d">+7 ngày</Button>
                  <Button tone="ghost" size="sm" onClick={() => moveClock(0, 'Đồng hồ về giờ thật')} data-testid="dev-clock-reset">Giờ thật</Button>
                </div>
                <div className="dev-note" data-testid="dev-clock">Đồng hồ game lệch {Math.round(clock / HOUR)} giờ so với máy. Đổi đồng hồ rồi tự chạy Sang ngày mới.</div>
              </>
            )}
          </section>

          {/* 3. Mở khóa ải */}
          <section className="dev-sec">
            <h3 className="dev-h">Mở khóa ải</h3>
            <div className="dev-row">
              <input className="dev-input dev-input-num" type="number" inputMode="numeric" min={0} max={MAX_STAGE} value={stage} onChange={e => setStage(e.target.value)} data-testid="dev-stage-input" aria-label="Số ải đã qua" />
              <span className="dev-note">0 tới {MAX_STAGE}</span>
              <Button tone="gold" size="sm" onClick={setCleared} data-testid="dev-stage-set">Đặt ải đã qua</Button>
              <Button tone="ghost" size="sm" onClick={() => setStage(String(MAX_STAGE))}>Tối đa</Button>
            </div>
          </section>

          {/* 4. Tướng */}
          <section className="dev-sec">
            <h3 className="dev-h">Tướng</h3>
            <div className="dev-row">
              <select className="dev-input" value={heroId} onChange={e => setHeroId(e.target.value)} data-testid="dev-hero-select" aria-label="Chọn tướng">
                {heroOrder.map(id => <option key={id} value={id}>{heroes[id]!.name}{state.heroes[id] ? '' : ' (chưa có)'}</option>)}
              </select>
              <Button tone="gold" size="sm" onClick={grantHeroKit} data-testid="dev-hero-kit">Cấp bộ nâng tướng</Button>
              <Button tone="pink" size="sm" onClick={removeHero} disabled={!state.heroes[heroId]} data-testid="dev-hero-remove">Bỏ sở hữu</Button>
            </div>
            <div className="dev-row">
              <Button tone="cyan" size="sm" onClick={() => run('Mở toàn bộ tướng', { kind: 'dev_unlock_all_heroes' })}
                disabled={heroOrder.every(id => state.heroes[id])} data-testid="dev-hero-unlock-all">
                Mở toàn bộ tướng ({heroOrder.filter(id => state.heroes[id]).length}/{heroOrder.length})
              </Button>
            </div>
            <div className="dev-note">Bộ nâng tướng: vàng, kinh nghiệm, đá đột phá, mảnh riêng của tướng đang chọn, mảnh vạn năng, linh thức tỉnh, kim cương. Bỏ sở hữu để thử tab Chưa có và nút Mở.</div>
            <div className="dev-stats">
              <div className="dev-stat"><span>Sao, cấp</span><b className="num" data-testid="dev-hero-star">{heroNow ? `${heroNow.star}, ${heroNow.level}` : 'chưa có'}</b></div>
              <div className="dev-stat"><span>Bảo Vật {heroArt ? artifactName(heroArt.id) : ''}</span><b className="num" data-testid="dev-hero-artifact">{heroNow ? `${heroNow.artifactLv}/${artifactData.maxLevel}` : '-'}</b></div>
              <div className="dev-stat"><span>Siêu Việt</span><b className="num" data-testid="dev-hero-transcend">{heroNow ? `${heroNow.transcend}/${progression.transcend.max}` : '-'}</b></div>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={hxArt} onChange={e => setHxArt(e.target.value)} aria-label="Cấp Bảo Vật" data-testid="dev-hero-artifact-select">
                {Array.from({ length: artifactData.maxLevel + 1 }, (_, i) => <option key={i} value={i}>Bảo Vật {i}</option>)}
              </select>
              <Button tone="cyan" size="sm" disabled={!heroNow} onClick={() => setHeroExtra({ artifactLv: Number(hxArt) }, `Bảo Vật = ${hxArt}`)} data-testid="dev-hero-artifact-set">Đặt Bảo Vật</Button>
              <select className="dev-input" value={hxTc} onChange={e => setHxTc(e.target.value)} aria-label="Bậc Siêu Việt" data-testid="dev-hero-transcend-select">
                {Array.from({ length: progression.transcend.max + 1 }, (_, i) => <option key={i} value={i}>Siêu Việt {i}</option>)}
              </select>
              <Button tone="cyan" size="sm" disabled={!heroNow} onClick={() => setHeroExtra({ transcend: Number(hxTc) }, `Siêu Việt = ${hxTc}`)} data-testid="dev-hero-transcend-set">Đặt Siêu Việt</Button>
            </div>
            <div className="dev-row">
              <input className="dev-input w-20" inputMode="numeric" value={hxStar} placeholder="Sao" onChange={e => setHxStar(e.target.value)} aria-label="Số sao" data-testid="dev-hero-star-input" />
              <Button tone="cyan" size="sm" disabled={!heroNow} onClick={setHeroStar} data-testid="dev-hero-star-set">Đặt sao</Button>
              <Button tone="gold" size="sm" disabled={!heroNow} onClick={() => setHeroExtra({ star: progression.transcend.star, artifactLv: artifactData.maxLevel }, `${progression.transcend.star} sao, Bảo Vật ${artifactData.maxLevel}`)} data-testid="dev-hero-max">Sao đủ Siêu Việt, Bảo Vật tối đa</Button>
            </div>
            <div className="dev-note">Bảo Vật mở từ {artifactData.star} sao. Siêu Việt cho SSR và UR {progression.transcend.star} sao (UR có sẵn Chiêu Thiên Mệnh từ 1 sao). Đặt sao để thử Cộng Hưởng (cần tướng từ 5 sao).</div>
          </section>

          {/* Trang bị */}
          <section className="dev-sec">
            <h3 className="dev-h">Trang bị</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Kho</span><b className="num" data-testid="dev-equip-count">{fmt(Object.keys(state.equipment).length)} / {fmt(state.equipBag.cap)}</b></div>
              <div className="dev-stat"><span>Đá Cường Hóa</span><b className="num">{fmt(state.items['da_cuonghoa'] ?? 0)}</b></div>
            </div>
            <div className="dev-row">
              <input className="dev-input dev-input-num" type="number" inputMode="numeric" min={1} value={eqCount} onChange={e => setEqCount(e.target.value)} data-testid="dev-equip-n" aria-label="Số món" />
              <select className="dev-input" value={eqTier} onChange={e => setEqTier(Number(e.target.value))} data-testid="dev-equip-tier" aria-label="Bậc">
                <option value={0}>Bậc ngẫu nhiên</option>
                {equipment.tiers.map(t => <option key={t.tier} value={t.tier}>T{t.tier}</option>)}
              </select>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={eqRarity} onChange={e => setEqRarity(e.target.value as EquipRarity | '')} data-testid="dev-equip-rarity" aria-label="Phẩm">
                <option value="">Phẩm ngẫu nhiên</option>
                {equipment.rarities.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <select className="dev-input" value={eqSet} onChange={e => setEqSet(e.target.value)} data-testid="dev-equip-set" aria-label="Bộ">
                <option value="">Bộ ngẫu nhiên</option>
                {equipment.sets.map(s => <option key={s.id} value={s.id}>{s.name}{s.event ? ' (sự kiện)' : ''}</option>)}
              </select>
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={grantEquip} data-testid="dev-equip-grant">Cấp {eqCount || 0} món</Button>
              <Button tone="cyan" size="sm" onClick={grantEquipKit} data-testid="dev-equip-kit">Cấp đồ nghề rèn</Button>
            </div>
            <div className="dev-note">Đồ nghề rèn: 1.000.000 vàng, 500 Đá Cường Hóa, 10 Bản Vẽ mỗi bậc, 1.000 kim cương (mở rộng kho). Kho đầy thì dừng cấp món.</div>
          </section>

          {/* Phó bản tài nguyên */}
          <section className="dev-sec">
            <h3 className="dev-h">Phó bản</h3>
            <div className="dev-stats">
              {dungeonData.dungeons.map(d => (
                <div key={d.id} className="dev-stat">
                  <span>{dungeonTextOf(d.id).name}</span>
                  <b className="num" data-testid={`dev-dungeon-${d.id}`}>bậc {state.dungeons[d.id]?.topTier ?? 0}, vé {fmt(state.items[d.ticket] ?? 0)}</b>
                </div>
              ))}
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => grantTickets(5)} data-testid="dev-dungeon-tickets">+5 vé mỗi loại</Button>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={dgId} onChange={e => setDgId(e.target.value)} data-testid="dev-dungeon-select" aria-label="Phó bản">
                {dungeonData.dungeons.map(d => <option key={d.id} value={d.id}>{dungeonTextOf(d.id).name}</option>)}
              </select>
              <input className="dev-input dev-input-num" type="number" inputMode="numeric" min={0} max={dungeonData.dungeons.find(d => d.id === dgId)?.tiers.length ?? 12}
                value={dgTier} onChange={e => setDgTier(e.target.value)} data-testid="dev-dungeon-tier" aria-label="Bậc đã thắng" />
              <Button tone="cyan" size="sm" onClick={setDungeon} data-testid="dev-dungeon-set">Đặt bậc đã thắng</Button>
            </div>
            <div className="dev-note">Bậc chỉ mở khi đủ ải (Mở khóa ải ở trên). Muốn thử hộp Mua vé thì Càn quét hết ở màn Phó bản cho về 0 vé; lượt mua đếm theo ngày game, Sang ngày mới để mua lại.</div>
          </section>

          {/* Tháp Thiên Thư, Tháp Phe, Thử Thách Trận Pháp */}
          <section className="dev-sec">
            <h3 className="dev-h">Tháp và câu đố</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Tháp chính</span><b className="num" data-testid="dev-tower-main">tầng {state.tower.floor}</b></div>
              {factionTowerData.towers.map(t => (
                <div key={t.faction} className="dev-stat"><span>{towerLabel(t.faction)}</span><b className="num">tầng {state.tower.factionFloors[t.faction] ?? 0}</b></div>
              ))}
              <div className="dev-stat"><span>Câu đố</span><b className="num" data-testid="dev-puzzle">{state.puzzle.pick || 'theo ngày'}, {state.puzzle.solved ? 'đã giải' : `thử ${state.puzzle.attempts}`}</b></div>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={twId} onChange={e => setTwId(e.target.value)} data-testid="dev-tower-select" aria-label="Tháp">
                {[MAIN_TOWER, ...factionTowerData.towers.map(t => t.faction)].map(id => <option key={id} value={id}>{towerLabel(id)}</option>)}
              </select>
              <input className="dev-input dev-input-num" type="number" inputMode="numeric" min={0} value={twFloor}
                onChange={e => setTwFloor(e.target.value)} data-testid="dev-tower-floor" aria-label="Tầng đã qua" />
              <Button tone="cyan" size="sm" onClick={setTower} data-testid="dev-tower-set">Đặt tầng đã qua</Button>
              <Button tone="cyan" size="sm" onClick={() => run(`Ải Vô Tận: tầng = ${twFloor}`, { kind: 'dev_set_endless', floor: Math.floor(Number(twFloor)) })} data-testid="dev-endless-set">Đặt tầng Vô Tận</Button>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={pzId} onChange={e => setPzId(e.target.value)} data-testid="dev-puzzle-select" aria-label="Câu đố">
                <option value="">Theo ngày</option>
                {puzzleData.puzzles.map(p => <option key={p.id} value={p.id}>{p.id} {puzzleTextOf(p.id).title}</option>)}
              </select>
              <Button tone="cyan" size="sm" onClick={pickPuzzle} data-testid="dev-puzzle-pick">Chọn câu</Button>
              <Button size="sm" onClick={() => run('Đặt lại câu đố hôm nay', { kind: 'dev_puzzle', reset: true })} data-testid="dev-puzzle-reset">Đặt lại hôm nay</Button>
            </div>
            <div className="dev-note">Tháp mở ở ải 2-10, Tháp Phe ở ải 5-30, câu đố ở ải 1-20 (Mở khóa ải ở trên). Tháp Phe chỉ mở đúng thứ trong tuần; dùng Đồng hồ +1 ngày để đổi thứ.</div>
          </section>

          {/* Phó bản tinh anh */}
          <section className="dev-sec">
            <h3 className="dev-h">Tinh Anh</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Vé</span><b className="num" data-testid="dev-elite-tickets">{fmt(state.items[eliteData.ticket] ?? 0)}</b></div>
              <div className="dev-stat"><span>Tổng sao</span><b className="num" data-testid="dev-elite-stars">{eliteStarsTotal} / {ELITE_IDS.length * 3}</b></div>
              <div className="dev-stat"><span>Rương sao đã nhận</span><b className="num">{state.campaign.eliteChests.length}</b></div>
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => grantEliteTickets(3)} data-testid="dev-elite-tickets-3">+3 vé</Button>
              <Button tone="gold" size="sm" onClick={() => grantEliteTickets(9)} data-testid="dev-elite-tickets-9">+9 vé</Button>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={elId} onChange={e => setElId(e.target.value)} data-testid="dev-elite-select" aria-label="Ải Tinh Anh">
                {ELITE_IDS.map(id => <option key={id} value={id}>{id} ({state.campaign.eliteStars[id] ?? 0} sao)</option>)}
              </select>
              <Segmented value={elStars} options={[0, 1, 2, 3].map(n => ({ value: n, label: String(n) }))} onChange={setElStars} testId={n => `dev-elite-stars-${n}`} />
              <Button tone="cyan" size="sm" onClick={setElite} data-testid="dev-elite-set">Đặt sao</Button>
            </div>
            <div className="dev-note">Tinh Anh mở ở ải 1-30; chương N cần qua ải N-30 (Mở khóa ải ở trên). Đặt sao một ải thì các ải đứng trước chưa thắng thành 1 sao. 0 sao là xóa.</div>
          </section>

          {/* Giữ Cổng Thiên Thư */}
          <section className="dev-sec">
            <h3 className="dev-h">Giữ Cổng</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Vé</span><b className="num" data-testid="dev-gate-tickets">{fmt(state.items[gateData.ticket] ?? 0)}</b></div>
              <div className="dev-stat"><span>Gạch Cổng</span><b className="num">{fmt(state.items[gateData.currency] ?? 0)}</b></div>
              <div className="dev-stat"><span>Lượt đã nộp</span><b className="num">{state.gate.runs}</b></div>
              <div className="dev-stat"><span>Lượt đang mở</span><b data-testid="dev-gate-run">{state.gate.run ? gateName(state.gate.run.difficulty) : 'không'}</b></div>
              {gateData.difficulties.map(d => (
                <div key={d.id} className="dev-stat">
                  <span>{gateName(d.id)} (mở ở ải {stageDef(d.unlockStage).label})</span>
                  <b className="num" data-testid={`dev-gate-best-${d.id}`}>{fmt(state.gate.bestScore[d.id] ?? 0)} điểm, sóng {state.gate.bestWaves[d.id] ?? 0}</b>
                </div>
              ))}
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => grantGateTickets(2)} data-testid="dev-gate-tickets-2">+2 vé</Button>
              <Button tone="gold" size="sm" onClick={() => grantGateTickets(10)} data-testid="dev-gate-tickets-10">+10 vé</Button>
              <Button tone="dark" size="sm" onClick={closeGateRun} data-testid="dev-gate-close">Đóng lượt</Button>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={gtId} onChange={e => setGtId(e.target.value)} data-testid="dev-gate-select" aria-label="Độ khó">
                {gateData.difficulties.map(d => <option key={d.id} value={d.id}>{gateName(d.id)}</option>)}
              </select>
              <input className="dev-input w-20" inputMode="numeric" value={gtBest} onChange={e => setGtBest(e.target.value)} aria-label="Kỷ lục điểm" data-testid="dev-gate-best" />
              <input className="dev-input w-14" inputMode="numeric" value={gtWaves} onChange={e => setGtWaves(e.target.value)} aria-label="Sóng xa nhất" data-testid="dev-gate-waves" />
              <Button tone="cyan" size="sm" onClick={setGate} data-testid="dev-gate-set">Đặt kỷ lục</Button>
            </div>
            <div className="dev-note">Kỷ lục và sóng xa nhất của độ khó đang chọn (0 là xóa, sóng 0 đến {gateData.waves.count}). Đóng lượt bỏ lượt đã gate_start mà chưa nộp. Tính năng mở ở ải {stageDef(60).label}.</div>
          </section>

          {/* Săn Boss */}
          <section className="dev-sec">
            <h3 className="dev-h">Săn Boss</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Vé</span><b className="num" data-testid="dev-boss-tickets">{fmt(state.items[bossData.ticket] ?? 0)}</b></div>
              <div className="dev-stat"><span>Vảy Boss</span><b className="num">{fmt(state.items[bossData.currency] ?? 0)}</b></div>
              <div className="dev-stat"><span>Ngày đã chốt</span><b data-testid="dev-boss-day">{state.boss.day ? `${state.boss.day}, ${bossName(state.boss.boss)}` : 'chưa'}</b></div>
              <div className="dev-stat"><span>Sát thương cộng dồn</span><b className="num" data-testid="dev-boss-damage">{fmt(state.boss.damage)} / {fmt(state.boss.maxHp)}</b></div>
              <div className="dev-stat"><span>Lượt hôm nay, tổng lượt</span><b className="num">{state.boss.fights}, {state.boss.runs}</b></div>
              <div className="dev-stat"><span>Mốc đã nhận</span><b className="num">{state.boss.claimed.length ? state.boss.claimed.map(i => `${Math.round((bossData.milestones[i]?.pct ?? 0) * 100)}%`).join(', ') : 'chưa'}</b></div>
              <div className="dev-stat"><span>Lượt đang mở</span><b data-testid="dev-boss-run">{state.boss.run ? bossName(state.boss.run.boss) : 'không'}</b></div>
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => grantBossTickets(2)} data-testid="dev-boss-tickets-2">+2 vé</Button>
              <Button tone="gold" size="sm" onClick={() => grantBossTickets(10)} data-testid="dev-boss-tickets-10">+10 vé</Button>
              <Button tone="dark" size="sm" onClick={() => run('Đóng lượt Săn Boss', { kind: 'dev_set_boss', clearRun: true })} data-testid="dev-boss-close">Đóng lượt</Button>
              <Button tone="pink" size="sm" onClick={() => run('Săn Boss: xóa ngày', { kind: 'dev_set_boss', resetDay: true })} data-testid="dev-boss-reset">Xóa ngày</Button>
            </div>
            <div className="dev-row">
              <select className="dev-input" value={bsId} onChange={e => setBsId(e.target.value)} data-testid="dev-boss-select" aria-label="Boss">
                {bossData.rotation.map((id, i) => <option key={id} value={id}>{bossTextOf().bosses[id]?.weekday ?? `Ngày ${i + 1}`}: {bossName(id)}</option>)}
              </select>
              <Button tone="cyan" size="sm" onClick={() => run(`Boss hôm nay = ${bossName(bsId)}`, { kind: 'dev_set_boss', boss: bsId })} data-testid="dev-boss-set">Đổi boss hôm nay</Button>
            </div>
            <div className="dev-row">
              <input className="dev-input w-24" inputMode="numeric" value={bsDamage} onChange={e => setBsDamage(e.target.value)} aria-label="Sát thương cộng dồn" data-testid="dev-boss-damage-input" />
              <Button tone="cyan" size="sm" onClick={() => setBossDamage(Math.floor(Number(bsDamage)))} data-testid="dev-boss-damage-set">Đặt sát thương</Button>
              {state.boss.maxHp > 0 && [0.29, 0.69, 0.99].map(k => (
                <Button key={k} tone="ghost" size="sm" onClick={() => setBossDamage(Math.floor(state.boss.maxHp * k))} data-testid={`dev-boss-damage-${Math.round(k * 100)}`}>{Math.round(k * 100)}%</Button>
              ))}
            </div>
            <div className="dev-row">
              <input className="dev-input w-24" inputMode="numeric" value={bsBest} onChange={e => setBsBest(e.target.value)} aria-label="Kỷ lục" data-testid="dev-boss-best-input" />
              <Button tone="cyan" size="sm" onClick={setBossBest} data-testid="dev-boss-best-set">Đặt kỷ lục</Button>
            </div>
            <div className="dev-note">Nút phần trăm hiện khi máu ngày đã chốt (sau lượt đầu hoặc sau khi đổi boss). Đặt sát thương không trao mốc, mốc đã nhận giữ nguyên. Xóa ngày để lượt sau chốt máu lại. Tính năng mở ở ải {stageDef(105).label}.</div>
          </section>

          {/* Đấu trường */}
          <section className="dev-sec">
            <h3 className="dev-h">Đấu trường</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Vé</span><b className="num" data-testid="dev-arena-tickets">{fmt(state.items[arenaData.ticket] ?? 0)}</b></div>
              <div className="dev-stat"><span>Xu Danh Vọng</span><b className="num">{fmt(state.items[arenaData.currency] ?? 0)}</b></div>
              <div className="dev-stat"><span>Mùa của nhánh, mùa hiện tại</span><b className="num" data-testid="dev-arena-season">{state.arena.season || 'chưa vào'}, {arenaNow.season}{arenaNow.stale ? ' (cũ, chờ chốt)' : ''}</b></div>
              <div className="dev-stat"><span>Điểm, hạng</span><b className="num" data-testid="dev-arena-points">{fmt(arenaNow.points)}, {arenaRankName(arenaNow.rankDef.id)}</b></div>
              <div className="dev-stat"><span>Thắng, thua, lịch sử</span><b className="num">{state.arena.wins}, {state.arena.losses}, {state.arena.history.length}</b></div>
              <div className="dev-stat"><span>Làm mới hôm nay còn</span><b className="num">{arenaNow.refreshFree} miễn phí{arenaNow.refreshGem ? `, kế ${arenaNow.refreshGem} KC` : ''}</b></div>
              <div className="dev-stat"><span>Lượt đang mở</span><b data-testid="dev-arena-run">{state.arena.run ? `ô ${state.arena.run.slot}` : 'không'}</b></div>
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => grantArenaTickets(2)} data-testid="dev-arena-tickets-2">+2 vé</Button>
              <Button tone="gold" size="sm" onClick={() => grantArenaTickets(10)} data-testid="dev-arena-tickets-10">+10 vé</Button>
              <Button tone="dark" size="sm" onClick={() => run('Đóng lượt Đấu trường', { kind: 'dev_set_arena', clearRun: true })} data-testid="dev-arena-close">Đóng lượt</Button>
              <Button tone="cyan" size="sm" onClick={() => run('Đấu trường: ghế hạng 30', { kind: 'dev_set_arena', season: arenaNow.contentSeason, rank: 30, bestRank: 30, clearRun: true })} data-testid="dev-arena-rank-30">Hạng 30, ba đội</Button>
              <Button tone="pink" size="sm" onClick={setArenaOldSeason} data-testid="dev-arena-old-season">Đặt mùa cũ</Button>
            </div>
            <div className="dev-row">
              <input className="dev-input w-24" inputMode="numeric" value={arPoints} onChange={e => setArPoints(e.target.value)} aria-label="Điểm Đấu trường" data-testid="dev-arena-points-input" />
              <Button tone="cyan" size="sm" onClick={() => setArenaPoints(Math.floor(Number(arPoints)))} data-testid="dev-arena-points-set">Đặt điểm</Button>
              {arenaData.ranks.slice(1).map(r => (
                <Button key={r.id} tone="ghost" size="sm" onClick={() => setArenaPoints(r.points - 10)} data-testid={`dev-arena-near-${r.id}`}>Sát {arenaRankName(r.id)}</Button>
              ))}
            </div>
            <div className="dev-note">Nút "Sát hạng" đặt điểm kém mốc hạng 10 điểm để thắng một trận là lên hạng (thử RankUpFx). Đặt mùa cũ lùi mùa của nhánh về mùa trước, mở màn Đấu trường thì store gửi claim_arena_season và màn báo thư thưởng mùa. Tính năng mở ở ải {stageDef(unlockById(arenaData.feature)?.stage ?? 1).label}.</div>
          </section>

          {/* Đi Công Tác */}
          <section className="dev-sec">
            <h3 className="dev-h">Đi Công Tác</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Ô đang dùng</span><b className="num" data-testid="dev-expedition-used">{expNow.used}/{expNow.slots}</b></div>
              <div className="dev-stat"><span>Đã về chờ nhận</span><b className="num" data-testid="dev-expedition-ready">{expNow.ready}</b></div>
              <div className="dev-stat"><span>Đơn còn hôm nay</span><b className="num">{expNow.board.filter(o => !o.taken).length}/{expNow.board.length}</b></div>
              <div className="dev-stat"><span>Đổi đơn còn</span><b className="num">{expNow.refreshFree} miễn phí{expNow.refreshGem !== null ? `, kế ${expNow.refreshGem} KC` : ', hết lượt trả'}</b></div>
              <div className="dev-stat"><span>Tổng lượt đã nhận</span><b className="num">{state.expeditions.done}</b></div>
            </div>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => run('Xong ngay mọi lượt công tác', { kind: 'dev_set_expedition', finish: true })} disabled={expNow.used === 0} data-testid="dev-expedition-finish">Xong ngay mọi lượt</Button>
              <Button tone="pink" size="sm" onClick={() => run('Xóa bảng đơn hôm nay', { kind: 'dev_set_expedition', resetDay: true })} data-testid="dev-expedition-reset">Xóa bảng hôm nay</Button>
            </div>
            <div className="dev-note">Xong ngay đặt hạn mọi lượt đang đi về bây giờ (nhận ở màn Đi Công Tác). Xóa bảng hôm nay đưa số lần đổi và đơn đã nhận về 0. Tính năng mở ở ải {stageDef(unlockById(expeditionData.feature)?.stage ?? 1).label}.</div>
          </section>

          <section className="dev-sec">
            <h3 className="dev-h">Khu Tập Thể</h3>
            <div className="dev-row">
              <Button tone="gold" size="sm" onClick={() => run('Xong ngay mọi ca khu tập thể, trả lượt ăn Cơm Hộp', { kind: 'dev_dorm' })} data-testid="dev-dorm">Xong ngay mọi ca</Button>
              <Button tone="gold" size="sm" onClick={() => run('Nhận mọi nội thất và 30 triệu Vàng để mở ô, nâng trạm', { kind: 'dev_grant', reward: [{ item: 'vang', qty: 30_000_000 }, ...dormData.decor.items.map(x => ({ item: x.item, qty: 1 }))] })} data-testid="dev-dorm-decor">Nhận mọi nội thất</Button>
            </div>
          </section>

          {/* Sự kiện và Quyền lợi */}
          <DevMonetize state={state} dispatch={dispatch} say={say} offset={clock} />

          {/* Cửa hàng */}
          <section className="dev-sec">
            <h3 className="dev-h">Cửa hàng</h3>
            <div className="dev-stats">
              <div className="dev-stat"><span>Mảnh Vạn Năng R, SR, SSR</span><b className="num">{fmt(state.items['manh_r'] ?? 0)}, {fmt(state.items['manh_sr'] ?? 0)}, {fmt(state.items['manh_ssr'] ?? 0)}</b></div>
              <div className="dev-stat"><span>Bụi Tinh Luyện</span><b className="num">{fmt(state.items['bui_tinhluyen'] ?? 0)}</b></div>
            </div>
            <div className="dev-row">
              <Button tone="cyan" size="sm" onClick={() => grant('kimcuong', 5000)} data-testid="dev-shop-gem">5.000 kim cương</Button>
              <Button tone="pink" size="sm" data-testid="dev-shop-shards"
                onClick={() => run('Cấp 200 Mảnh Vạn Năng mỗi loại', { kind: 'dev_grant', reward: ['manh_r', 'manh_sr', 'manh_ssr'].map(item => ({ item, qty: 200 })) })}>
                200 Mảnh Vạn Năng mỗi loại
              </Button>
              <Button tone="gold" size="sm" onClick={() => grant('bui_tinhluyen', 2000)} data-testid="dev-shop-dust">2.000 Bụi Tinh Luyện</Button>
            </div>
          </section>

          {/* 5. Xuất và nhập JSON */}
          <section className="dev-sec">
            <h3 className="dev-h">Save JSON</h3>
            <textarea className="dev-json" value={json} spellCheck={false} onChange={e => { setJson(e.target.value); setDirty(true); }} data-testid="dev-json" aria-label="JSON save" />
            <div className="dev-row">
              <Button tone="ghost" size="sm" onClick={refreshJson}>Làm mới</Button>
              <Button tone="ghost" size="sm" onClick={copyJson} data-testid="dev-json-copy">Sao chép</Button>
              <Button tone="ghost" size="sm" onClick={downloadJson} data-testid="dev-json-download">Tải xuống</Button>
            </div>
            <div className="dev-row">
              <Button tone="cyan" size="sm" onClick={() => doImport(json)} data-testid="dev-json-import">Nhập từ ô trên</Button>
              <Button tone="ghost" size="sm" onClick={() => fileRef.current?.click()} data-testid="dev-json-pick">Chọn file .json</Button>
              <input ref={fileRef} type="file" accept=".json,application/json" className="dev-hidden" onChange={pickFile} data-testid="dev-json-file" />
            </div>
          </section>

          {/* 4. Reset save */}
          <section className="dev-sec dev-sec-danger">
            <h3 className="dev-h">Nguy hiểm</h3>
            <div className="dev-row">
              <Button tone="pink" size="sm" onClick={reset} data-testid="dev-reset">Reset save</Button>
              <span className="dev-note">Hỏi xác nhận rồi xóa save, về trạng thái mới.</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

// Sự kiện và Quyền lợi

const DAY = 24 * HOUR;

/**
 * Mục dev: cấp gói bất kỳ qua grant_product với thanh toán giả (purchased), đặt điểm VIP, điểm và nhánh pass mùa,
 * Thẻ Tháng số ngày, Bỏ Quảng Cáo, Quỹ, điểm sự kiện. Số đọc thẳng từ state (không qua topupView, passView).
 */
function DevMonetize({ state, dispatch, say, offset }: {
  state: PlayerState;
  dispatch: DevPanelProps['dispatch'];
  say: (ok: boolean, text: string) => void;
  /** Độ lệch đồng hồ game dev (ms): Thẻ Tháng, mùa pass tính theo giờ game. */
  offset: number;
}) {
  const c = useMemo(() => defaultContent(), []);
  const mt = monetizeTextOf();
  const products = c.products.products;
  const [product, setProduct] = useState(products[0]?.id ?? '');
  const [vipExp, setVipExp] = useState(String(state.items['vip_exp'] ?? 0));
  const [passExp, setPassExp] = useState('0');
  const [days, setDays] = useState('30');
  const [eventId, setEventId] = useState(eventsData.events[0]?.id ?? '');
  const [eventPts, setEventPts] = useState('500');

  const run = (label: string, cmd: Command, purchased = false) => {
    const r = dispatch(cmd, purchased ? { purchased: true } : undefined);
    say(r.ok, `${label}: ${describe(r)}`);
  };
  const num = (s: string, label: string, f: (n: number) => void) => {
    const n = Math.floor(Number(s));
    if (!Number.isFinite(n) || n < 0) { say(false, `${label} phải là số từ 0`); return; }
    f(n);
  };

  const now = Date.now() + offset;
  const e = state.entitlements;
  const vip = vipLevel(state, c);
  const pass = passOf(state, now, c);
  const monthlyLeft = e.monthlyCardUntil > now ? Math.ceil((e.monthlyCardUntil - now) / DAY) : 0;
  const prog = state.events[eventId];
  const productName = (id: string) => mt.products[id]?.name ?? id;
  const firstLabel = ['chưa đủ', 'chờ nhận', 'đã nhận'][e.firstTopup] ?? String(e.firstTopup);

  return (
    <section className="dev-sec" data-testid="dev-monetize">
      <h3 className="dev-h">Sự kiện và Quyền lợi</h3>
      <div className="dev-stats">
        <div className="dev-stat"><span>VIP, điểm</span><b className="num" data-testid="dev-vip">{vip}, {fmt(state.items['vip_exp'] ?? 0)}</b></div>
        <div className="dev-stat"><span>Tổng nạp, Nạp Đầu</span><b className="num">{fmt(e.paid)} đ, {firstLabel}</b></div>
        <div className="dev-stat"><span>Thẻ Tháng còn</span><b className="num" data-testid="dev-monthly">{monthlyLeft ? `${monthlyLeft} ngày` : 'không có'}</b></div>
        <div className="dev-stat"><span>Quỹ, Bỏ Quảng Cáo</span><b>{e.growthFund ? `có (${e.fundClaimed.length} mốc đã nhận)` : 'không'}, {e.noAds ? 'có' : 'không'}</b></div>
        <div className="dev-stat"><span>Pass mùa, điểm, trả phí</span><b className="num" data-testid="dev-pass">{pass.season}, {fmt(pass.exp)}, {pass.premium ? 'có' : 'không'}</b></div>
        <div className="dev-stat"><span>Quà VIP đã nhận</span><b className="num">{e.vipClaimed.length ? e.vipClaimed.join(', ') : 'chưa'}</b></div>
      </div>

      <div className="dev-row">
        <select className="dev-input" value={product} onChange={ev => setProduct(ev.target.value)} aria-label="Chọn gói" data-testid="dev-product-select">
          {products.map(p => <option key={p.id} value={p.id}>{productName(p.id)} ({fmt(p.price)} đ)</option>)}
        </select>
        <Button tone="gold" size="sm" onClick={() => run(`Mua giả ${productName(product)}`, { kind: 'grant_product', product }, true)} data-testid="dev-product-grant">Cấp gói</Button>
      </div>

      <div className="dev-row">
        <input className="dev-input w-24" inputMode="numeric" value={vipExp} onChange={ev => setVipExp(ev.target.value)} aria-label="Điểm VIP" data-testid="dev-vip-input" />
        <Button tone="cyan" size="sm" onClick={() => num(vipExp, 'Điểm VIP', n => run(`Điểm VIP = ${n}`, { kind: 'dev_set_vip', exp: n }))} data-testid="dev-vip-set">Đặt điểm VIP</Button>
        {[0, 1, 3, 5, 8, 10].map(lv => {
          const exp = lv === 0 ? 0 : c.vip.levels.find(l => l.level === lv)?.exp ?? 0;
          return <Button key={lv} tone="ghost" size="sm" onClick={() => run(`VIP ${lv}`, { kind: 'dev_set_vip', exp })} data-testid={`dev-vip-${lv}`}>VIP {lv}</Button>;
        })}
      </div>

      <div className="dev-row">
        <input className="dev-input w-24" inputMode="numeric" value={passExp} onChange={ev => setPassExp(ev.target.value)} aria-label="Điểm pass" data-testid="dev-pass-input" />
        <Button tone="cyan" size="sm" onClick={() => num(passExp, 'Điểm pass', n => run(`Điểm pass = ${n}`, { kind: 'dev_set_pass', exp: n }))} data-testid="dev-pass-set">Đặt điểm pass</Button>
        <Button tone="ghost" size="sm" onClick={() => run('Pass +1 cấp', { kind: 'dev_set_pass', exp: pass.exp + c.pass.expPerLevel })} data-testid="dev-pass-up">+1 cấp</Button>
        <Button tone="ghost" size="sm" onClick={() => run('Pass cấp tối đa', { kind: 'dev_set_pass', exp: c.pass.levels * c.pass.expPerLevel })} data-testid="dev-pass-max">Tối đa</Button>
      </div>
      <div className="dev-row">
        <Button tone="gold" size="sm" onClick={() => run('Pass mở trả phí', { kind: 'dev_set_pass', premium: true })} data-testid="dev-pass-premium">Mở trả phí</Button>
        <Button tone="dark" size="sm" onClick={() => run('Pass tắt trả phí', { kind: 'dev_set_pass', premium: false })} data-testid="dev-pass-free">Tắt trả phí</Button>
        <Button tone="pink" size="sm" onClick={() => run('Xóa pass mùa', { kind: 'dev_set_pass', reset: true })} data-testid="dev-pass-reset">Xóa pass</Button>
      </div>

      <div className="dev-row">
        <input className="dev-input w-20" inputMode="numeric" value={days} onChange={ev => setDays(ev.target.value)} aria-label="Số ngày Thẻ Tháng" data-testid="dev-monthly-input" />
        <Button tone="cyan" size="sm" onClick={() => num(days, 'Số ngày', n => run(`Thẻ Tháng còn ${n} ngày`, { kind: 'dev_entitlement', monthlyDays: n }))} data-testid="dev-monthly-set">Đặt Thẻ Tháng</Button>
        <Button tone="ghost" size="sm" onClick={() => run('Thẻ Tháng hết hạn', { kind: 'dev_entitlement', monthlyDays: 0 })} data-testid="dev-monthly-off">Hết hạn</Button>
      </div>
      <div className="dev-row">
        <Button tone={e.noAds ? 'dark' : 'gold'} size="sm" onClick={() => run(`Bỏ Quảng Cáo ${e.noAds ? 'tắt' : 'bật'}`, { kind: 'dev_entitlement', noAds: !e.noAds })} data-testid="dev-noads">
          {e.noAds ? 'Tắt Bỏ Quảng Cáo' : 'Bật Bỏ Quảng Cáo'}
        </Button>
        <Button tone={e.growthFund ? 'dark' : 'gold'} size="sm" onClick={() => run(`Quỹ ${e.growthFund ? 'tắt' : 'bật'}`, { kind: 'dev_entitlement', fund: !e.growthFund })} data-testid="dev-fund">
          {e.growthFund ? 'Tắt Quỹ' : 'Bật Quỹ'}
        </Button>
        <Button tone="pink" size="sm" onClick={() => run('Xóa mọi quyền lợi và lượt mua', { kind: 'dev_entitlement', reset: true })} data-testid="dev-entitlement-reset">Xóa quyền lợi</Button>
      </div>

      <div className="dev-row">
        <Button tone="cyan" size="sm" onClick={() => run('Cân Não: 99 Huy Hiệu', { kind: 'dev_duel', coins: 99 })} data-testid="dev-duel-coins">Cân Não: 99 Huy Hiệu</Button>
        <Button tone="cyan" size="sm" onClick={() => run('Cân Não: 8 thắng', { kind: 'dev_duel', wins: 8 })} data-testid="dev-duel-wins">8 thắng</Button>
        <Button tone="cyan" size="sm" onClick={() => run('Cân Não: 2 thua', { kind: 'dev_duel', losses: 2 })} data-testid="dev-duel-losses">2 thua</Button>
        <Button tone="cyan" size="sm" onClick={() => run('Cân Não: tuần 30 thắng', { kind: 'dev_duel', weekWins: 30 })} data-testid="dev-duel-week">Tuần 30 thắng</Button>
      </div>
      <div className="dev-row">
        {activeEventsFor(state, gameNow(), defaultContent()).filter(r => r.def.game).map(({ def: d }) => (
          <Fragment key={d.id}>
            <Button tone="cyan" size="sm" onClick={() => useGame.getState().openEventGame(d.id)} data-testid={`dev-game-open-${d.kind}`}>Mở {d.id}</Button>
            <Button tone="cyan" size="sm" onClick={() => run(`${d.id}: 60 lượt`, { kind: 'dev_event_game', event: d.id, turns: 60 })} data-testid={`dev-game-turns-${d.kind}`}>60 lượt</Button>
            <Button tone="cyan" size="sm" onClick={() => run(`${d.id}: sát thưởng lớn`, { kind: 'dev_event_game', event: d.id, near: true })} data-testid={`dev-game-near-${d.kind}`}>Sát thưởng lớn</Button>
          </Fragment>
        ))}
      </div>
      <div className="dev-row">
        <select className="dev-input" defaultValue="" aria-label="Mở tình huống Mê Cung" data-testid="dev-maze-event"
          onChange={ev => ev.target.value && run('Mê Cung: tình huống', { kind: 'dev_maze', event: ev.target.value })}>
          <option value="">Mê Cung: mở tình huống</option>
          {mazeSeasonData.events.map(e => <option key={e.id} value={e.id}>{mazeText.events[e.id]?.name ?? e.id}</option>)}
        </select>
        <Button tone="cyan" size="sm" onClick={() => run('Mê Cung: tầng mùa', { kind: 'dev_maze', floor: 3 })} data-testid="dev-maze-floor">Tới tầng mùa</Button>
      </div>
      <div className="dev-row">
        <select className="dev-input" value={eventId} onChange={ev => setEventId(ev.target.value)} aria-label="Chọn sự kiện" data-testid="dev-event-select">
          {eventsData.events.map(ev => <option key={ev.id} value={ev.id}>{eventTextOf(ev.id).name || ev.id}</option>)}
        </select>
        <input className="dev-input w-20" inputMode="numeric" value={eventPts} onChange={ev => setEventPts(ev.target.value)} aria-label="Điểm sự kiện" data-testid="dev-event-input" />
        <Button tone="cyan" size="sm" onClick={() => num(eventPts, 'Điểm sự kiện', n => run(`${eventTextOf(eventId).name || eventId}: điểm = ${n}`, { kind: 'dev_event', event: eventId, points: n }))} data-testid="dev-event-set">Đặt điểm</Button>
        <Button tone="pink" size="sm" onClick={() => run(`${eventTextOf(eventId).name || eventId}: xóa tiến độ`, { kind: 'dev_event', event: eventId, reset: true })} data-testid="dev-event-reset">Xóa</Button>
      </div>
      <div className="dev-note">
        Sự kiện đang chọn: {prog ? `${fmt(prog.points)} điểm, ${prog.claimed.length} mốc đã nhận` : 'chưa có tiến độ'}. Cấp gói chạy grant_product với thanh toán giả (như nút Mua ở màn Nạp, có cộng điểm VIP và tổng nạp). Đồng hồ ở mục trên để nhảy ngày (Thẻ Tháng, Gói Ngày) và tuần (sự kiện tuần).
      </div>
    </section>
  );
}
