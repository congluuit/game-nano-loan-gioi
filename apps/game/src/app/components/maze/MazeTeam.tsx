// Đội đi Mê Cung và túi di vật. Hàng tướng: chân dung, thanh máu (tỷ lệ máu tối đa) và thanh nộ giữ qua
// trận; tướng ngã xám mờ có nhãn Ngã; lính thuê có nhãn; tướng không vào trận được (đã rời đội hình) mờ nhẹ có nhãn Ngoài đội.
// Dải di vật: hình di vật của art-maze (fx/RelicArt, tô màu bậc); chạm một món mở mô tả và các dòng hiệu ứng có số.
// data-testid: mz-team, mz-member-<heroId> (data-dead), mz-relics, mz-relic-<id>, mz-relic-detail.
import { content, mazeData, mazeRelicById } from '@nxt/data';
import { Bar, Button, Dialog, Modal } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { RelicArt } from './fx';
import { mt, rarityName, relicDesc, relicEffects, relicName } from './text';
import type { MazeUiMember } from './view';

export function MazeTeam({ team }: { team: MazeUiMember[] }) {
  if (team.length === 0) return <div className="mz-empty" data-testid="mz-team">{mt('team_empty')}</div>;
  return (
    <div className="mz-team" data-testid="mz-team">
      {team.map(m => (
        <div key={m.key} className={`mz-member ${m.dead ? 'is-dead' : m.bench ? 'is-bench' : ''}`} data-testid={`mz-member-${m.heroId}`} data-dead={m.dead ? '1' : '0'}>
          <div className="relative">
            <Portrait heroId={m.heroId} className="w-full rounded-lg border-2" />
            {m.dead ? <span className="mz-tag mz-tag-dead">{mt('fallen')}</span>
              : m.merc ? <span className="mz-tag mz-tag-merc">{mt('merc')}</span>
              : m.bench ? <span className="mz-tag mz-tag-bench">{mt('bench')}</span> : null}
          </div>
          <FitText className="mz-member-name">{content.heroes[m.heroId]?.name ?? m.heroId}</FitText>
          <Bar value={m.hp} kind="hp" className="mz-bar" />
          <Bar value={m.rage / 100} kind="rage" className="mz-bar mz-bar-rage" />
        </div>
      ))}
    </div>
  );
}

export function relicRarity(id: string): 1 | 2 | 3 {
  return mazeRelicById[id]?.rarity ?? 1;
}

/** Hình di vật tô màu theo bậc. */
export function RelicIcon({ id, size = 34 }: { id: string; size?: number }) {
  return <RelicArt relic={mazeRelicById[id]} size={size} className="mz-relic-art" />;
}

export function MazeRelics({ relics, onOpen }: { relics: string[]; onOpen: (id: string) => void }) {
  return (
    <div className="mz-relics" data-testid="mz-relics">
      <span className="mz-relics-label">{mt('relics')} <span className="num">{mt('relics_count', { n: relics.length, max: mazeData.relicMax })}</span></span>
      {relics.length === 0 ? <span className="mz-relics-none">{mt('relics_empty')}</span> : (
        <div className="mz-relics-row">
          {relics.map(id => (
            <button key={id} type="button" className="mz-relic-btn" onClick={() => onOpen(id)} data-testid={`mz-relic-${id}`} aria-label={relicName(id)}>
              <RelicIcon id={id} size={30} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Mặt một di vật: hình, tên, bậc, mô tả, dòng hiệu ứng có số. Dùng ở bảng chọn và khung xem. */
export function RelicFace({ id, size = 46, compact }: { id: string; size?: number; compact?: boolean }) {
  const r = relicRarity(id);
  const effects = relicEffects(id);
  return (
    <span className="mz-relic-face">
      <RelicIcon id={id} size={size} />
      <span className="min-w-0 flex-1 text-left">
        <FitText className="text-[14px] font-extrabold leading-tight">{relicName(id)}</FitText>
        <span className={`mz-rarity rar-${r}`}>{rarityName(r)}</span>
        {effects.length > 0 && <span className="mz-effects">{effects.join('. ')}</span>}
        {!compact && relicDesc(id) && <span className="mz-pick-desc">{relicDesc(id)}</span>}
      </span>
    </span>
  );
}

export function RelicDetail({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <Modal onClose={onClose} testId="mz-relic-detail">
      <Dialog title={mt('view_relic')} actions={<Button className="flex-1" sfx="back" onClick={onClose}>{mt('close')}</Button>}>
        <RelicFace id={id} size={60} />
      </Dialog>
    </Modal>
  );
}
