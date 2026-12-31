// Cân bằng Mê Cung (maze.json). Dùng chung cho test/maze-balance.test.ts (ngưỡng) và
// scripts/maze-tune.ts (in bảng, dò power).
// Bot đi một lượt (runMaze) bằng sim thật, không cần @nxt/core, theo đúng luật Mê Cung ở đầu src/maze.ts:
//   - Đội: đội mẫu ngày 14 (DAY_SAMPLES ngày 14 của campaign-lib: DEFAULT_LINEUP cấp 70, SSR 5 sao thức tỉnh, SR 5 sao, đồ bậc 4
//     Hiếm +8), lực chiến khoảng 134.900 như dòng ngày 14 của arena.json seats.dayRef. Lực chiến gốc của lượt như core mazePower:
//     tổng lực chiến từng tướng đứng một mình của 5 tướng mạnh nhất (mazeBasePower, thấp hơn teamPower cả đội vì không có trận
//     pháp, duyên).
//   - Trận như core battleInputFor nhánh maze: không Hợp Kích, maxTime và luật mazeBattleModifiers (luật chung, luật boss tầng,
//     luật di vật), địch mazeEnemy. Đội ta là tướng còn đứng (tướng gốc giữ ô, lính đánh thuê lấp ô trống), tối đa 5; bonus di vật cộng
//     vào bonus của tướng (mazeRelicEffects), nộ di vật cộng vào nộ lúc vào trận (UnitInput.rage, kẹp 100).
//   - Máu giữ qua trận: máu vào trận = tỷ lệ máu còn x máu tối đa trong trận (unitStats x HP_SCALE), máu ra trận đọc từ
//     BattleLog.finalHp chia máu tối đa của UnitSnap; về 0 là ngã, nằm tới suối. Nộ giữ qua trận: vào lượt và lính mới thuê nộ 0,
//     vào trận bằng nộ cuối trận trước (BattleLog.finalRage) cộng nộ di vật. Thua thì mọi người ra trận ngã; còn ai sống (lính chưa
//     ra trận) thì đánh lại ô đó, hết người là hết lượt (dừng ở tầng đó).
//   - Thắng: hồi heal của di vật cho tướng còn đứng; thắng elite, boss thì chọn di vật. Suối: hồi springHeal, hồi sinh tướng ngã.
//     Trại lính: thuê một lính nếu chưa đủ mercMax. Thương nhân: mua hồi máu khi có tướng dưới 70% máu, mua di vật, lính.
// Ba kiểu chơi (MazePolicy):
//   - 'smart': chọn đường nhìn trước hai ô (đau thì tìm suối, khỏe thì đánh tinh anh, luôn thích di vật, trại khi thiếu người),
//     di vật chấm theo độ hiếm và phần đội được áp (món theo vai, phe chỉ tính tướng đúng vai, phe; Lệnh Cấm Nghỉ Phép bị trừ khi
//     đội có hồi máu), lính ưu tiên SSR và vai đội đang thiếu.
//   - 'randomRelic': đường và thương nhân như smart, di vật chọn bừa.
//   - 'random': mọi thứ chọn bừa, không mua gì ở thương nhân.
// D = mazeDataFor(id mùa) thì đi bốn tầng, ô sự kiện smart chọn theo điểm kỳ vọng (eventScore), hai kiểu kia chọn bừa.
import { hashSeed, HP_SCALE, Rng, simulateBattle, teamPower, unitStats } from '@nxt/sim';
import type { BattleLog, UnitInput } from '@nxt/sim';
import {
  content, heroes, mazeBattleModifiers, mazeCampOffer, mazeData, mazeEnemy, mazeFloor, mazeMerchantOffer, mazeNodeReward, mazeRelicById,
  mazeEventAt, mazeEventRoll, mazeEventTeam, mazeRelicEffects, mazeRelicOffer, mazeSeasonData
} from '../src';
import type { MazeData, MazeEventFx, MazeFloor, MazeMerc, MazeNode, Reward } from '../src';
import { DAY_SAMPLES, sampleTeam } from './campaign-lib';

export type MazePolicy = 'smart' | 'randomRelic' | 'random';

/** Đội mẫu ngày day (DAY_SAMPLES). */
export const mazeSampleTeam = (day = 14): UnitInput[] => sampleTeam(DAY_SAMPLES.find(s => s.day === day)!);

/**
 * Lực chiến gốc của lượt như core mazePower: tổng lực chiến từng tướng đứng một mình (không trận pháp, duyên) của 5 tướng mạnh nhất.
 * Bot chỉ có 5 tướng của đội mẫu nên là tổng 5 tướng đó.
 */
export function mazeBasePower(team: readonly UnitInput[]): number {
  return team.map(u => teamPower([u], content)).sort((a, b) => b - a).slice(0, 5).reduce((a, x) => a + x, 0);
}

/** Ô ưu tiên cho lính đánh thuê khi tướng gốc ngã hay còn ô trống. */
const MERC_CELLS = [3, 5, 2, 7, 0, 1, 4, 6, 8];

interface Member { unit: UnitInput; hp: number; rage: number; merc: boolean }

export interface MazeRun {
  /** Số tầng đã qua (0..floors). */
  cleared: number;
  /** Số trận đánh, xu nhận, xu tiêu ở thương nhân, di vật cuối lượt. */
  fights: number;
  coins: number;
  spent: number;
  relics: string[];
  mercs: number;
  /** Số ô đã đi theo loại (cả ô thua). */
  visits: Record<string, number>;
  /** Ô thua (nếu có) và loại ô. */
  lostAt?: string;
  lostKind?: string;
}

const coinOf = (r: Reward, d: MazeData) => r.reduce((a, x) => a + (x.item === d.currency ? x.qty : 0), 0);

/** Điểm một di vật cho đội (xem đầu file). */
export function relicScore(id: string, team: readonly UnitInput[]): number {
  const r = mazeRelicById[id];
  if (!r) return 0;
  const w = [0, 1, 1.8, 3][r.rarity]!;
  const fit = r.role || r.faction
    ? team.filter(u => (!r.role || heroes[u.heroId]?.role === r.role) && (!r.faction || heroes[u.heroId]?.faction === r.faction)).length / Math.max(1, team.length)
    : 1;
  let v = w * fit;
  if (r.modifiers?.some(m => m.kind === 'noHeal') && team.some(u => heroes[u.heroId]?.role === 'healer')) v *= 0.3;
  return v;
}

/** Một lượt Mê Cung của đội team với hạt giống tuần seed (xem đầu file). */
export function runMaze(seed: number, policy: MazePolicy, team: UnitInput[] = mazeSampleTeam(), d: MazeData = mazeData): MazeRun {
  const rng = new Rng(hashSeed('maze-bot', seed, policy));
  const basePower = mazeBasePower(team);
  const members: Member[] = team.map(u => ({ unit: u, hp: 1, rage: 0, merc: false }));
  const relics: string[] = [];
  const out: MazeRun = { cleared: 0, fights: 0, coins: 0, spent: 0, relics, mercs: 0, visits: {} };
  let coins = 0, events = 0, foeRage = 0;
  const smart = policy !== 'random';
  const alive = () => members.filter(m => m.hp > 0);
  const hurt = () => members.some(m => m.hp <= 0) || members.some(m => m.hp > 0 && m.hp < 0.5);
  const avgHp = () => alive().reduce((a, m) => a + m.hp, 0) / Math.max(1, alive().length);
  const gain = (r: Reward) => { const c = coinOf(r, d); coins += c; out.coins += c; };
  const fielded = (): Member[] => {
    const field: Member[] = [];
    const used = new Set<number>();
    for (const m of alive().filter(x => !x.merc)) { field.push(m); used.add(m.unit.cell); }
    for (const m of alive().filter(x => x.merc)) {
      if (field.length >= 5) break;
      const cell = MERC_CELLS.find(c => !used.has(c))!;
      used.add(cell);
      field.push({ ...m, unit: { ...m.unit, cell } });
    }
    return field.slice(0, 5);
  };
  const pickRelic = (offer: string[]) => {
    if (!offer.length) return;
    const team5 = fielded().map(m => m.unit);
    const id = policy === 'smart'
      ? offer.reduce((b, x) => (relicScore(x, team5) > relicScore(b, team5) ? x : b))
      : offer[rng.int(offer.length)]!;
    relics.push(id);
  };
  const exclude = () => members.map(m => m.unit.heroId);
  const pickMerc = (offer: MazeMerc[]): MazeMerc | undefined => {
    if (!offer.length) return undefined;
    if (!smart) return offer[rng.int(offer.length)];
    const roles = new Set(alive().map(m => heroes[m.unit.heroId]!.role));
    const score = (m: MazeMerc) => (heroes[m.heroId]!.rarity === 'SSR' ? 2 : 0) + (roles.has(heroes[m.heroId]!.role) ? 0 : 1) + rng.next() * 0.1;
    return offer.reduce((b, x) => (score(x) > score(b) ? x : b));
  };
  const addMerc = (m: MazeMerc) => { members.push({ unit: m.unit, hp: 1, rage: 0, merc: true }); out.mercs++; };
  const mercCount = () => members.filter(m => m.merc).length;

  const eventScore = (fx: MazeEventFx): number => {
    const up = alive();
    const low = Math.min(1, ...up.map(m => m.hp));
    const room = fx.who === 'weak' ? 1 - low : 1 - avgHp();
    const hp = fx.hp ? (fx.hp > 0 ? Math.min(fx.hp, room) : fx.hp) * (fx.who ? 40 : 160) : 0;
    return hp + (fx.revive ? 60 : 0) + (fx.rage ?? 0) * 0.3 - (fx.foeRage ?? 0) * 0.4 + (fx.xu ?? 0) * 0.15 + (fx.relic ? [0, 12, 20, 32][fx.relic]! : 0) - (fx.loseRelic ? 16 : 0);
  };
  const doEvent = () => {
    const ev = mazeEventAt(seed, events++);
    const can = ev.choices.filter(c => (c.cost ?? 0) <= coins && (c.need !== 'relic' || relics.length > 0) && (c.need !== 'fallen' || members.some(m => m.hp <= 0)));
    const val = (c: (typeof can)[number]) => c.outcomes.reduce((a, o) => a + o.w * eventScore(o.fx), 0) / c.outcomes.reduce((a, o) => a + o.w, 0) - (c.cost ?? 0) * 0.15;
    const c = policy === 'smart' ? can.reduce((b, x) => (val(x) > val(b) ? x : b)) : can[rng.int(can.length)]!;
    if (c.cost) { coins -= c.cost; out.spent += c.cost; }
    const fx = c.outcomes[mazeEventRoll(c, rng.next())]!.fx;
    mazeEventTeam(members, fx).forEach((t, i) => { members[i]!.hp = t.hp; members[i]!.rage = t.rage; });
    if (fx.xu) coins = Math.max(0, coins + fx.xu);
    if (fx.loseRelic) relics.splice(rng.int(relics.length), 1);
    if (fx.relic) {
      const pool = d.relics.filter(r => r.rarity === fx.relic && !relics.includes(r.id));
      if (pool.length && relics.length < d.relicMax) relics.push(rng.pick(pool).id);
      else coins += mazeSeasonData.event.relicFull;
    }
    if (fx.foeRage) foeRage = Math.min(mazeSeasonData.event.foeRageMax, foeRage + fx.foeRage);
  };

  /** Một trận ở ô n; true là thắng. */
  const fight = (n: MazeNode): boolean => {
    out.fights++;
    const field = fielded();
    if (!field.length) return false;
    const eff = mazeRelicEffects(relics, field.map(m => m.unit.heroId), d);
    const withBonus = field.map(m => ({ ...m.unit, bonus: [...(m.unit.bonus ?? []), ...(eff.bonus[m.unit.heroId] ?? [])] }));
    const units = withBonus.map((u, i) => {
      const maxHp = unitStats(u, withBonus, content).hp * HP_SCALE;
      const rage = Math.min(100, field[i]!.rage + (eff.rage[u.heroId] ?? 0));
      return { ...u, hp: Math.max(1, Math.round(field[i]!.hp * maxHp)), rage };
    });
    const log: BattleLog = simulateBattle({
      seed: hashSeed('maze-tran', seed, n.id, out.fights), maxTime: d.maxTime, modifiers: mazeBattleModifiers(seed, n.id, relics, d),
      left: { units }, right: { units: mazeEnemy(seed, n.id, basePower, d).map(u => (foeRage ? { ...u, rage: (u.rage ?? 0) + foeRage } : u)) }
    }, content);
    foeRage = 0;
    const finalRage = log.finalRage;
    for (const m of field) {
      const snap = log.units.find(u => u.side === 0 && u.heroId === m.unit.heroId);
      const mem = members.find(x => x.unit.heroId === m.unit.heroId)!;
      if (!snap) continue;
      mem.hp = Math.max(0, Math.min(1, (log.finalHp[snap.uid] ?? 0) / snap.maxHp));
      mem.rage = mem.hp > 0 ? finalRage?.[snap.uid] ?? 0 : 0;
    }
    if (log.winner !== 0) {
      for (const m of field) { const mem = members.find(x => x.unit.heroId === m.unit.heroId)!; mem.hp = 0; mem.rage = 0; }
      return false;
    }
    for (const m of alive()) m.hp = Math.min(1, m.hp + eff.heal);
    return true;
  };

  const nodeScore = (n: MazeNode, coinsNow: number): number => {
    switch (n.kind) {
      case 'spring': return hurt() || avgHp() < 0.75 ? 100 : 5;
      case 'relic': return 60;
      case 'camp': return mercCount() < d.mercMax && (members.some(m => m.hp <= 0) || members.length < 5) ? 55 : 8;
      case 'merchant': return coinsNow >= d.merchant.healPrice ? 30 : 5;
      case 'chest': return 25;
      case 'event': return 28;
      case 'elite': return avgHp() > 0.7 && !members.some(m => m.hp <= 0) ? 40 : -30;
      case 'boss': return 0;
      default: return hurt() ? -5 : 10;
    }
  };
  const choose = (f: MazeFloor, ids: readonly string[]): MazeNode => {
    const ns = ids.map(id => f.nodes.find(n => n.id === id)!);
    if (!smart) return ns[rng.int(ns.length)]!;
    const look = (n: MazeNode) => nodeScore(n, coins) + 0.5 * Math.max(0, ...n.next.map(id => nodeScore(f.nodes.find(x => x.id === id)!, coins)));
    let best = ns[0]!, bs = -Infinity;
    for (const n of ns) {
      const s = look(n) + rng.next() * 0.01;
      if (s > bs) { bs = s; best = n; }
    }
    return best;
  };

  for (let fl = 0; fl < d.floors; fl++) {
    const f = mazeFloor(seed, fl, d);
    let node = choose(f, f.nodes.filter(n => n.row === 0).map(n => n.id));
    for (;;) {
      const k = node.kind;
      out.visits[k] = (out.visits[k] ?? 0) + 1;
      if (k === 'battle' || k === 'elite' || k === 'boss') {
        let won = fight(node);
        while (!won && alive().length) won = fight(node);
        if (!won) { out.lostAt = node.id; out.lostKind = k; out.coins = coins + out.spent; return out; }
        gain(mazeNodeReward(k, fl, d));
        if (k !== 'battle') pickRelic(mazeRelicOffer(seed, node.id, relics, d));
      } else if (k === 'chest') gain(mazeNodeReward(k, fl, d));
      else if (k === 'spring') {
        for (const m of members) m.hp = m.hp > 0 ? Math.min(1, m.hp + d.springHeal) : d.reviveAtSpring ? d.springHeal : 0;
      } else if (k === 'relic') pickRelic(mazeRelicOffer(seed, node.id, relics, d));
      else if (k === 'camp') {
        if (mercCount() < d.mercMax) {
          const m = pickMerc(mazeCampOffer(seed, node.id, basePower, exclude(), d));
          if (m) addMerc(m);
        }
      } else if (k === 'event') doEvent();
      else if (k === 'merchant' && smart) {
        const goods = mazeMerchantOffer(seed, node.id, basePower, relics, exclude(), d);
        const pay = (p: number) => { coins -= p; out.spent += p; };
        const heal = goods.find(g => g.kind === 'heal');
        if (heal && coins >= heal.price && alive().some(m => m.hp < 0.7)) { pay(heal.price); for (const m of alive()) m.hp = Math.min(1, m.hp + heal.heal!); }
        const team5 = fielded().map(m => m.unit);
        const relicGoods = goods.filter(g => g.kind === 'relic');
        const pick = policy === 'smart'
          ? relicGoods.sort((a, b) => relicScore(b.relic!, team5) - relicScore(a.relic!, team5))[0]
          : relicGoods[rng.int(Math.max(1, relicGoods.length))];
        if (pick && coins >= pick.price && relics.length < d.relicMax) { pay(pick.price); relics.push(pick.relic!); }
        const merc = goods.find(g => g.kind === 'merc');
        if (merc && coins >= merc.price && mercCount() < d.mercMax && members.some(m => m.hp <= 0)) { pay(merc.price); addMerc(merc.merc!); }
      }
      if (k === 'boss') break;
      node = choose(f, node.next);
    }
    out.cleared = fl + 1;
  }
  out.coins = coins + out.spent;
  return out;
}

export interface MazeStats {
  runs: number;
  /** Tỷ lệ qua tầng 1, 2, 3 (trên mọi lượt). */
  floorRate: number[];
  /** Xu trung bình mỗi lượt (trước khi tiêu), xu tiêu ở thương nhân, xu trung bình của lượt qua hết. */
  coins: number;
  spent: number;
  coinsFull: number;
  fights: number;
  relics: number;
  /** Số lượt thua theo loại ô. */
  lostBy: Record<string, number>;
  /** Số ô mỗi loại trung bình mỗi tầng của các lượt qua hết (đường thật, so với sweep.path). */
  pathPerFloor: Record<string, number>;
}

/** Chạy n lượt (hạt giống tuần seed0 + i) với kiểu chơi policy. */
export function mazeStats(n: number, policy: MazePolicy, seed0 = 1, team?: UnitInput[], d: MazeData = mazeData): MazeStats {
  const runs: MazeRun[] = [];
  for (let i = 0; i < n; i++) runs.push(runMaze(hashSeed('maze-tuan', seed0 + i), policy, team, d));
  const avg = (f: (r: MazeRun) => number, rs = runs) => (rs.length ? rs.reduce((a, r) => a + f(r), 0) / rs.length : 0);
  const lostBy: Record<string, number> = {};
  for (const r of runs) if (r.lostKind) lostBy[`${Number(r.lostAt!.split('-')[0]) + 1}:${r.lostKind}`] = (lostBy[`${Number(r.lostAt!.split('-')[0]) + 1}:${r.lostKind}`] ?? 0) + 1;
  const full = runs.filter(r => r.cleared >= d.floors);
  return {
    runs: n,
    floorRate: Array.from({ length: d.floors }, (_, f) => runs.filter(r => r.cleared > f).length / n),
    coins: avg(r => r.coins), spent: avg(r => r.spent), coinsFull: avg(r => r.coins, full), fights: avg(r => r.fights), relics: avg(r => r.relics.length),
    lostBy,
    pathPerFloor: Object.fromEntries(['battle', 'elite', 'boss', 'chest', 'spring', 'relic', 'camp', 'merchant', 'event'].map(k => [k, Math.round(avg(r => r.visits[k] ?? 0, full) / d.floors * 100) / 100]))
  };
}

/** Bản sao d với power đổi. */
export function withPower(d: MazeData, power: Partial<MazeData['power']>): MazeData {
  return { ...d, power: { ...d.power, ...power } };
}
