// Mô phỏng Chợ Phiên bằng luật thật của core (bảng số): một cụm người chơi ảo ra chợ, giành và đòi nợ trong vài ngày,
// in phần Xu Chợ thất thoát mỗi ngày. Người chơi tới chợ sau giờ mở 0 đến 90 phút, quay lại nhận hàng 40 đến 150 phút sau.
// Dùng: node scripts/run.mjs scripts/market.ts [--people 120] [--days 7] [--seed 1] [--greedy] ; --greedy: ai cũng đi giành hết lượt.
import { hashSeed, Rng, simulateBattle } from '@nxt/sim';
import { marketData, marketDailyCoins, marketSession, marketSplit } from '../src';
import {
  apply, battleInputFor, battleStats, freshState, makeCtx, marketAutoPicks, marketDefense, marketKey, marketRun, marketStall, marketStallError, marketStallSafe, marketView
} from '../../core/src';
import type { Command, Ctx, MarketExt, PlayerState } from '../../core/src';

const MIN = 60_000, DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 4, 22); // 05:00 sáng giờ Việt Nam

interface Person { id: string; state: PlayerState; join: number; raids: number }
interface Tally { potential: number; lost: number; raided: number; crates: number; stolen: number; fights: number; wins: number; missed: number; revenge: number; paid: number; slow: number }
const blank = (): Tally => ({ potential: 0, lost: 0, raided: 0, crates: 0, stolen: 0, fights: 0, wins: 0, missed: 0, revenge: 0, paid: 0, slow: 0 });

export function main(args: string[]): number {
  const num = (k: string, d: number) => { const i = args.indexOf(k); return i < 0 ? d : Number(args[i + 1]) || d; };
  const people = num('--people', 120), days = num('--days', 7), greedy = args.includes('--greedy');
  const rng = new Rng(hashSeed('market-sim', num('--seed', 1)));
  const content = makeCtx(T0).content;
  const ctx = (now: number, market?: MarketExt, system = false): Ctx => ({ ...makeCtx(now, rng.int(2 ** 31)), ext: { market: market ?? {} }, ...(system ? { system } : {}) });
  const run = (p: Person, cmd: Command, c: Ctx) => {
    const r = apply(p.state, cmd, c);
    if (r.ok) p.state = r.state;
    return r;
  };
  const pool = content.heroOrder.filter(h => content.sim.heroes[h]);

  const all: Person[] = Array.from({ length: people }, (_, i) => {
    const s = freshState(T0 - i * 1000);
    const some = Object.values(s.heroes)[0]!;
    const level = 60 + rng.int(60);
    const own = [...pool].sort((a, b) => hashSeed(a, i) - hashSeed(b, i)).slice(0, 18 + rng.int(16));
    const heroes = Object.fromEntries(own.map(h => [h, { ...some, level: level + rng.int(12) }]));
    const state = { ...s, heroes, campaign: { ...s.campaign, cleared: 130 + rng.int(60) } };
    return { id: `p${i}`, state: { ...state, market: undefined } as unknown as PlayerState, join: 0.35 + rng.next() * 0.6, raids: greedy ? 5 : [0, 0, 1, 1, 2, 3][rng.int(6)]! };
  });

  const bare = new Map(all.map(p => [p.id, marketStall(p.state, { now: T0, content })]));
  const power = new Map([...bare].map(([id, s]) => [id, s.power]));
  const byDay = Array.from({ length: days }, blank);
  const fight = (me: Person, foe: Person, slot: { s: string; i: number; t: number }, now: number, t: Tally, debt?: string): boolean => {
    const team = marketDefense(me.state, content);
    const spec = { mode: 'market' as const, key: marketKey(foe.id, slot.s, slot.i), args: { team, ...(debt ? { target: debt } : {}) } };
    const st = run(me, { kind: 'start_battle', spec }, ctx(now, { raid: { id: foe.id, name: foe.id, s: slot.s, i: slot.i, t: slot.t, units: bare.get(foe.id)!.units } }));
    if (!st.ok) return false;
    t.fights++;
    const session = me.state.battle.session!;
    const log = simulateBattle(battleInputFor(me.state, session, content), content.sim);
    let taken = false;
    if (log.duration >= marketData.raid.maxTime - 0.1) t.slow++;
    if (log.winner === 0) {
      t.wins++;
      const r = run(foe, { kind: 'market_robbed', raid: `${me.id}:${session.id}`, by: me.id, name: me.id, session: slot.s, slot: slot.i, ...(marketRun(session).debt ? { revenge: true } : {}) }, ctx(now, undefined, true));
      taken = r.ok && r.result.meta?.['taken'] === true;
      if (taken) { t.lost += marketSplit(slot.t).taken; t.stolen++; if (debt) t.paid++; } else t.missed++;
    }
    run(me, { kind: 'submit_battle', battleId: session.id, inputs: [], summary: { winner: log.winner, duration: log.duration, ...battleStats(log) } }, ctx(now, { result: { taken } }));
    return taken;
  };

  type Event = { at: number; p: Person; back: boolean };
  const events: Event[] = [];
  for (const p of all) {
    for (let s = marketSession(T0, content.economy.daily); s.start < T0 + days * DAY; s = marketSession(s.end, content.economy.daily)) {
      if (s.start < T0 || rng.next() > p.join) continue;
      const at = s.start + rng.int(90) * MIN;
      events.push({ at, p, back: false }, { at: at + (40 + rng.int(110)) * MIN, p, back: true });
    }
  }
  events.sort((a, b) => a.at - b.at);

  const ranked = [...all].sort((a, b) => power.get(a.id)! - power.get(b.id)!);
  for (const { at, p, back } of events) {
    const t = byDay[Math.min(days - 1, Math.floor((at - T0) / DAY))]!;
    const o = { now: at, content };
    if (marketView(p.state, o).ready) run(p, { kind: 'market_collect' }, ctx(at));
    const picks = marketAutoPicks(p.state, o);
    if (picks.length && run(p, { kind: 'market_assign', picks }, ctx(at)).ok) {
      t.crates += picks.length;
      const v = marketView(p.state, o);
      t.potential += picks.reduce((a, x) => a + v.slots[x.slot]!.coins, 0);
    }
    if (back && !greedy) continue;
    const open = (f: Person) => {
      // Đội giữ sạp không đổi trong cả lượt đo nên chỉ dựng một lần, phần còn lại đọc thẳng từ state.
      const moving = (f.state.market?.crates ?? []).filter(c => c.st === 'go' && c.end > at);
      if (!moving.length) return [];
      const stall = { ...bare.get(f.id)!, crates: moving, safe: marketStallSafe(f.state, o) };
      return moving.filter(c => !marketStallError(stall, c.s, c.i, at)).sort((a, b) => b.t - a.t);
    };
    for (const d of marketView(p.state, o).debts) {
      const foe = all.find(x => x.id === d.by)!;
      const c = open(foe)[0];
      if (!d.used && c) { t.revenge++; fight(p, foe, c, at, t, d.id); }
    }
    const i = ranked.indexOf(p);
    const near = ranked.slice(Math.max(0, i - 16), i + 17).filter(x => x !== p && x.state.market?.crates.some(c => c.st === 'go' && c.end > at));
    const street = near.sort((a, b) => hashSeed(p.id, a.id, at) - hashSeed(p.id, b.id, at)).slice(0, marketData.neighbors);
    // Người chơi thật chọn sạp yếu hơn trước.
    street.sort((a, b) => power.get(a.id)! - power.get(b.id)!);
    let left = Math.min(marketView(p.state, o).raidsLeft, greedy ? 5 : Math.min(p.raids, 2));
    for (const foe of street) {
      if (left <= 0) break;
      const c = open(foe)[0];
      if (c) { left--; fight(p, foe, c, at, t); }
    }
  }

  const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '0%');
  const row = (name: string, t: Tally) => `| ${name} | ${t.crates} | ${t.potential} | ${t.lost} | ${pct(t.lost, t.potential)} | ${pct(t.stolen, t.crates)} | ${t.fights} | ${pct(t.wins, t.fights)} | ${t.revenge} | ${t.paid} |`;
  const sum = byDay.reduce((a, t) => { for (const k of Object.keys(a) as (keyof Tally)[]) a[k] += t[k]; return a; }, blank());
  console.log(`${people} người, ${days} ngày${greedy ? ', ai cũng đi giành hết lượt' : ''}. Giao đủ mọi kiện một ngày trung bình ${marketDailyCoins()} Xu Chợ.\n`);
  console.log('| Ngày | Kiện | Xu nếu giao đủ | Xu mất | Thất thoát | Kiện bị giành | Trận | Thắng | Đi đòi | Đòi được |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  byDay.forEach((t, i) => console.log(row(String(i + 1), t)));
  console.log(row('Tổng', sum));
  const worst = all.map(p => p.state.market?.total ?? 0);
  console.log(`\nKiện giao được mỗi người: ít nhất ${Math.min(...worst)}, nhiều nhất ${Math.max(...worst)}. Trận hết giờ ${pct(sum.slow, sum.fights)}. Thắng mà kiện đã đi mất: ${sum.missed}.`);
  return sum.lost / sum.potential < 0.15 ? 0 : 1;
}
