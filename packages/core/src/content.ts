// Gói nội dung mặc định từ @nxt/data cho ctx.content. Server có thể thay bằng bản theo version.
import { Rng } from '@nxt/sim';
import {
  arenaData, artifactData, bossData, campaign, chests, codesData, content, DEFAULT_LINEUP, dungeonData, economy, eliteData, equipment, eventsData, expeditionData, factionTowerData, gacha, endlessData, gateData,
  guildData, heroOrder, idleData, items, legalData, loginData, mailData, MAX_STAGE, passData, productData, releaseData, seasonData, progression, puzzleData, questData, resonanceData, shopData, stageChapterId, stageDef, towerData, unlockData, vipData
} from '@nxt/data';
import type { Ctx, GameContent } from './ctx';
import { applyLiveEvents } from './live';
import type { LiveEvents } from './net-admin';

let base: GameContent | null = null;
/** Nội dung dựng từ bundle KV (content-bundle.ts useContentBundle); null là dùng bản đóng gói. */
let swapped: GameContent | null = null;
let cached: GameContent | null = null;
let liveKey = 'null';
let liveNow: LiveEvents | null = null;

/**
 * Lịch sự kiện admin đặt tay (KV `live:events`) áp lên nội dung mặc định. Client gọi sau loadLive, server (PlayerActor)
 * gọi trước lệnh với bản đọc từ KV, để hai bên chạy cùng một lịch và hash state không lệch. null là lịch gốc của data.
 */
export function setLiveEvents(live: LiveEvents | null): void {
  const key = JSON.stringify(live ?? null);
  if (key === liveKey) return;
  liveKey = key;
  liveNow = live;
  rebuild();
}

/**
 * Nội dung đọc theo KV: thay nền của defaultContent() bằng nội dung dựng từ bundle (null là về bản đóng gói), lịch sự kiện admin
 * vẫn áp lên trên. Gọi qua useContentBundle (content-bundle.ts), không gọi thẳng.
 */
export function setContentBase(c: GameContent | null): void {
  if (c === swapped) return;
  swapped = c;
  rebuild();
}

/** Nội dung của bản đóng gói (không bundle KV, không lịch admin). */
export function builtinContent(): GameContent {
  return baseContent();
}

function rebuild(): void {
  const b = swapped ?? baseContent();
  cached = liveNow ? applyLiveEvents(b, liveNow) : b;
}

export function defaultContent(): GameContent {
  return (cached ??= swapped ?? baseContent());
}

function baseContent(): GameContent {
  if (base) return base;
  base = {
    sim: content,
    heroOrder,
    items,
    chests,
    economy,
    progression,
    gacha,
    equipment,
    idle: idleData,
    maxStage: MAX_STAGE,
    stageGold: n => stageDef(n).reward,
    stageIsBoss: n => stageDef(n).boss,
    stageChapter: n => stageChapterId(n),
    stageFirstClear: n => stageDef(n).firstClear,
    campaign,
    unlocks: unlockData,
    quests: questData,
    login: loginData,
    mail: mailData,
    codes: codesData,
    shops: shopData,
    dungeons: dungeonData,
    tower: towerData,
    factionTowers: factionTowerData,
    puzzles: puzzleData,
    elite: eliteData,
    gate: gateData,
    endless: endlessData,
    boss: bossData,
    arena: arenaData,
    expedition: expeditionData,
    resonance: resonanceData,
    artifacts: artifactData,
    events: eventsData,
    products: productData,
    vip: vipData,
    pass: passData,
    season: seasonData,
    release: releaseData,
    guild: guildData,
    legal: legalData,
    defaultLineup: DEFAULT_LINEUP.map(u => ({ heroId: u.heroId, cell: u.cell }))
  };
  return base;
}

/** Ctx cho client: now từ máy, rng seed theo now (server sẽ cấp seed riêng). ad là xác nhận quảng cáo thưởng (ctx.ad), purchase là xác nhận thanh toán (ctx.purchase). */
export function makeCtx(now: number, seed = now, dev = false, ad?: Ctx['ad'], purchase?: Ctx['purchase']): Ctx {
  return { now, rng: new Rng(seed >>> 0), content: defaultContent(), dev, ...(ad ? { ad } : {}), ...(purchase ? { purchase } : {}) };
}
