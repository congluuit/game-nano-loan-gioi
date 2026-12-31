// Live-ops: áp lịch sự kiện trong KV `live:events` (cron ghi theo tuần, admin sửa tay)
// lên nội dung game, để PlayerActor và client cùng thấy một lịch mà không cần deploy. Hàm thuần: trả GameContent mới (không sửa
// bản vào), live null thì trả nguyên bản.
// Luật áp (applyLiveEvents):
//   - live null, không có manual (bản cron ghi, trùng lịch trong data) hoặc hỏng: trả nguyên bản.
//   - manual (admin đặt tay cho tuần live.week): danh sách là lịch chính thức của tuần đó.
//       * Sự kiện có trong danh sách chạy đúng [startAt, endAt): sự kiện cố định đổi start, end; sự kiện tuần thêm một bản sao
//         cố định cùng id (vòng xoay các tuần khác không đổi).
//       * Ô vòng xoay của tuần live.week bị bỏ: sự kiện tuần của tuần đó chỉ chạy khi có trong danh sách.
//       * Sự kiện cố định không có trong danh sách mà lượt chạy chạm tuần live.week thì tắt (start bằng end).
//   - Khóa lượt của core là `<id>@<ngày game của startAt>`: giữ startAt của lượt đang chạy thì tiến độ còn, đổi startAt là lượt mới.
// Cron chỉ giữ bản manual trong đúng tuần đó (apps/api cron/run.ts), sang tuần sau lịch quay về data.
// Banners (đè lịch Banner Tuần) và off (tắt sự kiện tuần theo tuần) áp cả khi manual không bật, chép vào
// content.gacha.weekly.overrides và content.events.off; cron giữ hai trường này qua các lần ghi lại.
// Seasons (đè chủ đề mùa) chép vào content.season.overrides, holidaysOff bỏ bản lễ khỏi content.events.events; áp cả khi
// manual không bật, trước bản manual (bản lễ đã tắt thì manual không bật lại được).
// Defs (sự kiện admin tạo, qua validateLiveDefs) thêm vào content.events.events trước bản manual, áp cả khi manual không
// bật; manual có until giữ lịch đặt tay tới hết tuần until (mọi tuần từ week tới until đều theo danh sách). Bản sao đặt tay của sự
// kiện tuần bỏ repeat, from; sự kiện lớp cố định (repeat weekly) có trong danh sách thì bản gốc tắt ở các tuần đó (events.off) để chỉ
// còn bản sao, activeEvents khử trùng theo id.
// Release (đè ngày ra mắt, khóa `<loại>:<id>`, ISO có múi giờ) chép vào content.release.overrides;
// patches (sửa thưởng lượt sắp chạy) áp sau cùng qua applyLivePatches của live-review.ts (bản hỏng bỏ qua). Cả hai áp cả khi
// manual không bật.
import { ALL_SHOPS, EVENT_DROP_TARGETS, EVENT_GAME_KINDS, EVENT_TEXT_MAX, eventGameErrors, gameDayStart } from '@nxt/data';
import type { EventBoost, EventDef, EventKind } from '@nxt/data';
import type { GameContent } from './ctx';
import { GAME_EVENTS } from './events';
import { applyLivePatches } from './live-review';
import { withLiveRelease } from './release';
import type { LiveEvents } from './net-admin';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
/** Vòng xoay được trải ra đủ chừng này tuần để chỉ bỏ đúng một tuần (lặp lại sau khoảng 10 năm). */
const ROTATION_HORIZON_WEEKS = 520;
/** Id không có sự kiện nào: core gặp ô này thì tuần đó không có sự kiện tuần. */
const NO_EVENT = '';

const LIVE_WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Mốc ms bắt đầu ngày game day (YYYY-MM-DD) theo giờ reset; hỏng thì NaN. Khớp dayStart của reducers/events.ts. */
function dayStartOf(day: string, content: GameContent): number {
  if (!LIVE_WEEK_RE.test(day)) return NaN;
  return gameDayStart(day, content.economy.daily);
}

const iso = (ms: number): string => new Date(ms).toISOString();

const EVENT_KINDS: readonly EventKind[] = ['points', 'milestone', 'shop', 'login', 'double', ...EVENT_GAME_KINDS];
const DEF_ID_RE = /^[a-z0-9_]{1,48}$/;
/** ISO có múi giờ (Z hay +07:00), như start, end trong events.json. */
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
/** Số sự kiện admin tạo tối đa trong live:events.defs. */
export const LIVE_MAX_DEFS = 40;
/** Bản manual có until giữ tối đa chừng này tuần kể từ tuần week. */
const MANUAL_MAX_WEEKS = 26;

const isPosInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * Kiểm danh sách sự kiện admin tạo (LiveEvents.defs) trên content (nội dung đang chạy, chưa gồm defs).
 * Mỗi sự kiện: id gồm chữ thường, số, gạch dưới, chưa có trong content.events.events, không trùng trong danh sách; kind hợp lệ; có
 * start, end ISO có múi giờ, end sau start; không có repeat, from, schedule, launch, holiday, weeklyBanner (lịch tương đối, lớp
 * tuần, bản lễ cần code và deploy); luật điểm là GameEventType có thật (GAME_EVENTS), điểm nguyên dương; mốc tăng dần, thưởng là
 * vật phẩm có thật số nguyên dương; tướng, banner, cửa hàng, tính năng có thật; boost đúng loại và số; board, boss đủ trường;
 * artKeys có thì art phải có cả `<art>` và `<art>_tall`; text (chữ hiện trong game, tùy chọn) là { name, desc? } với name không rỗng
 * tối đa EVENT_TEXT_MAX.name ký tự, desc tối đa EVENT_TEXT_MAX.desc, không ký tự điều khiển, không khóa lạ. Trả danh sách lỗi
 * tiếng Việt (rỗng là hợp lệ). Server dùng ở
 * PUT /v1/admin/live/defs; applyLiveEvents chỉ nhận bản không lỗi.
 */
export function validateLiveDefs(defs: readonly EventDef[], content: GameContent, artKeys?: ReadonlySet<string>): string[] {
  if (!Array.isArray(defs)) return ['defs phải là mảng'];
  const errs: string[] = [];
  if (defs.length > LIVE_MAX_DEFS) errs.push(`Tối đa ${LIVE_MAX_DEFS} sự kiện admin tạo`);
  const known = new Set(content.events.events.map(e => e.id));
  const seen = new Set<string>();
  const withPoints = new Set(content.events.events.filter(e => e.points).map(e => e.id));
  for (const d of defs as readonly unknown[]) if (isObj(d) && typeof d['id'] === 'string' && isObj(d['points'])) withPoints.add(d['id']);
  for (const raw of defs as readonly unknown[]) {
    if (!isObj(raw)) { errs.push('Mỗi sự kiện phải là object'); continue; }
    const id = typeof raw['id'] === 'string' ? raw['id'] : '';
    const name = id || '(không id)';
    if (!DEF_ID_RE.test(id)) errs.push(`${name}: id chỉ gồm chữ thường, số, gạch dưới, tối đa 48 ký tự`);
    if (known.has(id)) errs.push(`${name}: id đã có trong dữ liệu game`);
    if (seen.has(id)) errs.push(`${name}: trùng id trong danh sách`);
    seen.add(id);
    for (const m of defErrors(raw as unknown as EventDef, content, withPoints, artKeys)) errs.push(`${name}: ${m}`);
  }
  return errs;
}

const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/** Lỗi của EventDef.text (chữ admin nhập cho sự kiện admin tạo). */
function textErrors(t: unknown): string[] {
  if (!isObj(t)) return ['text phải là { name, desc? }'];
  const errs: string[] = [];
  for (const k of Object.keys(t)) if (k !== 'name' && k !== 'desc') errs.push(`text không nhận trường ${k}`);
  const name = t['name'];
  if (typeof name !== 'string' || !name.trim()) errs.push('text.name (tên hiện trong game) không được trống');
  else if (name.trim().length > EVENT_TEXT_MAX.name) errs.push(`text.name tối đa ${EVENT_TEXT_MAX.name} ký tự`);
  else if (CONTROL_RE.test(name)) errs.push('text.name có ký tự điều khiển');
  const desc = t['desc'];
  if (desc !== undefined) {
    if (typeof desc !== 'string') errs.push('text.desc phải là chuỗi');
    else if (desc.trim().length > EVENT_TEXT_MAX.desc) errs.push(`text.desc tối đa ${EVENT_TEXT_MAX.desc} ký tự`);
    else if (CONTROL_RE.test(desc)) errs.push('text.desc có ký tự điều khiển');
  }
  return errs;
}

/** Lỗi của một sự kiện admin tạo (không gồm id), xem validateLiveDefs. */
function defErrors(def: EventDef, content: GameContent, withPoints: ReadonlySet<string>, artKeys?: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  const raw = def as unknown as Record<string, unknown>;
  const items = content.items;
  const heroes = content.sim.heroes;
  const shops = new Set(content.shops.shops.map(s => s.id));
  const badReward = (r: unknown): boolean =>
    !Array.isArray(r) || r.some(x => !isObj(x) || typeof x['item'] !== 'string' || !items[x['item']] || !isPosInt(x['qty']));
  const badFilter = (f: unknown): boolean =>
    f !== undefined && (!isObj(f) || Object.values(f).some(v => typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean'));
  const isEvent = (e: unknown) => typeof e === 'string' && (GAME_EVENTS as readonly string[]).includes(e);

  if (!EVENT_KINDS.includes(def.kind)) errs.push(`kind lạ ${String(def.kind)}`);
  const start = typeof def.start === 'string' && ISO_RE.test(def.start) ? Date.parse(def.start) : NaN;
  const end = typeof def.end === 'string' && ISO_RE.test(def.end) ? Date.parse(def.end) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end)) errs.push('start, end phải là mốc ISO có múi giờ (2026-11-20T05:00:00+07:00)');
  else if (!(start < end)) errs.push('end phải sau start');
  for (const k of ['repeat', 'from', 'schedule', 'launch', 'holiday', 'gameOf', 'weeklyBanner'] as const) {
    if (raw[k] !== undefined) errs.push(`không nhận trường ${k} (sự kiện admin tạo là sự kiện cố định có start, end)`);
  }
  if (def.art !== undefined) {
    if (typeof def.art !== 'string' || !def.art) errs.push('art phải là chuỗi');
    else if (artKeys && (!artKeys.has(def.art) || !artKeys.has(`${def.art}_tall`))) errs.push(`chưa có ảnh ${def.art} và ${def.art}_tall`);
  }
  if (raw['text'] !== undefined) errs.push(...textErrors(raw['text']));
  if (def.feature !== undefined && !content.unlocks.features.some(f => f.id === def.feature)) errs.push(`không có tính năng ${String(def.feature)}`);
  if (def.hero !== undefined && !heroes[def.hero]) errs.push(`không có tướng ${String(def.hero)}`);
  if (def.banner !== undefined && !content.gacha.banners.some(b => b.id === def.banner)) errs.push(`không có banner ${String(def.banner)}`);
  if (def.serverOnly !== undefined && typeof def.serverOnly !== 'boolean') errs.push('serverOnly phải là true hay false');
  const parts = ['points', 'login', 'shop', 'boosts', 'chain', 'board', 'boss', 'game'] as const;
  if (!parts.some(k => raw[k] !== undefined)) errs.push('không có phần nào (points, login, shop, boosts, chain, board, boss, game)');
  errs.push(...eventGameErrors(def, i => !!items[i]));
  for (const r of def.game?.turns?.rules ?? []) if (!isEvent(r?.event) || badFilter(r?.filter)) errs.push(`luật lượt chơi có loại sự kiện lạ ${String(r?.event)}`);

  if (def.points !== undefined) {
    const p: unknown = def.points;
    if (!isObj(p) || !Array.isArray(p['rules']) || !Array.isArray(p['milestones'])) errs.push('points cần rules và milestones');
    else {
      if (def.points.rules.length === 0) errs.push('points thiếu luật');
      for (const r of def.points.rules as readonly unknown[]) {
        if (!isObj(r) || !isEvent(r['event'])) errs.push(`luật điểm có loại sự kiện lạ ${String(isObj(r) ? r['event'] : r)}`);
        else if (!isPosInt(r['points'])) errs.push(`luật ${String(r['event'])}: points phải nguyên dương`);
        else if (badFilter(r['filter'])) errs.push(`luật ${String(r['event'])}: filter hỏng`);
      }
      if (def.points.milestones.length === 0) errs.push('points thiếu mốc');
      let last = 0;
      for (const m of def.points.milestones as readonly unknown[]) {
        if (!isObj(m) || !isPosInt(m['at']) || m['at'] <= last) { errs.push('mốc điểm phải nguyên dương và tăng dần'); continue; }
        const at = m['at'];
        last = at;
        const pick = m['pick'];
        if (badReward(m['reward'])) errs.push(`mốc ${at}: thưởng hỏng`);
        else if ((m['reward'] as unknown[]).length === 0 && !(Array.isArray(pick) && pick.length > 0)) errs.push(`mốc ${at}: không có thưởng`);
        if (m['featuredShards'] !== undefined) errs.push(`mốc ${at}: không nhận featuredShards`);
        if (pick !== undefined && (!Array.isArray(pick) || pick.length === 0 || pick.some(h => typeof h !== 'string' || !heroes[h]))) errs.push(`mốc ${at}: danh sách chọn tướng hỏng`);
      }
    }
  }
  if (def.login !== undefined) {
    if (!Array.isArray(def.login) || def.login.length === 0) errs.push('login phải là mảng ô thưởng');
    else def.login.forEach((r, i) => { if (badReward(r) || r.length === 0) errs.push(`ô đăng nhập ${i + 1} hỏng`); });
  }
  if (def.shop !== undefined) {
    const sh: unknown = def.shop;
    if (!isObj(sh) || typeof sh['currency'] !== 'string' || !items[sh['currency']] || !Array.isArray(sh['goods'])) errs.push('shop cần currency là vật phẩm có thật và goods');
    else {
      const goods = new Set<string>();
      for (const g of sh['goods'] as unknown[]) {
        if (!isObj(g) || typeof g['id'] !== 'string' || !g['id']) { errs.push('món cửa hàng thiếu id'); continue; }
        const gid = g['id'];
        if (goods.has(gid)) errs.push(`trùng món ${gid}`);
        goods.add(gid);
        const empty = (x: unknown) => Array.isArray(x) && x.length === 0;
        if (badReward(g['reward']) || empty(g['reward']) || badReward(g['cost']) || empty(g['cost']) || !isPosInt(g['limit'])) errs.push(`món ${gid} hỏng`);
        if (g['featuredShards'] !== undefined) errs.push(`món ${gid}: không nhận featuredShards`);
      }
    }
    if (def.coinGold !== undefined && !(Number.isInteger(def.coinGold) && def.coinGold >= 0)) errs.push('coinGold phải nguyên không âm');
  } else if (def.coinGold !== undefined) errs.push('coinGold cần cửa hàng xu');
  if (def.boosts !== undefined) {
    if (!Array.isArray(def.boosts)) errs.push('boosts phải là mảng');
    else for (const b of def.boosts) errs.push(...boostErrors(b, content, shops, withPoints));
  }
  if (def.chain !== undefined) {
    const steps: unknown = isObj(def.chain) ? def.chain.steps : null;
    if (!Array.isArray(steps) || steps.length === 0) errs.push('chain cần steps');
    else steps.forEach((st: unknown, i) => {
      if (!isObj(st) || !isEvent(st['event']) || !isPosInt(st['target']) || badReward(st['reward']) || badFilter(st['filter']) || st['featuredShards'] !== undefined) {
        errs.push(`bước ${i + 1} hỏng`);
      }
    });
  }
  if (def.board !== undefined) {
    const list: unknown = isObj(def.board) ? def.board.rewards : null;
    if (!Array.isArray(list) || list.length === 0) errs.push('board cần rewards');
    else {
      let last = 0;
      for (const r of list as unknown[]) {
        if (!isObj(r) || !isPosInt(r['upTo']) || r['upTo'] <= last || badReward(r['reward']) || (r['reward'] as unknown[]).length === 0) {
          errs.push('board: hạng upTo phải tăng dần, thưởng hợp lệ');
          break;
        }
        last = r['upTo'];
      }
    }
    if (!def.points && def.kind !== 'ca_ngua') errs.push('board cần points (điểm vào bảng)');
  }
  if (def.boss !== undefined) {
    const bo: unknown = def.boss;
    if (!isObj(bo)) errs.push('boss phải là object');
    else {
      const team = bo['team'];
      if (!Array.isArray(team) || team.length === 0 || team.some(h => typeof h !== 'string' || !heroes[h])) errs.push('boss.team phải là danh sách tướng có thật');
      if (!isPosInt(bo['hp']) || !isPosInt(bo['fightsPerDay'])) errs.push('boss.hp, boss.fightsPerDay phải nguyên dương');
      const ppp = bo['pointsPerPct'];
      if (!(typeof ppp === 'number' && Number.isFinite(ppp) && ppp >= 0)) errs.push('boss.pointsPerPct phải không âm');
      const hm = bo['hpMult'];
      if (hm !== undefined && !(typeof hm === 'number' && hm >= 0.25 && hm <= 4)) errs.push('boss.hpMult phải trong 0,25 tới 4');
      const ms = bo['milestones'];
      let last = 0;
      for (const m of Array.isArray(ms) ? (ms as unknown[]) : [null]) {
        if (!isObj(m) || !isPosInt(m['pct']) || m['pct'] > 100 || m['pct'] <= last || badReward(m['reward'])) {
          errs.push('boss.milestones: pct 1 tới 100 tăng dần, thưởng hợp lệ');
          break;
        }
        last = m['pct'];
      }
    }
  }
  return errs;
}

/** Lỗi của một boost (loại có thật, số đúng miền). */
function boostErrors(b: EventBoost, content: GameContent, shops: ReadonlySet<string>, withPoints: ReadonlySet<string>): string[] {
  if (!isObj(b)) return ['boost phải là object'];
  const multOk = (m: unknown) => typeof m === 'number' && Number.isFinite(m) && m > 1 && m <= 10;
  const shopOk = (s: unknown) => typeof s === 'string' && (s === ALL_SHOPS || shops.has(s));
  switch (b.kind) {
    case 'drop':
      return EVENT_DROP_TARGETS.includes(b.target) && multOk(b.mult) ? [] : [`boost drop hỏng (đích ${String(b.target)}, mult lớn hơn 1, tối đa 10)`];
    case 'shop_discount':
      return shopOk(b.shop) && Number.isInteger(b.pct) && b.pct > 0 && b.pct < 100 ? [] : [`boost shop_discount hỏng (cửa hàng ${String(b.shop)}, pct 1 tới 99)`];
    case 'shop_free_refresh':
      return shopOk(b.shop) && isPosInt(b.count) ? [] : [`boost shop_free_refresh hỏng (cửa hàng ${String(b.shop)}, count nguyên dương)`];
    case 'puzzle_reward':
    case 'pet_nest':
      return multOk(b.mult) ? [] : [`boost ${b.kind}: mult lớn hơn 1, tối đa 10`];
    case 'formation':
      return typeof b.pct === 'number' && b.pct > 0 && b.pct <= 1 && (b.formation === undefined || content.sim.formations.some(f => f.id === b.formation))
        ? [] : ['boost formation hỏng (pct trong (0, 1], trận pháp có thật)'];
    case 'points_mult':
      return typeof b.event === 'string' && withPoints.has(b.event) && multOk(b.mult) ? [] : [`boost points_mult hỏng (sự kiện ${String(b.event)} phải có points)`];
    case 'shop_extra':
      return typeof b.shop === 'string' && shops.has(b.shop) && isPosInt(b.extra) && (b.good === undefined || typeof b.good === 'string') ? [] : ['boost shop_extra hỏng'];
    case 'currency_mult':
      return typeof b.item === 'string' && !!content.items[b.item] && multOk(b.mult) ? [] : [`boost currency_mult hỏng (vật phẩm ${String(b.item)}, mult lớn hơn 1)`];
    default:
      return [`boost lạ ${String((b as { kind?: unknown }).kind)}`];
  }
}

/**
 * Áp live:events lên content theo thứ tự: banners, off (applyLiveWeekly); seasons, holidaysOff (applyLiveSeasons); defs (
 * sự kiện admin tạo, áp cả khi manual không bật); bản manual (lịch đặt tay, có until thì giữ tới hết tuần until); release (
 * đè ngày ra mắt); cuối cùng patches (sửa thưởng theo lượt, xét trên lịch đã áp mọi thứ trên).
 */
export function applyLiveEvents(content: GameContent, live: LiveEvents | null): GameContent {
  const weekly = applyLiveWeekly(content, live);
  const manual = applyManual(applyLiveDefs(applyLiveSeasons(weekly, live), live), live);
  return applyLivePatches(withLiveRelease(manual, live), live);
}

/**
 * Thêm các sự kiện admin tạo (live.defs) qua validateLiveDefs vào cuối content.events.events; bản hỏng (hay trùng id với
 * bản trước nó) bỏ riêng bản đó. Không có bản hợp lệ thì trả nguyên.
 */
function applyLiveDefs(content: GameContent, live: LiveEvents | null): GameContent {
  if (!live || !Array.isArray(live.defs) || live.defs.length === 0) return content;
  let cur = content;
  for (const def of live.defs.slice(0, LIVE_MAX_DEFS)) {
    if (validateLiveDefs([def], cur).length > 0) continue;
    cur = { ...cur, events: { ...cur.events, events: [...cur.events.events, def] } };
  }
  return cur;
}

const SEASON_KEY_RE = /^[1-9]\d*$/;

/**
 * Seasons (đè chủ đề theo số mùa nội dung) chép vào content.season.overrides, chỉ giữ khóa số mùa từ 1 và id chủ đề có
 * trong content.season.themes; holidaysOff bỏ các bản lễ (EventDef có holiday) có id trong danh sách khỏi content.events.events.
 * Không có gì hợp lệ thì trả nguyên bản.
 */
function applyLiveSeasons(content: GameContent, live: LiveEvents | null): GameContent {
  if (!live) return content;
  let out = content;
  const seasons = live.seasons && typeof live.seasons === 'object' ? live.seasons : null;
  if (seasons) {
    const themes = new Set(out.season.themes.map(t => t.id));
    const overrides: Record<string, string> = {};
    for (const [n, id] of Object.entries(seasons)) if (SEASON_KEY_RE.test(n) && typeof id === 'string' && themes.has(id)) overrides[n] = id;
    if (Object.keys(overrides).length > 0) out = { ...out, season: { ...out.season, overrides } };
  }
  const off = Array.isArray(live.holidaysOff) ? new Set(live.holidaysOff.filter(id => typeof id === 'string')) : null;
  if (off && off.size > 0) {
    const events = out.events.events.filter(e => !(e.holiday && off.has(e.id)) && !(e.gameOf && off.has(e.gameOf)));
    if (events.length !== out.events.events.length) out = { ...out, events: { ...out.events, events } };
  }
  return out;
}

/** Banners, off của live:events vào lịch Banner Tuần và lịch sự kiện tuần. Không có gì thì trả nguyên bản. */
function applyLiveWeekly(content: GameContent, live: LiveEvents | null): GameContent {
  if (!live) return content;
  let out = content;
  const banners = live.banners && typeof live.banners === 'object' ? live.banners : null;
  if (banners && Object.keys(banners).length > 0 && out.gacha.weekly) {
    const overrides: Record<string, { ur: string; ssr: string }> = {};
    for (const [week, slot] of Object.entries(banners)) {
      if (!LIVE_WEEK_RE.test(week) || !slot || typeof slot.ur !== 'string' || typeof slot.ssr !== 'string') continue;
      if (!out.sim.heroes[slot.ur] || !out.sim.heroes[slot.ssr]) continue;
      overrides[week] = { ur: slot.ur, ssr: slot.ssr };
    }
    if (Object.keys(overrides).length > 0) out = { ...out, gacha: { ...out.gacha, weekly: { ...out.gacha.weekly, overrides } } };
  }
  const off = live.off && typeof live.off === 'object' ? live.off : null;
  if (off && Object.keys(off).length > 0) {
    const map: Record<string, string[]> = {};
    for (const [week, ids] of Object.entries(off)) {
      if (LIVE_WEEK_RE.test(week) && Array.isArray(ids)) map[week] = ids.filter(id => typeof id === 'string');
    }
    out = { ...out, events: { ...out.events, off: map } };
  }
  return out;
}

function applyManual(content: GameContent, live: LiveEvents | null): GameContent {
  if (!live || live.manual !== true || !Array.isArray(live.events)) return content;
  const d = content.events;
  const known = new Set(d.events.map(e => e.id));
  const listed = new Map<string, { startAt: number; endAt: number }>();
  for (const e of live.events) {
    if (!e || typeof e.id !== 'string' || !known.has(e.id) || listed.has(e.id)) continue;
    if (!Number.isFinite(e.startAt) || !Number.isFinite(e.endAt) || !(e.startAt < e.endAt)) continue;
    listed.set(e.id, { startAt: e.startAt, endAt: e.endAt });
  }

  const ws = typeof live.week === 'string' ? dayStartOf(live.week, content) : NaN;
  // Các tuần bản manual phủ: từ week tới tuần until (thứ Hai, không trước week, tối đa MANUAL_MAX_WEEKS tuần).
  const weeks: string[] = Number.isFinite(ws) ? [live.week] : [];
  if (weeks.length > 0 && typeof live.until === 'string' && LIVE_WEEK_RE.test(live.until)) {
    const span = Math.round((Date.parse(`${live.until}T00:00:00Z`) - Date.parse(`${live.week}T00:00:00Z`)) / WEEK_MS);
    for (let i = 1; i <= Math.min(span, MANUAL_MAX_WEEKS - 1); i++) {
      weeks.push(new Date(Date.parse(`${live.week}T00:00:00Z`) + i * WEEK_MS).toISOString().slice(0, 10));
    }
  }
  const we = ws + weeks.length * WEEK_MS;
  const events: EventDef[] = [];
  const clones: EventDef[] = [];
  const repeatListed: string[] = [];
  for (const def of d.events) {
    const slot = listed.get(def.id);
    if (def.start && def.end) {
      if (slot) events.push({ ...def, start: iso(slot.startAt), end: iso(slot.endAt) });
      else if (Date.parse(def.start) < we && ws < Date.parse(def.end)) events.push({ ...def, end: def.start });
      else events.push(def);
    } else {
      events.push(def);
      if (!slot) continue;
      // Bản sao cố định nằm sau mọi bản gốc: core tìm sự kiện tuần theo id gặp bản gốc trước, bản sao chỉ chạy như sự kiện cố định.
      // Bản sao bỏ repeat, from (giữ repeat thì bản sao chạy thêm như lớp cố định, activeEvents trả cùng id 2 tới 3 lần).
      const { repeat: _r, from: _f, ...rest } = def;
      clones.push({ ...rest, start: iso(slot.startAt), end: iso(slot.endAt) });
      if (def.repeat === 'weekly') repeatListed.push(def.id);
    }
  }

  let rotation = d.weekly.rotation;
  const len = rotation.length;
  if (weeks.length > 0 && len > 0) {
    const k0 = Math.round((Date.parse(`${live.week}T00:00:00Z`) - Date.parse(`${d.weekly.epoch}T00:00:00Z`)) / WEEK_MS);
    // Trải vòng xoay ra n tuần (bội của len) thì ô k % n vẫn là rotation[k % len] cho mọi tuần, chỉ đổi đúng ô của các tuần live.
    const n = len * Math.ceil(ROTATION_HORIZON_WEEKS / len);
    const out = Array.from({ length: n }, (_, i) => rotation[i % len]!);
    let changed = false;
    for (let i = 0; i < weeks.length; i++) {
      if (k0 + i < 0) continue;
      out[(k0 + i) % n] = NO_EVENT;
      changed = true;
    }
    if (changed) rotation = out;
  }

  // Lớp cố định có trong danh sách: bản gốc tắt ở các tuần bản manual phủ, chỉ còn bản sao chạy theo giờ đặt tay.
  let off = d.off;
  if (repeatListed.length > 0) {
    off = { ...(d.off ?? {}) };
    for (const w of weeks) off[w] = [...new Set([...(off[w] ?? []), ...repeatListed])];
  }

  return { ...content, events: { ...d, weekly: { ...d.weekly, rotation }, events: [...events, ...clones], ...(off ? { off } : {}) } };
}
