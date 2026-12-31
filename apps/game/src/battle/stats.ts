// Số liệu từng tướng cho bảng chỉ số màn kết quả: sát thương gây ra, sát thương nhận, hồi máu, MVP mỗi đội. Hàm thuần, chỉ đọc BattleLog.
//   - Gây ra lấy thẳng log.damageDealt (sim đã tính phần trừ vào máu thật, không tính phần tràn khi gục, có cả phản đòn, thiêu, độc).
//   - Nhận là phần trừ vào máu (sau khiên) của mọi Hit damage nhắm vào uid, kẹp theo máu còn lại để không tính phần tràn khi gục.
//     Hit damage self (tự mất máu do selfDamage) không tính, như damageDealt của sim.
//     Máu theo dõi từ UnitSnap.hp lúc vào trận, cập nhật theo hp ghi trong Hit và các sự kiện regen, spawn, despawn.
//   - Hồi là máu thật đã hồi (Hit heal, regen, revive). Hit heal trong impact tính cho kẻ ra chiêu; ngoại lệ: phần do nội tại của đơn vị
//     khác gộp vào đòn (đã báo trước qua sự kiện proc) tính cho chủ nội tại, và heal lên đơn vị phe kia (boss đổi pha hồi máu, nội tại
//     bị đánh tự hồi) tính cho chính đơn vị đó. Khiên không tính là hồi.
//   - Triệu hồi và bù nhìn gộp vào chủ (owner). Quái theo sóng (Giữ Cổng) gộp theo tướng gốc thành một hàng có số lượng. Cổng không có hàng.
// Số liệu hiệu ứng (tab Hỗ trợ, Khống chế và bảng chi tiết từng tướng), mọi thứ trong UnitStat.fx:
//   - Khống chế là số giây thật đối thủ bị choáng, câm lặng, mê hoặc, khiêu khích do mình gây. Mỗi đích mỗi loại tính phần phủ thêm
//     (áp chồng lên khống chế cùng loại đang có thì chỉ tính phần kéo dài), cắt ở lúc đích gục, lúc trạng thái bị gỡ và lúc hết trận.
//     Bị khống chế là tổng các đoạn đó tính theo đích (kể cả do luật trận, không có chủ).
//   - Khiên là lượng khiên đã tạo (Hit shield), tính cho kẻ ra chiêu (hoặc chủ nội tại qua proc) như hồi máu. Khiên đỡ là phần khiên
//     của mình đã hút (Hit damage absorbed).
//   - Tăng, giảm chỉ số: Hit buff có hạn (turns > 0; buff vĩnh viễn của nội tại không tính). Mỗi chỉ số một Agg: số lần (mỗi đích một
//     lần), tổng giá trị (0,2 là 20%: Máu, Công, Thủ, Tốc cộng theo phần trăm, Chí mạng, Né, Tốc nộ cộng thẳng), giá trị lớn nhất một
//     lần, nhỏ nhất một lần, tổng giây hiệu lực (turns × ROUND_SEC). Value dương lên ai cũng là tăng, value âm là giảm (tính độ lớn).
//   - Trạng thái tốt (miễn thương, phản đòn, giảm thương, ẩn thân, miễn khống chế, cường hóa, hút máu) và xấu không phải khống chế
//     Chậm, thiêu, độc, ghi tên: Agg theo sự kiện status có src, giây là hạn lúc áp trừ lúc áp (làm mới cũng tính một lần).
//   - Thiêu, độc gây ra là sát thương của impact 'dot_burn', 'dot_poison' (Hit damage dot), tính cho người gây, phía nhận tính theo đích.
//   - Tiếp nộ là nộ cho đồng đội khác (Hit rage dương), hút nộ là Hit drain, giải trừ là số hiệu ứng gỡ khỏi đồng đội (xấu) hay địch (tốt).
//   - Bạo kích là số đòn chí mạng gây ra, Né là số đòn né được.
import { PERCENT_STATS, ROUND_SEC } from '@nxt/sim';
import type { BattleLog, Hit, SimEvent, StatKey, UnitSnap } from '@nxt/sim';

/** Bốn loại khống chế được đếm giây. */
export type CcKind = 'stun' | 'silence' | 'charm' | 'taunt';
export const CC_KINDS: readonly CcKind[] = ['stun', 'silence', 'charm', 'taunt'];
export type GoodKind = 'immune' | 'reflect' | 'reduce' | 'stealth' | 'ccImmune' | 'empower' | 'lifesteal';
export const GOOD_KINDS: readonly GoodKind[] = ['immune', 'reflect', 'reduce', 'stealth', 'ccImmune', 'empower', 'lifesteal'];
export type BadKind = 'slow' | 'burn' | 'poison' | 'mark';
export const BAD_KINDS: readonly BadKind[] = ['slow', 'burn', 'poison', 'mark'];
export const STAT_KEYS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];
export { PERCENT_STATS };

/** Gộp một loại hiệu ứng: số lần, tổng giá trị, giá trị nhỏ nhất, lớn nhất một lần, tổng giây hiệu lực. */
export interface Agg { n: number; total: number; min: number; max: number; sec: number }

export interface FxDetail {
  /** Giây khống chế gây cho đối thủ, bị khống chế, theo loại. */
  ccOut: Partial<Record<CcKind, number>>;
  ccIn: Partial<Record<CcKind, number>>;
  /** Tăng chỉ số mình gây (cho đồng đội, kể cả bản thân), giảm chỉ số mình gây (lên đối thủ, total là độ lớn). */
  statUp: Partial<Record<StatKey, Agg>>;
  statDown: Partial<Record<StatKey, Agg>>;
  /** Được tăng, bị giảm. */
  gotUp: Partial<Record<StatKey, Agg>>;
  gotDown: Partial<Record<StatKey, Agg>>;
  /** Trạng thái tốt mình gây, được nhận; trạng thái xấu (không phải khống chế) mình gây, bị nhận. */
  goodOut: Partial<Record<GoodKind, Agg>>;
  goodIn: Partial<Record<GoodKind, Agg>>;
  badOut: Partial<Record<BadKind, Agg>>;
  badIn: Partial<Record<BadKind, Agg>>;
  /** Sát thương thiêu, độc gây ra và phải chịu. */
  dotOut: { burn: number; poison: number };
  dotIn: { burn: number; poison: number };
  /** Lượng khiên tạo ra (cho mọi người), được nhận, khiên của mình đã đỡ. */
  shieldOut: number;
  shieldIn: number;
  absorbed: number;
  /** Máu được hồi (mọi nguồn, kể cả tự hồi). */
  healIn: number;
  /** Nộ cho đồng đội khác, nộ hút của địch. */
  rageOut: number;
  drainOut: number;
  /** Số hiệu ứng xấu gỡ khỏi đồng đội, hiệu ứng tốt gỡ khỏi địch. */
  cleanse: number;
  strip: number;
  crits: number;
  dodges: number;
}

export interface UnitStat {
  /** uid của hàng (quái sóng gộp thì là uid con đầu tiên). */
  uid: string;
  heroId: string;
  name: string;
  side: 0 | 1;
  cell: number;
  level: number;
  boss: boolean;
  dealt: number;
  taken: number;
  healed: number;
  /** Đã gục lúc hết trận (hàng gộp: mọi con đều gục). */
  dead: boolean;
  /** Số đơn vị gộp vào hàng (quái sóng cùng tướng gốc); tướng thường là 1. */
  count: number;
  /** Điểm MVP: dealt + healed + MVP_TAKEN_WEIGHT × taken. */
  score: number;
  /** Giây khống chế gây cho đối thủ (tổng bốn loại), làm tròn 0,1. */
  cc: number;
  /** Giây khống chế theo loại (chỉ có loại đã gây), bằng fx.ccOut làm tròn. */
  ccBy: Partial<Record<CcKind, number>>;
  /** Giây bị khống chế, làm tròn 0,1. */
  ccTaken: number;
  /** Lượng khiên đã tạo. */
  shielded: number;
  /** Số lần tăng cường (tăng chỉ số và trạng thái tốt), suy yếu (giảm chỉ số và trạng thái xấu không phải khống chế). */
  buffs: number;
  debuffs: number;
  /** Số đòn bạo kích gây ra, số đòn né được. */
  crits: number;
  dodges: number;
  /** Chi tiết từng loại hiệu ứng. */
  fx: FxDetail;
}

export interface BattleStats {
  /** Hàng của từng phe, sắp theo sát thương gây ra giảm dần (bằng nhau thì theo ô). */
  sides: [UnitStat[], UnitStat[]];
  /** Giá trị lớn nhất cả trận (hai phe) của từng cột, để vẽ thanh tương đối; ít nhất 1. */
  max: { dealt: number; taken: number; healed: number; cc: number; ccTaken: number; shielded: number };
  /** uid hàng MVP của từng phe (null khi phe không có ai đóng góp). */
  mvp: [string | null, string | null];
}

/** Sát thương nhận tính nửa điểm MVP: đỡ đòn cũng là gánh team, nhưng không lấn người gây sát thương. */
export const MVP_TAKEN_WEIGHT = 0.5;

const GOOD = new Set<string>(GOOD_KINDS);
const BAD = new Set<string>(BAD_KINDS);

const hitKey = (h: Hit) =>
  `${h.kind}|${h.target}|${'amount' in h ? h.amount : ''}|${'hp' in h ? h.hp : ''}|${'stat' in h ? h.stat : ''}|${'value' in h ? h.value : ''}|${'status' in h ? h.status : ''}`;

/** Một đoạn khống chế: owner gây cho đích từ start tới end (giây trận). */
interface CcSpan { owner: string | null; kind: CcKind; start: number; end: number }

export function emptyFx(): FxDetail {
  return {
    ccOut: {}, ccIn: {}, statUp: {}, statDown: {}, gotUp: {}, gotDown: {}, goodOut: {}, goodIn: {}, badOut: {}, badIn: {},
    dotOut: { burn: 0, poison: 0 }, dotIn: { burn: 0, poison: 0 },
    shieldOut: 0, shieldIn: 0, absorbed: 0, healIn: 0, rageOut: 0, drainOut: 0, cleanse: 0, strip: 0, crits: 0, dodges: 0
  };
}

function addAgg<K extends string>(m: Partial<Record<K, Agg>>, k: K, value: number, sec: number) {
  const a = m[k] ?? (m[k] = { n: 0, total: 0, min: value, max: 0, sec: 0 });
  a.n++; a.total += value; a.min = Math.min(a.min, value); a.max = Math.max(a.max, value); a.sec += sec;
}

function mergeAgg<K extends string>(into: Partial<Record<K, Agg>>, from: Partial<Record<K, Agg>>) {
  for (const k of Object.keys(from) as K[]) {
    const f = from[k]!;
    const a = into[k] ?? (into[k] = { n: 0, total: 0, min: f.min, max: 0, sec: 0 });
    a.n += f.n; a.total += f.total; a.min = Math.min(a.min, f.min); a.max = Math.max(a.max, f.max); a.sec += f.sec;
  }
}

function mergeNum<K extends string>(into: Partial<Record<K, number>>, from: Partial<Record<K, number>>) {
  for (const k of Object.keys(from) as K[]) into[k] = (into[k] ?? 0) + from[k]!;
}

/** Cộng fx của một đơn vị vào hàng. withIn: tính cả phần nhận vào (đơn vị tạm như bù nhìn, triệu hồi thì không). */
function mergeFx(into: FxDetail, from: FxDetail, withIn: boolean) {
  mergeNum(into.ccOut, from.ccOut);
  mergeAgg(into.statUp, from.statUp);
  mergeAgg(into.statDown, from.statDown);
  mergeAgg(into.goodOut, from.goodOut);
  mergeAgg(into.badOut, from.badOut);
  into.dotOut.burn += from.dotOut.burn; into.dotOut.poison += from.dotOut.poison;
  into.shieldOut += from.shieldOut; into.rageOut += from.rageOut; into.drainOut += from.drainOut;
  into.cleanse += from.cleanse; into.strip += from.strip; into.crits += from.crits;
  if (!withIn) return;
  mergeNum(into.ccIn, from.ccIn);
  mergeAgg(into.gotUp, from.gotUp);
  mergeAgg(into.gotDown, from.gotDown);
  mergeAgg(into.goodIn, from.goodIn);
  mergeAgg(into.badIn, from.badIn);
  into.dotIn.burn += from.dotIn.burn; into.dotIn.poison += from.dotIn.poison;
  into.shieldIn += from.shieldIn; into.absorbed += from.absorbed; into.healIn += from.healIn; into.dodges += from.dodges;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

export function battleStatsOf(log: BattleLog): BattleStats {
  const snap = new Map<string, UnitSnap>();
  for (const u of log.units) snap.set(u.uid, u);
  const hp = new Map<string, number>();
  for (const u of log.units) hp.set(u.uid, u.hp);
  const taken = new Map<string, number>();
  const healed = new Map<string, number>();
  const add = (m: Map<string, number>, uid: string, v: number) => { if (v > 0) m.set(uid, (m.get(uid) ?? 0) + v); };
  const sideOf = (uid: string) => snap.get(uid)?.side;

  // Hit do nội tại của đơn vị khác gộp vào impact sắp phát (proc đi trước impact): khóa hit tới chủ nội tại.
  let procTime = -1;
  const proc = new Map<string, string[]>();
  /** Chủ nội tại nếu hit đã báo qua proc, không thì null. */
  const procOwner = (h: Hit) => {
    const owners = proc.get(hitKey(h));
    return owners?.length ? owners.shift()! : null;
  };

  // Khống chế: các đoạn theo đích, cắt khi đích gục, rời sân hoặc trạng thái bị gỡ.
  const spans = new Map<string, CcSpan[]>();
  const addCc = (target: string, kind: CcKind, owner: string | null, now: number, until: number) => {
    let list = spans.get(target);
    if (!list) spans.set(target, list = []);
    let from = now;
    for (const sp of list) if (sp.kind === kind && sp.end > from) from = sp.end;
    if (until > from) list.push({ owner, kind, start: from, end: until });
  };
  const cutCc = (target: string, now: number, kind?: CcKind) => {
    for (const sp of spans.get(target) ?? []) {
      if ((!kind || sp.kind === kind) && sp.end > now) sp.end = Math.max(sp.start, now);
    }
  };
  const fx = new Map<string, FxDetail>();
  const fxOf = (uid: string) => {
    let f = fx.get(uid);
    if (!f) fx.set(uid, f = emptyFx());
    return f;
  };

  const onHit = (h: Hit, actor: string | null, now: number) => {
    if (h.kind === 'damage') {
      const before = hp.get(h.target);
      // Tự mất máu (Hit self của selfDamage, ví dụ tuyệt kỹ Công Tử Si Tình) không tính là nhận: sim cũng không tính vào damageDealt,
      // nên tổng nhận vẫn bằng tổng gây ra, và tự mất máu không đẩy điểm MVP. Phản đòn lên kẻ ra chiêu vẫn tính (có người gây).
      if (!h.self) add(taken, h.target, before === undefined ? h.amount : Math.min(h.amount, Math.max(0, before)));
      hp.set(h.target, h.hp);
      if (h.crit && actor && !h.self) fxOf(actor).crits++;
      if (h.absorbed) fxOf(h.target).absorbed += h.absorbed;
      if (h.dot) {
        if (actor) fxOf(actor).dotOut[h.dot] += h.amount;
        fxOf(h.target).dotIn[h.dot] += h.amount;
      }
      if (h.died && !h.revived) cutCc(h.target, now);
    } else if (h.kind === 'heal' || h.kind === 'revive') {
      const amount = h.kind === 'heal' ? h.amount : h.hp;
      let by = actor ?? h.target;
      const owner = procOwner(h);
      if (owner) by = owner;
      else if (actor && sideOf(actor) !== sideOf(h.target)) by = h.target;
      add(healed, by, amount);
      if (amount > 0) fxOf(h.target).healIn += amount;
      hp.set(h.target, h.hp);
    } else if (h.kind === 'control') {
      addCc(h.target, h.status, procOwner(h) ?? actor, now, h.until);
    } else if (h.kind === 'shield') {
      const by = procOwner(h) ?? actor;
      if (by) fxOf(by).shieldOut += h.amount;
      fxOf(h.target).shieldIn += h.amount;
    } else if (h.kind === 'buff') {
      const by = procOwner(h) ?? actor;
      if (h.turns > 0 && h.value !== 0) {
        const sec = h.turns * ROUND_SEC;
        if (h.value > 0) {
          if (by) addAgg(fxOf(by).statUp, h.stat, h.value, sec);
          addAgg(fxOf(h.target).gotUp, h.stat, h.value, sec);
        } else {
          if (by) addAgg(fxOf(by).statDown, h.stat, -h.value, sec);
          addAgg(fxOf(h.target).gotDown, h.stat, -h.value, sec);
        }
      }
    } else if (h.kind === 'dodge') {
      fxOf(h.target).dodges++;
    } else if (h.kind === 'rage') {
      const by = procOwner(h) ?? actor;
      if (by && by !== h.target && h.value > 0 && sideOf(by) === sideOf(h.target)) fxOf(by).rageOut += h.value;
    } else if (h.kind === 'drain') {
      const by = procOwner(h) ?? actor;
      if (by && h.value > 0) fxOf(by).drainOut += h.value;
    } else if (h.kind === 'dispel') {
      const by = procOwner(h) ?? actor;
      if (by) {
        const n = Math.max(1, h.removed.length);
        if (sideOf(by) === sideOf(h.target)) fxOf(by).cleanse += n; else fxOf(by).strip += n;
      }
    }
  };

  for (const e of log.events as SimEvent[]) {
    if (e.t === 'proc') {
      if (e.time !== procTime) { proc.clear(); procTime = e.time; }
      for (const h of e.hits) {
        const k = hitKey(h);
        const list = proc.get(k);
        if (list) list.push(e.unit); else proc.set(k, [e.unit]);
      }
    } else if (e.t === 'impact') {
      if (e.time !== procTime) proc.clear();
      for (const h of e.hits) onHit(h, e.actor, e.time);
    } else if (e.t === 'pulse') {
      for (const h of e.hits) onHit(h, null, e.time);
    } else if (e.t === 'status') {
      const cc = e.status === 'charm' || e.status === 'taunt' ? e.status : null;
      if (e.until <= e.time) {
        if (cc) cutCc(e.unit, e.time, cc);
      } else if (cc) {
        addCc(e.unit, cc, e.src ?? null, e.time, e.until);
      } else if (GOOD.has(e.status) || BAD.has(e.status)) {
        const sec = e.until - e.time;
        const v = e.value ?? 0;
        if (GOOD.has(e.status)) {
          if (e.src) addAgg(fxOf(e.src).goodOut, e.status as GoodKind, v, sec);
          addAgg(fxOf(e.unit).goodIn, e.status as GoodKind, v, sec);
        } else {
          if (e.src) addAgg(fxOf(e.src).badOut, e.status as BadKind, v, sec);
          addAgg(fxOf(e.unit).badIn, e.status as BadKind, v, sec);
        }
      }
    } else if (e.t === 'regen') {
      add(healed, e.unit, e.amount);
      if (e.amount > 0) fxOf(e.unit).healIn += e.amount;
      hp.set(e.unit, e.hp);
    } else if (e.t === 'spawn') {
      snap.set(e.unit.uid, e.unit);
      hp.set(e.unit.uid, e.unit.hp);
    } else if (e.t === 'despawn') {
      hp.set(e.unit, 0);
      cutCc(e.unit, e.time);
    }
  }

  // Giây khống chế theo kẻ gây và theo đích (theo loại), cắt ở lúc hết trận.
  for (const [target, list] of spans) {
    for (const sp of list) {
      const len = Math.min(sp.end, log.duration) - sp.start;
      if (len <= 0) continue;
      const tin = fxOf(target).ccIn;
      tin[sp.kind] = (tin[sp.kind] ?? 0) + len;
      // Chỉ tính cho kẻ gây ở phe kia (mê hoặc làm đánh đồng đội không phải công của đồng đội đó).
      if (!sp.owner || sideOf(sp.owner) === sideOf(target)) continue;
      const out = fxOf(sp.owner).ccOut;
      out[sp.kind] = (out[sp.kind] ?? 0) + len;
    }
  }

  // Gộp: triệu hồi, bù nhìn về chủ; quái sóng theo tướng gốc; Cổng bỏ.
  const rows = new Map<string, UnitStat>();
  const rowKey = (u: UnitSnap): string | null => {
    if (u.spawn === 'gate') return null;
    if ((u.spawn === 'summon' || u.spawn === 'decoy') && u.owner) {
      const o = snap.get(u.owner);
      return o ? rowKey(o) : null;
    }
    if (u.spawn === 'wave') return `w:${u.side}:${u.heroId}:${u.boss ? 1 : 0}`;
    return u.uid;
  };
  const dead = (uid: string) => (log.finalHp[uid] ?? 0) <= 0;
  // Hàng gốc trước (đơn vị thật, quái sóng), đơn vị tạm cộng vào sau khi chủ đã có hàng.
  const all = [...snap.values()];
  const order = [...all.filter(u => u.spawn !== 'summon' && u.spawn !== 'decoy'), ...all.filter(u => u.spawn === 'summon' || u.spawn === 'decoy')];
  for (const u of order) {
    const key = rowKey(u);
    if (!key) continue;
    const temp = u.spawn === 'summon' || u.spawn === 'decoy';
    let r = rows.get(key);
    if (!r) {
      if (temp) continue;
      r = {
        uid: u.uid, heroId: u.heroId, name: u.name, side: u.side, cell: u.cell, level: u.level, boss: u.boss,
        dealt: 0, taken: 0, healed: 0, dead: true, count: 0, score: 0,
        cc: 0, ccBy: {}, ccTaken: 0, shielded: 0, buffs: 0, debuffs: 0, crits: 0, dodges: 0, fx: emptyFx()
      };
      rows.set(key, r);
    }
    r.dealt += log.damageDealt[u.uid] ?? 0;
    r.taken += taken.get(u.uid) ?? 0;
    r.healed += healed.get(u.uid) ?? 0;
    // Bù nhìn, triệu hồi bị khống chế, được buff không tính vào chủ; phần chúng gây ra thì tính.
    const f = fx.get(u.uid);
    if (f) mergeFx(r.fx, f, !temp);
    if (!temp) {
      r.count += 1;
      r.dead = r.dead && dead(u.uid);
      r.level = Math.max(r.level, u.level);
    }
  }

  const sides: [UnitStat[], UnitStat[]] = [[], []];
  const max = { dealt: 1, taken: 1, healed: 1, cc: 1, ccTaken: 1, shielded: 1 };
  const sumN = (m: Partial<Record<string, Agg>>) => Object.values(m).reduce((a, x) => a + (x?.n ?? 0), 0);
  for (const r of rows.values()) {
    const f = r.fx;
    r.dealt = Math.round(r.dealt);
    r.taken = Math.round(r.taken);
    r.healed = Math.round(r.healed);
    for (const m of [f.ccOut, f.ccIn]) for (const k of CC_KINDS) if (m[k] !== undefined) m[k] = tenth(m[k]!);
    for (const k of ['burn', 'poison'] as const) { f.dotOut[k] = Math.round(f.dotOut[k]); f.dotIn[k] = Math.round(f.dotIn[k]); }
    f.shieldOut = Math.round(f.shieldOut); f.shieldIn = Math.round(f.shieldIn); f.absorbed = Math.round(f.absorbed);
    f.healIn = Math.round(f.healIn); f.rageOut = Math.round(f.rageOut); f.drainOut = Math.round(f.drainOut);
    r.ccBy = { ...f.ccOut };
    r.cc = tenth(CC_KINDS.reduce((a, k) => a + (f.ccOut[k] ?? 0), 0));
    r.ccTaken = tenth(CC_KINDS.reduce((a, k) => a + (f.ccIn[k] ?? 0), 0));
    r.shielded = f.shieldOut;
    r.buffs = sumN(f.statUp) + sumN(f.goodOut);
    r.debuffs = sumN(f.statDown) + sumN(f.badOut);
    r.crits = f.crits;
    r.dodges = f.dodges;
    r.score = r.dealt + r.healed + MVP_TAKEN_WEIGHT * r.taken;
    max.dealt = Math.max(max.dealt, r.dealt);
    max.taken = Math.max(max.taken, r.taken);
    max.healed = Math.max(max.healed, r.healed);
    max.cc = Math.max(max.cc, r.cc);
    max.ccTaken = Math.max(max.ccTaken, r.ccTaken);
    max.shielded = Math.max(max.shielded, r.shielded);
    sides[r.side].push(r);
  }
  for (const s of sides) s.sort((a, b) => b.dealt - a.dealt || a.cell - b.cell);
  const mvpOf = (s: UnitStat[]) => {
    let best: UnitStat | null = null;
    for (const r of s) if (r.score > 0 && (!best || r.score > best.score)) best = r;
    return best?.uid ?? null;
  };
  return { sides, max, mvp: [mvpOf(sides[0]), mvpOf(sides[1])] };
}
