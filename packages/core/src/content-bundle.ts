// Nội dung đọc theo KV. Bundle là { version, publishedAt, schema, coldHash, files } do
// scripts/publish-content.ts gom từ packages/data/src và ghi KV; server (apps/api content-live.ts) và client
// (apps/game net/content.ts) cùng gọi applyContentBundle để thay nền của defaultContent().
// Luật nhận bundle (checkContentBundle), hai bên cùng một build thì cùng nhận hay cùng bỏ:
//   - đúng hình dạng, schema bằng CONTENT_SCHEMA của code, đủ mọi file nóng (HOT_CONTENT_FILES của @nxt/data);
//   - coldHash (băm phần file nguội) bằng băm phần nguội của bản đóng gói: file nguội đổi thì phải deploy mới dùng được.
// Nhận thì phần nóng của GameContent dựng từ bundle (contentFromFiles), phần nguội giữ nguyên bản đóng gói (giống hệt vì băm
// khớp). Bỏ thì dùng bản đóng gói. activeContentVersion() là version đang dùng: version bundle khi nhận, version bản đóng gói
// (cùng cách băm) khi không. Client gửi version này kèm lệnh, server khác version thì trả mã content_stale (net.ts).
import {
  builtinContentFiles, CONTENT_SCHEMA, expandHolidayGames, expandHolidays, HOLIDAY_YEARS, HOT_CONTENT_FILES
} from '@nxt/data';
import type {
  AchievementDef, ArtifactData, ChestDef, CodesData, CompanyTaskDef, EventsData, HolidaysData, LoginData, MailData, PassData, ProductData, QuestData,
  SeasonData, ShopData, VipData
} from '@nxt/data';
import type { GameContent } from './ctx';
import { builtinContent, setContentBase } from './content';
import { hashString, stableStringify } from './net';

export interface ContentBundle {
  /** Băm ổn định của files (contentVersionOf). */
  version: string;
  publishedAt: number;
  /** CONTENT_SCHEMA của bản code lúc publish. Bundle cũ không có trường này thì không dùng. */
  schema?: number;
  /** Băm phần file nguội (coldHashOf). */
  coldHash?: string;
  files: Record<string, unknown>;
}

/** Version của một bộ file: băm ổn định, publishedAt không tính vào. */
export function contentVersionOf(files: Readonly<Record<string, unknown>>): string {
  return hashString(stableStringify(files));
}

const HOT = new Set(HOT_CONTENT_FILES);

/** Băm phần file nguội (mọi file không nằm trong HOT_CONTENT_FILES). */
export function coldHashOf(files: Readonly<Record<string, unknown>>): string {
  const cold: Record<string, unknown> = {};
  for (const k of Object.keys(files)) if (!HOT.has(k)) cold[k] = files[k];
  return hashString(stableStringify(cold));
}

/** Dựng bundle từ bộ file (publish-content và test dùng). */
export function makeContentBundle(files: Record<string, unknown>, publishedAt: number): ContentBundle {
  return { version: contentVersionOf(files), publishedAt, schema: CONTENT_SCHEMA, coldHash: coldHashOf(files), files };
}

let builtinVersion: string | null = null;
let builtinCold: string | null = null;

/** Version của bản đóng gói (tính một lần mỗi isolate, khoảng 15 ms). */
export function builtinContentVersion(): string {
  return (builtinVersion ??= contentVersionOf(builtinContentFiles));
}

function builtinColdHash(): string {
  return (builtinCold ??= coldHashOf(builtinContentFiles));
}

export type BundleReject = 'shape' | 'schema' | 'missing' | 'cold';
export type BundleCheck = { ok: true; bundle: ContentBundle } | { ok: false; reason: BundleReject; files?: string[] };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Bundle có dùng được với code này không (luật ở đầu file). */
export function checkContentBundle(raw: unknown): BundleCheck {
  if (!isObj(raw) || typeof raw['version'] !== 'string' || !raw['version'] || !isObj(raw['files'])) return { ok: false, reason: 'shape' };
  const b = raw as unknown as ContentBundle;
  if (b.schema !== CONTENT_SCHEMA) return { ok: false, reason: 'schema' };
  const missing = HOT_CONTENT_FILES.filter(f => b.files[f] === undefined);
  if (missing.length) return { ok: false, reason: 'missing', files: missing };
  if (typeof b.coldHash !== 'string' || b.coldHash !== builtinColdHash()) return { ok: false, reason: 'cold' };
  return { ok: true, bundle: b };
}

/** File nguội của files khác bản đóng gói (publish-content in ra để biết bản nào cần deploy). */
export function coldFilesChanged(files: Readonly<Record<string, unknown>>): string[] {
  const keys = new Set([...Object.keys(files), ...Object.keys(builtinContentFiles)]);
  return [...keys].filter(k => !HOT.has(k) && stableStringify(files[k]) !== stableStringify(builtinContentFiles[k])).sort();
}

/**
 * GameContent dựng từ bộ file của bundle: phần nóng đọc từ files (cùng cách dựng với các module của @nxt/data), phần nguội lấy
 * của bản đóng gói. files phải qua checkContentBundle trước. Dựng từ chính builtinContentFiles thì bằng builtinContent().
 */
export function contentFromFiles(files: Readonly<Record<string, unknown>>): GameContent {
  const b = builtinContent();
  const f = <T>(name: string): T => files[name] as T;
  const events = f<EventsData>('events.json');
  return {
    ...b,
    // items.ts: chests theo id.
    chests: Object.fromEntries(f<ChestDef[]>('chests.json').map(c => [c.id, c])),
    // quests.ts: quests.json cộng thành tựu và Việc Công Ty.
    quests: {
      ...f<Pick<QuestData, 'activity' | 'weekly' | 'daily'>>('quests.json'),
      achievements: f<{ achievements: AchievementDef[] }>('achievements.json').achievements,
      company: f<{ tasks: CompanyTaskDef[] }>('company_tasks.json').tasks
    },
    login: f<LoginData>('login.json'),
    mail: f<MailData>('mail.json'),
    codes: f<CodesData>('codes.json'),
    shops: f<ShopData>('shops.json'),
    artifacts: f<ArtifactData>('artifacts.json'),
    // events.ts: events.json cộng bản trải của lễ hằng năm.
    events: { ...events, events: [...events.events, ...expandHolidays(f<HolidaysData>('holidays.json'), HOLIDAY_YEARS[0], HOLIDAY_YEARS[1]), ...expandHolidayGames(f<HolidaysData>('holidays.json'), HOLIDAY_YEARS[0], HOLIDAY_YEARS[1])] },
    products: f<ProductData>('products.json'),
    vip: f<VipData>('vip.json'),
    pass: f<PassData>('pass.json'),
    season: f<SeasonData>('season.json')
  };
}

export interface ContentSwitch {
  /** Version đang dùng sau lần đổi. */
  version: string;
  /** Đã dùng bundle (false là bản đóng gói). */
  adopted: boolean;
  /** Lý do bỏ bundle (khi có bundle mà không dùng). */
  reason?: BundleReject;
}

let active: string | null = null;

/**
 * Dùng bundle cho defaultContent() (null là về bản đóng gói). Bundle không qua checkContentBundle thì cũng về bản đóng gói.
 * Bundle trùng bản đóng gói thì dùng thẳng bản đóng gói.
 */
export function applyContentBundle(raw: ContentBundle | null): ContentSwitch {
  if (raw) {
    const chk = checkContentBundle(raw);
    if (chk.ok) {
      const v = chk.bundle.version;
      if (v !== active) setContentBase(v === builtinContentVersion() ? null : contentFromFiles(chk.bundle.files));
      active = v;
      return { version: v, adopted: true };
    }
    setContentBase(null);
    active = builtinContentVersion();
    return { version: active, adopted: false, reason: chk.reason };
  }
  setContentBase(null);
  active = builtinContentVersion();
  return { version: active, adopted: false };
}

/** Version nội dung đang dùng (chưa gọi applyContentBundle thì là bản đóng gói). */
export function activeContentVersion(): string {
  return active ?? builtinContentVersion();
}
