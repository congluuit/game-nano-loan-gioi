// Tranh thẻ Linh Thú: ảnh /ui/pets/<id>.webp do vẽ. Chưa có ảnh hoặc ảnh lỗi tải thì
// hiện khung trống có tên.
import { useState } from 'react';
import { petDefs } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { FitText } from '../FitText';

export const petArtUrl = (id: string) => assetUrl(`/ui/pets/${id}.webp`);

const failed = new Set<string>();

export function PetArt({ id, className = '', showName = true }: { id: string; className?: string; showName?: boolean }) {
  const [bad, setBad] = useState(() => failed.has(id));
  const def = petDefs[id];
  if (bad) {
    return (
      <div className={`pet-art pet-art-empty ${className}`} style={{ ['--pt' as string]: def?.tint ?? '#9db0a8' }} data-pet-art="empty">
        {showName && <FitText className="pet-art-name" min={10}>{def?.name ?? id}</FitText>}
      </div>
    );
  }
  return (
    <div className={`pet-art ${className}`} style={{ ['--pt' as string]: def?.tint ?? '#9db0a8' }}>
      <img src={petArtUrl(id)} alt={def?.name ?? id} draggable={false}
        onError={() => { failed.add(id); setBad(true); }} />
    </div>
  );
}
