// Admin soát sự kiện tự chạy và sửa thưởng lượt sắp chạy. Hàm thuần, server (route admin) và trang admin
// dùng chung.
// Lượt (run) là khóa sửa: sự kiện cố định và bản lễ theo id (`tet_2027`, sự kiện admin tạo cũng vậy); sự kiện tuần (ô vòng xoay, lớp
// cố định repeat weekly) theo `<id>@<thứ Hai>` như khóa lượt của activeEvents. Lượt theo nhân vật (schedule account, Tân Thủ) không
// sửa được (mỗi người một lượt).
// Bản sửa (EventPatch) chỉ thay thưởng: mảng thay nguyên mảng gốc theo chỉ số, độ dài phải bằng gốc; món cửa hàng theo id món
// (reward, cost, limit). Vật phẩm phải có thật, số lượng nguyên dương; thưởng rỗng chỉ được khi gốc có phần khác bù (mốc có pick hay
// featuredShards, món có featuredShards). Không đổi luật điểm, ngày, boss, kind.
// Cách áp (applyLivePatches, applyLiveEvents gọi sau cùng): sự kiện cố định thay def cùng id; sự kiện tuần thì tắt bản gốc ở đúng tuần
// đó (events.off) và thêm một bản sao cố định [thứ Hai, thứ Hai sau) mang thưởng mới, cùng id nên khóa lượt `<id>@<thứ Hai>` giữ
// nguyên (tiến độ không mất); bản sao bỏ repeat, from như bản sao của lịch đặt tay (applyManual). Bản hỏng bỏ qua cả bản.
// upcomingLive: mọi thứ tự chạy trong [now, now + days ngày]: lượt lễ, sự kiện cố định, ô vòng tuần và lớp mọi tuần, Banner Tuần
// (`banner:<thứ Hai>`), nội dung hẹn giờ tới ngày ra mắt (`<loại>:<id>`). Nên truyền content đã áp live (applyLiveEvents) để thấy lịch
// đặt tay, tắt lễ; hàm tự chép live.release vào content (áp hai lần như một).
import { isWeeklyEvent } from '@nxt/data';
import type { EventDef, Reward } from '@nxt/data';
import type { GameContent } from './ctx';
import type { EventPatch, LiveEvents, UpcomingLiveItem } from './net-admin';
import { activeEvents } from './reducers/events';
import { dayKey } from './reducers/daily';
import { weekKey } from './reducers/progression';
import { addWeeks, weeklyBannerWeek, weekStartAt } from './reducers/weekly';
import { contentReleaseAt, releaseKeys, releaseLabel, withLiveRelease } from './release';

const DAY_MS = 24 * 3_600_000;
/** Khóa lượt sự kiện tuần. */
const WEEK_RUN_RE = /^([a-z0-9_]+)@(\d{4}-\d{2}-\d{2})$/;
const PATCH_FIELDS: readonly (keyof EventPatch)[] = ['login', 'milestones', 'shop', 'bossMilestones', 'boardRewards'];
const GOOD_FIELDS = ['reward', 'cost', 'limit'] as const;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isPosInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
const iso = (ms: number): string => new Date(ms).toISOString();

/** Lượt có thể sửa: def là bản đang chạy lượt đó (sự kiện tuần gốc, bản sao, hay sự kiện cố định), weekly là khóa `<id>@<thứ Hai>`. */
export interface LiveRunTarget {
  def: EventDef;
  run: string;
  weekly: boolean;
  startAt: number;
  endAt: number;
}

/**
 * Tìm lượt run trong lịch của content: `<id>@<thứ Hai>` là lượt tuần có trong lịch tuần đó (activeEvents lúc đầu tuần, đã xét vòng
 * xoay, lớp mọi tuần, events.off, ra mắt UR); khóa khác là sự kiện cố định có start, end hợp lệ cùng id. null khi không có.
 */
export function liveRunOf(content: GameContent, run: string): LiveRunTarget | null {
  if (typeof run !== 'string' || run.length === 0) return null;
  const m = WEEK_RUN_RE.exec(run);
  if (m) {
    const startAt = weekStartAt(m[2]!, content);
    if (!Number.isFinite(startAt)) return null;
    const r = activeEvents(startAt, content).find(x => x.run === run && x.startAt === startAt);
    return r ? { def: r.def, run, weekly: true, startAt: r.startAt, endAt: r.endAt } : null;
  }
  const def = content.events.events.find(e => e.id === run && e.start && e.end && !e.schedule);
  if (!def) return null;
  const startAt = Date.parse(def.start!);
  const endAt = Date.parse(def.end!);
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || !(startAt < endAt)) return null;
  return { def, run, weekly: false, startAt, endAt };
}

/** Lỗi của một phần thưởng (rỗng là hợp lệ). allowEmpty: gốc có phần khác bù nên được để rỗng. */
function rewardErrors(r: unknown, content: GameContent, allowEmpty: boolean): string[] {
  if (!Array.isArray(r)) return ['thưởng phải là mảng'];
  if (r.length === 0 && !allowEmpty) return ['thưởng không được rỗng'];
  const errs: string[] = [];
  for (const x of r as unknown[]) {
    if (!isObj(x) || typeof x['item'] !== 'string') { errs.push('mỗi dòng thưởng cần item và qty'); continue; }
    const item = x['item'];
    if (!content.items[item]) errs.push(`không có vật phẩm ${item}`);
    if (!isPosInt(x['qty'])) errs.push(`số lượng ${item} phải là số nguyên dương`);
  }
  return errs;
}

/** Kiểm một mảng thưởng thay theo chỉ số: cùng độ dài với gốc, từng phần thưởng hợp lệ. */
function listErrors(label: string, list: unknown, orig: readonly unknown[] | undefined, content: GameContent, allowEmptyAt: (i: number) => boolean): string[] {
  if (!orig) return [`lượt này không có ${label}`];
  if (!Array.isArray(list)) return [`${label} phải là mảng`];
  if (list.length !== orig.length) return [`${label} phải có đúng ${orig.length} phần (nhận ${list.length}), không thêm bớt`];
  const errs: string[] = [];
  list.forEach((r, i) => { for (const e of rewardErrors(r, content, allowEmptyAt(i))) errs.push(`${label} thứ ${i + 1}: ${e}`); });
  return errs;
}

/**
 * Kiểm một bản sửa thưởng cho lượt run trên content: lượt có thật (không phải lượt theo nhân vật), chỉ các trường thưởng, độ dài mảng
 * khớp gốc, vật phẩm có thật, số nguyên dương. Có now (route admin truyền) thì lượt đã bắt đầu bị từ chối; applyLiveEvents không truyền
 * now (bản sửa đã lưu vẫn áp suốt lượt). Trả danh sách lỗi tiếng Việt, rỗng là hợp lệ.
 */
export function validateLivePatch(run: string, patch: EventPatch, content: GameContent, now?: number): string[] {
  if (!isObj(patch)) return ['Bản sửa phải là object'];
  const raw = patch as Record<string, unknown>;
  const errs: string[] = [];
  for (const k of Object.keys(raw)) {
    if (!(PATCH_FIELDS as readonly string[]).includes(k)) errs.push(`Không sửa được trường ${k} (chỉ ${PATCH_FIELDS.join(', ')})`);
  }
  const fields = PATCH_FIELDS.filter(k => raw[k] !== undefined);
  if (fields.length === 0 && errs.length === 0) errs.push('Bản sửa không có phần nào');
  const t = liveRunOf(content, run);
  if (!t) return [...errs, `Không có lượt ${String(run)} (sự kiện cố định theo id, sự kiện tuần theo <id>@<thứ Hai>)`];
  if (now !== undefined && t.startAt <= now) errs.push('Lượt đã bắt đầu, không sửa được nữa');
  const def = t.def;

  if (raw['login'] !== undefined) errs.push(...listErrors('ô đăng nhập', raw['login'], def.login, content, () => false));
  if (raw['milestones'] !== undefined) {
    const ms = def.points?.milestones;
    errs.push(...listErrors('mốc điểm', raw['milestones'], ms, content, i => !!(ms?.[i]?.pick?.length || ms?.[i]?.featuredShards)));
  }
  if (raw['bossMilestones'] !== undefined) errs.push(...listErrors('mốc máu Boss Sự Kiện', raw['bossMilestones'], def.boss?.milestones, content, () => true));
  if (raw['boardRewards'] !== undefined) errs.push(...listErrors('hạng Đua Top', raw['boardRewards'], def.board?.rewards, content, () => false));
  const shop = raw['shop'];
  if (shop !== undefined) {
    if (!def.shop) errs.push('lượt này không có cửa hàng xu');
    else if (!isObj(shop)) errs.push('shop phải là object theo id món');
    else {
      for (const [gid, g] of Object.entries(shop)) {
        const good = def.shop.goods.find(x => x.id === gid);
        if (!good) { errs.push(`cửa hàng không có món ${gid}`); continue; }
        if (!isObj(g)) { errs.push(`món ${gid} phải là object`); continue; }
        const keys = Object.keys(g);
        for (const k of keys) if (!(GOOD_FIELDS as readonly string[]).includes(k)) errs.push(`món ${gid}: không sửa được ${k} (chỉ reward, cost, limit)`);
        if (keys.length === 0) errs.push(`món ${gid}: không có gì để sửa`);
        if (g['reward'] !== undefined) for (const e of rewardErrors(g['reward'], content, !!good.featuredShards)) errs.push(`món ${gid}, thưởng: ${e}`);
        if (g['cost'] !== undefined) for (const e of rewardErrors(g['cost'], content, false)) errs.push(`món ${gid}, giá: ${e}`);
        if (g['limit'] !== undefined && !isPosInt(g['limit'])) errs.push(`món ${gid}: giới hạn phải là số nguyên dương`);
      }
    }
  }
  return errs;
}

const copyReward = (r: Reward): Reward => r.map(x => ({ item: x.item, qty: x.qty }));

/** def mang thưởng của bản sửa (đã kiểm). Phần không ghi giữ nguyên. */
function patchDef(def: EventDef, patch: EventPatch): EventDef {
  const out: EventDef = { ...def };
  if (patch.login && def.login) out.login = patch.login.map(copyReward);
  if (patch.milestones && def.points) {
    out.points = { ...def.points, milestones: def.points.milestones.map((m, i) => ({ ...m, reward: copyReward(patch.milestones![i]!) })) };
  }
  if (patch.shop && def.shop) {
    out.shop = {
      ...def.shop,
      goods: def.shop.goods.map(g => {
        const p = patch.shop![g.id];
        if (!p) return g;
        return { ...g, ...(p.reward ? { reward: copyReward(p.reward) } : {}), ...(p.cost ? { cost: copyReward(p.cost) } : {}), ...(p.limit !== undefined ? { limit: p.limit } : {}) };
      })
    };
  }
  if (patch.bossMilestones && def.boss) {
    out.boss = { ...def.boss, milestones: def.boss.milestones.map((m, i) => ({ ...m, reward: copyReward(patch.bossMilestones![i]!) })) };
  }
  if (patch.boardRewards && def.board) {
    out.board = { ...def.board, rewards: def.board.rewards.map((r, i) => ({ ...r, reward: copyReward(patch.boardRewards![i]!) })) };
  }
  return out;
}

/**
 * Áp các bản sửa thưởng (live.patches) lên content.events.events theo lượt; bản hỏng (validateLivePatch có lỗi, không xét đã bắt đầu)
 * bỏ qua. Sự kiện cố định: thay mọi def cố định cùng id. Sự kiện tuần: tắt bản gốc tuần đó, thêm bản sao cố định mang thưởng mới. Gọi
 * trong applyLiveEvents. Không có bản hợp lệ thì trả nguyên.
 */
export function applyLivePatches(content: GameContent, live: LiveEvents | null): GameContent {
  const patches = live && isObj(live.patches) ? live.patches : null;
  if (!patches) return content;
  let cur = content;
  for (const [run, patch] of Object.entries(patches)) {
    if (validateLivePatch(run, patch, cur).length > 0) continue;
    const t = liveRunOf(cur, run)!;
    const d = cur.events;
    if (t.def.start && t.def.end) {
      // Sự kiện cố định (hay bản sao đã cố định của lượt tuần): thay đúng các def đó.
      const same = (e: EventDef) => (t.weekly ? e === t.def : e.id === t.def.id && !!e.start && !!e.end && !e.schedule);
      cur = { ...cur, events: { ...d, events: d.events.map(e => (same(e) ? patchDef(e, patch) : e)) } };
      continue;
    }
    const week = run.slice(t.def.id.length + 1);
    const { repeat: _r, from: _f, ...rest } = patchDef(t.def, patch);
    const clone: EventDef = { ...rest, start: iso(t.startAt), end: iso(t.endAt) };
    const off = { ...(d.off ?? {}) };
    off[week] = [...new Set([...(off[week] ?? []), t.def.id])];
    cur = { ...cur, events: { ...d, off, events: [...d.events, clone] } };
  }
  return cur;
}

// Danh sách sắp chạy

/** Tóm tắt thưởng chính của sự kiện, chữ ngắn tiếng Việt. */
function eventSummary(def: EventDef): string {
  const parts: string[] = [];
  if (def.login?.length) parts.push(`${def.login.length} ô đăng nhập`);
  if (def.points?.milestones.length) parts.push(`${def.points.milestones.length} mốc điểm`);
  if (def.shop) parts.push(`cửa hàng ${def.shop.goods.length} món`);
  if (def.chain?.steps.length) parts.push(`${def.chain.steps.length} bước Nhập Môn`);
  if (def.boss) parts.push('Boss Sự Kiện');
  if (def.board) parts.push('Đua Top');
  if (def.boosts?.length) parts.push(`${def.boosts.length} tăng thưởng`);
  return parts.length > 0 ? parts.join(', ') : 'Không có thưởng';
}

function releaseSummary(content: GameContent, kind: 'hero' | 'chapter' | 'skin' | 'product', id: string): string {
  const name = releaseLabel(content, kind, id);
  switch (kind) {
    case 'hero': return `Ra mắt tướng ${name}`;
    case 'chapter': return `Mở ${name}`;
    case 'skin': return `Mở bán trang phục ${name}`;
    case 'product': return `Mở bán gói ${name}`;
  }
}

/**
 * Mọi thứ tự chạy trong days ngày tính từ now (startAt trong [now, now + days ngày]): lượt lễ, sự kiện cố định, ô vòng tuần và lớp
 * mọi tuần, Banner Tuần, nội dung hẹn giờ tới ngày ra mắt. Sắp theo startAt rồi key; kèm patched, reviewed từ live.
 */
export function upcomingLive(content: GameContent, live: LiveEvents | null, now: number, days = 7): UpcomingLiveItem[] {
  const c = withLiveRelease(content, live);
  const span = Math.max(0, Math.min(Number.isFinite(days) ? days : 7, 366)) * DAY_MS;
  const end = now + span;
  const inside = (t: number) => Number.isFinite(t) && t >= now && t <= end;
  const out = new Map<string, UpcomingLiveItem>();
  const put = (item: Omit<UpcomingLiveItem, 'patched' | 'reviewed'>) => {
    if (out.has(item.key)) return;
    const reviewed = live?.reviews?.[item.key];
    out.set(item.key, { ...item, patched: !!live?.patches?.[item.key], ...(reviewed ? { reviewed: { by: reviewed.by, at: reviewed.at } } : {}) });
  };

  // Sự kiện tuần (ô vòng xoay, lớp mọi tuần) và Banner Tuần, theo từng thứ Hai trong khoảng.
  const firstWeek = weekKey(now, c.economy.daily);
  for (let i = 0; ; i++) {
    const week = addWeeks(firstWeek, i);
    const ws = weekStartAt(week, c);
    if (!Number.isFinite(ws) || ws > end) break;
    if (ws < now) continue;
    for (const r of activeEvents(ws, c)) {
      if (r.startAt !== ws || !isWeeklyEvent(r.def)) continue;
      put({ key: r.run, kind: 'weekly', id: r.def.id, startAt: r.startAt, endAt: r.endAt, summary: eventSummary(r.def) });
    }
    const b = weeklyBannerWeek(week, c);
    if (b) {
      const ur = c.sim.heroes[b.ur]?.name ?? b.ur;
      const ssr = c.sim.heroes[b.ssr]?.name ?? b.ssr;
      put({ key: `banner:${week}`, kind: 'banner', id: week, startAt: b.startAt, endAt: b.endAt, summary: `Banner Tuần: UR ${ur}, SSR ${ssr}${b.overridden ? ' (admin đè)' : ''}` });
    }
  }

  // Sự kiện cố định, bản lễ; bản sao cố định của lượt tuần (lịch đặt tay, bản sửa) giữ khóa `<id>@<thứ Hai>`.
  const weeklyIds = new Set(c.events.events.filter(isWeeklyEvent).map(e => e.id));
  for (const def of c.events.events) {
    if (!def.start || !def.end || def.schedule) continue;
    const startAt = Date.parse(def.start);
    const endAt = Date.parse(def.end);
    if (!inside(startAt) || !(startAt < endAt)) continue;
    const clone = weeklyIds.has(def.id);
    const key = clone ? `${def.id}@${dayKey(startAt, c.economy.daily)}` : def.id;
    put({ key, kind: clone ? 'weekly' : def.holiday ? 'holiday' : 'event', id: def.id, startAt, endAt, summary: eventSummary(def) });
  }

  // Nội dung hẹn giờ.
  for (const { kind, id } of releaseKeys(c)) {
    const at = contentReleaseAt(c, kind, id);
    if (at === null || !inside(at)) continue;
    put({ key: `${kind}:${id}`, kind: 'release', id, startAt: at, summary: releaseSummary(c, kind, id) });
  }

  return [...out.values()].sort((a, b) => a.startAt - b.startAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

