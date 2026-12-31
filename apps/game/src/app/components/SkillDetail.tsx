// Bảng chi tiết một chiêu, mở khi bấm vào chiêu ở tab Chiêu của màn Tướng chi tiết: icon, tên, loại (đánh thường, tuyệt kỹ,
// bị động), câu nhại, hiệu ứng dịch từ dữ liệu (skillText.ts), các mốc nâng theo sao, và giải nghĩa trạng thái nhắc tới.
// Cũng mở từ màn lộ tướng chiêu mộ (SummonReveal: bấm icon chiêu).
// Số và tên trạng thái trong câu được tô màu như bảng kỹ năng của game cùng thể loại.
// Tông Giấy Mực: khung gỗ, các mốc và giải nghĩa nằm trên tờ giấy, chữ nâu mực.
// Prop sheet vẽ thành tờ giấy trượt từ đáy (PaperSheet), chạm nền thì đóng; chữ trong
// giấy không viền. Màn lộ tướng chiêu mộ vẫn dùng hộp giữa màn như cũ.
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { HeroStatus } from '@nxt/core';
import type { Effect } from '@nxt/sim';
import { content, heroTextOf } from '@nxt/data';
import { Button, Modal, Panel } from './kit';
import { CloseButton } from './GameButtons';
import { INK_SWEEP_MASK } from './InkSweep';
import { SkillIcon } from './SkillIcon';
import type { SkillSlot } from './SkillIcon';
import { effectsText, passiveText, STATUS_GLOSSARY, statusesIn } from './skillText';
import './skill-detail.css';

/**
 * Tờ giấy trượt từ đáy màn: nền mực mờ, chạm nền hoặc gọi close thì trượt xuống rồi mới gọi onClose.
 * children là hàm nhận close để nút Đóng bên trong cũng trượt ra. Cha cần position (màn là relative).
 */
export function PaperSheet({ onClose, testId, className = '', children }: {
  onClose: () => void; testId?: string; className?: string; children: (close: () => void) => ReactNode;
}) {
  const [out, setOut] = useState(false);
  const close = () => setOut(true);
  // Giấy mở bằng mép rách quét ngang 0,2 giây (mặt nạ của InkSweep, tone giấy) kèm
  // trồi nhẹ; đóng thì mép rách rút về trái như vệt mực thu. Nút trong tờ giấy có vệt loang màu mực (motion.css).
  return (
    <div className={`psheet-veil ${out ? 'is-out' : ''}`} onClick={close} data-testid={testId}
      onAnimationEnd={e => { if (out && e.target === e.currentTarget) onClose(); }}>
      <div className={`psheet paper ${className}`} style={{ '--ink-mask': INK_SWEEP_MASK } as CSSProperties} onClick={e => e.stopPropagation()}>{children(close)}</div>
    </div>
  );
}

const KIND: Record<SkillSlot, { label: string; color: string }> = {
  basic: { label: 'Đánh thường', color: 'var(--color-ngoc)' },
  ultimate: { label: 'Tuyệt kỹ', color: 'var(--color-gold)' },
  passive: { label: 'Bị động', color: 'var(--color-man)' }
};

/** Tô số (kể cả phần trăm, giây) và tên trạng thái trong ngoặc vuông. */
function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]|(\d+(?:,\d+)?%?)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<b key={m.index} className="rounded bg-ngoc/25 px-1 font-extrabold text-ngoc-deep">{m[1]}</b>);
    else out.push(<b key={m.index} className="font-extrabold text-son-deep">{m[2]}</b>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Một mốc: nhãn (Cơ bản, 4 sao, Thức tỉnh), câu, sáng khi đã đạt. */
function Level({ tag, reached, lines }: { tag: string; reached: boolean; lines: string[] }) {
  return (
    <div className={`paper-well flex gap-2 px-2 py-1.5 ${reached ? '' : 'opacity-60'}`}>
      <span className={`h-fit shrink-0 rounded-md border-2 border-outline px-1.5 py-0.5 text-[10px] font-extrabold ${reached ? 'bg-ngoc text-outline' : 'bg-paper-3 text-inkbrown'}`}>{tag}</span>
      <div className="min-w-0 space-y-0.5 text-[12px] font-semibold leading-snug">
        {lines.map((l, i) => <div key={i}><Rich text={l} /></div>)}
      </div>
    </div>
  );
}

/** st chỉ cần sao và thức tỉnh (màn Tướng truyền HeroStatus, màn lộ tướng chiêu mộ truyền từ HeroState). */
export function SkillDetail({ heroId, slot, st, onClose, sheet }: { heroId: string; slot: SkillSlot; st: Pick<HeroStatus, 'star' | 'awakened'>; onClose: () => void; sheet?: boolean }) {
  const h = content.heroes[heroId]!;
  const kind = KIND[slot];
  const levels: Array<{ tag: string; reached: boolean; lines: string[] }> = [];
  let name = '', sub: string | undefined, color = kind.color;

  if (slot === 'passive') {
    const p = h.passive;
    name = p.name;
    const lockStar = h.rarity === 'R' ? 2 : 0;
    const base = [p.desc, ...passiveText(p.effect), ...(p.extra ?? []).flatMap(passiveText)];
    levels.push({ tag: lockStar ? `${lockStar} sao` : 'Cơ bản', reached: st.star >= lockStar, lines: base });
    if (p.awakened) {
      const title = heroTextOf(heroId).awakenTitle;
      levels.push({ tag: 'Thức tỉnh', reached: st.awakened, lines: [title ? `${title}: ${p.awakened.desc}` : p.awakened.desc, ...passiveText(p.awakened.effect)] });
    }
  } else {
    const s = slot === 'basic' ? h.basic : h.ultimate!;
    name = s.name; sub = s.sub; color = s.color;
    levels.push({ tag: 'Cơ bản', reached: true, lines: effectsText(s.effects) });
    const up = s.upgrade;
    if (up) {
      const eff: readonly Effect[] = up.effects ?? s.effects.map(e => (e.kind === 'damage' && up.mult ? { ...e, mult: e.mult * up.mult } : e));
      levels.push({ tag: '4 sao', reached: st.star >= 4, lines: [up.desc, ...effectsText(eff)] });
    }
  }
  const terms = statusesIn(levels.flatMap(l => l.lines));

  const body = (
    <>
      <div className="paper mt-3 px-2 py-2">
        <div className="space-y-1.5" data-testid="skill-levels">
          {levels.map((l, i) => <Level key={i} {...l} />)}
        </div>
        {slot === 'ultimate' && (
          <div className="mt-2 text-[11px] font-semibold text-inkmuted">Tung khi đầy nộ. Nộ tăng mỗi đòn thường và khi bị đánh.</div>
        )}
        {terms.length > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-1.5" data-testid="skill-terms">
            {terms.map(t => (
              <div key={t} className="paper-well px-2 py-1">
                <div className="title-brush-ink text-[14px] text-ngoc-deep">{t}</div>
                <div className="text-[11px] leading-snug">{STATUS_GLOSSARY[t]}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );

  if (sheet) {
    return (
      <PaperSheet onClose={onClose} testId="skill-detail">
        {close => (
          <>
            <SheetHead icon={<SkillIcon heroId={heroId} slot={slot} size={56} />} name={name} color={color} kind={kind.label} kindColor={kind.color} sub={sub} onClose={close} />
            <div className="psheet-body no-scrollbar">{body}</div>
          </>
        )}
      </PaperSheet>
    );
  }
  return (
    <Modal onClose={onClose} testId="skill-detail">
      <Panel className="max-h-[78vh] overflow-y-auto px-3 py-3">
        <div className="flex gap-3">
          <SkillIcon heroId={heroId} slot={slot} size={64} />
          <div className="min-w-0 flex-1">
            {/* Màu chiêu trong dữ liệu là màu neon của VFX: pha với ngà cho hợp nền đá mực. */}
            <div className="title-brush text-[23px]" style={{ color: `color-mix(in srgb, ${color} 55%, var(--color-cream))` }}>{name}</div>
            <span className="chip mt-1 px-2 py-0.5 text-[10px] uppercase tracking-wider" style={{ color: kind.color }}>{kind.label}</span>
            {sub && <div className="mt-1 text-[12px] italic leading-snug text-paper-2">"{sub}"</div>}
          </div>
        </div>
        {body}
        <div className="mt-3 flex justify-end">
          <Button tone="dark" size="sm" sfx="back" onClick={onClose}>Đóng</Button>
        </div>
      </Panel>
    </Modal>
  );
}

/**
 * Đầu tờ giấy chiêu: icon, tên thư pháp mực (màu chiêu pha nâu mực), loại chiêu chữ nhỏ không viền, câu nhại, nút Đóng tròn.
 * Dùng chung cho chiêu thứ 4 (TranscendSkillDetail).
 */
export function SheetHead({ icon, name, color, kind, kindColor, sub, onClose }: {
  icon: ReactNode; name: string; color?: string; kind: string; kindColor?: string; sub?: string; onClose: () => void;
}) {
  return (
    <div className="psheet-head">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="title-brush-ink psheet-name" style={color ? { color: `color-mix(in srgb, ${color} 45%, var(--color-inkbrown))` } : undefined}>{name}</div>
        <div className="psheet-kind" style={kindColor ? { color: `color-mix(in srgb, ${kindColor} 55%, var(--color-inkbrown))` } : undefined}>{kind}</div>
        {sub && <div className="psheet-sub">"{sub}"</div>}
      </div>
      <CloseButton className="psheet-close" onClick={onClose} data-testid="skill-detail-close" />
    </div>
  );
}
