// Tuyển Dụng Nội Bộ. Số liệu ở @nxt/data referral.json. D1 referrals là nguồn đúng về ai mời ai; state chỉ giữ
// bản chép để tính thưởng.
//   - referral_bind (chỉ ctx.system): người mới nhận gói chào đúng một lần và ghi người mời (by). Gọi lặp thì meta.dup.
//   - referral_invitee (chỉ ctx.system): server báo cho người mời mức tiến độ tuyệt đối của một người được mời; mức chỉ tăng nên
//     gửi lặp hay tới lệch thứ tự đều an toàn.
//   - referral_claim { from }: nhận mọi mốc đã đạt của một người. referral_claim { total }: nhận mốc số người qua ải totalStage.
// Chỉ maxCounted người tính thưởng đầu tiên nhận steps, người sau nhận extra (Tim) ở mỗi mốc; counted false thì không có thưởng.
import { mergeReward, referralData } from '@nxt/data';
import type { ReferralData, ReferralStep, Reward } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { grant } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import type { PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import type { FeatureModule } from './types';

const DAY_MS = 86_400_000;
const MAX_ID = 64;
const MAX_NAME = 32;

export interface ReferralInvitee {
  id: string;
  name: string;
  /** Lúc nhập mã (ms), quyết định thứ tự tính thưởng. */
  at: number;
  stage: number;
  paid: boolean;
  /** false: cùng máy hay cùng mạng, không tính thưởng. */
  counted: boolean;
  /** Id mốc đã nhận. */
  claimed: string[];
}

export interface ReferralState {
  by?: { id: string; name: string; at: number };
  invitees: ReferralInvitee[];
  /** Mốc số người đã nhận (count). */
  totals: number[];
}

export type ReferralCommand =
  | { kind: 'referral_bind'; from: string; name: string; at: number }
  | { kind: 'referral_invitee'; from: string; name: string; at: number; stage: number; paid: boolean; counted: boolean }
  | { kind: 'referral_claim'; from?: string; total?: number }
  /** Thử giao diện khi không có server: seed thêm n người mời giả, bind ghi người mời là ownerId, reset xóa nhánh. */
  | { kind: 'dev_referral'; action: 'seed' | 'bind' | 'reset'; n?: number; ownerId?: string };

type Cmd<K extends ReferralCommand['kind']> = Extract<ReferralCommand, { kind: K }>;

const data = (): ReferralData => referralData;
const cleanId = (x: unknown): string => (typeof x === 'string' && x.length > 0 && x.length <= MAX_ID ? x : '');
const cleanName = (x: unknown): string => (typeof x === 'string' ? x.slice(0, MAX_NAME) : '');

export const referralOf = (state: PlayerState): ReferralState => state.referral ?? { invitees: [], totals: [] };

/** Còn trong thời gian mượn tướng của người giới thiệu mà không tốn lượt. */
export function freeBorrowFrom(state: PlayerState, ownerId: string, now: number, d: ReferralData = data()): boolean {
  const by = state.referral?.by;
  return !!by && by.id === ownerId && now < by.at + d.freeBorrowDays * DAY_MS;
}

/** Số ms còn lại để nhập mã (0 là hết hạn hoặc đã nhập). */
export function referralBindLeft(state: PlayerState, now: number, d: ReferralData = data()): number {
  if (state.referral?.by) return 0;
  return Math.max(0, state.profile.createdAt + d.bindDays * DAY_MS - now);
}

export type ReferralStepStatus = 'locked' | 'ready' | 'claimed';
export interface ReferralStepView { id: string; stage?: number; reward: Reward; status: ReferralStepStatus }
export interface ReferralInviteeView { id: string; name: string; at: number; stage: number; paid: boolean; counted: boolean; extra: boolean; steps: ReferralStepView[]; ready: number }
export interface ReferralView {
  unlocked: boolean;
  by: ReferralState['by'] | null;
  invitees: ReferralInviteeView[];
  /** Số người đang tính thưởng và trần. */
  counted: number;
  max: number;
  /** Số người tính thưởng đã qua ải totalStage. */
  passed: number;
  totals: { count: number; reward: Reward; status: ReferralStepStatus }[];
  /** Số chỗ bấm nhận được ngay. */
  claimable: number;
}

const reached = (s: ReferralStep, i: ReferralInvitee): boolean => (s.topup ? i.paid : i.stage >= s.stage!);

export function referralView(state: PlayerState, content: GameContent, d: ReferralData = data()): ReferralView {
  const r = referralOf(state);
  const unlocked = isUnlocked(d.feature, state, content);
  let slot = 0;
  let passed = 0;
  const invitees = r.invitees.map((i): ReferralInviteeView => {
    const extra = i.counted && ++slot > d.maxCounted;
    if (i.counted && !extra && i.stage >= d.totalStage) passed++;
    const steps = d.steps.map((s): ReferralStepView => ({
      id: s.id, ...(s.stage !== undefined ? { stage: s.stage } : {}), reward: extra ? d.extra : s.reward,
      status: i.claimed.includes(s.id) ? 'claimed' : i.counted && reached(s, i) ? 'ready' : 'locked'
    }));
    return { id: i.id, name: i.name, at: i.at, stage: i.stage, paid: i.paid, counted: i.counted, extra, steps, ready: steps.filter(s => s.status === 'ready').length };
  });
  const totals = d.totals.map(t => ({
    count: t.count, reward: t.reward, status: (r.totals.includes(t.count) ? 'claimed' : passed >= t.count ? 'ready' : 'locked') as ReferralStepStatus
  }));
  return {
    unlocked, by: r.by ?? null, invitees, counted: Math.min(slot, d.maxCounted), max: d.maxCounted, passed, totals,
    claimable: unlocked ? invitees.filter(i => i.ready > 0).length + totals.filter(t => t.status === 'ready').length : 0
  };
}

const set = (state: PlayerState, referral: ReferralState): PlayerState => ({ ...state, referral });

function bind(state: PlayerState, cmd: Cmd<'referral_bind'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh referral_bind chỉ server gửi');
  const id = cleanId(cmd.from);
  if (!id || !isInt(cmd.at) || cmd.at < 0) return fail('Người giới thiệu không hợp lệ');
  const r = referralOf(state);
  if (r.by) return ok(state, { reward: [], cost: [], meta: { dup: true, from: r.by.id } });
  const reward = data().welcome;
  const g = grant(set(state, { ...r, by: { id, name: cleanName(cmd.name), at: cmd.at } }), reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { from: id } });
}

function invitee(state: PlayerState, cmd: Cmd<'referral_invitee'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh referral_invitee chỉ server gửi');
  const id = cleanId(cmd.from);
  if (!id || !isInt(cmd.at) || cmd.at < 0 || !isInt(cmd.stage) || cmd.stage < 0) return fail('Người được mời không hợp lệ');
  const r = referralOf(state);
  const old = r.invitees.find(i => i.id === id);
  if (!old && r.invitees.length >= data().listMax) return ok(state, { reward: [], cost: [], meta: { dropped: 'full' } });
  const next: ReferralInvitee = {
    id, name: cleanName(cmd.name) || old?.name || '', at: old?.at ?? cmd.at, stage: Math.max(old?.stage ?? 0, cmd.stage),
    paid: !!old?.paid || cmd.paid === true, counted: old ? old.counted : cmd.counted === true, claimed: old?.claimed ?? []
  };
  const invitees = old ? r.invitees.map(i => (i === old ? next : i)) : [...r.invitees, next].sort((a, b) => a.at - b.at);
  return ok(set(state, { ...r, invitees }), { reward: [], cost: [], meta: { from: id, stage: next.stage, paid: next.paid } });
}

function claim(state: PlayerState, cmd: Cmd<'referral_claim'>, ctx: Ctx): ApplyResult {
  const d = data();
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Tuyển Dụng Nội Bộ ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  const r = referralOf(state);
  const v = referralView(state, ctx.content, d);
  let reward: Reward;
  let next: ReferralState;
  let count: number;
  if (cmd.total !== undefined && cmd.from === undefined) {
    const t = v.totals.find(x => x.count === cmd.total);
    if (!t) return fail('Không có mốc này');
    if (t.status === 'claimed') return fail('Mốc này đã nhận');
    if (t.status !== 'ready') return fail(`Cần ${t.count} người qua ải ${d.totalStage}, đang có ${v.passed}`);
    reward = t.reward;
    count = 1;
    next = { ...r, totals: [...r.totals, t.count] };
  } else if (cmd.from !== undefined && cmd.total === undefined) {
    const i = v.invitees.find(x => x.id === cmd.from);
    if (!i) return fail('Người này không có trong danh sách bạn mời');
    if (!i.counted) return fail('Người này cùng máy hoặc cùng mạng với bạn nên không tính thưởng');
    const ready = i.steps.filter(s => s.status === 'ready');
    if (ready.length === 0) return fail('Chưa có mốc nào nhận được');
    reward = mergeReward(ready.flatMap(s => s.reward));
    count = ready.length;
    next = { ...r, invitees: r.invitees.map(x => (x.id === i.id ? { ...x, claimed: [...x.claimed, ...ready.map(s => s.id)] } : x)) };
  } else return fail('Cần chọn một người hoặc một mốc');
  const g = grant(set(state, next), reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { count } });
}

function dev(state: PlayerState, cmd: Cmd<'dev_referral'>, ctx: Ctx): ApplyResult {
  const done = (s: PlayerState) => ok(s, { reward: [], cost: [] });
  const r = referralOf(state);
  if (cmd.action === 'reset') {
    const { referral: _drop, ...rest } = state;
    return done(rest as PlayerState);
  }
  if (cmd.action === 'bind') return bind(state, { kind: 'referral_bind', from: cmd.ownerId ?? 'mock:nguoi_moi', name: 'Chị Hạnh Nhân Sự', at: ctx.now }, { ...ctx, system: true });
  if (cmd.action !== 'seed') return fail('dev_referral: action là seed, bind hoặc reset');
  const names = ['Tuấn Kế Toán', 'Bé Thực Tập', 'Anh Bảo Vệ', 'Mai Hành Chính', 'Long Giao Hàng', 'Cô Lao Công', 'Phúc Trực Đêm', 'Vy Lễ Tân'];
  const stages = [245, 121, 34, 12, 130, 60, 0, 300];
  const from = r.invitees.length;
  const add = Array.from({ length: Math.max(1, Math.min(cmd.n ?? 4, data().listMax - from)) }, (_, k): ReferralInvitee => {
    const j = from + k;
    return { id: `mock:moi_${j}`, name: names[j % names.length]!, at: ctx.now + j, stage: stages[j % stages.length]!, paid: j % 4 === 0, counted: j % 8 !== 6, claimed: [] };
  });
  return done(set(state, { ...r, invitees: [...r.invitees, ...add] }));
}

function cleanInvitee(x: unknown, stepIds: ReadonlySet<string>): ReferralInvitee | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const id = cleanId(o['id']);
  if (!id || !isInt(o['at']) || o['at'] < 0) return null;
  const claimed = Array.isArray(o['claimed']) ? [...new Set(o['claimed'].filter((s): s is string => typeof s === 'string' && stepIds.has(s)))] : [];
  return {
    id, name: cleanName(o['name']), at: o['at'], stage: isInt(o['stage']) && o['stage'] >= 0 ? o['stage'] : 0,
    paid: o['paid'] === true, counted: o['counted'] === true, claimed
  };
}

export const referralFeature: FeatureModule<ReferralCommand> = {
  kinds: ['referral_bind', 'referral_invitee', 'referral_claim', 'dev_referral'],
  apply(state, cmd, ctx) {
    switch (cmd.kind) {
      case 'referral_bind': return bind(state, cmd, ctx);
      case 'referral_invitee': return invitee(state, cmd, ctx);
      case 'referral_claim': return claim(state, cmd, ctx);
      case 'dev_referral': return dev(state, cmd, ctx);
    }
  },
  clean(s, raw) {
    const x = raw['referral'];
    delete s.referral;
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    const o = x as Record<string, unknown>;
    const d = data();
    const stepIds = new Set(d.steps.map(t => t.id));
    const seen = new Set<string>();
    const invitees = (Array.isArray(o['invitees']) ? o['invitees'] : [])
      .map(i => cleanInvitee(i, stepIds))
      .filter((i): i is ReferralInvitee => !!i && !seen.has(i.id) && !!seen.add(i.id))
      .slice(0, d.listMax);
    const counts = new Set(d.totals.map(t => t.count));
    const totals = Array.isArray(o['totals']) ? [...new Set(o['totals'].filter((n): n is number => counts.has(n as number)))] : [];
    const b = o['by'] as Record<string, unknown> | null | undefined;
    const byId = b && typeof b === 'object' ? cleanId(b['id']) : '';
    const by = byId ? { id: byId, name: cleanName(b!['name']), at: isInt(b!['at']) && (b!['at'] as number) >= 0 ? (b!['at'] as number) : 0 } : undefined;
    if (!by && invitees.length === 0 && totals.length === 0) return;
    s.referral = { ...(by ? { by } : {}), invitees, totals };
  }
};
