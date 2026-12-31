// Mục Hợp Kích ở tab Duyên màn Tướng chi tiết: mỗi cặp của tướng (combosOf) một thẻ,
// hai chân dung chồng nhau (người kia mờ nếu chưa sở hữu, bấm mở màn của người kia), tên cặp, câu sub, mô tả sinh từ dữ liệu
// (hai tuyệt kỹ nhân mult, extra dịch thành chữ bằng skillText) và điều kiện bật (cùng đội, nộ người kia, số lần mỗi trận).
// Cặp sáng khi cả hai đang trong đội chiến dịch.
import type { CSSProperties } from 'react';
import type { PlayerState } from '@nxt/core';
import type { ComboDef } from '@nxt/sim';
import { combosOf, comboRules, content } from '@nxt/data';
import { useGame } from '../store';
import { Portrait } from './Portrait';
import { uiSfx } from './kit';
import { effectsText } from './skillText';
import './hero-34b.css';

/** x1,15 kiểu Việt. */
const multText = (v: number) => `x${v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ultName = (id: string) => content.heroes[id]?.ultimate?.name ?? 'tuyệt kỹ';
const heroName = (id: string) => content.heroes[id]?.name ?? id;

/** Các câu mô tả một cặp (dùng chung cho test và thẻ). */
export function comboLines(c: ComboDef): { main: string; extra: string[]; rule: string } {
  const [a, b] = c.heroes;
  const mult = c.mult ?? comboRules.mult;
  return {
    main: `${heroName(a)} tung ${ultName(a)}, ${heroName(b)} tung ${ultName(b)} cùng lúc lên một mục tiêu, sát thương hai chiêu ${multText(mult)}.`,
    extra: effectsText(c.extra ?? []),
    rule: `Cùng đội. Khi một người tung tuyệt kỹ mà người kia còn sống, nộ từ ${comboRules.partnerRage} trở lên thì hai người đánh chung, cả hai về 0 nộ. Tối đa ${comboRules.maxPerBattle} lần mỗi trận.`
  };
}

export function ComboList({ heroId, state }: { heroId: string; state: PlayerState }) {
  const openHero = useGame(s => s.openHero);
  const list = combosOf(heroId);
  if (list.length === 0) return null;
  const team = new Set(state.lineups.campaign.map(s => s.heroId));
  return (
    <div className="grid gap-2" data-testid="hd-combos">
      <div className="hk-head">
        <span className="title-brush-ink text-[18px]">Hợp Kích</span>
        <span className="text-[11px] font-bold text-inkmuted">hai tuyệt kỹ, một cú</span>
      </div>
      {list.map(c => {
        const other = c.heroes[0] === heroId ? c.heroes[1] : c.heroes[0];
        const owned = !!state.heroes[other];
        const on = team.has(heroId) && team.has(other);
        const t = comboLines(c);
        return (
          <div key={c.id} className={`paper-well hk-card ${on ? 'is-on' : ''}`} style={{ '--hk': c.color } as CSSProperties} data-testid={`hd-combo-${c.id}`}>
            <div className="flex items-start gap-2.5">
              <button type="button" className="hk-pair" data-sfx="none" title={`Xem ${heroName(other)}`}
                onClick={() => { uiSfx(); openHero(other); }} data-testid={`hd-combo-open-${other}`}>
                <Portrait heroId={heroId} className="hk-face hk-self" />
                <Portrait heroId={other} className={`hk-face hk-other ${owned ? '' : 'is-dim'}`} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-1.5">
                  <div className="title-brush-ink min-w-0 flex-1 text-[17px] leading-tight" style={{ color: 'color-mix(in srgb, var(--hk) 55%, var(--color-inkbrown))' }}>{c.name}</div>
                  {on && <span className="chip shrink-0 !border-ngoc-deep bg-ngoc !px-2 text-[11px] text-outline">Đang bật</span>}
                </div>
                <div className="text-[11px] italic leading-snug text-inkmuted">"{c.sub}"</div>
                <div className="mt-0.5 text-[11px] font-bold leading-snug">
                  Cùng {heroName(other)}{owned ? '' : <span className="text-son-deep"> (chưa có)</span>}
                </div>
              </div>
            </div>
            <div className="mt-1.5 text-[12px] leading-snug">{t.main}</div>
            {t.extra.length > 0 && (
              <div className="mt-0.5 text-[12px] leading-snug">
                <b>Thêm:</b> {t.extra.join(' ')}
              </div>
            )}
            <div className="hk-rule">{t.rule}</div>
          </div>
        );
      })}
    </div>
  );
}
