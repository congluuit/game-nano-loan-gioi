// Sự kiện và live-ops: số liệu ở events.json, chữ ở text/events.vi.json.
// Lịch: sự kiện tuần (không có start, end) chạy theo vòng weekly, tuần game thứ k kể từ epoch (thứ Hai) chạy rotation[k % độ dài];
// sự kiện cố định có start, end ISO. Mỗi sự kiện ghép các phần: points (điểm tích lũy nghe bus sự kiện của @nxt/core, mốc thưởng),
// login (đăng nhập sự kiện, mỗi ngày game một ô), shop (cửa hàng sự kiện bằng xu), boosts (tăng thưởng của chế độ khác).
// Logic (sự kiện đang chạy, tiến độ, nhận mốc, mua, tăng thưởng) ở @nxt/core reducers/events.ts. Về sau dữ liệu này nằm trong KV.
import type { ItemId, Reward } from './items';
import type { FeatureId } from './unlocks';
import eventsJson from './events.json';
import { eventGameErrors, holidayGameTextKey } from './event_games';
import type { EventGame, EventGameKind } from './event_games';
import { expandHolidayGames, expandHolidays, HOLIDAY_YEARS, holidaysData } from './holidays';
import eventsTextJson from './text/events.vi.json';

/** Khung hiện ở màn Sự kiện (EventCard chọn bố cục theo kind). */
export type EventKind = 'points' | 'milestone' | 'shop' | 'login' | 'double' | EventGameKind;

/** Một luật cộng điểm: mỗi GameEvent loại event (khớp filter như QuestCond) cộng points x n. */
export interface EventPointRule {
  /** GameEventType của @nxt/core (test core soát loại có thật). */
  event: string;
  filter?: Readonly<Record<string, string | number | boolean>>;
  points: number;
}

/** Mốc điểm: đủ at điểm thì nhận reward; có pick thì người chơi chọn thêm 1 tướng trong danh sách (đã có thì ra mảnh như gacha trùng). */
export interface EventMilestone {
  at: number;
  reward: Reward;
  pick?: string[];
  /**
   * Thêm chừng này mảnh của UR nổi bật Banner Tuần trong tuần của lượt chạy (EventDef.weeklyBanner). Tướng lấy theo lịch
   * banner lúc nhận, không chép cứng vào sự kiện.
   */
  featuredShards?: number;
}

/** Một món ở cửa hàng sự kiện: limit lượt mỗi lượt chạy sự kiện. */
export interface EventGood {
  id: string;
  reward: Reward;
  cost: Reward;
  limit: number;
  /** Như EventMilestone.featuredShards, mỗi lượt đổi thêm chừng này mảnh UR nổi bật của tuần. reward có thể rỗng khi có trường này. */
  featuredShards?: number;
}

/**
 * Chỗ nhận tăng rơi của boost drop. idle_equip là trang bị rơi khi nhận treo máy. Tower (thưởng tầng
 * tháp chính và Tháp Phe), boss (thưởng lượt Săn Boss), expedition (thưởng nhận Công Tác).
 */
export type EventDropTarget = 'dungeon' | 'elite' | 'idle_equip' | 'chest' | 'tower' | 'boss' | 'expedition';

export const EVENT_DROP_TARGETS: readonly EventDropTarget[] = ['dungeon', 'elite', 'idle_equip', 'chest', 'tower', 'boss', 'expedition'];

/** Tăng thưởng của chế độ khác trong lúc sự kiện chạy. Core đọc qua eventDropMult, eventShopDiscount, eventFreeRefresh, eventPuzzleMult. */
export type EventBoost =
  | { kind: 'drop'; target: EventDropTarget; mult: number }
  /**
   * maxSaved (Thứ Sáu Đen): trần kim cương mỗi người tiết kiệm được nhờ boost này trong một lượt sự kiện; quá trần thì món giá
   * kim cương về giá không có boost này (các giảm giá khác vẫn áp). Không ghi là không giới hạn.
   */
  | { kind: 'shop_discount'; shop: string; pct: number; maxSaved?: number }
  | { kind: 'shop_free_refresh'; shop: string; count: number }
  | { kind: 'puzzle_reward'; mult: number }
  /** Điểm của sự kiện event (points.rules) nhân mult trong lúc boost chạy (Tuần Chiêu Mộ nhân đôi Tích Quay). */
  | { kind: 'points_mult'; event: string; mult: number }
  /** Cửa hàng shop thêm extra lượt mua mỗi kỳ cho món good (không ghi good là mọi món có giới hạn). Tuần Chiêu Mộ cho Quầy Phù. */
  | { kind: 'shop_extra'; shop: string; good?: string; extra: number }
  /** Tiền item (Danh Vọng xu_dautruong, Gạch Cổng xu_thuthanh..) nhận từ mọi nguồn trong lúc boost chạy nhân mult (làm tròn xuống). */
  | { kind: 'currency_mult'; item: ItemId; mult: number }
  /** Ổ Linh Thú sinh Linh Thực nhân mult cho phần giờ nằm trong lượt boost (Tuần Linh Thú). */
  | { kind: 'pet_nest'; mult: number }
  /**
   * Tuần Trận Pháp: trận pháp formation (không ghi là xoay theo tuần của lượt) mạnh thêm pct phần thưởng chỉ số trong
   * trận PvE (core reducers/events-formation.ts dựng luật stat vào BattleInput theo giờ mở phiên).
   */
  | { kind: 'formation'; pct: number; formation?: string };
/** shop_discount, shop_free_refresh có shop là ALL_SHOPS thì áp mọi cửa hàng (Thứ Sáu Đen). */
export const ALL_SHOPS = '*';

export interface EventDef {
  id: string;
  kind: EventKind;
  /** Khóa ảnh banner trong public/ui/events/manifest.json (art-events); chưa có thì EventCard vẽ nền chữ. */
  art?: string;
  /** Mốc bắt đầu, kết thúc ISO có múi giờ. Không ghi là sự kiện tuần (phải nằm trong weekly.rotation, hoặc có repeat). */
  start?: string;
  end?: string;
  /**
   * Lớp cố định của vòng tuần: 'weekly' là chạy mọi tuần từ weekly.epoch, thứ Hai tới thứ Hai sau, song song
   * với ô vòng xoay; không nằm trong weekly.rotation, không có start, end. Khóa lượt `<id>@<thứ Hai>` như sự kiện tuần.
   */
  repeat?: 'weekly';
  /** Thứ Hai (YYYY-MM-DD) đầu tiên lớp cố định chạy; không ghi là từ weekly.epoch. Bốn sự kiện tuần chạy cùng Banner Tuần. */
  from?: string;
  /** Điểm chỉ server cộng (Tích Nạp đếm topup_gems, chỉ phát khi ctx.system). Màn Sự kiện ẩn khi không có server. */
  serverOnly?: boolean;
  /** Mốc, món featuredShards lấy UR nổi bật của Banner Tuần trong tuần của lượt chạy. */
  weeklyBanner?: boolean;
  /** Tính năng phải mở (mặc định eventsData.feature). */
  feature?: FeatureId;
  /** Sự kiện ra mắt tướng: tướng nổi bật và banner giới hạn đi kèm (nút Đi tới mở Chiêu Mộ). */
  hero?: string;
  banner?: string;
  points?: { rules: EventPointRule[]; milestones: EventMilestone[] };
  /** Quà đăng nhập sự kiện: ô thứ i nhận ở ngày game thứ i có vào game trong lúc sự kiện chạy (không cần liên tục). */
  login?: Reward[];
  shop?: { currency: ItemId; goods: EventGood[] };
  boosts?: EventBoost[];
  /** Bản trải của lễ hằng năm (holidays.ts expandHolidays), id lễ (text, art, lịch admin theo id này). */
  holiday?: string;
  /** Trò chơi của kind loto, ca_ngua, ghep_tranh. */
  game?: EventGame;
  /** Sự kiện trò chơi đi kèm bản lễ này (`<lễ>_<năm>`), admin tắt lễ thì tắt theo. */
  gameOf?: string;
  /** Xu cửa hàng (shop.currency) dư khi lượt hết quá graceDays tự đổi coinGold vàng mỗi xu qua thư (xu lễ). */
  coinGold?: number;
  /**
   * Sự kiện ra mắt UR (đi với repeat weekly, weeklyBanner): chỉ chạy ở tuần UR nổi bật Banner Tuần lên banner lần đầu
   * (tính theo lịch có đè), tướng của lượt là UR nổi bật tuần đó (eventFeaturedUr).
   */
  launch?: boolean;
  /** Chuỗi nhiệm vụ Nhập Môn: các bước làm tuần tự, bước i mở khi đã nhận bước i - 1 (lệnh event_claim có step). */
  chain?: { steps: EventChainStep[] };
  /**
   * Tân Thủ: lịch theo nhân vật, không theo lịch chung. kind 'account': chạy từ 05:00 ngày game của
   * state.profile.createdAt trong days ngày; khóa lượt `<id>@<ngày game bắt đầu>`. Không có start, end, repeat, không vào vòng xoay.
   * Core trả lượt này ở activeEventsFor(state, now, content) (activeEvents không có state nên không thấy).
   */
  schedule?: { kind: 'account'; days: number };
  /**
   * Đua Top: điểm sự kiện (points) vào bảng xếp hạng riêng của lượt, id bảng eventBoardId(id, run).
   * Hết lượt thì cron chốt và gửi thư thưởng theo hạng như online/boards.json (rewards: upTo hạng, reward).
   */
  board?: { rewards: { upTo: number; reward: Reward }[] };
  /**
   * Boss Sự Kiện: boss máu chung cả máy chủ trong lượt. team là đội boss (id tướng hay quái trong content.sim.heroes,
   * cấp theo bậc ải của người đánh như Săn Boss), hp là máu chung ngày đầu (server nhân theo số người đánh hôm trước),
   * fightsPerDay lượt mỗi ngày game, pointsPerPct điểm sự kiện mỗi 1% máu tối đa của boss bào được trong lượt, milestones thưởng khi
   * máu chung cả máy chủ đã mất pct phần trăm (mỗi người nhận một lần mỗi mốc bằng event_boss_claim).
   */
  boss?: {
    team: string[]; hp: number; fightsPerDay: number; pointsPerPct: number; milestones: { pct: number; reward: Reward }[];
    /**
     * Stunt Gỡ Quảng Cáo: 'points' là máu chung không trừ theo sát thương đánh boss mà theo tổng điểm sự kiện
     * cả cụm (mỗi điểm một biển); server cộng phần điểm tăng của mỗi người vào máu mất. Không ghi là 'damage'.
     */
    shared?: 'damage' | 'points';
    /**
     * Nhân máu riêng của con đầu đội (không ghi là 1): đội boss không hồi máu, không đỡ đòn như Noel thì một lượt bào quá sâu, máu
     * chung và điểm lệch thiết kế. Không đụng hp (máu chung).
     */
    hpMult?: number;
  };
  /**
   * Stunt mùa: chủ đề giao diện client bật trong lúc lượt chạy (EVENT_THEMES), như "hoi_chiem_app" của
   * Gỡ Quảng Cáo 18 tới. Chỉ sự kiện cố định (có start, end). Client đọc lượt đang chạy có theme để
   * đổi giao diện, người chơi tắt được trong Cài đặt; không đổi luật, không đổi luồng nạp.
   */
  theme?: EventTheme;
  /**
   * Số của stunt, chỉ ở sự kiện có theme. dismiss là thưởng mỗi lần bấm "Để sau" ở hộp
   * thoại Thông Báo Cập Nhật (lệnh stunt_dismiss), nhận tối đa dismissDaily lần mỗi ngày game trong lượt. apology là thư xin lỗi gửi
   * một lần khi lượt hết cho người có điểm trong lượt (đã góp gỡ biển): mail là khóa chữ trong text/mail.vi.json, reward là quà kèm.
   */
  stunt?: StuntDef;
  /**
   * Chữ hiện trong game của sự kiện admin tạo (live:events.defs, chưa có chữ trong text/events.vi.json): tên và một câu mô tả ngắn.
   * eventTextOf(id, def) chỉ dùng khi text/events.vi.json không có chữ cho id. Core kiểm ở validateLiveDefs (EVENT_TEXT_MAX).
   */
  text?: { name: string; desc?: string };
}

/** Độ dài tối đa tên, mô tả của EventDef.text (sự kiện admin tạo). */
export const EVENT_TEXT_MAX = { name: 40, desc: 140 } as const;

/** Số của stunt (EventDef.stunt). */
export interface StuntDef {
  dismiss: Reward;
  dismissDaily: number;
  apology: { mail: string; reward: Reward };
}

/** Chủ đề giao diện stunt có thật (EventDef.theme). hoi_chiem_app: Hội chiếm app, giao diện "quảng cáo láo". */
export const EVENT_THEMES = ['hoi_chiem_app'] as const;
export type EventTheme = (typeof EVENT_THEMES)[number];

/** Chủ đề giao diện stunt của các lượt đang chạy tại now (rỗng là giao diện thường). Hàm thuần cho client và server. */
export function eventThemesAt(now: number, d: EventsData = eventsData): EventTheme[] {
  const out: EventTheme[] = [];
  for (const e of d.events) {
    if (!e.theme || !e.start || !e.end) continue;
    if (now >= Date.parse(e.start) && now < Date.parse(e.end) && !out.includes(e.theme)) out.push(e.theme);
  }
  return out;
}

/** Id bảng xếp hạng của lượt sự kiện có board (SeasonLeaderboard, online/boards.json không cần khai riêng). */
export const eventBoardId = (eventId: string, run: string): string => `ev:${eventId}@${run.split('@')[1] ?? run}`;

/** Một bước Nhập Môn: đếm GameEvent như EventPointRule (n cộng dồn) tới target thì nhận reward (cộng featuredShards mảnh UR của lượt). */
export interface EventChainStep {
  event: string;
  filter?: Readonly<Record<string, string | number | boolean>>;
  target: number;
  reward: Reward;
  featuredShards?: number;
  /** Nút Đi tới (id màn của game như quests goto). */
  goto?: string;
}

export interface EventsData {
  feature: FeatureId;
  /** Vòng sự kiện tuần: epoch là thứ Hai (YYYY-MM-DD, ngày game) của tuần chạy rotation[0]. */
  weekly: { epoch: string; rotation: string[] };
  /**
   * Xu tuần (item, chỉ có từ lớp cố định) dư khi sang tuần mới tự đổi ra vàng, mỗi xu được gold vàng.
   * Core giữ state.eventWeek để biết đã quy đổi tuần nào.
   */
  weeklyCoin?: { item: ItemId; gold: number };
  /** Tỷ lệ đổi tiền nạp sang n của sự kiện bus topup_gems (kim cương nạp quy đổi = floor(giá VND / vndPerGem)). */
  topupVndPerGem?: number;
  /**
   * Sự kiện lớp cố định bị admin tắt theo tuần (khóa thứ Hai YYYY-MM-DD, giá trị danh sách id). Không ghi trong JSON:
   * applyLiveEvents của core chép từ live:events.
   */
  off?: Record<string, string[]>;
  /** Số ngày giữ tiến độ sau khi lượt chạy hết (màn hình còn hiện để nhận mốc đã đạt), quá thì core dọn khỏi state.events. */
  graceDays: number;
  events: EventDef[];
}

const baseEvents = eventsJson as unknown as EventsData;
/** events.json cộng bản trải của lễ hằng năm (holidays.ts). */
export const eventsData: EventsData = {
  ...baseEvents,
  events: [...baseEvents.events, ...expandHolidays(holidaysData, HOLIDAY_YEARS[0], HOLIDAY_YEARS[1]), ...expandHolidayGames(holidaysData, HOLIDAY_YEARS[0], HOLIDAY_YEARS[1])]
};

export function eventById(id: string, d: EventsData = eventsData): EventDef | undefined {
  return d.events.find(e => e.id === id);
}

/** Sự kiện tuần (nằm trong vòng xoay hoặc lớp cố định repeat weekly, không có start, end). */
export const isWeeklyEvent = (e: EventDef): boolean => !e.start && !e.end;

/** Sự kiện lớp cố định của vòng tuần: chạy mọi tuần, không nằm trong vòng xoay. */
export const isRepeatWeekly = (e: EventDef): boolean => e.repeat === 'weekly';

export interface EventTextEntry {
  name: string;
  /** Câu giới thiệu ngắn, hài, hiện trên thẻ sự kiện. */
  desc: string;
  /** Tên xu của cửa hàng sự kiện (Bánh Chưng dịp Tết...); rỗng là dùng tên vật phẩm. */
  currency?: string;
  /** Câu đầu khối cửa hàng sự kiện (lễ hằng năm). */
  shop?: string;
  /** Chữ từng bước Nhập Môn (EventDef.chain) theo chỉ số bước; {hero} là tên UR của lượt. */
  steps?: string[];
  /** Tên gọi mốc điểm của sự kiện thay chữ "Mốc" (lễ Ông Táo: "Trang báo cáo {n}", {n} là số thứ tự mốc từ 1). */
  milestone?: string;
  /** Tên trận Boss Sự Kiện theo lễ (thay khối boss.title chung). */
  bossTitle?: string;
  /** Tên hiển thị theo lễ của tướng, quái trong đội Boss Sự Kiện (id -> tên), như "Tiểu Yêu Hóa Trang" dịp Halloween. */
  bossNames?: Record<string, string>;
}

export interface EventsText {
  title: string;
  intro: string;
  endsIn: string;
  startsIn: string;
  ended: string;
  points: string;
  claim: string;
  claimed: string;
  buy: string;
  soldOut: string;
  goTo: string;
  pick: string;
  loginDay: string;
  boosts: Record<EventBoost['kind'], string>;
  /** Đích của tăng thưởng rơi đồ (EventBoost drop target), nối sau câu boosts.drop. Thiếu thì hiện id. */
  boostTargets?: Record<string, string>;
  /** Chữ dấu son theo loại sự kiện khi banner chưa có ảnh. */
  kindSeal?: Partial<Record<EventKind, string>>;
  /** Tiêu đề khối cách lấy điểm. */
  rulesHead?: string;
  /** Tên việc cộng điểm theo loại GameEvent của luật. Thiếu thì hiện id. */
  rules?: Record<string, string>;
  /** Tên việc khi luật gacha_pulled lọc theo banner sự kiện. */
  ruleBanner?: string;
  /** Thẻ mờ sự kiện chưa mở tính năng, {label} là unlockLabel (Mở ở ải 75). */
  locked?: string;
  /** Khối Đua Top trong thẻ (title, rank "Hạng {rank}", reward "Thưởng hạng", empty khi chưa có điểm, offline khi không có server). */
  board?: { title: string; rank: string; reward: string; empty: string; offline: string };
  /** Khối Boss Sự Kiện (title, fight nút đánh, left "Còn {n} lượt", shared "Cả máy chủ đã bào {pct}%", milestone "Mốc {pct}%"). */
  boss?: { title: string; fight: string; left: string; shared: string; milestone: string };
  empty: string;
  events: Record<string, EventTextEntry>;
}

const eventsText = eventsTextJson as unknown as EventsText;

export function eventsTextOf(): EventsText {
  return eventsText;
}

/** Id lễ của bản trải (`<lễ>_<năm>` có holiday) theo id sự kiện, dựng một lần. */
let holidayOfId: Map<string, string> | null = null;

/** Khóa chữ của sự kiện: bản trải của lễ hằng năm dùng chữ của lễ (def.holiday), còn lại theo id. */
function textKeyOf(id: string): string {
  holidayOfId ??= new Map(eventsData.events.filter(e => e.holiday || e.gameOf).map(e => [e.id, e.holiday ?? holidayGameTextKey(e.id)]));
  const h = holidayOfId.get(id);
  return h && eventsText.events[h] ? h : id;
}

/**
 * Chữ của một sự kiện (bản lễ hằng năm lấy chữ theo def.holiday). Thiếu chữ trong text/events.vi.json thì chữ admin nhập
 * (def.text của sự kiện admin tạo, truyền def khi có), không có nữa thì lấy id làm tên.
 */
export function eventTextOf(id: string, def?: Pick<EventDef, 'text'> | null): EventTextEntry {
  const own = eventsText.events[textKeyOf(id)];
  if (own) return own;
  const name = typeof def?.text?.name === 'string' ? def.text.name.trim() : '';
  if (name) return { name, desc: typeof def?.text?.desc === 'string' ? def.text.desc.trim() : '' };
  return { name: id, desc: '' };
}

/**
 * Lỗi dữ liệu sự kiện (rỗng là hợp lệ). itemIds, heroIds, shopIds, bannerIds để soát tham chiếu. Loại GameEvent trong rules do
 * test của @nxt/core soát (data không biết danh sách).
 */
export function validateEvents(d: EventsData, itemIds: readonly string[], heroIds: readonly string[], shopIds: readonly string[], bannerIds: readonly string[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  const badReward = (r: Reward) => r.some(x => !itemIds.includes(x.item) || !(x.qty > 0));
  for (const e of d.events) {
    if (ids.has(e.id)) errs.push(`trùng sự kiện ${e.id}`);
    ids.add(e.id);
    if (!!e.start !== !!e.end) errs.push(`${e.id}: start và end phải cùng có hoặc cùng không`);
    if (e.start && e.end && !(Date.parse(e.start) < Date.parse(e.end))) errs.push(`${e.id}: start, end không hợp lệ`);
    if (e.repeat !== undefined && e.repeat !== 'weekly') errs.push(`${e.id}: repeat lạ ${String(e.repeat)}`);
    if (e.repeat && (e.start || e.end)) errs.push(`${e.id}: repeat weekly không có start, end`);
    if (e.repeat && d.weekly.rotation.includes(e.id)) errs.push(`${e.id}: repeat weekly không nằm trong weekly.rotation`);
    if (e.from !== undefined && (!e.repeat || !/^\d{4}-\d{2}-\d{2}$/.test(e.from) || new Date(`${e.from}T00:00:00Z`).getUTCDay() !== 1)) errs.push(`${e.id}: from phải là thứ Hai YYYY-MM-DD của sự kiện repeat`);
    if (!e.start && !e.repeat && !e.schedule && !d.weekly.rotation.includes(e.id)) errs.push(`${e.id}: sự kiện tuần phải nằm trong weekly.rotation`);
    if (e.schedule) {
      if (e.schedule.kind !== 'account' || !(Number.isInteger(e.schedule.days) && e.schedule.days >= 1 && e.schedule.days <= 31)) errs.push(`${e.id}: schedule hỏng`);
      if (e.start || e.end || e.repeat || d.weekly.rotation.includes(e.id)) errs.push(`${e.id}: schedule account không có start, end, repeat, không nằm trong vòng xoay`);
    }
    const featuredOk = (n: number | undefined) => n === undefined || (Number.isInteger(n) && n > 0);
    if (e.hero && !heroIds.includes(e.hero)) errs.push(`${e.id}: không có tướng ${e.hero}`);
    if (e.banner && !bannerIds.includes(e.banner)) errs.push(`${e.id}: không có banner ${e.banner}`);
    if (e.points) {
      if (e.points.rules.length === 0) errs.push(`${e.id}: points thiếu rules`);
      for (const r of e.points.rules) if (!(Number.isInteger(r.points) && r.points > 0)) errs.push(`${e.id}: luật ${r.event} points phải nguyên dương`);
      if (e.points.milestones.length === 0) errs.push(`${e.id}: points thiếu mốc`);
      let last = 0;
      for (const m of e.points.milestones) {
        if (!(Number.isInteger(m.at) && m.at > last)) errs.push(`${e.id}: mốc ${m.at} phải nguyên và tăng dần`);
        last = m.at;
        if (badReward(m.reward)) errs.push(`${e.id}: mốc ${m.at} có thưởng hỏng`);
        if (m.reward.length === 0 && !m.pick?.length && !m.featuredShards) errs.push(`${e.id}: mốc ${m.at} không có thưởng`);
        if (!featuredOk(m.featuredShards)) errs.push(`${e.id}: mốc ${m.at} featuredShards phải nguyên dương`);
        if (m.featuredShards && !e.weeklyBanner) errs.push(`${e.id}: mốc ${m.at} có featuredShards mà sự kiện không có weeklyBanner`);
        for (const h of m.pick ?? []) if (!heroIds.includes(h)) errs.push(`${e.id}: mốc ${m.at} chọn tướng lạ ${h}`);
      }
    }
    for (const [i, r] of (e.login ?? []).entries()) if (r.length === 0 || badReward(r)) errs.push(`${e.id}: ô đăng nhập ${i + 1} hỏng`);
    if (e.shop) {
      if (!itemIds.includes(e.shop.currency)) errs.push(`${e.id}: xu ${e.shop.currency} không có`);
      const goods = new Set<string>();
      for (const g of e.shop.goods) {
        if (goods.has(g.id)) errs.push(`${e.id}: trùng món ${g.id}`);
        goods.add(g.id);
        if (badReward(g.reward) || badReward(g.cost) || (g.reward.length === 0 && !g.featuredShards) || g.cost.length === 0 || !(Number.isInteger(g.limit) && g.limit >= 1)) errs.push(`${e.id}: món ${g.id} hỏng`);
        if (!featuredOk(g.featuredShards) || (g.featuredShards && !e.weeklyBanner)) errs.push(`${e.id}: món ${g.id} featuredShards hỏng`);
      }
    }
    for (const b of e.boosts ?? []) {
      if ((b.kind === 'drop' || b.kind === 'puzzle_reward') && !(b.mult > 1)) errs.push(`${e.id}: boost ${b.kind} mult phải lớn hơn 1`);
      if ((b.kind === 'shop_discount' || b.kind === 'shop_free_refresh') && b.shop !== ALL_SHOPS && !shopIds.includes(b.shop)) errs.push(`${e.id}: không có cửa hàng ${b.shop}`);
      if (b.kind === 'currency_mult' && (!itemIds.includes(b.item) || !(b.mult > 1))) errs.push(`${e.id}: boost currency_mult hỏng`);
      if (b.kind === 'pet_nest' && !(b.mult > 1)) errs.push(`${e.id}: boost pet_nest mult phải lớn hơn 1`);
      if (b.kind === 'formation' && !(b.pct > 0 && b.pct <= 1)) errs.push(`${e.id}: boost formation pct phải trong (0, 1]`);
      if (b.kind === 'shop_discount' && !(Number.isInteger(b.pct) && b.pct > 0 && b.pct < 100)) errs.push(`${e.id}: giảm giá ngoài 1 đến 99`);
      if (b.kind === 'shop_discount' && b.maxSaved !== undefined && !(Number.isInteger(b.maxSaved) && b.maxSaved > 0)) errs.push(`${e.id}: maxSaved phải là số nguyên dương`);
      if (b.kind === 'shop_free_refresh' && !(Number.isInteger(b.count) && b.count > 0)) errs.push(`${e.id}: số lần làm mới miễn phí phải nguyên dương`);
      if (b.kind === 'drop' && !EVENT_DROP_TARGETS.includes(b.target)) errs.push(`${e.id}: boost drop target lạ ${b.target}`);
      if (b.kind === 'points_mult' && (!(b.mult > 1) || !d.events.some(x => x.id === b.event && x.points))) errs.push(`${e.id}: boost points_mult hỏng`);
      if (b.kind === 'shop_extra' && (!shopIds.includes(b.shop) || !(Number.isInteger(b.extra) && b.extra > 0))) errs.push(`${e.id}: boost shop_extra hỏng`);
    }
    if (e.board) {
      if (!e.points && e.kind !== 'ca_ngua') errs.push(`${e.id}: board cần bảng điểm points`);
      if (e.board.rewards.length === 0) errs.push(`${e.id}: board thiếu thưởng hạng`);
      let up = 0;
      for (const r of e.board.rewards) {
        if (!(Number.isInteger(r.upTo) && r.upTo > up)) errs.push(`${e.id}: board upTo ${r.upTo} phải nguyên và tăng dần`);
        up = r.upTo;
        if (r.reward.length === 0 || badReward(r.reward)) errs.push(`${e.id}: board hạng tới ${r.upTo} có thưởng hỏng`);
      }
    }
    if (e.boss) {
      const b = e.boss;
      if (!e.points) errs.push(`${e.id}: boss cần bảng điểm points`);
      if (b.team.length === 0 || b.team.length > 5) errs.push(`${e.id}: boss team cần 1 đến 5 id`);
      if (!(Number.isInteger(b.hp) && b.hp > 0) || !(Number.isInteger(b.fightsPerDay) && b.fightsPerDay > 0) || !(Number.isInteger(b.pointsPerPct) && b.pointsPerPct > 0)) errs.push(`${e.id}: boss hp, fightsPerDay, pointsPerPct phải nguyên dương`);
      if (b.hpMult !== undefined && !(b.hpMult >= 0.25 && b.hpMult <= 4)) errs.push(`${e.id}: boss hpMult phải trong 0,25 đến 4`);
      if (b.milestones.length === 0) errs.push(`${e.id}: boss thiếu mốc máu chung`);
      if (b.shared !== undefined && b.shared !== 'damage' && b.shared !== 'points') errs.push(`${e.id}: boss shared lạ ${String(b.shared)}`);
      let pct = 0;
      for (const m of b.milestones) {
        if (!(m.pct > pct && m.pct <= 100)) errs.push(`${e.id}: mốc boss ${m.pct}% phải tăng dần, tối đa 100`);
        pct = m.pct;
        if (m.reward.length === 0 || badReward(m.reward)) errs.push(`${e.id}: mốc boss ${m.pct}% có thưởng hỏng`);
      }
    }
    if (e.coinGold !== undefined && (!e.shop || !(Number.isInteger(e.coinGold) && e.coinGold >= 0))) errs.push(`${e.id}: coinGold cần cửa hàng xu và số nguyên không âm`);
    if (e.theme !== undefined && (!(EVENT_THEMES as readonly string[]).includes(e.theme) || !e.start)) errs.push(`${e.id}: theme ${String(e.theme)} lạ hoặc sự kiện không cố định`);
    if (e.stunt) {
      const s = e.stunt;
      if (!e.theme) errs.push(`${e.id}: stunt chỉ ở sự kiện có theme`);
      if (!Array.isArray(s.dismiss) || s.dismiss.length === 0 || badReward(s.dismiss)) errs.push(`${e.id}: stunt dismiss hỏng`);
      if (!(Number.isInteger(s.dismissDaily) && s.dismissDaily >= 1 && s.dismissDaily <= 20)) errs.push(`${e.id}: stunt dismissDaily phải nguyên 1 đến 20`);
      if (!s.apology || typeof s.apology.mail !== 'string' || s.apology.mail.length === 0) errs.push(`${e.id}: stunt apology thiếu khóa thư`);
      else if (!Array.isArray(s.apology.reward) || badReward(s.apology.reward)) errs.push(`${e.id}: stunt apology có quà hỏng`);
    }
    errs.push(...eventGameErrors(e, i => itemIds.includes(i)).map(x => `${e.id}: ${x}`));
    if (!eventsText.events[e.holiday ?? (e.gameOf ? holidayGameTextKey(e.id) : e.id)] && !eventsText.events[e.id]) errs.push(`${e.id}: thiếu chữ trong text/events.vi.json`);
  }
  for (const id of d.weekly.rotation) {
    const e = eventById(id, d);
    if (!e) errs.push(`weekly.rotation: không có sự kiện ${id}`);
    else if (e.start) errs.push(`weekly.rotation: ${id} có start, end`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.weekly.epoch) || new Date(`${d.weekly.epoch}T00:00:00Z`).getUTCDay() !== 1) errs.push('weekly.epoch phải là thứ Hai YYYY-MM-DD');
  if (!(d.graceDays >= 0)) errs.push('graceDays âm');
  if (d.weeklyCoin && (!itemIds.includes(d.weeklyCoin.item) || !(d.weeklyCoin.gold >= 0))) errs.push('weeklyCoin hỏng');
  if (d.topupVndPerGem !== undefined && !(d.topupVndPerGem > 0)) errs.push('topupVndPerGem phải dương');
  return errs;
}
