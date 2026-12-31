// Ô Linh Thú nhỏ cho màn Xếp trận (gắn vào Formation.tsx). Hiện con đang mang (tranh thẻ nhỏ, tên,
// sao, cấp) hoặc "Chưa mang"; chạm mở màn Linh Thú (openPets, nút Về quay lại Xếp trận). Tính năng chưa mở (ải 55) thì không hiện gì, trừ khi showLocked
// thì hiện ô mờ ghi ải mở. Không gửi lệnh nào, chỉ đọc save.
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import type { PetsState } from '@nxt/core';
import { petData, petDefs } from '@nxt/data';
import { useGame } from '../../store';
import { StarRow } from '../StarRow';
import { FitText } from '../FitText';
import { RedDot } from '../RedDot';
import { uiSfx } from '../ui';
import { PetArt } from './PetArt';
import { needsStarter } from './model';
import { pt } from './text';
import '../../screens/pets.css';

export function PetSlot({ className = '', showLocked = false }: { className?: string; showLocked?: boolean }) {
  const pets = useGame(s => s.state.pets);
  const open = useGame(s => isUnlocked(petData.feature, s.state, defaultContent()));
  const openPets = useGame(s => s.openPets);
  if (!open) {
    if (!showLocked) return null;
    return (
      <div className={`pet-slot is-locked ${className}`} data-testid="pet-slot" aria-disabled>
        <span className="pet-slot-label">{pt('slot.label')}</span>
        <span className="pet-slot-sub">{pt('slot.locked', { stage: unlockStage(petData.feature, defaultContent()) })}</span>
      </div>
    );
  }
  const p: PetsState = pets ?? { owned: {} };
  const id = p.active && p.owned[p.active] && petDefs[p.active] ? p.active : null;
  const own = id ? p.owned[id]! : null;
  const dot = needsStarter(p);
  return (
    <button type="button" className={`pet-slot ${id ? 'is-on' : ''} ${className}`} data-testid="pet-slot"
      style={id ? { ['--pt' as string]: petDefs[id]!.tint } : undefined}
      onClick={() => { uiSfx('click'); openPets(); }}>
      {id ? <PetArt id={id} className="pet-slot-art" showName={false} /> : <span className="pet-slot-art pet-slot-empty" />}
      <span className="pet-slot-text">
        <span className="pet-slot-label">{pt('slot.label')}</span>
        {id && own
          ? <>
              <FitText className="pet-slot-name" min={10}>{petDefs[id]!.name}</FitText>
              <span className="pet-slot-meta"><StarRow star={own.star} max={petData.maxStar} size={8} /><span className="num">{own.level}</span></span>
            </>
          : <span className="pet-slot-sub">{dot ? pt('slot.pick') : pt('slot.none')}</span>}
      </span>
      {dot && <RedDot />}
    </button>
  );
}
