// Thẻ Linh Thú nhỏ của đội người khác: ảnh chụp đội người thật có pet (PetInput) ở bảng xếp hạng, ô Bang chiến,
// thẻ Giải Đỉnh Cao, thẻ đối thủ Đấu trường. Chỉ đọc, không bấm. Linh Thú không còn trong dữ liệu thì không vẽ gì.
//   size "md": tranh 34 px, nhãn "Linh Thú", tên, sao, cấp; size "sm": tranh 22 px, tên và số sao trên một dòng.
// data-testid: testId truyền vào (mặc định pet-badge).
import type { PetInput } from '@nxt/sim';
import { petData, petDefs } from '@nxt/data';
import { FitText } from '../FitText';
import { StarRow } from '../StarRow';
import { PetArt } from './PetArt';
import { pt } from './text';
import '../../screens/pets.css';

export function PetBadge({ pet, size = 'md', className = '', testId = 'pet-badge' }: {
  pet: PetInput | undefined; size?: 'sm' | 'md'; className?: string; testId?: string;
}) {
  const def = pet ? petDefs[pet.petId] : undefined;
  if (!pet || !def) return null;
  const style = { ['--pt' as string]: def.tint };
  if (size === 'sm') {
    return (
      <span className={`pet-badge is-sm ${className}`} style={style} data-testid={testId} title={`${pt('slot.label')} ${def.name}`}>
        <PetArt id={pet.petId} className="pet-badge-art" showName={false} />
        <span className="pet-badge-name">{def.name}</span>
        <span className="pet-badge-star"><StarRow star={1} max={1} size={9} /><b className="num">{pet.star}</b></span>
      </span>
    );
  }
  return (
    <span className={`pet-badge ${className}`} style={style} data-testid={testId}>
      <PetArt id={pet.petId} className="pet-badge-art" showName={false} />
      <span className="pet-badge-text">
        <span className="pet-slot-label">{pt('slot.label')}</span>
        <FitText className="pet-badge-name" min={10}>{def.name}</FitText>
        <span className="pet-slot-meta">
          <StarRow star={pet.star} max={petData.maxStar} size={8} />
          <span>{pt('badge.level', { level: pet.level })}</span>
        </span>
      </span>
    </span>
  );
}
