// Bảng cân bằng Bảo Vật (cách đo ở đầu scripts/artifact-lib.ts).
// pnpm --filter @nxt/data artifact [số hạt giống] [--chi doi|mon] [--chiso] [--id bv_a,bv_b]
//   --chi doi: chỉ bảng cả đội; --chi mon: chỉ bảng từng món; --chiso: đo thêm bản chỉ có chỉ số; --id: chỉ đo các món này.
import { artifactData } from '../src';
import { artifactRow, formatArtifacts, formatTeams, JITTER, SEEDS, starEq, teamRow, TEAMS } from './artifact-lib';

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, v && !v.startsWith('--') ? 2 : 1);
  return v && !v.startsWith('--') ? v : '';
}

export function main(args: string[]) {
  args = [...args];
  const only = flag(args, 'chi');
  const withStats = flag(args, 'chiso') !== undefined;
  const ids = flag(args, 'id')?.split(',').filter(Boolean);
  const seeds = Number(args[0] ?? SEEDS) || SEEDS;
  console.log(`Bảo Vật: ${seeds} hạt giống x 2 bên mỗi ô, đối thủ cùng đội không Bảo Vật rung ±${JITTER * 100}% chỉ số, tiến trình ngày 30`);
  if (only !== 'mon' && !ids) {
    console.log('\nCả đội mang Bảo Vật (so với chính đội đó không Bảo Vật):');
    console.log(formatTeams(Object.keys(TEAMS).map(t => teamRow(t, seeds))));
  }
  if (only !== 'doi') {
    console.log('\nTừng Bảo Vật cấp tối đa (chỉ một tướng mang trong đội của nó; mốc 1 sao là chỉ tướng đó lên một sao):');
    const defs = artifactData.artifacts.filter(a => !ids || ids.includes(a.id));
    const rows = defs.map(a => artifactRow(a, seeds, withStats));
    console.log(formatArtifacts(rows));
    const eqs = rows.map(r => starEq(r.full, r.star)).filter(Number.isFinite).sort((a, b) => a - b);
    if (eqs.length) {
      console.log(`sao tương đương: trung vị ${eqs[Math.floor(eqs.length / 2)]!.toFixed(2)}, thấp nhất ${eqs[0]!.toFixed(2)}, cao nhất ${eqs[eqs.length - 1]!.toFixed(2)}`);
    }
  }
  return 0;
}
