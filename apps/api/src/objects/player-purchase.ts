// PlayerActor.grantPurchase và PlayerActor.revokePurchase.
// grantPurchase: chạy grant_product { product } với ctx.purchase = p => p === product, ghi txId vào bảng purchase_tx của DO để không
// cấp hai lần kể cả khi D1 lỗi giữa chừng (purchases/grant.ts ghi D1 sau khi DO trả lời; tin hàng đợi chạy lại thì DO trả duplicate).
//   - Lệnh chạy với giờ server (now), không phải giờ thanh toán: webhook trễ không làm Thẻ Tháng mất ngày. at chỉ để ghi.
//   - Core từ chối (hết lượt kỳ này, đã có quyền lợi, gói không có) cũng ghi, lần sau trả đúng lỗi đó; lỗi code ("lỗi máy chủ")
//     thì không ghi để hàng đợi thử lại được sau khi sửa.
//   - Ghi state (PlayerCore.system) và ghi purchase_tx nằm trong cùng một đoạn đồng bộ, DO gộp thành một lần ghi nên không có
//     trường hợp đã cấp mà chưa ghi txId. Cấp xong ghi thêm kỳ lượt mua (purchase_grant.period) để hoàn tiền trả lượt đúng kỳ.
//   - txId đã hoàn tiền (có dòng purchase_revoke) thì từ chối "đã hoàn tiền": hoàn tiền tới trước lúc cấp vẫn chặn được.
// revokePurchase (luật thu hồi khi hoàn tiền mục nạp):
//   1. Mỗi txId thu hồi một lần (bảng purchase_revoke); gọi lại trả đúng kết quả cũ, duplicate.
//   2. txId chưa cấp thành công: ghi not_granted, không đổi state (và chặn cấp về sau).
//   3. Vật phẩm đã nhận ngay (reward của lần cấp, gồm kim cương nhân đôi lần đầu và điểm VIP vip_exp): trừ phần còn lại trong kho,
//      không để âm; phần đã tiêu ghi shortfall (nợ, admin thấy cờ). Quà mốc VIP đã nhận không thu.
//   4. Quỹ Trưởng Thành: tắt quỹ, trừ quà các mốc đã nhận theo cùng luật không âm, xóa danh sách mốc đã nhận (mua lại nhận lại được).
//   5. Thẻ Tháng: lùi hạn đúng số ngày của thẻ, không lùi quá hiện tại (thẻ cộng dồn chỉ mất phần của thẻ bị hoàn). Kim cương ngày
//      đã nhận không thu.
//   6. Bỏ Quảng Cáo: tắt. Pass, Pass+: chỉ khi còn đúng mùa đã mua thì tắt nhánh trả phí, Pass+ trừ số điểm nhảy cấp (không âm);
//      quà nhánh trả phí đã nhận không thu và vẫn tính đã nhận.
//   7. Tổng nạp (paid) trừ giá gói, không âm. Nạp Đầu đang mở mà chưa nhận mốc nào và tổng nạp tụt dưới mức thì đóng lại; đã nhận
//      mốc thì giữ và ghi chú. Lượt mua kỳ của gói trả lại một khi vẫn đúng kỳ đã mua; total trọn đời giữ (không nhân đôi lần đầu
//      lần nữa).
//   8. Tích Nạp: điểm sự kiện mà lần cấp cộng thêm (topup_gems của grant_product dưới ctx.system, ghi ở bảng
//      purchase_points lúc cấp) bị trừ lại nếu tiến độ trong state vẫn là đúng lượt đó (tuần còn chạy hoặc còn trong graceDays),
//      không âm. Lượt đã qua thì không đổi. Mốc đã nhận giữ nguyên, quà mốc không thu (như quà Pass, quà mốc VIP); mốc chưa nhận
//      mà điểm tụt dưới ngưỡng thì không nhận được nữa. Lần cấp trước đây không có dòng nên không trừ gì.
//   State ghi bằng PlayerCore.replace (không qua lệnh core); client lệch hash sẽ nhận state đầy đủ ở lệnh kế tiếp.
// Tích Nạp: mọi đường cấp gói đã thanh toán đi qua grantPurchaseInActor nên chạy grant_product với ctx.system và
// cộng điểm tich_nap: webhook RevenueCat, cổng web /v1/pay (kể cả cổng giả fake trên dev, staging), POST /v1/beta/purchase, và
// lần cấp lại của admin admin:re<n>:<txId>. Lần cấp lại có tính vì nó chỉ chạy khi biên lai gốc bị core từ chối (failed, chưa
// cộng gì) và tối đa một lần thành công cho mỗi biên lai, nên mỗi lần trả tiền vẫn cộng đúng một lần. Đường client tự xác nhận
// (TRUST_CLIENT_FLAGS, opts.purchased) chạy qua PlayerCore.command không có ctx.system nên không cộng.
import { makeCtx, type CmdResult, type Command, type PlayerState, type RefundRevoke, type ServerExt } from '@nxt/core';
import { mergeReward, passSeasonAt, type Reward } from '@nxt/data';
import type { PlayerCore } from './player-core';

export type GrantPurchaseResponse = { ok: true; result: CmdResult; duplicate?: boolean } | { ok: false; error: string; duplicate?: boolean };

export type RevokePurchaseResponse = ({ ok: true; duplicate?: boolean } & RefundRevoke) | { ok: false; error: string };

/** txId dài hơn thì từ chối (mã cửa hàng thường dưới 64 ký tự cộng tiền tố nguồn). */
export const PURCHASE_TX_MAX = 200;

const DAY_MS = 24 * 3600 * 1000;

const SCHEMA = `CREATE TABLE IF NOT EXISTS purchase_tx (
  tx_id TEXT PRIMARY KEY,
  product TEXT NOT NULL,
  at INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
)`;

/** Kỳ lượt mua lúc cấp. Lần cấp trước đây không có dòng: hoàn tiền không trả lượt. */
const GRANT_SCHEMA = `CREATE TABLE IF NOT EXISTS purchase_grant (
  tx_id TEXT PRIMARY KEY,
  period TEXT NOT NULL
)`;

/** Điểm sự kiện (lượt run) mà lần cấp tx_id cộng thêm, để hoàn tiền trừ lại (luật 8). */
const POINTS_SCHEMA = `CREATE TABLE IF NOT EXISTS purchase_points (
  tx_id TEXT NOT NULL,
  event TEXT NOT NULL,
  run TEXT NOT NULL,
  points INTEGER NOT NULL,
  PRIMARY KEY (tx_id, event)
)`;

const REVOKE_SCHEMA = `CREATE TABLE IF NOT EXISTS purchase_revoke (
  tx_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  outcome TEXT NOT NULL,
  revoked TEXT NOT NULL,
  shortfall TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`;

interface TxRow extends Record<string, SqlStorageValue> {
  ok: number;
  error: string;
  result: string;
}

interface FullTxRow extends TxRow {
  product: string;
  created_at: number;
}

interface RevokeRow extends Record<string, SqlStorageValue> {
  outcome: string;
  revoked: string;
  shortfall: string;
  notes: string;
}

function ensureTables(sql: SqlStorage): void {
  sql.exec(SCHEMA);
  sql.exec(GRANT_SCHEMA);
  sql.exec(REVOKE_SCHEMA);
  sql.exec(POINTS_SCHEMA);
}

/** Điểm sự kiện của một lượt mà lần cấp cộng thêm. */
export interface GrantedPoints {
  event: string;
  run: string;
  points: number;
}

/** Hậu tố khóa tiến độ lượt cũ trong grace (core reducers/events.ts giữ ở `<id>~prev` khi lượt mới mở). */
const PREV_SUFFIX = '~prev';
const baseEventId = (key: string) => (key.endsWith(PREV_SUFFIX) ? key.slice(0, -PREV_SUFFIX.length) : key);

/**
 * Điểm sự kiện tăng giữa before và after, so theo (id sự kiện, lượt run) chứ không theo khóa: lượt cũ chuyển sang `<id>~prev` không
 * tính là điểm mới. Lượt chưa có ở before tính từ 0.
 */
export function pointsGained(before: PlayerState, after: PlayerState): GrantedPoints[] {
  const had = new Map<string, number>();
  for (const [key, p] of Object.entries(before.events)) had.set(`${baseEventId(key)}|${p.run}`, p.points);
  const out: GrantedPoints[] = [];
  for (const [key, p] of Object.entries(after.events)) {
    const event = baseEventId(key);
    const gained = p.points - (had.get(`${event}|${p.run}`) ?? 0);
    if (gained > 0) out.push({ event, run: p.run, points: gained });
  }
  return out;
}

export function grantPurchaseInActor(
  core: PlayerCore,
  sql: SqlStorage,
  product: string,
  txId: string,
  at: number,
  now: number = Date.now(),
  seed: number = randomSeed(),
  /** Ext của lệnh (nhóm thử nghiệm, ví dụ ngưỡng Nạp Đầu). */
  ext?: ServerExt
): GrantPurchaseResponse {
  if (typeof txId !== 'string' || txId.length === 0 || txId.length > PURCHASE_TX_MAX) return { ok: false, error: 'txId không hợp lệ' };
  if (typeof product !== 'string' || product.length === 0) return { ok: false, error: 'gói không hợp lệ' };
  ensureTables(sql);
  const seen = sql.exec<TxRow>('SELECT ok, error, result FROM purchase_tx WHERE tx_id = ?', txId).toArray()[0];
  if (seen) {
    if (seen.ok) return { ok: true, duplicate: true, result: parseResult(seen.result) };
    return { ok: false, duplicate: true, error: seen.error || 'đã từ chối' };
  }
  if (sql.exec('SELECT 1 AS x FROM purchase_revoke WHERE tx_id = ?', txId).toArray().length > 0) return { ok: false, error: 'đã hoàn tiền' };

  const cmd = { kind: 'grant_product', product } as Command;
  const before = core.peek(now);
  const res = core.system(cmd, now, seed, ext, p => p === product);
  if (!res.ok && res.error.startsWith('lỗi máy chủ')) return res;
  sql.exec(
    'INSERT INTO purchase_tx (tx_id, product, at, ok, error, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    txId,
    product,
    Number.isFinite(at) ? Math.floor(at) : now,
    res.ok ? 1 : 0,
    res.ok ? '' : res.error,
    res.ok ? JSON.stringify(res.result) : '',
    now
  );
  if (res.ok) {
    const period = core.peek(now).entitlements.purchases[product]?.period ?? '';
    sql.exec('INSERT OR REPLACE INTO purchase_grant (tx_id, period) VALUES (?, ?)', txId, period);
    for (const g of pointsGained(before, core.peek(now))) {
      sql.exec('INSERT OR REPLACE INTO purchase_points (tx_id, event, run, points) VALUES (?, ?, ?, ?)', txId, g.event, g.run, g.points);
    }
  }
  return res;
}

/** Thu hồi quyền lợi của txId khi hoàn tiền (luật ở đầu file). Không ném lỗi trừ lỗi lưu trữ của DO. */
export function revokePurchaseInActor(core: PlayerCore, sql: SqlStorage, txId: string, reason: string, now: number = Date.now()): RevokePurchaseResponse {
  if (typeof txId !== 'string' || txId.length === 0 || txId.length > PURCHASE_TX_MAX) return { ok: false, error: 'txId không hợp lệ' };
  const why = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : 'hoàn tiền';
  ensureTables(sql);
  const done = sql.exec<RevokeRow>('SELECT outcome, revoked, shortfall, notes FROM purchase_revoke WHERE tx_id = ?', txId).toArray()[0];
  if (done) {
    return {
      ok: true,
      duplicate: true,
      outcome: done.outcome === 'revoked' ? 'revoked' : 'not_granted',
      revoked: parseJson<Reward>(done.revoked, []),
      shortfall: parseJson<Reward>(done.shortfall, []),
      notes: parseJson<string[]>(done.notes, [])
    };
  }

  const tx = sql.exec<FullTxRow>('SELECT ok, error, result, product, created_at FROM purchase_tx WHERE tx_id = ?', txId).toArray()[0];
  let out: RefundRevoke;
  if (!tx || !tx.ok) {
    out = { outcome: 'not_granted', revoked: [], shortfall: [], notes: [tx ? `lần cấp đã bị từ chối (${tx.error || 'không rõ'}), không có gì để thu` : 'chưa cấp, chặn cấp về sau'] };
  } else {
    const period = sql.exec<{ period: string }>('SELECT period FROM purchase_grant WHERE tx_id = ?', txId).toArray()[0]?.period ?? null;
    const points = sql.exec<{ event: string; run: string; points: number }>('SELECT event, run, points FROM purchase_points WHERE tx_id = ?', txId)
      .toArray().map(r => ({ event: String(r.event), run: String(r.run), points: Number(r.points) }));
    const before = core.peek(now);
    const r = revokeState(before, tx.product, parseResult(tx.result).reward, period, Number(tx.created_at), now, points);
    core.replace(r.state, now);
    out = { outcome: 'revoked', revoked: r.revoked, shortfall: r.shortfall, notes: r.notes };
  }
  sql.exec(
    'INSERT INTO purchase_revoke (tx_id, reason, outcome, revoked, shortfall, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    txId,
    why,
    out.outcome,
    JSON.stringify(out.revoked),
    JSON.stringify(out.shortfall),
    JSON.stringify(out.notes),
    now
  );
  return { ok: true, ...out };
}

export interface RevokeStateResult {
  state: PlayerState;
  revoked: Reward;
  shortfall: Reward;
  notes: string[];
}

/**
 * Hàm thuần: state sau khi thu hồi gói product đã cấp reward (luật ở đầu file). period là kỳ lượt mua lúc cấp (null là không biết),
 * grantedAt là giờ server lúc cấp.
 */
export function revokeState(
  state: PlayerState,
  product: string,
  reward: Reward,
  period: string | null,
  grantedAt: number,
  now: number,
  /** Điểm sự kiện lần cấp đã cộng (bảng purchase_points), trừ lại theo luật 8. */
  points: readonly GrantedPoints[] = []
): RevokeStateResult {
  const c = makeCtx(now).content;
  const def = c.products.products.find(p => p.id === product);
  const notes: string[] = [];
  const items = { ...state.items };
  const revoked: Reward = [];
  const shortfall: Reward = [];
  const take = (r: Reward) => {
    for (const x of mergeReward(r)) {
      if (!(x.qty > 0)) continue;
      const have = Math.max(0, Math.floor(items[x.item] ?? 0));
      const got = Math.min(have, x.qty);
      if (got > 0) {
        items[x.item] = have - got;
        revoked.push({ item: x.item, qty: got });
      }
      if (x.qty - got > 0) shortfall.push({ item: x.item, qty: x.qty - got });
    }
  };
  take(reward);

  const e = state.entitlements;
  const next = { ...e, purchases: { ...e.purchases }, pass: { ...e.pass } };
  if (!def) notes.push(`gói ${product} không còn trong products.json, chỉ trừ vật phẩm`);
  switch (def?.entitlement) {
    case 'monthly_card': {
      if (e.monthlyCardUntil > now) {
        next.monthlyCardUntil = Math.max(now, e.monthlyCardUntil - c.products.monthlyCard.days * DAY_MS);
        notes.push(next.monthlyCardUntil > now ? 'Thẻ Tháng lùi hạn một kỳ, còn hạn của thẻ khác' : 'tắt Thẻ Tháng');
      } else notes.push('Thẻ Tháng đã hết hạn');
      break;
    }
    case 'growth_fund': {
      next.growthFund = false;
      const claimed = e.fundClaimed.map(i => c.products.growthFund.milestones[i]?.reward ?? []);
      take(claimed.flat());
      next.fundClaimed = [];
      notes.push(e.fundClaimed.length > 0 ? `tắt Quỹ Trưởng Thành, thu quà ${e.fundClaimed.length} mốc đã nhận` : 'tắt Quỹ Trưởng Thành');
      break;
    }
    case 'no_ads':
      next.noAds = false;
      notes.push('tắt Bỏ Quảng Cáo');
      break;
    case 'pass':
    case 'pass_plus': {
      const m = period ? /^s(\d+)$/.exec(period) : null;
      const season = m ? Number(m[1]) : passSeasonAt(grantedAt, c.pass);
      if (e.pass.season === season && e.pass.premium) {
        next.pass.premium = false;
        if (def.entitlement === 'pass_plus') next.pass.exp = Math.max(0, e.pass.exp - c.pass.plusLevels * c.pass.expPerLevel);
        notes.push(`tắt nhánh trả phí Pass mùa ${season}${e.pass.paid.length > 0 ? `, giữ ${e.pass.paid.length} quà đã nhận` : ''}`);
      } else notes.push(`Pass mùa ${season} đã qua, không đổi`);
      break;
    }
    default:
      break;
  }

  if (def) {
    next.paid = Math.max(0, e.paid - def.price);
    if (e.firstTopup === 1 && next.paid < c.products.firstTopup.minPrice) {
      if (e.firstTopupClaimed.length === 0) {
        next.firstTopup = 0;
        notes.push('đóng Nạp Đầu (tổng nạp dưới mức)');
      } else notes.push('Nạp Đầu đã nhận mốc, giữ nguyên');
    }
    const rec = e.purchases[product];
    if (rec && period !== null && rec.period === period && rec.n > 0) {
      next.purchases[product] = { ...rec, n: rec.n - 1 };
      notes.push('trả lại một lượt mua của kỳ');
    }
  }
  let events = state.events;
  for (const g of points) {
    // Lượt còn chạy ở khóa id, hoặc đã sang grace ở khóa id~prev (core giữ lượt cũ còn mốc chưa nhận).
    const key = [g.event, `${g.event}${PREV_SUFFIX}`].find(k => events[k]?.run === g.run) ?? g.event;
    const p = events[key];
    if (!(g.points > 0)) continue;
    if (!p || p.run !== g.run) {
      notes.push(`lượt ${g.run} đã qua, giữ điểm sự kiện`);
      continue;
    }
    const left = Math.max(0, p.points - g.points);
    if (events === state.events) events = { ...state.events };
    events[key] = { ...p, points: left };
    notes.push(`trừ ${p.points - left} điểm sự kiện ${g.event} (${p.points} còn ${left})`);
  }
  if (shortfall.length > 0) notes.push('người chơi đã tiêu một phần, ghi nợ');
  return { state: { ...state, items, entitlements: next, events }, revoked: mergeReward(revoked), shortfall: mergeReward(shortfall), notes };
}

function parseResult(raw: string): CmdResult {
  try {
    const r = JSON.parse(raw) as CmdResult;
    if (r && typeof r === 'object') return r;
  } catch { /* bản ghi hỏng: trả kết quả rỗng, quyền lợi đã cấp từ trước */ }
  return { reward: [], cost: [] };
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
