// Bảng chiêu Siêu Việt: tỷ lệ sát thương ước lượng so với tuyệt kỹ đã nâng cấp, và sim soi gương
// (cách đo ở đầu scripts/transcend-lib.ts).
// pnpm --filter @nxt/data transcend [số đội mỗi tướng] [số seed] [tướng,tướng] [--doi số đội cả đội UR]
import { content } from '../src';
import { damageRatio, measureHero, measureTeams, ssrIds, TC_CONFIG } from './transcend-lib';
import type { MirrorResult } from './transcend-lib';

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
const fmt = (r: MirrorResult) => `${pct(r.score)} ${r.casts.toFixed(1).padStart(4)} ${pct(r.vsUlt)}`;

export function main(args: string[]) {
  args = [...args];
  const di = args.indexOf('--doi');
  const teamRuns = di >= 0 ? Number(args.splice(di, 2)[1]) : 24;
  const cfg = { ...TC_CONFIG, teams: Number(args[0] ?? TC_CONFIG.teams) || TC_CONFIG.teams, seeds: Number(args[1] ?? TC_CONFIG.seeds) || TC_CONFIG.seeds };
  const ids = args[2] ? args[2].split(',') : ssrIds();
  const prog = content.progression.transcendSkill!;
  console.log(`Chiêu Siêu Việt: mở ở bậc ${prog.unlock}, lần đầu giây ${prog.first}, hồi mặc định ${prog.cooldown} giây; ` +
    `transcendMult[1] ${content.progression.transcendMult[1]}`);
  console.log(`Soi gương: ${cfg.teams} đội x ${cfg.seeds} seed x 2 bên mỗi tướng, cấp ${cfg.level}, 10 sao thức tỉnh, rung ±${cfg.jitter * 100}%`);
  console.log('cột chiêu: điểm bên UR khi tắt hệ số chỉ số, số lần tung mỗi trận, sát thương cộng hồi, khiên so với tuyệt kỹ; cột đủ: có hệ số');
  console.log('tướng                 vai       chiêu                  hồi tĩnh |  chiêu  tung  /tk |    đủ  tung  /tk');
  const t0 = Date.now();
  const skills: number[] = [];
  for (const id of ids) {
    const h = content.heroes[id]!;
    const r = damageRatio(h);
    const m = measureHero(id, cfg);
    skills.push(m.skill.score);
    const cd = h.transcend!.cooldown ?? prog.cooldown;
    console.log(`${id.padEnd(22)}${h.role.padEnd(10)}${h.transcend!.name.padEnd(23)}${String(cd).padStart(3)} ${r === null ? '    -' : pct(r)} | ` +
      `${fmt(m.skill)} | ${fmt(m.full)}`);
  }
  const mean = skills.reduce((s, x) => s + x, 0) / skills.length;
  const sd = Math.sqrt(skills.reduce((s, x) => s + (x - mean) ** 2, 0) / skills.length);
  console.log(`chiêu: trung bình ${pct(mean)}, lệch chuẩn ${(sd * 100).toFixed(1)} điểm, thấp nhất ${pct(Math.min(...skills))}, cao nhất ${pct(Math.max(...skills))}`);
  if (teamRuns > 0) {
    const base = measureTeams(teamRuns, cfg, content, false);
    const team = measureTeams(teamRuns, cfg);
    console.log(`mốc (không ai Siêu Việt): ${pct(base.skill.score)}; cả đội UR ${teamRuns} đội: chiêu ${pct(team.skill.score)}, đủ ${pct(team.full.score)}`);
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} giây)`);
  return 0;
}
