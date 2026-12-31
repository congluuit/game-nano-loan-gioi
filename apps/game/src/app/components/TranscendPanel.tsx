// Tab Siêu Việt ở màn Tướng chi tiết, chỉ cho SSR: bậc 0 tới 5, hệ số chỉ số hiện tại và bậc kế,
// chi phí Tinh Thể Siêu Việt, nút Siêu Việt, chiêu thứ 4 khóa hay mở. SSR Siêu Việt giữ bậc SSR (thẻ có dấu Siêu Việt
// và số bậc); tướng UR thật cũng Siêu Việt được, mỗi bậc giảm hồi Thiên Mệnh (chiêu thứ 4 có sẵn từ 1 sao).
// Trạng thái và chi phí lấy từ transcendStatus của @nxt/core; lệnh transcend { heroId }.
import { useMemo, useState } from 'react';
import { defaultContent, transcendStatus } from '@nxt/core';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { transcendSfx } from '../../audio/expedition';
import { Button } from './ui';
import { Cost, haveOf, missingOf, MissingLine, StockLine } from './HeroCost';
import { FATE_CD_STEP, isFateHero, TranscendSkillCard, TranscendSkillDetail } from './TranscendSkill';
import { content } from '@nxt/data';
import { GLOW_BODY_FROM } from '../../battle/vfx/glowLook';
import { glowText } from './weapon/text';
import './hero-extra.css';

/** Hệ số nhân chỉ số, hai chữ số thập phân kiểu Việt (1,12). */
const mult = (v: number) => `x${v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Ba mốc hào quang theo bậc Siêu Việt (1, 3, 5), đạt thì chấm kim và chữ đậm, chưa thì mờ; tướng UR
 * hoặc đã Thăng UR thêm dòng bảy sắc (sáng khi đã có bậc 1). Chữ ở weapons.vi.json (glowText).
 */
function GlowSteps({ level, prism }: { level: number; prism: boolean }) {
  const rows: { key: string; text: string; on: boolean }[] = GLOW_BODY_FROM.map((at, i) => ({ key: `b${at}`, text: glowText.body((i + 1) as 1 | 2 | 3), on: level >= at }));
  if (prism) rows.push({ key: 'prism', text: glowText.prism(), on: level >= GLOW_BODY_FROM[0] });
  return (
    <div className="paper-well space-y-0.5 px-2.5 py-1.5" data-testid="hd-transcend-glow" data-level={level}>
      <div className="text-[10px] font-extrabold uppercase tracking-widest text-inkmuted">{glowText.bodyTitle()}</div>
      {rows.map(r => (
        <div key={r.key} className={`flex items-center gap-1.5 text-[12px] font-bold leading-snug ${r.on ? 'text-gold-deep' : 'text-inkmuted opacity-70'}`}
          data-testid={`hd-transcend-glow-${r.key}`} data-on={r.on}>
          <span className={`h-[7px] w-[7px] shrink-0 rounded-full border-[1.5px] border-current ${r.on ? 'bg-gold' : ''}`} />
          <span className="min-w-0 flex-1">{r.text}</span>
        </div>
      ))}
    </div>
  );
}

export function TranscendPanel({ heroId, state, run, onLevel }: {
  heroId: string; state: PlayerState; run: (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult;
  /** Gọi sau khi lên bậc (màn cha làm hiệu ứng thẻ, câu thoại). level là bậc mới. */
  onLevel?: (level: number) => void;
}) {
  const st = useMemo(() => transcendStatus(state, heroId, defaultContent()), [state, heroId]);
  const [pop, setPop] = useState(0);
  const [detail, setDetail] = useState(false);
  const fate = isFateHero(heroId);
  const tier = content.heroes[heroId]?.rarity ?? 'SSR';
  if (!st || !st.eligible) {
    return <div className="paper-well px-3 py-3 text-center text-[13px] text-inkmuted">Chỉ tướng SSR và UR mới Siêu Việt được. Tướng này cứ vững vàng ở bậc của mình.</div>;
  }
  const h = state.heroes[heroId];
  const missing = st.block === '' ? missingOf(state, st.cost) : [];
  const up = () => {
    const r = run({ kind: 'transcend', heroId });
    if (!r.ok) return;
    const lv = r.state.heroes[heroId]?.transcend ?? st.level + 1;
    setPop(p => p + 1);
    transcendSfx.up(lv);
    onLevel?.(lv);
  };
  const item = st.cost?.[0]?.item ?? defaultContent().progression.transcend.cost[0]?.[0]?.item ?? 'tinh_sieuviet';

  return (
    <div className="space-y-2" data-testid="hd-transcend">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="title-brush-ink text-[20px] leading-tight">{st.level > 0 ? `Siêu Việt ${st.level}` : 'Chưa Siêu Việt'}</div>
          <div className="text-[11px] font-bold leading-snug text-inkmuted">
            {fate
              ? `UR đủ ${st.star} sao đổ Tinh Thể Siêu Việt. Mỗi bậc nhân thêm chỉ số và giảm hồi Thiên Mệnh ${FATE_CD_STEP.toLocaleString('vi-VN')} giây.`
              : `SSR đủ ${st.star} sao đổ Tinh Thể Siêu Việt. Mỗi bậc nhân thêm chỉ số, bậc ${st.skillUnlock} mở chiêu thứ 4. Vẫn là SSR, thẻ có thêm dấu Siêu Việt.`}
          </div>
        </div>
        <span className={`hx-ur-badge ${st.level > 0 ? 'is-on' : ''}`} data-testid="hd-transcend-badge">
          {tier}{st.level > 0 && <sup className="hcard-tc num">{st.level}</sup>}
        </span>
      </div>

      {/* Bậc 1 tới max: hạt son sáng dần; hạt vừa lên nảy. */}
      <div className="hx-tc-pips" data-testid="hd-transcend-pips" data-level={st.level}>
        {Array.from({ length: st.max }, (_, i) => (
          // Hạt vừa lên đổi key mỗi lần để hoạt ảnh nảy chạy lại.
          <span key={pop && i === st.level - 1 ? `p${pop}` : i} className={`${i < st.level ? 'is-on' : ''} ${pop && i === st.level - 1 ? 'is-pop' : ''}`}>
            <span className="num">{i + 1}</span>
          </span>
        ))}
      </div>

      <GlowSteps level={st.level} prism={tier === 'UR' || !!h?.ascended} />

      <div className="paper-well flex items-center gap-2 px-2.5 py-1.5 text-[13px] font-bold" data-testid="hd-transcend-mult">
        <span className="flex-1">Hệ số chỉ số</span>
        <span className="num text-[16px] font-extrabold text-gold-deep">{mult(st.mult)}</span>
        {st.nextMult !== null && <span className="num w-[92px] text-right text-[11px] text-ngoc-deep">bậc kế {mult(st.nextMult)}</span>}
      </div>

      <TranscendSkillCard heroId={heroId} open={fate || st.skillOpen} level={st.level} onOpen={() => setDetail(true)} />

      {st.block && st.block !== 'Đã tối đa' && (
        <div className="hx-lock" data-testid="hd-transcend-lock">
          <span className="hx-lock-tag">Khóa</span>
          <span className="min-w-0 flex-1">
            {st.block}{h && st.block === `Cần ${st.star} sao` ? `, đang ${h.star} sao.` : '.'}
          </span>
        </div>
      )}
      {st.cost ? (
        <Button tone="ngoc" block shine={st.block === '' && st.canPay} disabled={st.block !== ''} sfx="none" onClick={up} data-testid="hd-transcend-up">
          <span>Siêu Việt lên {st.level + 1}</span>
          <span className="ml-auto flex gap-1">{st.cost.map(c => <Cost key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={20} />)}</span>
        </Button>
      ) : st.level >= st.max && (
        <div className="paper-well px-3 py-1.5 text-center text-[13px] font-extrabold text-son-deep" data-testid="hd-transcend-max">
          Siêu Việt {st.max}, đỉnh rồi. Lên nữa là thành truyền thuyết, mà truyền thuyết không có chỉ số.
        </div>
      )}
      <MissingLine missing={missing} />
      <StockLine item={item} have={haveOf(state, item)} testId="hd-transcend-go" />

      {detail && <TranscendSkillDetail heroId={heroId} open={fate || st.skillOpen} level={st.level} onClose={() => setDetail(false)} />}
    </div>
  );
}
