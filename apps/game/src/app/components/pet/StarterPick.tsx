// Lần đầu vào màn Linh Thú (chưa có con nào): mời chọn một con miễn phí (lệnh pet_starter). Năm thẻ dọc: tranh thẻ, tên, danh hiệu,
// phe, tên chiêu và câu hài; chạm thẻ là chọn, nút Nhận nuôi hỏi lại một lần (chỉ được chọn một lần) rồi màn gửi lệnh.
import { useState } from 'react';
import { factions } from '@nxt/data';
import { Dialog, JadeButton, Modal, StoneButton } from '../ui';
import { PetArt } from './PetArt';
import type { PetCardView } from './model';
import { pt } from './text';

export function StarterPick({ cards, busy, onPick }: { cards: PetCardView[]; busy: boolean; onPick: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const chosen = cards.find(c => c.id === sel) ?? null;
  return (
    <div className="pet-starter" data-testid="pet-starter">
      <div className="pet-starter-head">
        <div className="pet-starter-kicker">{pt('starter.kicker')}</div>
        <div className="title-brush text-[26px] leading-tight">{pt('starter.title')}</div>
        <p className="pet-note">{pt('starter.lead')}</p>
      </div>
      <div className="pet-starter-list">
        {cards.map(v => (
          <button key={v.id} type="button" className={`pet-starter-card ${sel === v.id ? 'is-on' : ''}`}
            style={{ ['--fc' as string]: `var(--color-${v.def.faction})` }}
            data-testid={`pet-starter-${v.id}`} onClick={() => setSel(v.id)}>
            <PetArt id={v.id} className="pet-starter-art" />
            <span className="pet-starter-text">
              <span className="pet-starter-name">{v.def.name}</span>
              <span className="pet-starter-title">{v.def.title}</span>
              <span className="pet-starter-meta">
                <span className="pet-fac" style={{ ['--pc' as string]: `var(--color-${v.def.faction})` }}>{factions[v.def.faction]?.name}</span>
                <span className="pet-starter-skill">{v.def.skill.name}</span>
              </span>
              <span className="pet-starter-quote">{v.def.quote}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="pet-starter-foot">
        <JadeButton className="w-full" disabled={!chosen || busy} onClick={() => setAsk(true)} data-testid="pet-starter-pick">
          {chosen ? `${pt('starter.pick')} ${chosen.def.name}` : pt('starter.pick')}
        </JadeButton>
      </div>
      {ask && chosen && (
        <Modal onClose={() => setAsk(false)} testId="pet-starter-confirm">
          <Dialog title={pt('starter.confirmTitle', { name: chosen.def.name })}
            actions={<>
              <StoneButton className="flex-1" onClick={() => setAsk(false)}>{pt('starter.confirmNo')}</StoneButton>
              <JadeButton className="flex-1" disabled={busy} onClick={() => { setAsk(false); onPick(chosen.id); }} data-testid="pet-starter-ok">{pt('starter.confirmOk')}</JadeButton>
            </>}>
            {pt('starter.confirmBody', { name: chosen.def.name })}
          </Dialog>
        </Modal>
      )}
    </div>
  );
}
