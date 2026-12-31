// Xem một đội trên sân nhỏ: sân của BattlePreview, tên trận pháp, lực chiến, Mã Trận, nút Chép mã và Chép Đội (mở Xếp trận
// với hộp Dán mã điền sẵn). Gắn vào body vì được mở từ trong nhiều loại popup.
// data-testid: team-look, team-look-stage, team-look-code, team-look-copy, team-look-use, team-look-close.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaultContent, encodeTeam } from '@nxt/core';
import { content, petDefs } from '@nxt/data';
import { activeFormations } from '@nxt/sim';
import { createBattlePreview } from '../../../battle/preview';
import type { BattlePreview } from '../../../battle/preview';
import { assetUrl } from '../../../assets/url';
import { t } from '../../../i18n';
import { useGame } from '../../store';
import { useMotionOff } from '../motion';
import { Button, Dialog, Modal, short, uiSfx } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { copyText, setPendingTeam } from './teamPlan';
import './team.css';

const BG = 'bg/ch01.webp';

export interface LookUnit { heroId: string; cell: number; level?: number; star?: number; skin?: string }

export const formationNameOf = (units: readonly { cell: number }[]): string => activeFormations(units.map(u => u.cell), content.formations)[0]?.name ?? '';

/** Mở Xếp trận (đội chiến dịch) với hộp Dán mã điền sẵn. */
export function openWithTeam(code: string): void {
  setPendingTeam(code);
  useGame.getState().openFormation(null);
}

export function TeamLook({ title, units, petId, power, onClose }: { title: string; units: readonly LookUnit[]; petId?: string; power?: number; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const quality = useGame(s => s.state.settings.quality);
  const motionOff = useMotionOff();
  const known = useMemo(() => units.filter(u => content.heroes[u.heroId]), [units]);
  const code = useMemo(() => encodeTeam(known.map(u => ({ heroId: u.heroId, cell: u.cell })), petId), [known, petId]);
  const pet = petId ? petDefs[petId] : undefined;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let live = true;
    let made: BattlePreview | null = null;
    createBattlePreview(el, { bg: BG, content: defaultContent(), quality, reducedMotion: motionOff, mode: 'arena', maxUnits: 5 }).then(p => {
      if (!live) { p.destroy(); return; }
      made = p;
      p.setUnits(known.map(u => ({ uid: u.heroId, heroId: u.heroId, side: 'ally', cell: u.cell, level: u.level, star: u.star, skin: u.skin })));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; made?.destroy(); };
  }, [known, quality, motionOff]);

  const copy = async () => {
    uiSfx();
    if (code) setNote((await copyText(code)) ? t('team_code.copied', { code }) : t('team_code.copy_failed'));
  };

  return createPortal(
    <div className="tc-portal">
      <Modal onClose={onClose} testId="team-look">
        <Dialog title={<FitText>{title}</FitText>} actions={<>
          <Button className="flex-1" sfx="back" onClick={onClose} data-testid="team-look-close">{t('team_code.look.close')}</Button>
          <Button tone="ngoc" className="flex-1" disabled={!code} onClick={() => { if (code) openWithTeam(code); }} data-testid="team-look-use">{t('team_code.look.use')}</Button>
        </>}>
          <div className="tc-stage" style={{ backgroundImage: `url("${assetUrl(`/${BG}`)}")` }} data-testid="team-look-stage">
            <div ref={host} className="tc-stage-host" />
            {failed && <div className="tc-stage-flat">{known.map(u => <Portrait key={u.heroId} heroId={u.heroId} skin={u.skin} className="w-12 rounded-lg border-2" />)}</div>}
          </div>
          <div className="tc-meta">
            <b>{formationNameOf(known) || t('team_code.look.no_formation')}</b>
            {!!power && <span>Lực chiến <b className="num">{short(power)}</b></span>}
            {pet && <span>{t('team_code.look.pet', { name: pet.name })}</span>}
          </div>
          {code && (
            <div className="tc-code">
              <span className="tc-code-text num select-all" data-testid="team-look-code">{code}</span>
              <Button size="sm" tone="ngoc" onClick={() => void copy()} data-testid="team-look-copy">{t('team_code.look.copy')}</Button>
            </div>
          )}
          <p className="tc-note" role="status">{note}</p>
        </Dialog>
      </Modal>
    </div>,
    document.body
  );
}
