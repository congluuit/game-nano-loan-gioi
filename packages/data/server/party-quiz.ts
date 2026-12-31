// Ngân hàng câu đố Liên Hoan Bang, kèm đáp án. Chỉ apps/api và test import (@nxt/data/party-quiz); bản game cho người chơi không
// được chứa file này (apps/api test/guild-party.test.ts canh).
import { heroes, isReleasedAt, releaseData } from '../src';
import { PARTY_KINDS } from '../src/guild_party';
import type { GuildPartyData, PartyKind } from '../src/guild_party';
import { content, ROLE_NAMES } from '../src/content';
import json from './party_quiz.json';

export type QuizField = 'title' | 'quote' | 'basic' | 'ultimate' | 'transcend' | 'passive' | 'faction' | 'role' | 'beats';
export type QuizDef =
  | { id: string; kind: 'hero'; ask: 'who' | 'what'; hero: string; f: QuizField; text: string; w: string[] }
  | { id: string; kind: 'shadow' | 'skill'; hero: string; art: string; w: string[] }
  | { id: string; kind: 'idiom'; text: string; a: string; w: string[] };

export interface QuizQuestion { id: string; kind: PartyKind; text: string; art?: string; answer: string; wrong: string[] }

export const partyQuiz = (json as unknown as { questions: QuizDef[] }).questions;

const ROLE: Record<string, string> = ROLE_NAMES;
const factionName = (id: string) => content.factions[id]?.name ?? '';

/** Chữ của một mục ở tướng; faction và role trả khóa (tên lấy bằng label). */
export function quizValue(id: string, f: QuizField): string {
  if (f === 'beats') return content.factions[id]?.beats ?? '';
  const h = heroes[id];
  if (!h) return '';
  switch (f) {
    case 'faction': return h.faction;
    case 'role': return h.role;
    case 'title': return h.title;
    case 'quote': return (h as { quote?: string }).quote ?? '';
    default: return (h[f] as { name?: string } | undefined)?.name ?? '';
  }
}

const label = (f: QuizField, v: string) => (f === 'role' ? ROLE[v] ?? '' : f === 'faction' || f === 'beats' ? factionName(v) : v);
const keyed = (f: QuizField) => f === 'role' || f === 'faction' || f === 'beats';
const nameOf = (id: string) => heroes[id]?.name ?? '';

export function quizQuestion(q: QuizDef): QuizQuestion {
  switch (q.kind) {
    case 'idiom': return { id: q.id, kind: q.kind, text: q.text, answer: q.a, wrong: q.w };
    case 'shadow': return { id: q.id, kind: q.kind, text: 'Bóng này là của ai?', art: q.art, answer: nameOf(q.hero), wrong: q.w.map(nameOf) };
    case 'skill': return { id: q.id, kind: q.kind, text: 'Hình này là tuyệt kỹ nào?', art: q.art, answer: quizValue(q.hero, 'ultimate'), wrong: q.w.map(h => quizValue(h, 'ultimate')) };
    case 'hero': {
      const v = quizValue(q.hero, q.f);
      if (q.ask === 'who') return { id: q.id, kind: q.kind, text: q.text.replace('{v}', label(q.f, v)), answer: nameOf(q.hero), wrong: q.w.map(nameOf) };
      const text = q.text.replace('{h}', q.f === 'beats' ? factionName(q.hero) : nameOf(q.hero));
      return { id: q.id, kind: q.kind, text, answer: label(q.f, v), wrong: q.w.map(x => label(q.f, keyed(q.f) ? x : quizValue(x, q.f))) };
    }
  }
}

/** Bộ câu cho một buổi: đủ số mỗi loại, tránh câu mới hỏi gần đây khi còn đủ câu khác, xáo thứ tự. */
export function pickQuiz(d: GuildPartyData, seen: ReadonlySet<string>, rng: () => number): QuizQuestion[] {
  const shuffle = <T>(xs: T[]): T[] => {
    for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [xs[i], xs[j]] = [xs[j]!, xs[i]!]; }
    return xs;
  };
  const out: QuizDef[] = [];
  for (const k of PARTY_KINDS) {
    const pool = shuffle(partyQuiz.filter(q => q.kind === k));
    out.push(...[...pool.filter(q => !seen.has(q.id)), ...pool.filter(q => seen.has(q.id))].slice(0, d.mix[k]));
  }
  return shuffle(out).map(quizQuestion);
}

export function validatePartyQuiz(qs: readonly QuizDef[] = partyQuiz, now = Date.parse('2026-12-25T00:00:00Z')): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  const arts = new Set<string>();
  for (const q of qs) {
    const bad = (m: string) => errs.push(`${q.id}: ${m}`);
    if (ids.has(q.id)) bad('trùng id');
    ids.add(q.id);
    const r = quizQuestion(q);
    if (r.wrong.length !== 3) bad('phải có ba đáp án sai');
    if (new Set([r.answer, ...r.wrong].map(x => x.toLowerCase())).size !== 1 + r.wrong.length) bad('đáp án trùng nhau');
    if ([r.text, r.answer, ...r.wrong].some(x => !x.trim() || /[{}]/.test(x))) bad('thiếu chữ');
    if (q.kind === 'idiom') { if (!q.text.includes('____')) bad('thiếu chỗ trống'); continue; }
    if (q.kind !== 'hero') {
      if (arts.has(q.art) || !/^[0-9a-f]{10}$/.test(q.art)) bad('tên ảnh sai');
      arts.add(q.art);
    }
    const heroIds = q.kind === 'hero' && q.f === 'beats' ? [] : [q.hero, ...(q.kind === 'hero' && q.ask === 'what' && keyed(q.f) ? [] : q.w)];
    for (const h of heroIds) {
      if (!heroes[h] || heroes[h]!.monster) bad(`không có tướng ${h}`);
      else if (!isReleasedAt(releaseData, 'hero', h, now)) bad(`tướng ${h} chưa ra mắt`);
    }
    if (q.kind === 'hero') {
      if (!q.text.includes(q.ask === 'who' ? '{v}' : '{h}')) bad('câu thiếu chỗ điền');
      const v = quizValue(q.hero, q.f);
      if (q.ask === 'who' && q.w.some(h => quizValue(h, q.f) === v)) bad('đáp án sai cũng đúng');
      if (r.text.toLowerCase().includes(r.answer.toLowerCase())) bad('câu hỏi lộ đáp án');
    }
  }
  return errs;
}
