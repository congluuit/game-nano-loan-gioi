// Giao thức đồng bộ client và server. Dùng chung ở apps/api (PlayerActor) và apps/game (net/sync.ts), nên
// băm state và vá state phải cho cùng kết quả ở cả hai phía: không đọc thứ tự khóa của object, không dùng API DOM hay Node.
import type { ApplyResult, Command, CommandResult } from './commands';
import type { BoardId } from '@nxt/data';
import type { PetInput, UnitInput } from '@nxt/sim';
import type { PlayerState } from './state';

/** Thân POST /v1/cmd. cmdId do client sinh (duy nhất mỗi lệnh), server gặp lại cmdId đã chạy thì trả lại kết quả cũ. */
export interface CmdRequest {
  cmdId: string;
  cmd: Command;
  /** stateHash của state client trước khi chạy lệnh. Lệch với server thì server trả state đầy đủ. */
  baseHash: string;
  /**
   * Cờ giả lập quảng cáo, thanh toán của store.dispatch. Server chỉ tin adWatched, purchased khi env cho phép (dev, staging).
   * adToken (ads): bằng chứng xem xong quảng cáo do server cấp (net-ads.ts), server kiểm rồi mới cho ctx.ad đúng.
   * Thanh toán thật không đi qua opts: server tự cấp sau webhook (net-iap.ts, net-payment.ts).
   */
  opts?: { adWatched?: boolean; purchased?: boolean; adToken?: string };
  /**
   * Version nội dung client đang dùng (activeContentVersion của content-bundle.ts). Khác version server đang dùng thì server không
   * chạy lệnh, trả code CONTENT_STALE kèm content là version của server. Client cũ không gửi thì server không so.
   */
  content?: string;
}

/** Mã lỗi của CmdResponse khi nội dung client khác server: client nạp nội dung của server rồi tải lại game, lệnh giữ trong hàng đợi. */
export const CONTENT_STALE = 'content_stale';
/** Câu báo người chơi khi gặp CONTENT_STALE. */
export const CONTENT_STALE_TEXT = 'Game vừa có cập nhật nội dung, tải lại nhé.';

/**
 * Mã lỗi khi luật trận của client khác server (SIM_VERSION của @nxt/sim): start_battle mang simVersion khác thì bị từ chối trước
 * khi trừ vé, vì trận đánh xong server chạy lại sẽ lệch và mất thưởng. Client báo người chơi cập nhật game.
 */
// Hàm so số (simOutdated, withSimVersion) nằm ở net-sim.ts: file này không import giá trị nào của @nxt/sim để scripts/content-version
// (vite.config nạp bằng Node) dùng được hashString, stableStringify.
export const SIM_OUTDATED = 'sim_outdated';
/** Câu báo người chơi khi gặp SIM_OUTDATED. */
export const SIM_OUTDATED_TEXT = 'Game đã có bản mới. Cập nhật để đánh tiếp nhé.';

/** Kết quả lệnh gửi về client: không kèm state (state đi bằng patch hoặc state đầy đủ). */
export type CmdResult = CommandResult;

export type CmdResponse =
  | {
      ok: true;
      cmdId: string;
      result: CmdResult;
      /** stateHash của state server sau lệnh. */
      hash: string;
      /** Giờ server lúc chạy lệnh: client chỉnh lệch đồng hồ. */
      serverNow?: number;
      /** Có khi baseHash khớp: vá state client (state trước lệnh) thành state server. */
      patch?: StatePatch;
      /** Có khi baseHash lệch hoặc patch lớn hơn state: thay toàn bộ. */
      state?: PlayerState;
    }
  | {
      ok: false; cmdId: string; error: string; hash: string; state?: PlayerState; serverNow?: number;
      /**
       * CONTENT_STALE khi nội dung lệch (lệnh chưa chạy, cmdId chưa ghi), kèm content là version nội dung server đang dùng.
       * SIM_OUTDATED khi start_battle mang luật trận khác server (lệnh chưa chạy, cmdId chưa ghi).
       */
      code?: typeof CONTENT_STALE | typeof SIM_OUTDATED; content?: string;
    };

/** GET /v1/state. */
export interface StateResponse { state: PlayerState; hash: string; serverNow: number }

/** Một thao tác vá: đặt giá trị tại đường dẫn, hoặc xóa khóa. Mảng đổi thì thay cả mảng. */
export type PatchOp = { p: Array<string | number>; v: unknown } | { p: Array<string | number>; del: true };
export type StatePatch = PatchOp[];

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function isPlain(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** JSON với khóa object sắp tăng dần; bỏ khóa undefined như JSON.stringify. */
export function stableStringify(x: unknown): string {
  if (x === undefined) return 'null';
  if (x === null || typeof x !== 'object') return JSON.stringify(x) ?? 'null';
  if (Array.isArray(x)) return '[' + x.map(v => (v === undefined ? 'null' : stableStringify(v))).join(',') + ']';
  const keys = Object.keys(x).filter(k => (x as Record<string, unknown>)[k] !== undefined).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify((x as Record<string, unknown>)[k])).join(',') + '}';
}

/** Băm 53 bit (cyrb53) của chuỗi, ra 14 ký tự hex. */
export function hashString(s: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}

/** Băm state để client và server so nhau. */
export function stateHash(state: PlayerState): string {
  return hashString(stableStringify(state));
}

/** Danh sách thao tác biến a thành b. a, b là cây JSON (state sau migrate). */
export function diffState(a: PlayerState, b: PlayerState): StatePatch {
  const out: StatePatch = [];
  diffInto(a as unknown, b as unknown, [], out);
  return out;
}

function diffInto(a: unknown, b: unknown, path: Array<string | number>, out: StatePatch): void {
  if (isPlain(a) && isPlain(b)) {
    for (const k of Object.keys(a)) {
      if (b[k] === undefined && a[k] !== undefined) out.push({ p: [...path, k], del: true });
    }
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      diffInto(a[k], b[k], [...path, k], out);
    }
    return;
  }
  if (a === b) return;
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null && stableStringify(a) === stableStringify(b)) return;
  out.push({ p: path, v: b as Json });
}

/** Áp patch lên state, trả state mới (không sửa state cũ; chỉ chép các nhánh trên đường vá). */
export function applyPatch(state: PlayerState, patch: StatePatch): PlayerState {
  let root: unknown = state;
  for (const op of patch) root = setIn(root, op.p, 0, 'del' in op ? undefined : op.v, 'del' in op);
  return root as PlayerState;
}

function setIn(node: unknown, path: Array<string | number>, i: number, value: unknown, del: boolean): unknown {
  if (i === path.length) return clone(value);
  const key = path[i]!;
  if (Array.isArray(node)) {
    const copy = node.slice();
    const idx = Number(key);
    if (del && i === path.length - 1) copy.splice(idx, 1);
    else copy[idx] = setIn(copy[idx], path, i + 1, value, del);
    return copy;
  }
  const copy: Record<string, unknown> = isPlain(node) ? { ...node } : {};
  if (del && i === path.length - 1) delete copy[String(key)];
  else copy[String(key)] = setIn(copy[String(key)], path, i + 1, value, del);
  return copy;
}

function clone<T>(v: T): T {
  return v === undefined || v === null || typeof v !== 'object' ? v : (JSON.parse(JSON.stringify(v)) as T);
}

/** Bỏ state khỏi ApplyResult để gửi qua mạng. */
export function resultOf(r: ApplyResult): CmdResult | null {
  return r.ok ? r.result : null;
}

// Bảng xếp hạng và Boss thế giới
// GET /v1/board/:board           -> BoardResponse       (Bearer; top, hạng của tôi, quanh tôi)
// GET /v1/board/:board/team/:id  -> BoardTeamResponse   (đội của người trong bảng, để xem đội đối thủ)
// GET /v1/worldboss              -> WorldBossResponse

export interface BoardEntry {
  /** Hạng từ 1. */
  rank: number;
  playerId: string;
  name: string;
  avatar?: string;
  frame?: string;
  score: number;
  power?: number;
  /** Tướng mạnh nhất trong đội kèm điểm (lực chiến từng tướng cao nhất), cho Bảng Phong Thần; bảng không có đội thì không có. */
  hero?: string;
  /** Lúc đạt điểm (mili giây), dùng xếp người bằng điểm: ai đạt trước đứng trên. */
  at: number;
}

export interface BoardResponse {
  board: BoardId;
  /** Khóa kỳ: số mùa đấu trường, `forever`, khóa tuần hay ngày game. */
  period: string;
  top: BoardEntry[];
  /** Hạng của tôi; null là chưa có điểm hoặc ngoài bảng. */
  me: BoardEntry | null;
  /** Vài người quanh tôi khi tôi ngoài top hiển thị. */
  around?: BoardEntry[];
  /** Lúc bảng đổi gần nhất (mili giây). */
  updatedAt: number;
  /** Kỳ kết thúc lúc (mili giây); không có là bảng trọn đời. */
  endsAt?: number;
}

export interface BoardTeamResponse {
  playerId: string;
  name: string;
  power: number;
  team: UnitInput[];
  /** Linh Thú đội phòng thủ đã chụp (bậc thang Đấu trường; bảng điểm cũ và bot không có). */
  pet?: PetInput;
}

/** Đội qua ải (code là Mã Trận, count là số người dùng tập tướng đó). */
export interface StageTeam {
  code: string;
  count: number;
}

/** GET /v1/stages/:stage/teams (Bearer): tối đa 3 đội, nhiều người dùng nhất đứng đầu. */
export interface StageTeamsResponse {
  stage: number;
  teams: StageTeam[];
}

export interface WorldBossResponse {
  boss: string;
  /** Ngày game của boss. */
  day: string;
  maxHp: number;
  hp: number;
  killed: boolean;
  killedAt?: number;
  /** Đổi boss lúc (05:00 hôm sau, mili giây). */
  endsAt: number;
  top: BoardEntry[];
  me: BoardEntry | null;
}
