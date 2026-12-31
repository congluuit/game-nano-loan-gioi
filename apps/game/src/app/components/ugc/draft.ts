// Đề đang dựng dở, giữ ở localStorage nên thoát game hay mất mạng vẫn còn.
import { ugcBasketError, ugcContentKey, ugcDefenseError, ugcHeroes, ugcSignature, ugcTeamError, ugcTitleOk } from '@nxt/core';
import type { GameContent, Slot, UgcDraft } from '@nxt/core';
import { ugcData } from '@nxt/data';
import type { UgcTitle } from '@nxt/data';

export type MakeStep = 'defense' | 'basket' | 'solve' | 'post';
export const MAKE_STEPS: readonly MakeStep[] = ['defense', 'basket', 'solve', 'post'];

export interface MakeDraft extends UgcDraft {
  title: UgcTitle;
  /** Đội tự giải đang xếp. */
  team: Slot[];
  /** Dấu của đề và đội lúc thắng; lệch với hiện tại là phải giải lại. */
  won: string;
}

const KEY = 'nxt-ugc-draft';
const any = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

export const randomTitle = (): UgcTitle => [any(ugcData.titles.a), any(ugcData.titles.b)];

export const newDraft = (): MakeDraft => ({
  defense: [], basket: [], seed: Math.floor(Math.random() * 0x7fffffff), title: randomTitle(), team: [], won: ''
});

/** Dấu gồm đề, seed, đội giải và luật trận: đổi bất cứ thứ gì thì lần thắng cũ hết giá trị. */
export const wonKey = (d: MakeDraft, content: GameContent): string =>
  `${ugcSignature(d)}|${d.seed}|${ugcContentKey(content)}|${d.team.map(s => `${s.cell}:${s.heroId}`).sort().join()}`;

export const isSolved = (d: MakeDraft, content: GameContent): boolean => d.won !== '' && d.won === wonKey(d, content);

/** Đọc lại bản lưu: bỏ tướng lạ, ô trùng, người ngoài rổ. */
export function cleanDraft(raw: unknown, content: GameContent, now: number): MakeDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof MakeDraft, unknown>>;
  const known = new Set(ugcHeroes(content, now));
  const slots = (v: unknown, max: number, ok: (id: string) => boolean): Slot[] => {
    const out: Slot[] = [];
    for (const s of Array.isArray(v) ? (v as (Partial<Slot> | null)[]) : []) {
      if (!s || typeof s.heroId !== 'string' || !ok(s.heroId) || !Number.isInteger(s.cell) || s.cell! < 0 || s.cell! > 8) continue;
      if (out.length < max && !out.some(o => o.heroId === s.heroId || o.cell === s.cell)) out.push({ heroId: s.heroId, cell: s.cell! });
    }
    return out;
  };
  const basket = [...new Set((Array.isArray(r.basket) ? r.basket : []).filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, ugcData.basket);
  const seed = r.seed;
  return {
    defense: slots(r.defense, 5, id => known.has(id)), basket, team: slots(r.team, ugcData.pick, id => basket.includes(id)),
    seed: Number.isInteger(seed) && (seed as number) >= 0 && (seed as number) <= 0x7fffffff ? (seed as number) : newDraft().seed,
    title: ugcTitleOk(r.title) ? r.title : randomTitle(), won: typeof r.won === 'string' ? r.won : ''
  };
}

export function loadDraft(content: GameContent, now: number): MakeDraft | null {
  try { return cleanDraft(JSON.parse(localStorage.getItem(KEY) ?? 'null'), content, now); } catch { return null; }
}

export function saveDraft(d: MakeDraft | null): void {
  try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch { /* bộ nhớ máy đầy: đề vẫn ở trong phiên này */ }
}

/** Bước này xong chưa; bước sau chỉ mở khi mọi bước trước đã xong. */
export function stepDone(d: MakeDraft, step: MakeStep, content: GameContent, now: number): boolean {
  switch (step) {
    case 'defense': return !ugcDefenseError(d.defense, content, now);
    case 'basket': return !ugcBasketError(d.basket, content, now);
    case 'solve': return !ugcTeamError(d.team, d.basket) && isSolved(d, content);
    case 'post': return false;
  }
}

/** Đặt tướng đang cầm vào ô, ô có người thì đổi chỗ. null là đội đã đủ người. */
export function placeAt(slots: readonly Slot[], heroId: string, cell: number, max: number): Slot[] | null {
  const from = slots.find(s => s.heroId === heroId)?.cell;
  const there = slots.find(s => s.cell === cell);
  const next = slots.filter(s => s.heroId !== heroId && s.cell !== cell);
  next.push({ heroId, cell });
  if (there && there.heroId !== heroId && from !== undefined) next.push({ heroId: there.heroId, cell: from });
  return next.length > max ? null : next;
}

/** Bỏ dấu để tìm tên tướng bằng bàn phím không dấu. */
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
