// Luật đội hình (Tháp Thiên Thư dùng): kiểm tra đội trước khi vào trận.
// Mỗi luật vi phạm cho đúng một câu, nêu tên tướng phạm luật để màn Xếp trận hiện thẳng cho người chơi.
// Tướng không có trong content thì bỏ qua (validateLineup đã báo).
import { activeFormations } from '../formation';
import type { Content, HeroDef, LineupRule, Role, UnitInput } from '../types';

const ROLE_LABEL: Record<Role, string> = {
  tank: 'đỡ đòn', warrior: 'chiến binh', assassin: 'sát thủ', mage: 'pháp sư', support: 'hỗ trợ', healer: 'hồi máu', control: 'khống chế'
};

/** Trả về danh sách câu báo lỗi tiếng Việt cho người chơi, rỗng nghĩa là đội hợp lệ với mọi luật. */
export function checkLineup(team: readonly UnitInput[], rules: readonly LineupRule[], content: Content): string[] {
  const errs: string[] = [];
  const defs = team.map(u => content.heroes[u.heroId]).filter((d): d is HeroDef => !!d);
  const names = (list: HeroDef[]) => list.map(d => d.name).join(', ');
  const faction = (id: string) => content.factions[id]?.name ?? id;
  for (const r of rules) {
    switch (r.kind) {
      case 'requireFormation': {
        if (activeFormations(team.map(u => u.cell), content.formations).some(f => f.id === r.id)) break;
        const name = content.formations.find(f => f.id === r.id)?.name ?? r.id;
        errs.push(`Phải xếp đúng ${name}.`);
        break;
      }
      case 'banRole': {
        const bad = defs.filter(d => d.role === r.role);
        if (bad.length) errs.push(`Không được dùng tướng ${ROLE_LABEL[r.role]}: ${names(bad)}.`);
        break;
      }
      case 'banFaction': {
        const bad = defs.filter(d => d.faction === r.faction);
        if (bad.length) errs.push(`Không được dùng tướng phe ${faction(r.faction)}: ${names(bad)}.`);
        break;
      }
      case 'maxHeroes':
        if (team.length > r.n) errs.push(`Chỉ được xếp tối đa ${r.n} tướng, đội đang có ${team.length}.`);
        break;
      case 'onlyFaction': {
        const bad = defs.filter(d => d.faction !== r.faction);
        if (bad.length) errs.push(`Chỉ được dùng tướng phe ${faction(r.faction)}, cần bỏ ra: ${names(bad)}.`);
        break;
      }
    }
  }
  return errs;
}
