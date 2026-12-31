// Tab Thăng UR ở màn Tướng chi tiết: chỉ với SSR có trong ascend.json. Danh hiệu mới, câu thoại,
// điều kiện (sao, thức tỉnh, Ấn Thiên Mệnh, vàng có và cần), xem trước Chiêu Thiên Mệnh (chiêu thứ 4 có sẵn, hồi), nút Thăng
// chạy lệnh ascend_hero. Màn cha dựng nghi thức (HeroCeremony kiểu transcend) qua run và onAscend.
import { useState } from 'react';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { ascendData, ascendOf, content } from '@nxt/data';
import { Button } from './ui';
import { haveOf, itemName, missingOf, MissingLine, StockLine } from './HeroCost';
import { ItemIcon } from './ItemIcon';
import { TranscendSkillCard, TranscendSkillDetail, transcendSkillOf, transcendTiming } from './TranscendSkill';
import { short } from './kit';
import './hero-34b.css';

/** Một dòng điều kiện của bảng Thăng UR. */
export interface AscendReq { key: string; label: string; ok: boolean; value: string }

/** Trạng thái Thăng UR dựng từ ascend.json và state (core kiểm lại khi chạy lệnh). Null khi tướng không thăng được. */
export function ascendView(state: PlayerState, heroId: string) {
  const def = ascendOf(heroId);
  const h = content.heroes[heroId];
  if (!def || !h || h.rarity !== 'SSR') return null;
  const hero = state.heroes[heroId];
  const reqs: AscendReq[] = [
    { key: 'star', label: `Đạt ${ascendData.star} sao`, ok: (hero?.star ?? 0) >= ascendData.star, value: `${hero?.star ?? 0}/${ascendData.star}` },
    ...(ascendData.awakened ? [{ key: 'awaken', label: 'Đã thức tỉnh', ok: !!hero?.awakened, value: hero?.awakened ? 'rồi' : 'chưa' }] : []),
    ...ascendData.cost.map(c => {
      const have = haveOf(state, c.item);
      return { key: c.item, label: c.item, ok: have >= c.qty, value: `${short(have)}/${short(c.qty)}` };
    })
  ];
  return { def, owned: !!hero, ascended: !!hero?.ascended, reqs, ready: !!hero && !hero.ascended && reqs.every(r => r.ok) };
}

export function AscendPanel({ heroId, state, run, onAscend }: {
  heroId: string; state: PlayerState;
  run: (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult;
  /** Gọi sau khi thăng thành công (màn cha làm hiệu ứng thẻ, câu thoại). */
  onAscend?: () => void;
}) {
  const [detail, setDetail] = useState(false);
  const v = ascendView(state, heroId);
  if (!v) return <div className="paper-well px-3 py-3 text-center text-[13px] text-inkmuted">Tướng này chưa có đường Thăng UR.</div>;
  const h = content.heroes[heroId]!;
  const skill = transcendSkillOf(heroId);
  const cd = skill ? v.def.cooldown ?? transcendTiming(skill).cooldown : null;
  const missing = v.ascended ? [] : missingOf(state, ascendData.cost);
  const up = () => { if (run({ kind: 'ascend_hero', heroId }).ok) onAscend?.(); };

  return (
    <div className="space-y-2" data-testid="hd-ascend">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-inkmuted">Thiên Mệnh Chi Lộ</div>
          <div className="title-brush-ink au-title" data-testid="hd-ascend-title">{v.def.title}</div>
          <div className="au-line">"{v.def.line}"</div>
        </div>
        <span className={`au-badge ${v.ascended ? 'is-done' : ''}`} data-testid="hd-ascend-badge">
          {v.ascended ? <span className="au-to">UR</span> : <><span className="au-from">SSR</span><span className="au-arrow" /><span className="au-to">UR</span></>}
        </span>
      </div>

      <div className="text-[11.5px] font-bold leading-snug text-inkmuted">
        {v.ascended
          ? `${h.name} đã thăng UR: khung UR, danh hiệu mới, Chiêu Thiên Mệnh mở sẵn, Siêu Việt theo luật UR.`
          : `Thăng xong ${h.name} thành UR: khung UR, danh hiệu mới, Chiêu Thiên Mệnh mở ngay không cần Siêu Việt, Siêu Việt theo luật UR. Cấp, sao, đồ giữ nguyên. Không hoàn tác.`}
      </div>

      {skill && (
        <div>
          <TranscendSkillCard heroId={heroId} open={v.ascended} asFate cooldown={cd ?? undefined} level={state.heroes[heroId]?.transcend ?? 0} onOpen={() => setDetail(true)} />
          {cd !== null && (
            <div className="mt-1 text-center text-[11px] font-bold text-inkmuted" data-testid="hd-ascend-cd">
              Chiêu thứ 4, hồi {cd.toLocaleString('vi-VN')} giây{v.ascended ? '' : ', mở ngay khi thăng'}
            </div>
          )}
        </div>
      )}

      {!v.ascended && (
        <>
          <div className="paper-well py-0.5" data-testid="hd-ascend-reqs">
            {v.reqs.map(r => (
              <div key={r.key} className={`au-req ${r.ok ? 'is-ok' : 'is-short'}`} data-testid={`hd-ascend-req-${r.key}`}>
                <span className="au-mark" />
                {r.key === 'star' || r.key === 'awaken'
                  ? <span>{r.label}</span>
                  : <span className="flex items-center gap-1.5"><ItemIcon item={r.key} size={24} />{itemName(r.key)}</span>}
                <span className="au-val num">{r.value}</span>
              </div>
            ))}
          </div>
          <Button tone="ngoc" block shine={v.ready} disabled={!v.ready} sfx="none" onClick={up} data-testid="hd-ascend-up">
            <span>Thăng UR</span>
            <span className="ml-auto text-[12px] opacity-90">{v.owned ? (v.ready ? 'đủ điều kiện' : 'chưa đủ') : 'chưa có tướng'}</span>
          </Button>
          <MissingLine missing={missing} />
          <StockLine item="an_thienmenh" have={haveOf(state, 'an_thienmenh')} testId="hd-ascend-go" />
        </>
      )}
      {v.ascended && (
        <div className="paper-well px-3 py-1.5 text-center text-[13px] font-extrabold text-son-deep" data-testid="hd-ascend-done">
          Đã thăng UR. Danh hiệu {v.def.title} đã treo lên đầu thẻ, ví thì nhẹ hẳn đi.
        </div>
      )}

      {detail && <TranscendSkillDetail heroId={heroId} open={v.ascended} level={state.heroes[heroId]?.transcend ?? 0} onClose={() => setDetail(false)} />}
    </div>
  );
}
