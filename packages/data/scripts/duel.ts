// Đo cân bằng Giải Cân Não (bảng số). Mỗi lượt là một bot chọn gói và mua ngẫu nhiên tới 9 thắng hoặc 3 thua, đối
// thủ mỗi trận là một bot ngẫu nhiên khác cùng số trận thắng thua (cùng tiền). Tỷ lệ thắng tính theo từng tướng ra sân của cả hai bên.
// Dùng: node scripts/run.mjs scripts/duel.ts [số lượt, mặc định 2000] [--jobs N] [--adjust] ; --adjust in hệ số gợi ý.
import { hashSeed, Rng, simulateBattle } from '@nxt/sim';
import { content, duelData, duelOffer, duelPacks, duelPlace, duelPool, duelPrice, duelRelicIds, isFront, standardData } from '../src';
import type { DuelTeam } from '../src';
import { duelBattleInput, makeCtx } from '../../core/src';

type Cell = [number, number];
interface Tally {
  fights: number; left: number; timeout: number; runs: number; perfect: number; wins: number[]; time: number;
  hero: Record<string, Cell>; relic: Record<string, Cell>; faction: Record<string, Cell>; mono: Record<string, Cell>; rarity: Record<string, Cell>;
}
const blank = (): Tally => ({ fights: 0, left: 0, timeout: 0, runs: 0, perfect: 0, wins: Array.from({ length: 10 }, () => 0), time: 0, hero: {}, relic: {}, faction: {}, mono: {}, rarity: {} });
const add = (m: Record<string, Cell>, k: string, win: number, n = 1) => { const c = (m[k] ??= [0, 0]); c[0] += win * n; c[1] += n; };

/** Bot mua ngẫu nhiên từng trận một. */
class Shopper {
  private rng: Rng;
  private up: Record<string, number>;
  private relics: string[];
  private coins = duelData.coins.start;
  round = 0;
  constructor(private seed: number, private pool: string[]) {
    this.rng = new Rng(hashSeed('duel-measure', seed));
    const p = duelPacks(seed, pool)[this.rng.int(duelData.packs)]!;
    this.up = Object.fromEntries(p.heroes.map(h => [h, 0]));
    this.relics = [p.relic];
    this.shop();
  }
  next(win: boolean) { this.round++; this.coins += win ? duelData.coins.win : duelData.coins.lose; this.shop(); }
  private shop() {
    for (let roll = 0; roll < 6; roll++) {
      const goods = duelOffer(this.seed, this.round, roll, this.pool, this.up, this.relics);
      while (goods.length) {
        const g = goods.splice(this.rng.int(goods.length), 1)[0]!;
        const cost = duelPrice(g);
        const have = Object.keys(this.up).length;
        if (cost > this.coins || (g.kind === 'relic' && have < duelData.team)) continue;
        if (g.kind === 'relic') this.relics.push(g.id);
        else if (this.up[g.id] !== undefined) this.up[g.id]!++;
        else if (have < duelData.team + duelData.bench) this.up[g.id] = 0;
        else continue;
        this.coins -= cost;
      }
      if (this.coins < duelData.coins.reroll + duelData.price.R) return;
      this.coins -= duelData.coins.reroll;
    }
  }
  /** Ra sân ngẫu nhiên, người lên nhiều sao dễ được chọn hơn, luôn có người đứng trước nếu có. */
  team(): DuelTeam {
    const bag = Object.keys(this.up);
    const ids: string[] = [];
    while (ids.length < duelData.team && bag.length) {
      let x = this.rng.next() * bag.reduce((a, id) => a + 1 + 2 * this.up[id]!, 0);
      const i = Math.max(0, bag.findIndex(id => (x -= 1 + 2 * this.up[id]!) < 0));
      ids.push(bag.splice(i, 1)[0]!);
    }
    const f = bag.find(isFront);
    if (f && !ids.some(isFront)) ids[ids.length - 1] = f;
    return { slots: duelPlace(ids), up: Object.fromEntries(ids.map(id => [id, this.up[id]!])), relics: [...this.relics] };
  }
}

function count(t: Tally, team: DuelTeam, win: number) {
  const f = new Map<string, number>();
  for (const s of team.slots) {
    const h = content.heroes[s.h]!;
    add(t.hero, s.h, win);
    add(t.faction, h.faction, win);
    add(t.rarity, h.rarity, win);
    f.set(h.faction, (f.get(h.faction) ?? 0) + 1);
  }
  for (const [k, n] of f) if (n >= 3) add(t.mono, k, win);
  for (const r of team.relics) add(t.relic, r, win);
}

export function measure(from: number, to: number): Tally {
  const t = blank();
  const game = makeCtx(Date.UTC(2027, 5, 1), 1, false).content;
  for (let i = from; i < to; i++) {
    const week = new Date(Date.UTC(2027, 0, 4) + (i % 60) * 7 * 86_400_000).toISOString().slice(0, 10);
    const pool = duelPool(week);
    const me = new Shopper(hashSeed('me', i), pool);
    const foe = new Shopper(hashSeed('foe', i), pool);
    let w = 0, l = 0;
    while (w < duelData.wins && l < duelData.losses) {
      const a = me.team(), b = foe.team();
      const log = simulateBattle(duelBattleInput(a, b, hashSeed('fight', i, w, l), game), content);
      const win = log.winner === 0 ? 1 : 0;
      t.fights++; t.left += win; t.time += log.duration;
      if (log.duration >= duelData.maxTime - 0.05) t.timeout++;
      count(t, a, win); count(t, b, 1 - win);
      if (win) w++; else l++;
      // Đối thủ có cùng số trận thắng thua nên cùng tiền.
      me.next(!!win); foe.next(!!win);
    }
    t.runs++; t.wins[w]!++; if (w >= duelData.wins) t.perfect++;
  }
  return t;
}

function merge(a: Tally, b: Tally): Tally {
  for (const k of ['fights', 'left', 'timeout', 'runs', 'perfect', 'time'] as const) a[k] += b[k];
  b.wins.forEach((n, i) => { a.wins[i]! += n; });
  for (const k of ['hero', 'relic', 'faction', 'mono', 'rarity'] as const) {
    for (const [id, [x, n]] of Object.entries(b[k])) { const c = (a[k][id] ??= [0, 0]); c[0] += x; c[1] += n; }
  }
  return a;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const rows = (m: Record<string, Cell>) => Object.entries(m).map(([id, [w, n]]) => ({ id, p: w / n, n })).sort((a, b) => b.p - a.p);

export async function main(args: string[]): Promise<number> {
  const part = args.indexOf('--part');
  if (part >= 0) { console.log(`JSON${JSON.stringify(measure(Number(args[part + 1]), Number(args[part + 2])))}`); return 0; }
  const runs = Number(args.find(a => /^\d+$/.test(a)) ?? 2000);
  const jobs = args.includes('--jobs') ? Number(args[args.indexOf('--jobs') + 1]) : 10;
  // Gói data không có kiểu node nên nạp động.
  const cp = (await import(/* @vite-ignore */ ['node', 'child_process'].join(':'))) as {
    execFile(f: string, a: string[], o: object, cb: (e: Error | null, out: string) => void): void;
  };
  const node = (globalThis as unknown as { process: { execPath: string } }).process.execPath;
  const parts = await Promise.all(Array.from({ length: jobs }, (_, k) => new Promise<Tally>((res, rej) => {
    const a = ['scripts/run.mjs', 'scripts/duel.ts', '--part', String(Math.floor((runs * k) / jobs)), String(Math.floor((runs * (k + 1)) / jobs))];
    cp.execFile(node, a, { maxBuffer: 1e8 }, (e, out) => { const j = out.split('\n').find(x => x.startsWith('JSON')); if (e || !j) rej(e ?? new Error(out)); else res(JSON.parse(j.slice(4)) as Tally); });
  })));
  const t = parts.reduce(merge, blank());
  console.log(`${t.runs} lượt, ${t.fights} trận, trung bình ${(t.time / t.fights).toFixed(1)} giây, bên trái thắng ${pct(t.left / t.fights)}, hết giờ ${pct(t.timeout / t.fights)}, trọn lượt ${pct(t.perfect / t.runs)}`);
  console.log('số lượt theo trận thắng', t.wins.join(' '));
  for (const [name, m] of [['Phe', t.faction], ['Đội từ 3 người một phe', t.mono], ['Độ hiếm', t.rarity]] as const) console.log(name, rows(m).map(r => `${r.id} ${pct(r.p)} (${r.n})`).join(', '));
  console.log('Tướng', rows(t.hero).map(r => `${r.id} ${(r.p * 100).toFixed(0)}`).join(', '));
  console.log('Di vật', rows(t.relic).map(r => `${r.id} ${(r.p * 100).toFixed(0)}`).join(', '));
  const out = [...rows(t.hero), ...rows(t.relic)].filter(r => r.p > 0.6 || r.p < 0.4);
  console.log(`Ngoài 40% đến 60%: ${out.map(r => `${r.id} ${pct(r.p)}`).join(', ') || 'không có'}`);
  if (args.includes('--adjust')) {
    // Kéo mỗi tướng, di vật về gần mốc của mình; bước nhỏ để đo lại vài vòng.
    const goal: Record<string, number> = { R: 0.485, SR: 0.495, SSR: 0.51, UR: 0.53 };
    const adj = Object.fromEntries(rows(t.hero).map(r => {
      const gap = goal[content.heroes[r.id]!.rarity]! - r.p;
      return [r.id, Math.max(-0.5, Math.min(0.5, Math.round(((standardData.adjust[r.id] ?? 0) + gap * 1.6) * 100) / 100))] as const;
    }).filter(([, v]) => v !== 0).sort((a, b) => a[0].localeCompare(b[0])));
    const rel = Object.fromEntries(duelRelicIds.map(id => {
      const [w, n] = t.relic[id] ?? [1, 2];
      return [id, Math.max(0.3, Math.min(2.5, Math.round((duelData.relicScale[id] ?? 1) * (1 + (0.515 - w / n) * 3) * 20) / 20))] as const;
    }).filter(([, v]) => v !== 1));
    console.log(`ADJUST${JSON.stringify(adj)}`);
    console.log(`RELIC${JSON.stringify(rel)}`);
  }
  return 0;
}
