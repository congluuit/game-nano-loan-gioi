// Luật một buổi Liên Hoan Bang. Hàm thuần trên PartyRun: GuildPartyActor (apps/api) chạy bản thật, bản thử của
// client (?mockparty=1) chạy cùng luật. PartyRun chứa đáp án nên không bao giờ gửi nguyên cho client, chỉ gửi partyView.
import { guildPartyData, partyFund, partyTier, splitFund } from '@nxt/data';
import type { GuildPartyData, PartyKind, PartyTimes, Reward } from '@nxt/data';

export type PartyPhase = 'lobby' | 'gather' | 'question' | 'reveal' | 'feast' | 'lixi' | 'done' | 'short';

export interface PartyQuestion { kind: PartyKind; text: string; art?: string; options: string[]; right: number }

export interface PartyGuest {
  name: string;
  avatar: string;
  answered: number;
  right: number;
  /** Tổng ms trả lời của các câu đúng, chỉ dùng xếp ba người nhanh nhất. */
  ms: number;
  /** Người ảo: giờ ngồi vào bàn. */
  joinAt?: number;
}

export interface PartyResult {
  score: number;
  tier: number;
  fast: { id: string; name: string; right: number }[];
  fund: number;
  lixi: Record<string, number>;
  top: { id: string; name: string; qty: number } | null;
}

export interface PartyRun {
  /** Khóa thư thưởng: tuần game, bản thử có tiền tố dev. */
  id: string;
  dev: boolean;
  startAt: number;
  lastStart: number;
  /** Sau giờ này phòng trở lại trạng thái chờ tuần sau. */
  until: number;
  phase: PartyPhase;
  /** 0: giai đoạn không tự hết giờ (phòng chờ, đã xong). */
  endsAt: number;
  phaseAt: number;
  idx: number;
  questions: PartyQuestion[];
  guests: Record<string, PartyGuest>;
  picks: Record<string, { pick: number; ms: number }>;
  plans: Record<string, { pick: number; at: number }>;
  score: number;
  /** Tên bang trưởng, người đứng tên bao lì xì. */
  host: string;
  min: number;
  speed: number;
  result: PartyResult | null;
}

export interface PartyView {
  phase: PartyPhase | 'idle';
  now: number;
  endsAt: number;
  startAt: number;
  lastStart: number;
  dev?: boolean;
  min: number;
  here: number;
  guests: { name: string; avatar: string; me?: boolean }[];
  total: number;
  /** Câu đang ở, đếm từ 0. */
  n: number;
  question?: { kind: PartyKind; text: string; art?: string; options: string[]; seconds: number };
  pick: number | null;
  answered: number;
  /** Chỉ có sau giờ chốt câu. */
  reveal?: { right: number; counts: number[]; correct: number };
  /** Điểm tính tới câu đã chốt gần nhất. */
  score: number;
  tier: number;
  me: { answered: number; right: number };
  host: string;
  fast?: { name: string; right: number; me?: boolean }[];
  lixi?: { fund: number; heads: number; mine: number; top: { name: string; qty: number; me?: boolean } | null };
  gift?: Reward;
  /** Buổi trước, chỉ có khi phòng đang đóng. */
  last?: { score: number; tier: number; heads: number; top: { name: string; qty: number } | null };
}

export type PartyClientMsg = { t: 'ping' } | { t: 'answer'; n: number; pick: number };
export type PartyServerMsg =
  | { t: 'state'; view: PartyView }
  | { t: 'count'; here: number; answered: number; n: number }
  | { t: 'ack'; n: number; pick: number }
  | { t: 'error'; error: string }
  | { t: 'pong' };

export interface PartyTicket { ticket: string; url: string; expiresAt: number }

export interface OpenPartyOpts {
  id: string;
  dev?: boolean;
  times: Pick<PartyTimes, 'startAt' | 'lastStart' | 'endAt'>;
  questions: { kind: PartyKind; text: string; art?: string; answer: string; wrong: string[] }[];
  min?: number;
  speed?: number;
  now: number;
}

type Rng = () => number;

export function openParty(o: OpenPartyOpts, rng: Rng, d: GuildPartyData = guildPartyData): PartyRun {
  return {
    id: o.id, dev: !!o.dev, startAt: o.times.startAt, lastStart: o.times.lastStart, until: o.times.endAt,
    phase: 'lobby', endsAt: 0, phaseAt: o.now, idx: 0,
    questions: o.questions.map(q => {
      const right = Math.floor(rng() * (q.wrong.length + 1));
      const options = [...q.wrong];
      options.splice(right, 0, q.answer);
      return { kind: q.kind, text: q.text, ...(q.art ? { art: q.art } : {}), options, right };
    }),
    guests: {}, picks: {}, plans: {}, score: 0, host: '', min: o.min ?? d.minPlayers, speed: o.speed ?? 1, result: null
  };
}

export const partyOver = (r: PartyRun): boolean => r.phase === 'done' || r.phase === 'short';

/** Ghi khách vào bàn. Vào lại thì giữ nguyên câu đã trả lời. */
export function seatGuest(r: PartyRun, id: string, name: string, avatar: string, joinAt?: number): void {
  const old = r.guests[id];
  if (old) { old.name = name; old.avatar = avatar; return; }
  if (partyOver(r)) return;
  r.guests[id] = { name, avatar, answered: 0, right: 0, ms: 0, ...(joinAt === undefined ? {} : { joinAt }) };
}

/** Bỏ khách khỏi bàn (rời bang, xóa tài khoản), kể cả tên trong kết quả. Trả true khi có đổi. */
export function removeGuest(r: PartyRun, id: string): boolean {
  const res = r.result;
  const had = !!r.guests[id] || !!res && (id in res.lixi || res.top?.id === id);
  if (!had) return false;
  delete r.guests[id];
  delete r.picks[id];
  delete r.plans[id];
  if (res) {
    delete res.lixi[id];
    res.fast = res.fast.filter(x => x.id !== id);
    if (res.top?.id === id) res.top = null;
  }
  return true;
}

/** Ai đang ngồi trong phòng: người có kết nối và người ảo đã tới giờ vào. */
function hereIds(r: PartyRun, online: ReadonlySet<string>, now: number): string[] {
  return Object.keys(r.guests).filter(id => {
    const at = r.guests[id]!.joinAt;
    return at === undefined ? online.has(id) : at <= now;
  });
}

const span = (r: PartyRun, seconds: number) => Math.max(50, Math.round((seconds * 1000) / r.speed));

export type AnswerResult = 'ok' | 'closed' | 'done' | 'out';

/** Nhận một câu trả lời theo giờ server. */
export function answerParty(r: PartyRun, id: string, n: number, pick: number, now: number): AnswerResult {
  const g = r.guests[id];
  if (!g) return 'out';
  if (r.phase !== 'question' || n !== r.idx || now >= r.endsAt) return 'closed';
  if (r.picks[id]) return 'done';
  const q = r.questions[r.idx]!;
  if (!Number.isInteger(pick) || pick < 0 || pick >= q.options.length) return 'closed';
  r.picks[id] = { pick, ms: Math.max(0, now - r.phaseAt) };
  g.answered++;
  return 'ok';
}

function settle(r: PartyRun, rng: Rng, d: GuildPartyData): PartyResult {
  const present = Object.entries(r.guests).filter(([, g]) => g.answered > 0);
  const fast = present.filter(([, g]) => g.right > 0)
    .sort(([a, x], [b, y]) => y.right - x.right || x.ms - y.ms || (a < b ? -1 : 1))
    .slice(0, d.fast.length).map(([id, g]) => ({ id, name: g.name, right: g.right }));
  const fund = partyFund(present.length, d);
  const parts = splitFund(fund, present.length, d.fund.min, rng);
  const lixi = Object.fromEntries(present.map(([id], i) => [id, parts[i]!]));
  let top: PartyResult['top'] = null;
  for (const [id, g] of present) if (!top || lixi[id]! > top.qty) top = { id, name: g.name, qty: lixi[id]! };
  return { score: r.score, tier: partyTier(r.score, d), fast, fund, lixi, top };
}

/**
 * Đưa phòng tới giờ now. Giai đoạn kế tính từ lúc hết giờ giai đoạn trước; phòng thức dậy trễ hơn 3 giây (khởi động lại) thì tính
 * từ now để không ai mất câu. Trả danh sách giai đoạn vừa vào.
 */
export function advanceParty(r: PartyRun, now: number, online: ReadonlySet<string>, rng: Rng, d: GuildPartyData = guildPartyData): PartyPhase[] {
  const out: PartyPhase[] = [];
  const enter = (phase: PartyPhase, seconds: number) => {
    const from = r.endsAt && now - r.endsAt < 3000 ? r.endsAt : now;
    r.phase = phase;
    r.phaseAt = from;
    r.endsAt = seconds ? from + span(r, seconds) : 0;
    out.push(phase);
  };
  const ask = (idx: number) => {
    r.idx = idx;
    r.picks = {};
    r.plans = {};
    enter('question', d.seconds.question);
    const q = r.questions[idx]!;
    for (const id of hereIds(r, online, now)) {
      if (r.guests[id]!.joinAt === undefined) continue;
      const pick = rng() < d.virtual.right ? q.right : Math.floor(rng() * q.options.length);
      r.plans[id] = { pick, at: r.phaseAt + Math.floor((0.12 + rng() * 0.7) * (r.endsAt - r.phaseAt)) };
    }
  };
  for (;;) {
    if (r.phase === 'lobby') {
      if (now < r.startAt) return out;
      if (now < r.lastStart && hereIds(r, online, now).length >= r.min) { enter('gather', d.seconds.gather); continue; }
      if (now >= r.lastStart) enter('short', 0);
      return out;
    }
    if (partyOver(r)) return out;
    if (r.phase === 'question') {
      for (const [id, p] of Object.entries(r.plans)) {
        if (p.at > now) continue;
        answerParty(r, id, r.idx, p.pick, p.at);
        delete r.plans[id];
      }
    }
    if (now < r.endsAt) return out;
    if (r.phase === 'gather') ask(0);
    else if (r.phase === 'question') {
      const right = r.questions[r.idx]!.right;
      for (const [id, p] of Object.entries(r.picks)) {
        const g = r.guests[id];
        if (!g || p.pick !== right) continue;
        g.right++;
        g.ms += p.ms;
        r.score += d.point;
      }
      enter('reveal', d.seconds.reveal);
    } else if (r.phase === 'reveal') {
      if (r.idx + 1 < r.questions.length) ask(r.idx + 1);
      else {
        r.result = settle(r, rng, d);
        enter('feast', d.seconds.feast);
      }
    } else if (r.phase === 'feast') enter('lixi', d.seconds.lixi);
    else enter('done', 0);
  }
}

/** Giờ cần thức dậy kế tiếp; null là không cần. */
export function partyNextAt(r: PartyRun, now: number): number | null {
  if (partyOver(r)) return null;
  const at = r.phase === 'lobby'
    ? [now < r.startAt ? r.startAt : r.lastStart, ...Object.values(r.guests).map(g => g.joinAt ?? 0).filter(t => t > now)]
    : [r.endsAt, ...(r.phase === 'question' ? Object.values(r.plans).map(p => p.at) : [])];
  return Math.min(...at);
}

/** Phần thưởng của một khách sau khi đã chia; null là không dự (không trả lời câu nào). */
export function partyGift(r: PartyRun, id: string, d: GuildPartyData = guildPartyData): Reward | null {
  const res = r.result;
  if (!res || !(id in res.lixi)) return null;
  const sum = new Map<string, number>();
  const add = (reward: Reward) => { for (const x of reward) sum.set(x.item, (sum.get(x.item) ?? 0) + x.qty); };
  for (const t of d.tiers.slice(0, res.tier)) add(t.reward);
  const rank = res.fast.findIndex(x => x.id === id);
  if (rank >= 0) add(d.fast[rank]!);
  add([{ item: d.fund.item, qty: res.lixi[id]! }]);
  return [...sum].map(([item, qty]) => ({ item, qty }));
}

/** Những gì một người được thấy lúc này. Đáp án chỉ có từ giai đoạn reveal, lì xì chỉ có từ giai đoạn lixi. */
export function partyView(r: PartyRun, id: string, now: number, online: ReadonlySet<string>, d: GuildPartyData = guildPartyData): PartyView {
  const g = r.guests[id];
  const here = hereIds(r, online, now);
  const q = r.questions[r.idx];
  const asking = r.phase === 'question' || r.phase === 'reveal';
  const paid = r.phase === 'lixi' || r.phase === 'done';
  const v: PartyView = {
    phase: r.phase, now, endsAt: r.endsAt, startAt: r.startAt, lastStart: r.lastStart, ...(r.dev ? { dev: true } : {}),
    min: r.min, here: here.length,
    guests: here.map(x => ({ name: r.guests[x]!.name, avatar: r.guests[x]!.avatar, ...(x === id ? { me: true } : {}) })),
    total: r.questions.length, n: r.idx, pick: asking ? r.picks[id]?.pick ?? null : null, answered: asking ? Object.keys(r.picks).length : 0,
    score: r.score, tier: partyTier(r.score, d), me: { answered: g?.answered ?? 0, right: g?.right ?? 0 }, host: r.host
  };
  if (asking && q) {
    v.question = { kind: q.kind, text: q.text, ...(q.art ? { art: q.art } : {}), options: q.options, seconds: span(r, d.seconds.question) / 1000 };
  }
  if (r.phase === 'reveal' && q) {
    const counts = q.options.map(() => 0);
    for (const p of Object.values(r.picks)) counts[p.pick]!++;
    v.reveal = { right: q.right, counts, correct: counts[q.right]! };
  }
  const res = r.result;
  if (res) v.fast = res.fast.map(x => ({ name: x.name, right: x.right, ...(x.id === id ? { me: true } : {}) }));
  if (res && paid) {
    v.lixi = {
      fund: res.fund, heads: Object.keys(res.lixi).length, mine: res.lixi[id] ?? 0,
      top: res.top ? { name: res.top.name, qty: res.top.qty, ...(res.top.id === id ? { me: true } : {}) } : null
    };
    const gift = partyGift(r, id, d);
    if (gift) v.gift = gift;
  }
  return v;
}

/** Màn chờ khi không có buổi nào đang mở. */
export function idlePartyView(last: PartyRun | null, times: PartyTimes, now: number, d: GuildPartyData = guildPartyData): PartyView {
  const res = last?.result;
  return {
    phase: 'idle', now, endsAt: 0, startAt: times.startAt, lastStart: times.lastStart, min: d.minPlayers, here: 0, guests: [],
    total: d.questions, n: 0, pick: null, answered: 0, score: 0, tier: 0, me: { answered: 0, right: 0 }, host: '',
    ...(res ? { last: { score: res.score, tier: res.tier, heads: Object.keys(res.lixi).length, top: res.top ? { name: res.top.name, qty: res.top.qty } : null } } : {})
  };
}
