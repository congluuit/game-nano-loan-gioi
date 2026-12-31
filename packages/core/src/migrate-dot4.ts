// Dọn các nhánh tùy chọn khi nạp save (migrate.ts normalize gọi). Nhánh thiếu hay hỏng nặng thì bỏ (như chưa có tiến độ).
import { guildSkillDefs } from '@nxt/data';
import type { EndlessState, HeroId, HeroIntimacy, IntimacyState, PinpullState, PlayerState, RookieState } from './state';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const cnt = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const str = (x: unknown): string => (typeof x === 'string' ? x.slice(0, 40) : '');
const strs = (x: unknown, max: number): string[] => (Array.isArray(x) ? [...new Set(x.filter((t): t is string => typeof t === 'string'))].slice(0, max) : []);

function cleanPinpull(x: unknown): PinpullState | null {
  if (!isObj(x)) return null;
  return { day: str(x['day']), won: strs(x['won'], 3), streak: cnt(x['streak']), lastFull: str(x['lastFull']), total: cnt(x['total']) };
}

function cleanGuildSkills(x: unknown): Record<string, number> | null {
  if (!isObj(x)) return null;
  const out: Record<string, number> = {};
  for (const d of guildSkillDefs()) {
    const lv = Math.min(d.max, cnt(x[d.id]));
    if (lv > 0) out[d.id] = lv;
  }
  return Object.keys(out).length ? out : null;
}

function cleanIntimacy(x: unknown, heroes: PlayerState['heroes']): IntimacyState | null {
  if (!isObj(x)) return null;
  const hs: Record<HeroId, HeroIntimacy> = {};
  const raw = isObj(x['heroes']) ? x['heroes'] : {};
  for (const [id, v] of Object.entries(raw)) {
    if (!(id in heroes) || !isObj(v)) continue;
    const exp = cnt(v['exp']);
    const wins = cnt(v['wins']);
    if (exp > 0 || wins > 0 || cnt(v['claimed']) > 0) hs[id] = { exp, claimed: Math.min(10, cnt(v['claimed'])), ...(wins ? { wins } : {}) };
  }
  const battle: Record<HeroId, number> = {};
  const rb = isObj(x['battle']) ? x['battle'] : {};
  for (const [id, v] of Object.entries(rb)) if (id in heroes && cnt(v) > 0) battle[id] = cnt(v);
  return { day: str(x['day']), battle, gifts: cnt(x['gifts']), heroes: hs };
}

function cleanRookie(x: unknown): RookieState | null {
  if (!isObj(x)) return null;
  const pending = Array.isArray(x['pending']) ? x['pending'].filter((t): t is string => typeof t === 'string').slice(0, 10) : null;
  const done = x['done'] === true;
  return { rolls: cnt(x['rolls']), pending: done ? null : pending, done };
}

function cleanEndless(x: unknown): EndlessState | null {
  if (!isObj(x) || cnt(x['season']) < 1) return null;
  const floor = cnt(x['floor']), prev = cnt(x['prev']);
  return { season: cnt(x['season']), floor, prev, best: Math.max(floor, prev, cnt(x['best'])) };
}

/** Gắn các nhánh đã dọn vào s (save đã chuẩn hóa) từ raw (save gốc). */
export function cleanDot4(s: PlayerState, raw: Obj): void {
  const pinpull = cleanPinpull(raw['pinpull']);
  if (pinpull) s.pinpull = pinpull;
  const gs = cleanGuildSkills(raw['guildSkills']);
  if (gs) s.guildSkills = gs;
  const intimacy = cleanIntimacy(raw['intimacy'], s.heroes);
  if (intimacy) s.intimacy = intimacy;
  const rookie = cleanRookie(raw['rookie']);
  if (rookie) s.rookie = rookie;
  const endless = cleanEndless(raw['endless']);
  if (endless) s.endless = endless;
}
