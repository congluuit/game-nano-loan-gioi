// Danh sách tính năng. Thêm tính năng: import, thêm vào FeatureState, FeatureCommand, modules và dòng export.
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import type { FeatureBattle, FeatureModule } from './types';
import { comebackFeature, type ComebackCommand, type ComebackState } from './comeback';
import { duelFeature, type DuelCommand, type DuelState } from './duel';
import { fortuneFeature, type FortuneCommand, type FortuneState } from './fortune';
import { memeFeature, type MemeCommand, type MemeState } from './meme';
import { referralFeature, type ReferralCommand, type ReferralState } from './referral';
import { horseFeature, type HorseCommand } from './ca-ngua';
import { eventGameFeature, type EventGameCommand } from './event-game';
import { piecesFeature, type PiecesCommand } from './ghep-tranh';
import { lotoFeature, type LotoCommand } from './loto';
import { ugcFeature, type UgcCommand, type UgcState } from './ugc';
import { marketFeature, type MarketCommand, type MarketState } from './market';
import { dormFeature, type DormCommand, type DormState } from './dorm';

export * from './comeback';
export * from './duel';
export * from './fortune';
export * from './meme';
export * from './referral';
export * from './ugc';
export * from './market';
export * from './dorm';
export * from './ca-ngua';
export * from './event-game';
export * from './ghep-tranh';
export * from './loto';

/** Nhánh state của các tính năng, đều tùy chọn (thiếu là chưa có tiến độ), không tăng STATE_VERSION. */
export interface FeatureState {
  referral?: ReferralState;
  comeback?: ComebackState;
  meme?: MemeState;
  fortune?: FortuneState;
  duel?: DuelState;
  ugc?: UgcState;
  market?: MarketState;
  dorm?: DormState;
}

/** Khóa mọi nhánh trên, để import.ts bỏ hết khi chuyển save máy lên online (tiến độ tự ghi được). */
const KEYS: Record<keyof FeatureState, true> = { referral: true, comeback: true, meme: true, fortune: true, duel: true, ugc: true, market: true, dorm: true };
export const FEATURE_KEYS = Object.keys(KEYS) as (keyof FeatureState)[];

export type FeatureCommand = ReferralCommand | ComebackCommand | MemeCommand | FortuneCommand | DuelCommand | UgcCommand | MarketCommand | DormCommand | EventGameCommand | LotoCommand | HorseCommand | PiecesCommand;

// Dựng lúc gọi lần đầu: file tính năng import reducer, reducer có thể import ngược về đây khi nạp.
let list: FeatureModule[] | null = null;
let byKind: Map<string, FeatureModule> | null = null;

const modules = (): FeatureModule[] => (list ??= [
  referralFeature, comebackFeature, memeFeature, fortuneFeature, duelFeature, ugcFeature, marketFeature, dormFeature, eventGameFeature, lotoFeature, horseFeature, piecesFeature
] as unknown as FeatureModule[]);

const moduleOf = (kind: string): FeatureModule | undefined => {
  byKind ??= new Map(modules().flatMap(m => m.kinds.map(k => [k, m] as const)));
  return byKind.get(kind);
};

export function isFeatureCmd<C extends { kind: string }>(cmd: C): cmd is Extract<C, FeatureCommand> {
  return moduleOf(cmd.kind) !== undefined;
}

/** Phần trận của chế độ mode; undefined là tính năng chưa có. */
export function featureBattle(mode: string): FeatureBattle | undefined {
  return modules().find(m => m.battle?.mode === mode)?.battle;
}

export function applyFeature(state: PlayerState, cmd: FeatureCommand, ctx: Ctx): ApplyResult {
  return moduleOf(cmd.kind)!.apply(state, cmd, ctx);
}

/** Chạy after của từng tính năng nối tiếp; tính năng nào lỗi thì bỏ phần của nó, giữ kết quả trước đó. */
export function afterFeatures(start: PlayerState, cmd: Command, routed: ApplyResult, ctx: Ctx): ApplyResult {
  if (!routed.ok) return routed;
  let cur = routed;
  for (const m of modules()) {
    const next = m.after?.(start, cmd, cur, ctx);
    if (next?.ok) cur = next;
  }
  return cur;
}

export function cleanFeatures(s: PlayerState, raw: Record<string, unknown>): void {
  for (const m of modules()) m.clean?.(s, raw);
}
