// Popup Nạp Đầu. Mở từ icon Nạp Đầu ở Nhà và từ thẻ Nạp Đầu gọn trong màn Nạp.
// Từ trên xuống: tranh splash tướng thưởng phủ nửa trên bằng LivingArt (thở, gió mép; giảm chuyển động thì đứng yên), tên tướng
// trên nhãn mực (InkLabel) ở mép phải, nút Đóng góc trên; tiêu đề cọ lớn "Nạp Đầu" đè mép dưới tranh, câu đùa giữ nguyên
// (monetizeTextOf.firstTopup.desc); ba cuộn giấy treo cho ba mốc quà: nạp là nhận ngay, đăng
// nhập ngày 2, ngày 3 (ngày game tính từ ngày nhận mốc nạp). Mốc nhận được có chấm đỏ, chạm cuộn là nhận; mốc đã nhận đóng con
// dấu son (seal.webp, art) và mờ quà. Dòng trị giá là topupView.firstTopup.value (kim cương quy đổi theo giá cửa hàng, tính
// thật). Nút chính chữ cọ lớn: Đi nạp (chưa nạp đủ, gọi onGo; Beta test ghi betaText.firstTopupGo), Nhận (có mốc nhận được, nhận mốc nhỏ nhất), Đã nhận (đang chờ
// ngày hoặc đủ ba mốc, kèm dòng mốc kế mở sau bao lâu).
// Đóng: chạm nền, nút Đóng hoặc Escape. Nhận gửi dispatch({ kind: 'claim_first_topup', tier }) rồi showReward.
// data-testid: first-topup, first-topup-close, first-topup-tier-<i> (data-status), first-topup-main (data-action), first-topup-value.
import { useEffect } from 'react';
import { defaultContent, topupView } from '@nxt/core';
import type { TopupView } from '@nxt/core';
import { content, itemDef, monetizeTextOf } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { fmt, short, uiSfx } from './ui';
import { ItemIcon } from './ItemIcon';
import { LivingArt } from './LivingArt';
import { InkLabel } from './InkSweep';
import { Portrait } from './Portrait';
import { RedDot } from './RedDot';
import { CloseButton, GoldButton, JadeButton } from './GameButtons';
import { splashUrl } from './HeroSplash';
import { topupSfx } from '../../audio/events';
import './first-topup.css';
import { assetUrl } from '../../assets/url';
import { experimentVariants } from '../../net/experiments';
import { betaOn } from '../../net/beta';
import { betaText } from '../../platform/beta';

type Tier = TopupView['firstTopup']['tiers'][number];

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** Chữ chờ của mốc: "Mai nhận", "Còn 2 ngày"; mốc ngày khi chưa nhận mốc nạp thì "Sau mốc nạp". */
function waitLabel(t: Tier, opened: boolean): string {
  if (t.status === 'locked') return opened && t.tier > 0 ? 'Nhận mốc nạp trước' : t.tier === 0 ? 'Nạp để mở' : `Ngày ${t.tier + 1} sau khi nạp`;
  return t.inDays <= 1 ? 'Mai nhận' : `Còn ${t.inDays} ngày`;
}

function Scroll({ t, title, heroId, opened, onClaim }: { t: Tier; title: string; heroId: string; opened: boolean; onClaim: (tier: number) => void }) {
  const ready = t.status === 'ready';
  const done = t.status === 'claimed';
  return (
    <button type="button" className={`ft-scroll is-${t.status}`} data-sfx="none" disabled={!ready}
      onClick={() => onClaim(t.tier)} data-testid={`first-topup-tier-${t.tier}`} data-status={t.status}>
      <span className="ft-scroll-title">{title}</span>
      <span className="ft-scroll-gifts">
        {t.hero && (
          <span className="ft-gift ft-gift-hero" title={content.heroes[heroId]?.name}>
            <Portrait heroId={heroId} className="ft-gift-portrait" />
          </span>
        )}
        {t.reward.map(r => (
          <span key={r.item} className="ft-gift" title={itemDef(r.item).name}>
            <ItemIcon item={r.item} qty={r.qty} size={38} />
            <span className="ft-gift-qty num">{short(r.qty)}</span>
          </span>
        ))}
      </span>
      <span className="ft-scroll-foot">{ready ? 'Chạm để nhận' : done ? 'Đã nhận' : waitLabel(t, opened)}</span>
      {done && <img className="ft-seal" src={assetUrl('/ui/ux2/topup/seal.webp')} alt="" draggable={false} />}
      {ready && <RedDot className="right-1.5 top-5" />}
    </button>
  );
}

export function FirstTopupPopup({ onClose, onGo }: { onClose: () => void; onGo: () => void }) {
  const state = useGame(s => s.state);
  const { dispatch, showReward } = useGame.getState();
  const text = monetizeTextOf().firstTopup;
  const gc = defaultContent();
  const view = topupView(state, { now: gameNow(), content: gc, ext: { experiments: experimentVariants() } }); // Ngưỡng Nạp Đầu theo nhóm
  const f = view.firstTopup;
  const hero = content.heroes[f.hero];
  const ready = f.tiers.find(t => t.status === 'ready');
  const next = f.tiers.filter(t => t.status === 'wait').sort((a, b) => a.inDays - b.inDays)[0];

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);

  const claim = (tier: number) => {
    const r = dispatch({ kind: 'claim_first_topup', tier });
    if (!r.ok) { uiSfx(); return; }
    topupSfx.daily();
    showReward(r.result.reward);
  };

  const action = f.state === 0 ? 'go' : ready ? 'claim' : 'done';
  const main = () => {
    if (action === 'go') { uiSfx('confirm'); onGo(); }
    else if (ready) claim(ready.tier);
  };
  const pct = Math.min(1, view.paid / Math.max(1, f.minPrice));

  return (
    <div className="ft-root" role="dialog" aria-label={text.title} data-testid="first-topup" data-state={f.state}>
      <button type="button" className="ft-backdrop" aria-label="Đóng" data-sfx="none" onClick={() => { uiSfx('back'); onClose(); }} />
      <div className="ft-sheet">
        <div className="ft-art">
          <LivingArt src={splashUrl(f.hero)} className="ft-art-img" position="50% 18%" intensity={1.2} />
          <InkLabel tilt={-6} delay={160} className="ft-name">{hero?.name ?? f.hero}</InkLabel>
          <CloseButton className="ft-close" onClick={onClose} data-testid="first-topup-close" />
        </div>

        <div className="ft-head">
          <h2 className="ft-title title-brush brush-xl">{text.title}</h2>
          <p className="ft-sub">{text.desc}</p>
        </div>

        <div className="ft-scrolls">
          {f.tiers.map(t => (
            <Scroll key={t.tier} t={t} title={text.tiers[t.tier] ?? ''} heroId={f.hero} opened={f.state > 0} onClaim={claim} />
          ))}
        </div>

        <p className="ft-value" data-testid="first-topup-value">{fill(text.value, { n: fmt(f.value) })}</p>

        {f.state === 0 && (
          <div className="ft-paid">
            <span className="ft-bar"><span className="ft-bar-fill" style={{ transform: `scaleX(${pct.toFixed(4)})` }} /></span>
            <span className="num">Đã nạp {fmt(view.paid)}/{fmt(f.minPrice)} đ, nạp gói nào cũng tính</span>
          </div>
        )}

        {/* Đi nạp là Ngọc Bài (đi đến), Nhận và Đã nhận là Kim Nén. */}
        {action === 'go'
          ? <JadeButton size="lg" className="ft-main" sfx="none" onClick={main} data-testid="first-topup-main" data-action={action}>{betaOn() ? betaText().firstTopupGo : 'Đi nạp'}</JadeButton>
          : <GoldButton size="lg" className="ft-main" sfx="none" disabled={action === 'done'} dot={action === 'claim'} onClick={main}
              data-testid="first-topup-main" data-action={action}>{action === 'claim' ? 'Nhận' : 'Đã nhận'}</GoldButton>}
        {action === 'done' && next && <p className="ft-next">Quà kế mở {next.inDays <= 1 ? 'sau 5 giờ sáng mai' : `sau ${next.inDays} ngày`}. Nhớ ghé.</p>}
      </div>
    </div>
  );
}
