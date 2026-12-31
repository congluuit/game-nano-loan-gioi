// Tab Kỹ năng của màn Bang: 9 kỹ năng bang học bằng Công Đức của mình (7 kỹ năng vai, 2 kỹ năng treo máy).
// Số liệu và chữ ở @nxt/data guild_skills; bảng cấp, giới hạn theo cấp bang và giá cấp kế lấy từ guildSkillsView của @nxt/core.
// Học là lệnh guild_skill_up qua dispatchAsync (server cấp cấp bang, offline luôn bị từ chối). Dữ liệu giả `?mockguild=1` thì
// kiểm Công Đức và cấp bang ở máy rồi đặt cấp bằng lệnh dev_guild_skill (không trừ Công Đức) để xem giao diện.
// Mỗi dòng: tên, mô tả, cấp hiện tại trên tối đa, hiệu ứng hiện tại và cấp sau, giá cấp sau, nút Học (khóa khi bang chưa đủ cấp,
// hết tối đa thì ghi Đã tối đa). Hiệu lực chỉ khi đang ở trong bang.
// data-testid: guild-skills, guild-skills-xu, guild-skill-<id>, guild-skill-up-<id>.
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { guildSkillsView } from '@nxt/core';
import { guildSkillDef, guildSkillsData, guildSkillText, itemDef, ROLE_NAMES } from '@nxt/data';
import type { GuildSkillDef } from '@nxt/data';
import { useGame } from '../../store';
import { Button, FitText, fmt } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { mockGuild } from '../../../net/guild';
import { reason } from './common';

/** Phần trăm kiểu Việt một chữ số lẻ khi cần (1,5%, 3%). */
function pct(v: number): string {
  const n = Math.round(v * 1000) / 10;
  return `${String(n).replace('.', ',')}%`;
}

/** Hiệu ứng của kỹ năng ở cấp level: "Tướng đỡ đòn +1,5% máu", "Đồng Xu Vàng treo máy +3%". */
function effectText(def: GuildSkillDef, level: number): string {
  const v = pct(level * def.per);
  if (def.kind === 'role') return `Tướng ${(ROLE_NAMES[def.role] ?? def.role).toLowerCase()} +${v} ${def.stat === 'hp' ? 'máu' : 'công'}`;
  return `${itemDef(def.item).name} treo máy +${v}`;
}

export function GuildSkills({ guildLevel, toast }: { guildLevel: number; toast: (t: string) => void }) {
  const state = useGame(s => s.state);
  const [busy, setBusy] = useState('');
  const cur = guildSkillsData.currency;
  const have = state.items[cur] ?? 0;
  const view = guildSkillsView(state, guildLevel);

  const learn = async (id: string) => {
    const row = view.find(v => v.id === id);
    if (!row || row.cost === null) return;
    setBusy(id);
    let r: { ok: true } | { ok: false; error: string };
    if (mockGuild()) {
      // Dữ liệu giả: không có server cấp cấp bang, kiểm ở máy rồi đặt cấp bằng lệnh dev.
      if (row.level + 1 > row.cap) r = { ok: false, error: `Bang cần lên cấp ${row.level + 1} để học cấp này` };
      else if (have < row.cost) r = { ok: false, error: 'Không đủ Công Đức' };
      else {
        const d = useGame.getState().dispatch({ kind: 'dev_guild_skill', skill: id, level: row.level + 1 });
        r = d.ok ? { ok: true } : { ok: false, error: reason(d.error) };
      }
    } else {
      const d = await useGame.getState().dispatchAsync({ kind: 'guild_skill_up', skill: id });
      r = d.ok ? { ok: true } : { ok: false, error: reason(d.error) };
    }
    setBusy('');
    if (!r.ok) { toast(r.error); return; }
    toast(`${guildSkillText(id).name} lên cấp ${row.level + 1}. Học hành chăm chỉ ghê.`);
  };

  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-skills">
      <div className="gd-skill-top">
        <span className="gd-xu" data-testid="guild-skills-xu"><ItemIcon item={cur} size={20} /><b className="num">{fmt(have)}</b> Công Đức</span>
        <span className="gd-skill-note">Kỹ năng chỉ có tác dụng khi bạn còn ở trong bang. Rời bang thì tạm nghỉ, cấp vẫn giữ.</span>
      </div>
      <ul className="gd-rows mt-2">
        {view.map((v, i) => {
          const def = guildSkillDef(v.id);
          if (!def) return null;
          const t = guildSkillText(v.id);
          const maxed = v.level >= v.max || v.cost === null;
          const locked = !maxed && v.level + 1 > v.cap;
          const poor = !maxed && v.cost !== null && have < v.cost;
          return (
            <li key={v.id} className={`gd-row gd-skill ${maxed ? 'is-max' : ''}`} style={{ '--i': Math.min(i, 10) } as CSSProperties} data-testid={`guild-skill-${v.id}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <FitText className="gd-skill-name min-w-0 flex-1">{t.name}</FitText>
                  <span className="gd-lv num">{v.level}/{v.max}</span>
                </div>
                <p className="gd-skill-desc">{t.desc}</p>
                <div className="gd-skill-fx">
                  <span>{v.level > 0 ? <>Đang có: <b>{effectText(def, v.level)}</b></> : 'Chưa học'}</span>
                  {!maxed && <span>Cấp sau: <b className="text-ngoc">{effectText(def, v.level + 1)}</b></span>}
                </div>
              </div>
              <div className="gd-skill-act">
                {maxed ? (
                  <span className="gd-skill-done">Đã tối đa</span>
                ) : locked ? (
                  <Button size="sm" disabled data-testid={`guild-skill-up-${v.id}`} className="gd-skill-btn">
                    <span className="gd-skill-lock">Bang cấp {v.level + 1} mới học được</span>
                  </Button>
                ) : (
                  <>
                    <span className="gd-skill-cost">
                      <ItemIcon item={cur} size={16} /><b className={`num ${poor ? 'text-lose' : ''}`}>{fmt(v.cost ?? 0)}</b>
                    </span>
                    <Button size="sm" tone="ngoc" disabled={poor || busy !== ''} onClick={() => void learn(v.id)} data-testid={`guild-skill-up-${v.id}`}>
                      {busy === v.id ? 'Đang học' : 'Học'}
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="gd-hint">Cấp kỹ năng không vượt cấp bang. Công Đức có từ đóng góp, cho mảnh và Boss Bang.</p>
    </div>
  );
}
