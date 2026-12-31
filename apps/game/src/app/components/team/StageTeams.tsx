// "Đội qua ải này nhiều nhất" ở kết quả thua ải. Không có mạng hay ải chưa ai qua thì không hiện gì.
import { useEffect, useState } from 'react';
import { loadStageTeams } from '../../../net/stageTeams';
import type { StageTeamLook } from '../../../net/stageTeams';
import { t } from '../../../i18n';
import { Portrait } from '../Portrait';
import { uiSfx } from '../kit';
import { TeamLook } from './TeamLook';
import './team.css';

export function StageTeams({ stage }: { stage: number }) {
  const [teams, setTeams] = useState<StageTeamLook[]>([]);
  const [look, setLook] = useState<StageTeamLook | null>(null);
  useEffect(() => {
    let live = true;
    setTeams([]);
    void loadStageTeams(stage).then(r => { if (live) setTeams(r); });
    return () => { live = false; };
  }, [stage]);
  if (!teams.length) return null;
  return (
    <div className="tc-top" data-testid="stage-teams">
      <div className="tc-top-title">{t('team_code.stage.title')}</div>
      {teams.map((x, i) => (
        <button key={x.code} type="button" className="tc-top-row" data-sfx="none" onClick={() => { uiSfx(); setLook(x); }} data-testid={`stage-team-${i}`}>
          <span className="tc-faces">{x.slots.map(s => <Portrait key={s.heroId} heroId={s.heroId} className="tc-face" />)}</span>
          <span className="tc-top-n num">{t('team_code.stage.count', { n: x.count })}</span>
          <span className="tc-top-see">{t('team_code.stage.see')}</span>
        </button>
      ))}
      {look && <TeamLook title={t('team_code.stage.title')} units={look.slots} petId={look.petId} onClose={() => setLook(null)} />}
    </div>
  );
}
