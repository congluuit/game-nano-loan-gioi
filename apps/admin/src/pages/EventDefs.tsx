// Sự kiện admin tạo: danh sách live:events.defs, tạo từ mẫu (một sự kiện có sẵn trong dữ liệu), sửa,
// nhân bản, xóa. Route: GET /v1/admin/live -> LiveConfig (đọc events.defs); PUT /v1/admin/live/defs LiveDefsBody -> LiveConfig (ghi đè
// cả danh sách; server chạy validateLiveDefs của core, lỗi thì 400 { error } nhiều dòng). Trang chạy validateLiveDefs trên nội dung
// mặc định để báo lỗi trước khi ghi; server vẫn là chỗ quyết định.
// Chữ hiện trong game: admin nhập tên và một câu mô tả ngắn (EventDef.text, core kiểm ở validateLiveDefs); game đọc text/events.vi.json
// theo id trước, không có thì dùng chữ này (eventTextOf(id, def) của @nxt/data).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { GAME_EVENTS, defaultContent, validateLiveDefs, type LiveConfig, type LiveDefsBody } from '@nxt/core';
import {
  ALL_SHOPS,
  EVENT_DROP_TARGETS,
  EVENT_TEXT_MAX,
  eventGamesData,
  eventGamesText,
  eventTextOf,
  eventsData,
  isEventGameKind,
  isRepeatWeekly,
  isWeeklyEvent,
  shopData,
  unlockData,
  type EventBoost,
  type EventDef,
  type EventGame,
  type EventGameKind,
  type EventKind,
  type EventPointRule
} from '@nxt/data';
import eventArt from '../../../game/public/ui/events/manifest.json';
import { adminGet, adminPut } from '../api';
import { gameAsset } from '../art';
import { fmtTime, fromLocalInput, gameDay, gameDayStart, toLocalInput } from '../format';
import { ErrorBox, Field, ItemPicker, JsonView, Notice, RewardEditor, RewardLine, Spinner, errNotice, rewardError, useConfirm, useLoad, type NoticeState } from '../ui';

const DAY = 86_400_000;
const ART = eventArt as Record<string, string>;
const ART_KEYS = new Set(Object.keys(ART));
/** Khóa banner chọn được: bỏ bản dọc _tall và icon, huy hiệu. */
const ART_CHOICES = Object.keys(ART)
  .filter(k => !k.endsWith('_tall') && !/^(icon|badge)_/.test(k))
  .sort();
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KINDS: { id: EventKind; name: string }[] = [
  { id: 'points', name: 'Điểm tích lũy' },
  { id: 'milestone', name: 'Mốc' },
  { id: 'shop', name: 'Cửa hàng' },
  { id: 'login', name: 'Đăng nhập' },
  { id: 'double', name: 'Tăng thưởng' },
  { id: 'loto', name: 'Trò chơi: Lô Tô' },
  { id: 'ca_ngua', name: 'Trò chơi: Cá Ngựa' },
  { id: 'ghep_tranh', name: 'Trò chơi: Ghép Tranh' }
];
const BOOST_KINDS: { id: EventBoost['kind']; name: string }[] = [
  { id: 'drop', name: 'Rơi đồ nhân' },
  { id: 'shop_discount', name: 'Giảm giá cửa hàng' },
  { id: 'shop_free_refresh', name: 'Làm mới cửa hàng miễn phí' },
  { id: 'shop_extra', name: 'Thêm lượt mua' },
  { id: 'puzzle_reward', name: 'Thưởng câu đố nhân' },
  { id: 'points_mult', name: 'Điểm sự kiện nhân' },
  { id: 'currency_mult', name: 'Tiền nhận nhân' },
  { id: 'pet_nest', name: 'Ổ Linh Thú nhân' },
  { id: 'formation', name: 'Trận pháp chỉ định mạnh thêm' }
];
const TARGET_NAME: Record<string, string> = {
  dungeon: 'Phó bản',
  elite: 'Ải tinh anh',
  idle_equip: 'Trang bị treo máy',
  chest: 'Rương',
  tower: 'Tháp',
  boss: 'Săn Boss',
  expedition: 'Công Tác'
};
const SHOP_IDS = [ALL_SHOPS, ...shopData.shops.map(s => s.id)];
/** Trường chỉ dành cho sự kiện tuần, lễ trải hằng năm hay lịch theo nhân vật; sự kiện admin tạo có start, end nên bỏ. */
const DROP_KEYS = ['repeat', 'from', 'schedule', 'holiday', 'launch', 'chain', 'weeklyBanner', 'coinGold', 'gameOf'] as const;
/** Trường giữ nguyên từ mẫu, trang không có form riêng (xem trong JSON, bỏ được). */
const KEEP_KEYS = ['board', 'boss', 'hero', 'banner', 'serverOnly'] as const;

/** Ba mẫu trò chơi: bản của lễ gần nhất có khuôn đó. */
const GAME_TEMPLATES = (['loto', 'ca_ngua', 'ghep_tranh'] as EventGameKind[])
  .map(kind => eventsData.events.find(e => e.kind === kind && Date.parse(e.end ?? '') > Date.now()) ?? eventsData.events.find(e => e.kind === kind))
  .filter((e): e is EventDef => !!e);

/** Tên trong game: chữ ở text/events.vi.json, không có thì tên admin nhập (def.text), không có nữa thì id. */
export function eventName(id: string, def?: Pick<EventDef, 'text'> | null): string {
  try {
    return eventTextOf(id, def).name || id;
  } catch {
    return id;
  }
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Thứ Hai (ngày game) kế tiếp sau ms. */
function nextMonday(ms: number): string {
  const day = gameDay(ms);
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return gameDay(gameDayStart(day) + (((8 - dow) % 7) || 7) * DAY + 1);
}

interface Draft {
  def: EventDef;
  start: string;
  end: string;
  /** Vị trí trong danh sách đang sửa; -1 là sự kiện mới. */
  index: number;
  /** Id mẫu (chỉ để hiện). */
  from: string;
  /** Ghi chú khi chuyển từ mẫu (trường bị bỏ). */
  notes: string[];
}

/** Sự kiện mẫu thành bản nháp: bỏ trường của lịch tuần, lễ, Tân Thủ; bỏ mảnh UR nổi bật (cần Banner Tuần). */
function fromTemplate(t: EventDef, id: string, now: number): Draft {
  const def = clone(t);
  const notes: string[] = [];
  const dropped = DROP_KEYS.filter(k => def[k] !== undefined);
  for (const k of DROP_KEYS) delete def[k];
  if (dropped.length) notes.push(`Bỏ trường chỉ dành cho lịch tuần, lễ hay Tân Thủ: ${dropped.join(', ')}.`);
  let shards = 0;
  if (def.points) {
    def.points.milestones = def.points.milestones
      .map(m => {
        if (m.featuredShards) shards++;
        const { featuredShards: _f, ...rest } = m;
        return rest;
      })
      .filter(m => m.reward.length > 0 || (m.pick?.length ?? 0) > 0);
  }
  if (def.shop) {
    def.shop.goods = def.shop.goods
      .map(g => {
        if (g.featuredShards) shards++;
        const { featuredShards: _f, ...rest } = g;
        return rest;
      })
      .filter(g => g.reward.length > 0);
  }
  if (shards) notes.push(`Bỏ ${shards} chỗ mảnh UR nổi bật (chỉ có ở sự kiện theo Banner Tuần); mốc, món chỉ có mảnh bị bỏ hẳn.`);
  def.id = id;
  const startMs = gameDayStart(nextMonday(now));
  const len = t.start && t.end ? Math.max(DAY, Date.parse(t.end) - Date.parse(t.start)) : 7 * DAY;
  return { def, start: toLocalInput(startMs), end: toLocalInput(startMs + len), index: -1, from: t.id, notes };
}

function toDraft(d: EventDef, index: number): Draft {
  return { def: clone(d), start: toLocalInput(Date.parse(d.start ?? '')), end: toLocalInput(Date.parse(d.end ?? '')), index, from: '', notes: [] };
}

/** Bản nháp thành EventDef để ghi (start, end ISO). */
function build(d: Draft): EventDef {
  const def = clone(d.def);
  const s = fromLocalInput(d.start);
  const e = fromLocalInput(d.end);
  def.start = Number.isFinite(s) ? new Date(s).toISOString() : '';
  def.end = Number.isFinite(e) ? new Date(e).toISOString() : '';
  if (!def.art) delete def.art;
  const name = def.text?.name?.trim() ?? '';
  const desc = def.text?.desc?.trim() ?? '';
  if (name) def.text = desc ? { name, desc } : { name };
  else delete def.text;
  return def;
}

/** Lỗi phía trang (trước khi gọi server). */
function draftErrors(d: Draft, others: EventDef[]): string[] {
  const out: string[] = [];
  const id = d.def.id;
  if (!ID_RE.test(id)) out.push('Id chỉ gồm chữ thường, số, gạch dưới, bắt đầu bằng chữ, 3 tới 48 ký tự.');
  if (eventsData.events.some(e => e.id === id)) out.push(`Id ${id} đã có trong dữ liệu game.`);
  if (others.some(e => e.id === id)) out.push(`Id ${id} trùng một sự kiện admin khác.`);
  const s = fromLocalInput(d.start);
  const e = fromLocalInput(d.end);
  const name = d.def.text?.name?.trim() ?? '';
  if (!name) out.push('Nhập tên hiện trong game (người chơi thấy tên này trên thẻ sự kiện).');
  else if (name.length > EVENT_TEXT_MAX.name) out.push(`Tên hiện trong game tối đa ${EVENT_TEXT_MAX.name} ký tự.`);
  if ((d.def.text?.desc?.trim().length ?? 0) > EVENT_TEXT_MAX.desc) out.push(`Mô tả tối đa ${EVENT_TEXT_MAX.desc} ký tự.`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) out.push('Thiếu ngày bắt đầu hay kết thúc.');
  else if (e <= s) out.push('Kết thúc phải sau bắt đầu.');
  const p = d.def.points;
  if (p) {
    p.rules.forEach((r, i) => {
      if (!GAME_EVENTS.includes(r.event as (typeof GAME_EVENTS)[number])) out.push(`Luật điểm ${i + 1}: loại ${r.event} không có.`);
      if (!(r.points > 0)) out.push(`Luật điểm ${i + 1}: điểm phải lớn hơn 0.`);
    });
    p.milestones.forEach((m, i) => {
      if (!(Number.isInteger(m.at) && m.at > 0)) out.push(`Mốc ${i + 1}: điểm mốc phải là số nguyên dương.`);
      const re = rewardError(m.reward);
      if (re) out.push(`Mốc ${i + 1}: ${re}`);
      if (i > 0 && m.at <= p.milestones[i - 1]!.at) out.push(`Mốc ${i + 1}: điểm phải lớn hơn mốc trước.`);
    });
  }
  if (d.def.game) {
    const g = d.def.game;
    [g.small, ...(g.chest ? [g.chest] : []), ...g.big].forEach((r, i) => {
      const re = rewardError(r);
      if (re) out.push(`Thưởng trò chơi ${i + 1}: ${re}`);
    });
  }
  if (d.def.shop) {
    const ids = new Set<string>();
    d.def.shop.goods.forEach((g, i) => {
      if (!g.id) out.push(`Món ${i + 1}: thiếu id.`);
      if (ids.has(g.id)) out.push(`Món ${i + 1}: id ${g.id} bị lặp.`);
      ids.add(g.id);
      const re = rewardError(g.reward) || rewardError(g.cost);
      if (re) out.push(`Món ${g.id || i + 1}: ${re}`);
      if (!(Number.isInteger(g.limit) && g.limit > 0)) out.push(`Món ${g.id || i + 1}: giới hạn phải là số nguyên dương.`);
    });
  }
  (d.def.login ?? []).forEach((r, i) => {
    const re = rewardError(r);
    if (re) out.push(`Đăng nhập ngày ${i + 1}: ${re}`);
  });
  (d.def.boosts ?? []).forEach((b, i) => {
    const n = 'mult' in b ? b.mult : 'pct' in b ? b.pct : 'count' in b ? b.count : 'extra' in b ? b.extra : 1;
    if (!(n > 0)) out.push(`Tăng thưởng ${i + 1}: số phải lớn hơn 0.`);
  });
  if (d.def.art && !ART_KEYS.has(d.def.art)) out.push(`Không có ảnh ${d.def.art} trong manifest.`);
  return out;
}

/** Lỗi server có thể là nhiều lỗi nối bằng xuống dòng hay chấm phẩy: tách theo dòng để dễ đọc. */
function splitErrors(msg: string): string[] {
  return msg
    .split(/\n|;\s+|\.\s+(?=[A-Za-z0-9_]+:)/)
    .map(s => s.trim())
    .filter(Boolean);
}

function status(d: EventDef, now: number): { text: string; cls: string } {
  const s = Date.parse(d.start ?? '');
  const e = Date.parse(d.end ?? '');
  if (!Number.isFinite(s) || !Number.isFinite(e)) return { text: 'thiếu ngày', cls: 'danger' };
  if (now < s) return { text: 'sắp chạy', cls: 'warn' };
  if (now < e) return { text: 'đang chạy', cls: 'ok' };
  return { text: 'đã hết', cls: '' };
}

const filterText = (f: EventPointRule['filter']) =>
  f
    ? Object.entries(f)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(', ')
    : '';

function parseFilter(text: string): EventPointRule['filter'] {
  const out: Record<string, string | number | boolean> = {};
  for (const part of text.split(',')) {
    const [k, ...rest] = part.split('=');
    const key = k?.trim();
    const raw = rest.join('=').trim();
    if (!key) continue;
    out[key] = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
  }
  return Object.keys(out).length ? out : undefined;
}

const num = (v: string) => (v === '' ? NaN : Number(v));
const numVal = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : '');

function newBoost(kind: EventBoost['kind']): EventBoost {
  switch (kind) {
    case 'drop':
      return { kind, target: 'dungeon', mult: 2 };
    case 'shop_discount':
      return { kind, shop: ALL_SHOPS, pct: 20 };
    case 'shop_free_refresh':
      return { kind, shop: ALL_SHOPS, count: 1 };
    case 'shop_extra':
      return { kind, shop: 'quay_phu', extra: 1 };
    case 'puzzle_reward':
      return { kind, mult: 2 };
    case 'points_mult':
      return { kind, event: 'gacha_pulled', mult: 2 };
    case 'currency_mult':
      return { kind, item: 'vang', mult: 2 };
    case 'pet_nest':
      return { kind, mult: 2 };
    case 'formation':
      return { kind, pct: 0.5 };
  }
}

function ShopSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label="Cửa hàng">
      {SHOP_IDS.map(id => (
        <option key={id} value={id}>
          {id === ALL_SHOPS ? 'Mọi cửa hàng (*)' : id}
        </option>
      ))}
    </select>
  );
}

function EventTypeSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label={label}>
      {!GAME_EVENTS.includes(value as (typeof GAME_EVENTS)[number]) && <option value={value}>{value} (không có)</option>}
      {[...GAME_EVENTS].sort().map(t => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
}

/** Đổi khung hiện: sang trò chơi thì lấy phần game của mẫu cùng khuôn, rời trò chơi thì bỏ. */
function withKind(def: EventDef, kind: EventKind): Partial<EventDef> {
  if (def.kind === kind) return {};
  if (!isEventGameKind(kind)) return { kind, game: undefined };
  const t = GAME_TEMPLATES.find(e => e.kind === kind);
  return { kind, game: t ? clone(t.game) : undefined, points: undefined, board: t?.board ? clone(t.board) : undefined };
}

const BIG_NAME: Record<EventGameKind, (i: number) => string> = {
  loto: i => `Kín tờ ${i + 1}`,
  ca_ngua: i => `Về đích vòng ${i + 1}`,
  ghep_tranh: () => 'Đủ cả bộ (chưa kể khung chân dung)'
};
const SMALL_NAME: Record<EventGameKind, string> = { loto: 'Mỗi hàng trúng', ca_ngua: 'Ô quà', ghep_tranh: 'Xong một bức (chưa kể tranh treo tường)' };

function GameEditor({ kind, game, onChange }: { kind: EventGameKind; game: EventGame; onChange: (g: EventGame) => void }) {
  const set = (patch: Partial<EventGame>) => onChange({ ...game, ...patch });
  const { turns } = game;
  const setTurns = (patch: Partial<EventGame['turns']>) => set({ turns: { ...turns, ...patch } });
  const setRule = (i: number, patch: Partial<EventPointRule>) => setTurns({ rules: turns.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const count = (label: string, value: number | undefined, change: (n: number) => void) => (
    <label className="inline-num">
      <span>{label}</span>
      <input type="number" min={0} step={1} value={numVal(value)} onChange={e => change(num(e.target.value))} />
    </label>
  );
  return (
    <>
      <h3>Lượt chơi</h3>
      <div className="row">
        {count('Tặng sẵn', turns.start, start => setTurns({ start }))}
        {count('Tối đa kiếm mỗi ngày', turns.daily, daily => setTurns({ daily }))}
        {kind === 'ghep_tranh' && count('Mảnh mỗi túi', game.perBag, perBag => set({ perBag }))}
        {kind === 'ghep_tranh' && (
          <select value={game.set ?? ''} onChange={e => set({ set: e.target.value })} aria-label="Bộ tranh">
            {Object.keys(eventGamesData.sets).map(id => (
              <option key={id} value={id}>
                {eventGamesText.sets[id] ?? id}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="stack">
        {turns.rules.map((r, i) => (
          <div key={i} className="row boost-row">
            <EventTypeSelect value={r.event} onChange={event => setRule(i, { event })} label="Việc cho lượt" />
            <input key={`${i}:${filterText(r.filter)}`} defaultValue={filterText(r.filter)} placeholder="lọc: win=true" onBlur={e => setRule(i, { filter: parseFilter(e.target.value) })} aria-label="Lọc" />
            {count('lượt', r.points, points => setRule(i, { points }))}
            <button type="button" className="link danger-text" onClick={() => setTurns({ rules: turns.rules.filter((_, j) => j !== i) })}>
              Bỏ
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={() => setTurns({ rules: [...turns.rules, { event: 'quest_claimed', points: 1 }] })}>
          Thêm việc cho lượt
        </button>
        <label className="small">
          <input type="checkbox" checked={!!game.buy} onChange={e => set({ buy: e.target.checked ? { item: 'xu_sukien', qty: 20, daily: 4 } : undefined })} /> đổi xu lấy lượt
        </label>
        {game.buy && (
          <>
            <ItemPicker value={game.buy.item} onChange={item => set({ buy: { ...game.buy!, item } })} />
            {count('xu một lượt', game.buy.qty, qty => set({ buy: { ...game.buy!, qty } }))}
            {count('lượt mỗi ngày', game.buy.daily, daily => set({ buy: { ...game.buy!, daily } }))}
          </>
        )}
      </div>

      <h3>Thưởng trò chơi</h3>
      <div className="stack">
        <div className="def-block">
          <b className="small">{SMALL_NAME[kind]}</b>
          <RewardEditor value={game.small} onChange={small => set({ small })} />
        </div>
        {kind === 'ca_ngua' && (
          <div className="def-block">
            <b className="small">Ô rương</b>
            <RewardEditor value={game.chest ?? []} onChange={chest => set({ chest })} />
          </div>
        )}
        {game.big.map((r, i) => (
          <div key={i} className="def-block">
            <div className="row">
              <b className="small">{BIG_NAME[kind](i)}</b>
              {kind !== 'ghep_tranh' && game.big.length > 1 && (
                <button type="button" className="link danger-text" onClick={() => set({ big: game.big.filter((_, j) => j !== i) })}>
                  Bỏ
                </button>
              )}
            </div>
            <RewardEditor value={r} onChange={nr => set({ big: game.big.map((x, j) => (j === i ? nr : x)) })} />
          </div>
        ))}
      </div>
      {kind !== 'ghep_tranh' && (
        <button type="button" onClick={() => set({ big: [...game.big, [{ item: 'kimcuong', qty: 50 }]] })}>
          {kind === 'loto' ? 'Thêm tờ' : 'Thêm vòng'}
        </button>
      )}
    </>
  );
}

function BoostRow({ value, onChange, onRemove }: { value: EventBoost; onChange: (b: EventBoost) => void; onRemove: () => void }) {
  const b = value;
  const set = (patch: Partial<EventBoost>) => onChange({ ...b, ...patch } as EventBoost);
  const numIn = (n: number, k: string, label: string, step = 'any') => (
    <label className="inline-num">
      <span>{label}</span>
      <input type="number" step={step} min={0} value={numVal(n)} onChange={e => set({ [k]: num(e.target.value) } as Partial<EventBoost>)} />
    </label>
  );
  let fields: ReactNode = null;
  switch (b.kind) {
    case 'drop':
      fields = (
        <>
          <select value={b.target} onChange={e => set({ target: e.target.value as typeof b.target })} aria-label="Nơi rơi">
            {EVENT_DROP_TARGETS.map(t => (
              <option key={t} value={t}>
                {TARGET_NAME[t] ?? t}
              </option>
            ))}
          </select>
          {numIn(b.mult, 'mult', 'nhân')}
        </>
      );
      break;
    case 'shop_discount':
      fields = (
        <>
          <ShopSelect value={b.shop} onChange={shop => set({ shop })} />
          {numIn(b.pct, 'pct', 'giảm %', '1')}
        </>
      );
      break;
    case 'shop_free_refresh':
      fields = (
        <>
          <ShopSelect value={b.shop} onChange={shop => set({ shop })} />
          {numIn(b.count, 'count', 'lượt', '1')}
        </>
      );
      break;
    case 'shop_extra':
      fields = (
        <>
          <ShopSelect value={b.shop} onChange={shop => set({ shop })} />
          <input value={b.good ?? ''} placeholder="id món (trống là mọi món)" onChange={e => set({ good: e.target.value || undefined })} aria-label="Món" />
          {numIn(b.extra, 'extra', 'thêm', '1')}
        </>
      );
      break;
    case 'puzzle_reward':
    case 'pet_nest':
      fields = numIn(b.mult, 'mult', 'nhân');
      break;
    case 'formation':
      fields = (
        <>
          <input value={b.formation ?? ''} placeholder="id trận pháp (trống là xoay theo tuần)" onChange={e => set({ formation: e.target.value || undefined })} aria-label="Trận pháp" />
          {numIn(b.pct, 'pct', 'phần thêm (0,5 là 50%)', '0.05')}
        </>
      );
      break;
    case 'points_mult':
      fields = (
        <>
          <EventTypeSelect value={b.event} onChange={event => set({ event })} label="Loại điểm" />
          {numIn(b.mult, 'mult', 'nhân')}
        </>
      );
      break;
    case 'currency_mult':
      fields = (
        <>
          <ItemPicker value={b.item} onChange={item => set({ item })} />
          {numIn(b.mult, 'mult', 'nhân')}
        </>
      );
      break;
  }
  return (
    <div className="row boost-row">
      <select value={b.kind} onChange={e => onChange(newBoost(e.target.value as EventBoost['kind']))} aria-label="Loại tăng thưởng">
        {BOOST_KINDS.map(k => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      {fields}
      <button type="button" className="link danger-text" onClick={onRemove}>
        Bỏ
      </button>
    </div>
  );
}

function Editor({ draft, others, busy, serverErrors, onChange, onSave, onCancel }: {
  draft: Draft;
  others: EventDef[];
  busy: boolean;
  serverErrors: string[];
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const def = draft.def;
  const setDef = (patch: Partial<EventDef>) => onChange({ ...draft, def: { ...def, ...patch } });
  const [showJson, setShowJson] = useState(false);
  const built = useMemo(() => build(draft), [draft]);
  const errors = useMemo(() => {
    const local = draftErrors(draft, others);
    // Luật kiểm của core (viết thật); chạy trên nội dung mặc định cộng các sự kiện admin khác.
    let core: string[] = [];
    try {
      const base = defaultContent();
      const content = { ...base, events: { ...base.events, events: [...base.events.events] } };
      core = validateLiveDefs([...others, built], content, ART_KEYS);
    } catch (e) {
      core = [`validateLiveDefs lỗi: ${e instanceof Error ? e.message : String(e)}`];
    }
    return [...local, ...core.filter(c => !local.includes(c))];
  }, [draft, others, built]);
  const tallMissing = !!def.art && !ART_KEYS.has(`${def.art}_tall`);
  const kept = KEEP_KEYS.filter(k => def[k] !== undefined);
  const p = def.points;
  const setPoints = (next: EventDef['points']) => setDef({ points: next });

  return (
    <section className="card def-editor">
      <div className="row spread">
        <div>
          <h2>{draft.index < 0 ? 'Sự kiện mới' : `Sửa ${def.id}`}</h2>
          {draft.from && (
            <small className="muted">
              Mẫu: {eventName(draft.from)} <span className="mono">{draft.from}</span>
            </small>
          )}
        </div>
        <div className="row">
          <button type="button" onClick={() => setShowJson(s => !s)}>
            {showJson ? 'Ẩn JSON' : 'Xem JSON'}
          </button>
          <button type="button" onClick={onCancel}>
            Đóng
          </button>
        </div>
      </div>
      {draft.notes.map(n => (
        <p key={n} className="small warn-text">
          {n}
        </p>
      ))}

      <h3>Chung</h3>
      <div className="grid4">
        <Field label="Id (chữ thường, gạch dưới)" hint="Khóa lượt và tiến độ người chơi theo id này, không đổi sau khi đã chạy.">
          <input className="mono" value={def.id} onChange={e => setDef({ id: e.target.value.trim() })} />
        </Field>
        <Field label="Khung hiện">
          <select value={def.kind} onChange={e => setDef(withKind(def, e.target.value as EventKind))}>
            {KINDS.map(k => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Bắt đầu (giờ VN)">
          <input type="datetime-local" value={draft.start} onChange={e => onChange({ ...draft, start: e.target.value })} />
        </Field>
        <Field label="Kết thúc (giờ VN)">
          <input type="datetime-local" value={draft.end} onChange={e => onChange({ ...draft, end: e.target.value })} />
        </Field>
        <Field label="Tính năng phải mở">
          <select value={def.feature ?? ''} onChange={e => setDef({ feature: (e.target.value || undefined) as EventDef['feature'] })}>
            <option value="">Mặc định ({eventsData.feature})</option>
            {unlockData.features.map(f => (
              <option key={f.id} value={f.id}>
                {f.name} (ải {f.stage})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ảnh banner" hint={tallMissing ? undefined : 'Cần cả bản ngang và bản dọc _tall.'}>
          <select value={def.art ?? ''} onChange={e => setDef({ art: e.target.value || undefined })}>
            <option value="">Không ảnh (nền chữ)</option>
            {def.art && !ART_CHOICES.includes(def.art) && <option value={def.art}>{def.art} (không có)</option>}
            {ART_CHOICES.map(k => (
              <option key={k} value={k}>
                {k}
                {ART_KEYS.has(`${k}_tall`) ? '' : ' (thiếu _tall)'}
              </option>
            ))}
          </select>
          {tallMissing && <small className="warn-text">Thiếu {def.art}_tall: màn Sự kiện dọc sẽ không có ảnh.</small>}
        </Field>
      </div>
      {def.art && ART[def.art] && (
        <div className="row def-art">
          <img src={gameAsset(ART[def.art])} alt="" />
          {ART[`${def.art}_tall`] && <img className="tall" src={gameAsset(ART[`${def.art}_tall`])} alt="" />}
        </div>
      )}
      <div className="grid4">
        <Field label="Tên hiện trong game" hint={`Người chơi thấy tên này trên thẻ sự kiện, tối đa ${EVENT_TEXT_MAX.name} ký tự.`}>
          <input
            maxLength={EVENT_TEXT_MAX.name}
            placeholder={draft.from ? eventName(draft.from) : 'Tuần Rương Đôi'}
            value={def.text?.name ?? ''}
            onChange={e => setDef({ text: { ...def.text, name: e.target.value } })}
          />
        </Field>
        <Field label="Mô tả ngắn" hint={`Một câu dưới tên trên thẻ, tối đa ${EVENT_TEXT_MAX.desc} ký tự. Để trống được.`}>
          <input
            maxLength={EVENT_TEXT_MAX.desc}
            placeholder={draft.from ? eventTextOf(draft.from).desc : ''}
            value={def.text?.desc ?? ''}
            onChange={e => setDef({ text: { name: def.text?.name ?? '', desc: e.target.value } })}
          />
        </Field>
      </div>

      {isEventGameKind(def.kind) && def.game && <GameEditor kind={def.kind} game={def.game} onChange={game => setDef({ game })} />}

      <h3>
        Bảng điểm{' '}
        <label className="small">
          <input type="checkbox" checked={!!p} onChange={e => setPoints(e.target.checked ? { rules: [], milestones: [] } : undefined)} /> có
        </label>
      </h3>
      {p && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Việc cộng điểm (GameEvent)</th>
                  <th>Lọc (khóa=giá trị, cách nhau dấu phẩy)</th>
                  <th>Điểm mỗi lần</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {p.rules.map((r, i) => {
                  const setRule = (patch: Partial<EventPointRule>) => setPoints({ ...p, rules: p.rules.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <tr key={i}>
                      <td>
                        <EventTypeSelect value={r.event} onChange={event => setRule({ event })} label="Loại việc" />
                      </td>
                      <td>
                        <input
                          key={`${i}:${filterText(r.filter)}`}
                          defaultValue={filterText(r.filter)}
                          placeholder="win=true, mode=arena"
                          onBlur={e => setRule({ filter: parseFilter(e.target.value) })}
                          aria-label="Lọc"
                        />
                      </td>
                      <td>
                        <input type="number" min={0} className="qty" value={numVal(r.points)} onChange={e => setRule({ points: num(e.target.value) })} aria-label="Điểm" />
                      </td>
                      <td>
                        <button type="button" className="link danger-text" onClick={() => setPoints({ ...p, rules: p.rules.filter((_, j) => j !== i) })}>
                          Bỏ
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => setPoints({ ...p, rules: [...p.rules, { event: 'stage_cleared', points: 10 }] })}>
            Thêm luật điểm
          </button>
          <h4>Mốc</h4>
          <div className="stack">
            {p.milestones.map((m, i) => (
              <div key={i} className="def-block">
                <div className="row">
                  <label className="inline-num">
                    <span>Đủ điểm</span>
                    <input
                      type="number"
                      min={1}
                      value={numVal(m.at)}
                      onChange={e => setPoints({ ...p, milestones: p.milestones.map((x, j) => (j === i ? { ...x, at: num(e.target.value) } : x)) })}
                    />
                  </label>
                  {m.pick && <span className="tag">chọn 1 trong {m.pick.length} tướng (giữ từ mẫu)</span>}
                  <button type="button" className="link danger-text" onClick={() => setPoints({ ...p, milestones: p.milestones.filter((_, j) => j !== i) })}>
                    Bỏ mốc
                  </button>
                </div>
                <RewardEditor value={m.reward} onChange={reward => setPoints({ ...p, milestones: p.milestones.map((x, j) => (j === i ? { ...x, reward } : x)) })} />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPoints({ ...p, milestones: [...p.milestones, { at: (p.milestones.at(-1)?.at ?? 0) + 100, reward: [{ item: 'vang', qty: 10000 }] }] })}
          >
            Thêm mốc
          </button>
        </>
      )}

      <h3>Tăng thưởng</h3>
      <div className="stack">
        {(def.boosts ?? []).map((b, i) => (
          <BoostRow
            key={i}
            value={b}
            onChange={nb => setDef({ boosts: (def.boosts ?? []).map((x, j) => (j === i ? nb : x)) })}
            onRemove={() => setDef({ boosts: (def.boosts ?? []).filter((_, j) => j !== i) })}
          />
        ))}
        {(def.boosts ?? []).length === 0 && <p className="muted small">Không có tăng thưởng.</p>}
      </div>
      <button type="button" onClick={() => setDef({ boosts: [...(def.boosts ?? []), newBoost('drop')] })}>
        Thêm tăng thưởng
      </button>

      <h3>
        Cửa hàng{' '}
        <label className="small">
          <input
            type="checkbox"
            checked={!!def.shop}
            onChange={e => setDef({ shop: e.target.checked ? { currency: 'xu_sukien', goods: [] } : undefined })}
          />{' '}
          có
        </label>
      </h3>
      {def.shop && (
        <>
          <Field label="Xu của cửa hàng" group>
            <ItemPicker value={def.shop.currency} onChange={currency => setDef({ shop: { ...def.shop!, currency } })} />
          </Field>
          <div className="stack">
            {def.shop.goods.map((g, i) => {
              const setGood = (patch: Partial<(typeof def.shop.goods)[number]>) =>
                setDef({ shop: { ...def.shop!, goods: def.shop!.goods.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
              return (
                <div key={i} className="def-block">
                  <div className="row">
                    <label className="inline-num">
                      <span>Id món</span>
                      <input className="mono" value={g.id} onChange={e => setGood({ id: e.target.value.trim() })} />
                    </label>
                    <label className="inline-num">
                      <span>Lượt mỗi lượt chạy</span>
                      <input type="number" min={1} value={numVal(g.limit)} onChange={e => setGood({ limit: num(e.target.value) })} />
                    </label>
                    <button type="button" className="link danger-text" onClick={() => setDef({ shop: { ...def.shop!, goods: def.shop!.goods.filter((_, j) => j !== i) } })}>
                      Bỏ món
                    </button>
                  </div>
                  <div className="grid-2col">
                    <Field label="Nhận" group>
                      <RewardEditor value={g.reward} onChange={reward => setGood({ reward })} />
                    </Field>
                    <Field label="Giá" group>
                      <RewardEditor value={g.cost} onChange={cost => setGood({ cost })} />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() =>
              setDef({
                shop: {
                  ...def.shop!,
                  goods: [...def.shop!.goods, { id: `mon_${def.shop!.goods.length + 1}`, reward: [{ item: 'vang', qty: 10000 }], cost: [{ item: def.shop!.currency, qty: 50 }], limit: 1 }]
                }
              })
            }
          >
            Thêm món
          </button>
        </>
      )}

      <h3>
        Đăng nhập{' '}
        <label className="small">
          <input type="checkbox" checked={!!def.login} onChange={e => setDef({ login: e.target.checked ? [[{ item: 'vang', qty: 10000 }]] : undefined })} /> có
        </label>
      </h3>
      {def.login && (
        <>
          <div className="stack">
            {def.login.map((r, i) => (
              <div key={i} className="def-block">
                <div className="row">
                  <b>Ngày {i + 1}</b>
                  <button type="button" className="link danger-text" onClick={() => setDef({ login: def.login!.filter((_, j) => j !== i) })}>
                    Bỏ ngày
                  </button>
                </div>
                <RewardEditor value={r} onChange={nr => setDef({ login: def.login!.map((x, j) => (j === i ? nr : x)) })} />
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setDef({ login: [...def.login!, [{ item: 'vang', qty: 10000 }]] })}>
            Thêm ngày
          </button>
        </>
      )}

      {kept.length > 0 && (
        <>
          <h3>Giữ nguyên từ mẫu</h3>
          <p className="small muted">Các phần này chưa có form riêng, sửa được qua dữ liệu game. Xem trong JSON.</p>
          <div className="row">
            {kept.map(k => (
              <span key={k} className="chip">
                {k}
                <button type="button" className="link danger-text" onClick={() => setDef({ [k]: undefined } as Partial<EventDef>)}>
                  Bỏ
                </button>
              </span>
            ))}
          </div>
        </>
      )}

      {showJson && <JsonView value={built} maxHeight={360} />}

      {errors.length > 0 && (
        <div className="notice err def-errors">
          <ul>
            {errors.map(e => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {serverErrors.length > 0 && (
        <div className="notice err def-errors">
          <div>
            <b>Máy chủ từ chối:</b>
            <ul>
              {serverErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="row end">
        <button type="button" onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="primary" disabled={busy || errors.length > 0} onClick={onSave}>
          {busy ? 'Đang ghi' : 'Ghi vào KV'}
        </button>
      </div>
    </section>
  );
}

export function EventDefs() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tpl, setTpl] = useState(eventsData.events.find(e => e.id === 'tuan_ruong')?.id ?? eventsData.events[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [now] = useState(Date.now);

  useEffect(() => setServerErrors([]), [draft?.index, draft?.from]);

  const defs = live.data?.events?.defs ?? [];

  const startFrom = (tplId: string) => {
    const t = eventsData.events.find(e => e.id === tplId);
    if (!t) return;
    let id = `${t.id}_admin`;
    for (let n = 2; defs.some(x => x.id === id) || eventsData.events.some(x => x.id === id); n++) id = `${t.id}_admin${n}`;
    setDraft(fromTemplate(t, id, now));
  };

  // Đường dẫn #eventdefs/mau/<id mẫu> mở sẵn form tạo từ mẫu (gửi cho người khác, chụp màn).
  const loaded = !!live.data;
  useEffect(() => {
    const m = /^#eventdefs\/mau\/([a-z0-9_]+)/.exec(location.hash);
    if (loaded && m) {
      setTpl(m[1]!);
      startFrom(m[1]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const write = async (next: EventDef[], okText: string): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    setServerErrors([]);
    try {
      const body: LiveDefsBody = { defs: next };
      const v = await adminPut<LiveConfig>('/v1/admin/live/defs', body);
      live.setData(v);
      setNote({ kind: 'ok', text: okText });
      return true;
    } catch (e) {
      const n = errNotice(e);
      const msg = e instanceof Error ? e.message : String(e);
      setServerErrors(splitErrors(msg));
      setNote(n);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const def = build(draft);
    const next = draft.index < 0 ? [...defs, def] : defs.map((d, i) => (i === draft.index ? def : d));
    const ok = await confirm({
      title: draft.index < 0 ? 'Tạo sự kiện admin' : 'Sửa sự kiện admin',
      lines: [
        `${def.id}: ${fmtTime(Date.parse(def.start!))} tới ${fmtTime(Date.parse(def.end!))}`,
        draft.index >= 0 && defs[draft.index]?.id !== def.id ? `Đổi id từ ${defs[draft.index]?.id}: người chơi mất tiến độ của lượt cũ.` : '',
        'Game nhận lịch mới khi người chơi tải lại /v1/live.'
      ].filter(Boolean),
      okText: 'Ghi'
    });
    if (!ok) return;
    if (await write(next, `Đã ghi sự kiện ${def.id}.`)) setDraft(null);
  };

  const remove = async (i: number) => {
    const d = defs[i]!;
    const st = status(d, now);
    const ok = await confirm({
      title: `Xóa sự kiện ${d.id}`,
      lines: [st.text === 'đang chạy' ? 'Sự kiện đang chạy: người chơi mất thẻ và mốc chưa nhận.' : `Trạng thái: ${st.text}.`],
      okText: 'Xóa',
      danger: true
    });
    if (!ok) return;
    await write(
      defs.filter((_, j) => j !== i),
      `Đã xóa ${d.id}.`
    );
  };

  const duplicate = (i: number) => {
    const d = defs[i]!;
    let id = `${d.id}_2`;
    for (let n = 2; defs.some(x => x.id === id) || eventsData.events.some(x => x.id === id); n++) id = `${d.id}_${n}`;
    setDraft({ ...toDraft({ ...d, id }, -1), from: d.id });
  };

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;

  const others = draft ? defs.filter((_, i) => i !== draft.index) : defs;

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Sự kiện admin tạo (live:events.defs)</h2>
            <small className="muted">
              Sự kiện có ngày bắt đầu, kết thúc, chạy không cần deploy. Chỉ dùng được luật điểm, tăng thưởng và cửa hàng mà core đã hỗ trợ.
            </small>
          </div>
          <button type="button" onClick={live.reload}>
            Tải lại
          </button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Thời gian (giờ VN)</th>
                <th>Nội dung</th>
                <th>Ảnh</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {defs.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    Chưa có sự kiện admin nào.
                  </td>
                </tr>
              )}
              {defs.map((d, i) => {
                const st = status(d, now);
                return (
                  <tr key={`${d.id}-${i}`} className={draft?.index === i ? 'changed' : ''}>
                    <td>
                      <div>{eventName(d.id, d)}</div>
                      <div className="mono small muted">{d.id}</div>
                      <span className={`tag ${st.cls}`}>{st.text}</span>
                      <span className="tag">{KINDS.find(k => k.id === d.kind)?.name ?? d.kind}</span>
                    </td>
                    <td className="nowrap">
                      {fmtTime(Date.parse(d.start ?? ''))}
                      <br />
                      {fmtTime(Date.parse(d.end ?? ''))}
                    </td>
                    <td className="small">
                      {d.points && (
                        <div>
                          {d.points.rules.length} luật điểm, {d.points.milestones.length} mốc
                          {d.points.milestones.at(-1) && (
                            <>
                              , mốc cuối <RewardLine value={d.points.milestones.at(-1)!.reward} />
                            </>
                          )}
                        </div>
                      )}
                      {d.game && (
                        <div>
                          Mỗi ngày {d.game.turns.daily} lượt, {d.game.big.length} thưởng lớn
                        </div>
                      )}
                      {d.boosts?.length ? <div>{d.boosts.map(b => BOOST_KINDS.find(k => k.id === b.kind)?.name ?? b.kind).join(', ')}</div> : null}
                      {d.shop && <div>Cửa hàng {d.shop.goods.length} món</div>}
                      {d.login && <div>Đăng nhập {d.login.length} ngày</div>}
                    </td>
                    <td className="small">
                      {d.art ? <span className="mono">{d.art}</span> : <span className="muted">không ảnh</span>}
                      {d.art && !ART_KEYS.has(`${d.art}_tall`) && <div className="warn-text">thiếu _tall</div>}
                    </td>
                    <td className="nowrap">
                      <button type="button" className="link" onClick={() => setDraft(toDraft(d, i))}>
                        Sửa
                      </button>{' '}
                      <button type="button" className="link" onClick={() => duplicate(i)}>
                        Nhân bản
                      </button>{' '}
                      <button type="button" className="link danger-text" disabled={busy} onClick={() => void remove(i)}>
                        Xóa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row">
          <select value={tpl} onChange={e => setTpl(e.target.value)} aria-label="Sự kiện mẫu">
            {eventsData.events.map(d => (
              <option key={d.id} value={d.id}>
                {eventName(d.id)} ({d.id}, {d.holiday ? 'lễ' : d.gameOf ? 'trò chơi lễ' : isRepeatWeekly(d) ? 'mọi tuần' : isWeeklyEvent(d) ? 'vòng tuần' : 'cố định'})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="primary"
            onClick={() => startFrom(tpl)}
          >
            Tạo từ mẫu
          </button>
          {GAME_TEMPLATES.map(t => (
            <button key={t.id} type="button" onClick={() => startFrom(t.id)} data-testid={`eventdefs-tpl-${t.kind}`}>
              {KINDS.find(k => k.id === t.kind)?.name}
            </button>
          ))}
        </div>
        <Notice value={note} onClose={() => setNote(null)} />
      </section>
      {draft && (
        <Editor
          draft={draft}
          others={others}
          busy={busy}
          serverErrors={serverErrors}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => {
            setDraft(null);
            setServerErrors([]);
          }}
        />
      )}
    </div>
  );
}

