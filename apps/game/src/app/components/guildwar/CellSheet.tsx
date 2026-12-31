// Xem trước một ô thành địch, kiểu thẻ đối thủ Đấu trường (OpponentCard): tên người giữ, lực chiến so với
// đội tấn công của ta (chữ và màu, powerCompare), 5 chân dung đội phòng thủ đã chụp, sao ô đã mất, bảng sao theo số tướng còn sống,
// thưởng mỗi sao mới, nút Đánh (Ấn Chiến) khi còn lượt và đang giao chiến; khóa thì nút xám và dòng lý do.
// data-testid: gw-sheet, gw-sheet-name, gw-sheet-team, gw-sheet-fight, gw-sheet-cancel, gw-sheet-lock.
import type { GuildWarCell } from '@nxt/core';
import { guildWarData } from '@nxt/data';
import { FitText, Modal, Portrait, SealButton, short, StoneButton } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { PowerNumber } from '../PowerNumber';
import { PetBadge } from '../pet/PetBadge';
import { powerCompare } from '../OpponentCard';
import { t } from '../../../i18n';
import { MultiFoeRows } from '../multi/MultiPanels';
import { StarRow, WarIcon } from './art';
import { wt } from './text';

export interface CellSheetProps {
  cell: GuildWarCell;
  label: string;
  /** Lực chiến đội tấn công của ta (đội chiến dịch). */
  power: number;
  /** Lý do không đánh được (rỗng là đánh được). */
  lock: string;
  busy: boolean;
  /** Vòng cuối mùa: lượt ba đội, sao theo tỉ số. */
  multi?: boolean;
  onFight: () => void;
  onClose: () => void;
}

export function CellSheet({ cell, label, power, lock, busy, multi, onFight, onClose }: CellSheetProps) {
  const cmp = powerCompare(cell.power, power);
  const team = cell.team ?? [];
  const note = cell.stars >= 3 ? wt('cell.stars_full') : cell.stars > 0 ? wt('cell.stars_now', { n: cell.stars }) : wt('cell.stars_zero');
  return (
    <Modal onClose={onClose} testId="gw-sheet">
      <div className="gw-sheet panel frame-corners-sm">
        <div className="gw-sheet-label font-brush">{label}</div>
        <div className="gw-sheet-head">
          <Portrait heroId={cell.avatar && team.some(u => u.heroId === cell.avatar) ? cell.avatar : team[0]?.heroId ?? 'lu_bo'} flip className="gw-sheet-ava" />
          <span className="min-w-0 flex-1">
            <FitText className="gw-sheet-name" data-testid="gw-sheet-name">{cell.name}</FitText>
            <span className="gw-sheet-power">
              <PowerNumber value={cell.power} size="sm" compact glyph="sword" target={false} className="is-foe" />
              {cmp.text && <span className={`ar-cmp ${cmp.cls}`}>{cmp.text}</span>}
            </span>
          </span>
          <StarRow n={cell.stars} size={18} />
        </div>
        <div className="gw-sheet-k"><WarIcon name="defense" size={18} />{wt('cell.team')}</div>
        <div className="gw-sheet-team" data-testid="gw-sheet-team">
          {team.length > 0
            ? team.map(u => (
              <span key={`${u.heroId}-${u.cell}`} className="gw-sheet-unit">
                <Portrait heroId={u.heroId} skin={u.skin} flip className="gw-sheet-face" />
                <span className="num">Cấp {u.level}</span>
              </span>
            ))
            : <span className="text-muted text-[12px]">?</span>}
        </div>
        {multi && cell.extra && <MultiFoeRows extra={cell.extra} />}
        {cell.pet && <div className="gw-sheet-pet"><PetBadge pet={cell.pet} testId="gw-sheet-pet" /></div>}
        <p className="gw-sheet-note">{note}</p>
        {multi && cell.extra ? <p className="mt-rule" data-testid="gw-sheet-multi">{t('multi.rule_war', { s: guildWarData.multi.sweep, c: guildWarData.multi.close })}</p> : <div className="gw-sheet-rules">
          {guildWarData.stars.map(s => (
            <span key={s.alive} className="gw-sheet-rule">
              <StarRow n={s.stars} size={11} />
              <span>{wt('cell.rules', { a: s.alive, s: s.stars })}</span>
            </span>
          ))}
        </div>}
        <div className="gw-sheet-reward">
          <span>{wt('cell.reward')}</span>
          {guildWarData.attackReward.perStar.map(r => (
            <span key={r.item} className="gw-reward-cell"><ItemIcon item={r.item} size={20} detail={false} /><b className="num">+{short(r.qty)}</b></span>
          ))}
        </div>
        {lock && <div className="gw-sheet-lock" data-testid="gw-sheet-lock">{lock}</div>}
        <div className="gw-sheet-act">
          <StoneButton className="flex-1" onClick={onClose} data-testid="gw-sheet-cancel">{wt('cell.cancel')}</StoneButton>
          <SealButton className={`flex-1 ${lock ? 'is-off' : ''}`} disabled={!!lock || busy} onClick={onFight} data-testid="gw-sheet-fight">
            {busy ? wt('cell.busy') : wt('cell.fight')}
          </SealButton>
        </div>
      </div>
    </Modal>
  );
}
