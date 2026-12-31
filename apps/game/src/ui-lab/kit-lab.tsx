// Trang bày bộ giao diện Sơn Thủy: http://localhost:5270/src/ui-lab/kit.html
// Bày mọi lớp trên hai bề mặt (đá mực và giấy sương) và trên tranh nền thật, kèm bảng token, để các màn
// soát theo. Thêm ?bg=paper để xem trên giấy sương, ?bg=stone (tên cũ wood) để xem trên đá mực (mặc định: tranh nền
// night-bg và dot-grid).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Bar, Button, Dialog, GoldChip, Modal, Panel, Pill, Portrait, Segmented, Tabs, Toast } from '../app/components/ui';
import type { ToastHandle, Tone } from '../app/components/ui';
import { StarRow } from '../app/components/StarRow';
import { RedDot } from '../app/components/RedDot';
import { CurrencyBar } from '../app/components/CurrencyBar';
import { SkillIcon } from '../app/components/SkillIcon';
import { ItemIcon } from '../app/components/ItemIcon';
import { RewardPopup } from '../app/components/RewardPopup';
import { NavBar } from '../app/components/NavBar';
import type { Screen } from '../app/store';
import { RARITY_TIERS, rarityVar } from '../app/rarity';
import { JadeButton, SealButton, StoneButton } from '../app/components/GameButtons';
import { flyTo, installRipple, ScreenTransition, spawnParticles } from '../app/components/motion';
import type { ParticleKind } from '../app/components/motion';
import { ScreenShell } from '../app/components/ScreenShell';
import { PaperSheet, SheetHead } from '../app/components/SkillDetail';
import '../app/styles.css';

const TOKENS: [string, string][] = [
  ['ink', 'mực sâu'], ['night', 'nền màn'], ['panel', 'đá mực'], ['panel-2', 'đá 2'], ['panel-3', 'đá 3'], ['line', 'kẻ mờ'], ['outline', 'viền mực'],
  ['paper', 'giấy sương'], ['paper-2', 'giấy 2'], ['paper-3', 'giấy 3'], ['inkbrown', 'chữ giấy'], ['inkmuted', 'chữ phụ giấy'], ['cream', 'chữ đá'], ['muted', 'chữ phụ đá'],
  ['ngoc', 'ngọc bích'], ['ngoc-deep', ''], ['gold', 'kim nhũ'], ['gold-deep', ''], ['son', 'son'], ['son-deep', ''], ['man', 'tím sương'], ['win', 'thắng'], ['lose', 'thua'],
  ['tamquoc', 'phe'], ['giangho', 'phe'], ['luongson', 'phe'], ['thanma', 'phe'], ['datviet', 'phe'], ['r', 'bậc'], ['sr', 'bậc'], ['ssr', 'bậc'], ['ur', 'bậc']
];
const TONES: Tone[] = ['ngoc', 'gold', 'son', 'dark', 'ghost'];
const ROLE: Record<string, string> = { ngoc: 'nút chính', gold: 'nhận, mua', son: 'vào trận', dark: 'phụ trên đá', ghost: 'trên tranh' };
const DEMO_REWARD = [{ item: 'vang', qty: 12000 }, { item: 'kimcuong', qty: 80 }, { item: 'kinhnghiem', qty: 6 }, { item: 'da_dotpha', qty: 12 }, { item: 've_vang', qty: 2 }];
const DEMO_ITEMS = ['vang', 'kimcuong', 'kinhnghiem', 'da_dotpha', 've_vang', 'ruong_vang_nho', 'phu_thienthu', 'vip_exp'];
const HEROES = ['gia_cat_luong', 'tao_thao', 'chu_du', 'lu_bo', 'hoa_da'];

function Section({ title, children, paper }: { title: string; children: ReactNode; paper?: boolean }) {
  return (
    <section className={`${paper ? 'paper' : 'panel'} frame-corners mt-7 px-3 pb-3 pt-6`}>
      <div className="ribbon">{title}</div>
      {children}
    </section>
  );
}
const Label = ({ children }: { children: ReactNode }) => <div className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wide text-muted">{children}</div>;

installRipple();

/** Ô hạt DOM: gắn spawnParticles khi dựng, gỡ khi bỏ. */
function Particles({ kind, n }: { kind: ParticleKind; n: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? spawnParticles(ref.current, kind, n) : undefined), [kind, n]);
  return (
    <div className="flex flex-col items-center gap-1">
      <div ref={ref} className="well relative h-20 w-20 rounded-xl" />
      <span className="text-[11px] text-muted">{kind} x{n}</span>
    </div>
  );
}

const TRANS_SCREENS: Screen[] = ['heroes', 'modes', 'home', 'formation', 'summon', 'quests', 'shop'];

/** Khối Chuyển động: bày mọi lớp fx-* và hàm của components/motion. */
function MotionSection({ onGain }: { onGain: (id: string, qty: number, from: HTMLElement) => void }) {
  const [brush, setBrush] = useState(0);
  const [scr, setScr] = useState<Screen>('home');
  const [amb, setAmb] = useState<'mist' | 'season' | 'none'>('season');
  const [sheet, setSheet] = useState(false);
  const [shellTab, setShellTab] = useState('a');
  const [off, setOff] = useState(() => document.documentElement.classList.contains('motion-off'));
  const toggleOff = () => { document.documentElement.classList.toggle('motion-off'); setOff(document.documentElement.classList.contains('motion-off')); };
  return (
    <Section title="Chuyển động">
      <div className="flex items-center gap-2">
        <Button tone={off ? 'son' : 'dark'} size="sm" onClick={toggleOff} data-testid="kit-motion-off">{off ? 'Đang đứng yên (motion-off)' : 'Bật đứng yên'}</Button>
      </div>
      <Label>fx-ripple (chạm vào nút)</Label>
      <div className="flex flex-wrap items-center gap-3">
        <SealButton data-testid="kit-ripple-seal">Khiêu chiến</SealButton>
        <JadeButton size="sm">Xác nhận</JadeButton>
        <StoneButton size="sm">Thôi</StoneButton>
        <button type="button" className="icon-btn"><span className="icon-btn-disc"><ItemIcon item={'kimcuong' as never} size={30} detail={false} /></span><span className="icon-btn-label">Nạp</span></button>
        <div className="fx-ripple panel grid h-12 w-24 place-items-center rounded-xl text-sm">fx-ripple</div>
      </div>
      <Label>fx-breathe, fx-breathe-lo</Label>
      <div className="flex items-center gap-4">
        <div className="fx-breathe panel relative grid h-14 w-24 place-items-center rounded-xl text-sm">Ải hiện tại</div>
        <div className="fx-breathe fx-breathe-lo relative h-14 w-14 rounded-full border-2 border-outline bg-panel" style={{ ['--breathe-r' as string]: '999px' }} />
        <div className="fx-breathe panel relative grid h-14 w-24 place-items-center rounded-xl text-sm" style={{ ['--breathe-c' as string]: 'rgba(220,75,51,0.7)' }}>son</div>
      </div>
      <Label>fx-shine (--shine-every 3s để xem nhanh)</Label>
      <div className="flex items-center gap-3">
        <SealButton className="fx-shine" style={{ ['--shine-every' as string]: '3s' }}>Quay 10</SealButton>
        <div className="fx-shine paper relative grid h-14 w-28 place-items-center rounded-xl text-sm" style={{ ['--shine-every' as string]: '3s', ['--shine-delay' as string]: '1.2s' }}>Hàng giới hạn</div>
      </div>
      <Label>fx-mist (--mist-sec 12s) và fx-mist-layer</Label>
      <div className="fx-mist relative h-16 overflow-hidden rounded-xl" style={{ background: 'url(/ui/kit/nav-strip.webp) center / auto 100%', ['--mist-sec' as string]: '12s', ['--mist-a' as string]: '0.5' }} />
      <div className="relative mt-2 h-24 overflow-hidden rounded-xl bg-ink">
        <div className="fx-mist-layer" style={{ ['--mist-sec' as string]: '16s', ['--mist-a' as string]: '0.4' }}><i /></div>
        <span className="relative grid h-full place-items-center text-sm text-muted">fx-mist-layer</span>
      </div>
      <Label>fx-brush-in</Label>
      <div className="flex items-center gap-3">
        <div key={brush} className="fx-brush-in title-brush text-[30px]">Tháp Thiên Thư</div>
        <Button tone="dark" size="sm" onClick={() => setBrush(b => b + 1)}>Viết lại</Button>
      </div>
      <Label>fx-sway (cờ treo cán trái)</Label>
      <div className="flex items-end gap-6">
        <div className="relative h-20 w-16">
          <span className="absolute bottom-0 left-1 h-20 w-1 rounded bg-outline" />
          <span className="fx-sway absolute left-2 top-1 h-9 w-12 rounded-r-md border-2 border-outline bg-son" style={{ ['--sway-origin' as string]: '0% 50%' }} />
        </div>
        <span className="fx-sway relative h-8 w-6 rounded-[45%] border-2 border-outline bg-son" style={{ ['--sway-origin' as string]: '50% 0%', ['--sway-deg' as string]: '6deg' }} />
      </div>
      <Label>spawnParticles</Label>
      <div className="flex gap-3">
        <Particles kind="smoke" n={3} />
        <Particles kind="ember" n={4} />
        <Particles kind="firefly" n={4} />
      </div>
      <Label>flyTo (đồ bay về thanh tiền đầu trang)</Label>
      <div className="flex gap-2">
        <GoldButtonDemo label="Nhận 1.200 vàng" onClick={el => onGain('vang', 1200, el)} />
        <GoldButtonDemo label="Nhận 50 kim cương" onClick={el => onGain('kimcuong', 50, el)} />
      </div>
      <Label>ScreenTransition (tab sang tab quét mực, màn con trượt lên)</Label>
      <div className="flex flex-wrap gap-1">
        {TRANS_SCREENS.map(s => <Button key={s} tone={s === scr ? 'ngoc' : 'dark'} size="sm" onClick={() => setScr(s)}>{s}</Button>)}
      </div>
      <div className="relative mt-2 h-40 overflow-hidden rounded-xl border-2 border-outline">
        <ScreenTransition screen={scr}>
          <div className="grid h-full place-items-center" style={{ background: `hsl(${TRANS_SCREENS.indexOf(scr) * 47} 22% 30%)` }}>
            <span className="title-brush text-[28px]">{scr}</span>
          </div>
        </ScreenTransition>
      </div>
      <Label>ScreenShell ambient, PaperSheet</Label>
      <div className="flex flex-wrap gap-1">
        {(['none', 'mist', 'season'] as const).map(a => <Button key={a} tone={a === amb ? 'ngoc' : 'dark'} size="sm" onClick={() => setAmb(a)}>{a}</Button>)}
        <Button tone="gold" size="sm" onClick={() => setSheet(true)} data-testid="kit-sheet-open">Mở tờ giấy</Button>
      </div>
      <div className="relative mt-2 h-[420px] overflow-hidden rounded-xl border-2 border-outline night-bg" data-testid="kit-shell">
        <ScreenShell key={amb} title="Cửa hàng" ambient={amb} noBack tabs={[{ id: 'a', label: 'Tạp hóa' }, { id: 'b', label: 'Bí cảnh' }, { id: 'c', label: 'Bang' }]}
          tab={shellTab} onTab={setShellTab}>
          <div className="grid grid-cols-3 gap-2 p-3">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="paper h-20 rounded-xl" />)}</div>
        </ScreenShell>
        {sheet && (
          <PaperSheet onClose={() => setSheet(false)} testId="kit-sheet">
            {close => (
              <>
                <SheetHead icon={<SkillIcon heroId="lu_bo" slot="ultimate" size={56} />} name="Phương Thiên Họa Kích" kind="Tuyệt kỹ" sub="Đâm cho bõ ghét" onClose={close} />
                <div className="psheet-body mt-2 text-[14px]">Giấy mở bằng mép rách quét ngang, đóng thì mép rách rút về.</div>
              </>
            )}
          </PaperSheet>
        )}
      </div>
    </Section>
  );
}

function GoldButtonDemo({ label, onClick }: { label: string; onClick: (el: HTMLElement) => void }) {
  return <JadeButton size="sm" onClick={e => onClick(e.currentTarget)}>{label}</JadeButton>;
}

function KitLab() {
  const bg = new URLSearchParams(location.search).get('bg');
  const toast = useRef<ToastHandle>(null);
  const [seg, setSeg] = useState(1);
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [modal, setModal] = useState(false);
  const [manual, setManual] = useState(false);
  const [items, setItems] = useState<Record<string, number>>({ vang: 23254830, kimcuong: 1280 });
  const [reward, setReward] = useState(false);
  const [nav, setNav] = useState<Screen>('home');

  const page = bg === 'paper' ? 'paper rounded-none border-0' : bg === 'wood' || bg === 'stone' ? 'panel rounded-none border-0' : 'dot-grid';
  return (
    <div className={bg ? '' : 'night-bg'} style={{ minHeight: '100vh' }}>
      <div className={`${page} relative mx-auto min-h-screen max-w-[430px] px-3 pb-16 pt-3`}>
        <div className="flex items-center gap-2">
          <h1 className="title-brush flex-1 text-[30px]">Bộ Sơn Thủy <span className="seal" /></h1>
          <a className="btn-ghost rounded-[10px] px-2 py-1 text-xs" href="?">Tranh</a>
          <a className="btn-dark rounded-[10px] px-2 py-1 text-xs" href="?bg=stone">Đá</a>
          <a className="btn-ngoc rounded-[10px] px-2 py-1 text-xs" href="?bg=paper">Giấy</a>
        </div>
        <CurrencyBar items={items as never} onPlus={id => setItems(v => ({ ...v, [id]: (v[id] ?? 0) + 100 }))} className="mt-2" />

        <Section title="Chữ">
          <div className="title-brush text-[34px]">Tháp Thiên Thư</div>
          <div className="title-brush brush-xl mt-1 text-[44px] text-gold">CHIẾN THẮNG</div>
          <div className="title-brush mt-1 text-[22px]">Chiêu Mộ, Tướng, Xếp trận</div>
          <div className="paper mt-2 px-3 py-2">
            <div className="title-brush-ink text-[22px]">Lực chiến 23.254.830</div>
            <div className="text-[14px]">Chữ thân Baloo 2 trên giấy sương, màu mực xanh đen. <span className="text-muted">Chữ phụ tự đổi sang mực nhạt.</span></div>
          </div>
          <div className="mt-2 font-display text-2xl">font-display 800</div>
          <div className="sticker-sm font-display text-xl text-gold">sticker-sm kim nhũ</div>
          <div className="title-brush mt-1 text-[26px] text-ngoc">Thành Thiên Thư <span className="seal" /></div>
          <div className="num text-lg text-cream">num 1.234.567</div>
        </Section>

        <Section title="Nút">
          {TONES.map(t => (
            <div key={t} className="mt-2 flex flex-wrap items-center gap-2">
              <Button tone={t} size="sm">{t} nhỏ</Button>
              <Button tone={t}>{t}</Button>
              <Button tone={t} disabled>Khóa</Button>
              <span className="text-[11px] text-muted">{ROLE[t]}</span>
            </div>
          ))}
          <Label>lg, btn-shine (một nút mỗi màn)</Label>
          <div className="flex gap-2">
            <Button tone="son" size="lg" shine className="flex-1">Vào trận</Button>
            <Button tone="ngoc" size="lg" className="flex-1">Đi đến</Button>
          </div>
        </Section>

        <Section title="Khung đá mực">
          <div className="grid grid-cols-2 gap-3">
            {(['', 'gold', 'son', 'ngoc'] as const).map(t => (
              <Panel key={t} tone={t || undefined} className="p-2 text-center text-sm">panel{t && `-${t}`}</Panel>
            ))}
          </div>
          <Panel title="Rương treo máy" corners className="mt-5 p-3">
            <div className="text-sm">Panel có title (dải lụa trục ngọc) và corners (góc mây mực).</div>
            <div className="well mt-2 flex items-center justify-between px-2 py-1.5 text-sm">well <GoldChip amount={86000} /></div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="chip text-sm text-gold">chip 50</span>
              <Pill>Pill</Pill><Pill color="var(--color-son)">Cần sửa</Pill><Pill color="var(--color-ngoc)">Chuẩn</Pill><Pill color="var(--color-gold)">Gợi ý</Pill>
            </div>
          </Panel>
        </Section>

        <Section title="Giấy sương" paper>
          <div className="text-sm">Lớp paper: tờ chỉ số, nhiệm vụ, thư, hàng trong tiệm. Chữ mực xanh đen.</div>
          <div className="paper-well mt-2 flex items-center justify-between px-2 py-1.5 text-sm">
            <span>paper-well</span><span className="num font-extrabold">Công 12.480</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="chip chip-paper text-sm">chip-paper</span>
            <span className="chip text-sm text-gold">chip đá</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2"><Button tone="ngoc" size="sm">Đi đến</Button><Button tone="gold" size="sm">Nhận</Button><Button tone="son" size="sm">Vào trận</Button><Button tone="dark" size="sm">Để sau</Button></div>
        </Section>

        <Section title="Cuộn lụa">
          <div className="text-sm">Lớp silk: hộp thoại, popup thưởng, bảng thông báo. Hai trục ngọc trên dưới, tiêu đề silk-title.</div>
          <div className="silk mt-4">
            <div className="silk-title">Bảng thông báo <span className="seal" /></div>
            <div className="text-[14px] leading-snug">Thành Thiên Thư mở cửa đón đạo hữu. <span className="text-muted">Bản thử nghiệm, tiến trình có thể điều chỉnh.</span></div>
            <div className="mt-3 flex justify-center"><Button tone="ngoc" className="px-8">Vào game</Button></div>
          </div>
        </Section>

        <Section title="Vật phẩm, thưởng">
          <div className="flex flex-wrap gap-2">
            {DEMO_ITEMS.map(id => <ItemIcon key={id} item={id as never} qty={12} showQty size={52} />)}
          </div>
          <div className="mt-3 flex gap-2"><Button tone="gold" size="sm" onClick={() => setReward(true)}>Mở popup thưởng</Button></div>
        </Section>

        <Section title="Thanh điều hướng">
          {/* NavBar năm tab mảnh cảnh; không cắt overflow để chấm đỏ trên mép dải và lề cảnh hai đầu vẫn thấy. */}
          <div className="-mx-3 -mb-3 mt-3" onClickCapture={e => {
            const id = (e.target as HTMLElement).closest('button')?.getAttribute('data-testid');
            if (id?.startsWith('to-')) { e.stopPropagation(); setNav(id.slice(3) as Screen); }
          }}>
            <NavBar active={nav} />
          </div>
        </Section>

        <MotionSection onGain={(id, qty, from) => { setItems(v => ({ ...v, [id]: (v[id] ?? 0) + qty })); void flyTo(from, id, id as never); }} />

        <Section title="Tab, chọn một">
          <Tabs value={tab} onChange={setTab} options={[{ value: 'a', label: 'Cốt truyện' }, { value: 'b', label: <span className="relative">Tinh Anh<RedDot className="-right-3 -top-1" /></span> }, { value: 'c', label: 'Hằng ngày' }]} />
          <div className="paper rounded-t-none border-t-0 px-3 py-2 text-sm">Nội dung tab {tab}: tab đang chọn là tờ giấy nối liền thân.</div>
          <Label>Segmented</Label>
          <Segmented value={seg} onChange={setSeg} options={[1, 2, 3].map(v => ({ value: v, label: `x${v}` }))} />
          <Label>RedDot</Label>
          <div className="flex gap-4"><span className="btn-dark relative rounded-[10px] px-3 py-1.5 text-sm">Thư<RedDot /></span><span className="btn-gold relative rounded-[10px] px-3 py-1.5 text-sm">Nhiệm vụ<RedDot /></span></div>
        </Section>

        <Section title="Thanh">
          {([['hp', 0.9], ['hp', 0.5], ['hp', 0.2], ['enemy', 0.7], ['rage', 0.6], ['gold', 0.45]] as const).map(([k, v], i) => (
            <div key={i} className="mt-1.5 flex items-center gap-2 text-[11px]"><span className="w-20 text-muted">bar-{k} {v}</span><Bar value={v} kind={k} trail className="h-3 flex-1" /></div>
          ))}
          <div className="mt-1.5 flex items-center gap-2 text-[11px]"><span className="w-20 text-muted">rage is-full</span><div className="bar bar-rage is-full h-3 flex-1"><div className="bar-fill" /></div></div>
          <div className="mt-1.5 flex items-center gap-2 text-[11px]"><span className="w-20 text-muted">bar-ngoc</span><div className="bar bar-ngoc h-3 flex-1"><div className="bar-fill" style={{ transform: 'scaleX(0.66)' }} /></div></div>
        </Section>

        <Section title="Sao, bậc, chân dung">
          <div className="flex flex-wrap items-center gap-3">
            <StarRow star={3} max={5} /><StarRow star={5} max={5} size={20} /><StarRow star={4} max={6} size={20} awakened />
          </div>
          <div className="mt-2 flex gap-2">
            {RARITY_TIERS.map(t => (
              <span key={t} className="title-brush rounded-md border-2 border-outline px-2 py-0.5 text-[18px]" style={{ background: rarityVar(t) } as CSSProperties}>{t}</span>
            ))}
          </div>
          <div className="mt-3 flex gap-2">{HEROES.map(h => <Portrait key={h} heroId={h} className="w-14" />)}</div>
          <Label>skill-icon: thường, tuyệt kỹ (viền kim nhũ hai lớp), nội tại (tròn, góc tối)</Label>
          <div className="flex gap-3">
            <SkillIcon heroId="gia_cat_luong" slot="basic" /><SkillIcon heroId="gia_cat_luong" slot="ultimate" /><SkillIcon heroId="gia_cat_luong" slot="passive" />
            <SkillIcon heroId="tao_thao" slot="ultimate" />
          </div>
        </Section>

        <Section title="HUD trận">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={manual} onChange={e => setManual(e.target.checked)} /> Chế độ tay (hud-manual)</label>
          <div className={`mt-4 flex gap-1.5 ${manual ? 'hud-manual' : ''}`}>
            {[['', 0.8, 0.4], ['is-ready', 0.6, 1], ['is-ready is-queued', 0.5, 1], ['is-dead', 0, 0]].map(([c, hp, rg], i) => (
              <div key={i} className={`hud-card max-w-[76px] flex-1 basis-0 ${c}`}>
                <div className="hud-ready" />
                <span className="hud-ready-tag chip px-1.5 py-0 text-[10px]"><span className="tag-auto">NỘ ĐẦY</span><span className="tag-manual">CHẠM</span><span className="tag-queued">SẮP TUNG</span></span>
                <Portrait heroId={HEROES[i]!} className="w-full">
                  <div className="hud-dead-tag absolute inset-0 place-items-center bg-[rgba(23,17,14,0.45)] title-brush text-[17px] text-lose">Gục</div>
                </Portrait>
                <Bar value={hp as number} className="mt-1 h-2.5" />
                <div className={`bar bar-rage mt-0.5 h-2 ${rg === 1 ? 'is-full' : ''}`}><div className="bar-fill" style={{ transform: `scaleX(${rg})` }} /></div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Ô xếp trận">
          <div className="grid grid-cols-3 gap-2">
            {['', 'is-filled', 'is-filled is-lit', 'is-filled is-tip', 'is-filled is-warn', 'is-preview', 'is-filled is-preview', 'is-filled is-selected', 'is-target'].map(c => (
              <div key={c} className={`fcell px-1.5 text-[10px] ${c}`}>{c || 'trống'}</div>
            ))}
          </div>
        </Section>

        <Section title="Lớp phủ">
          <div className="relative mx-auto grid h-32 w-32 place-items-center">
            <div className="sunburst absolute inset-0" /><span className="title-brush brush-xl relative text-[26px] text-gold">THẮNG</span>
          </div>
          <div className="mt-2 flex gap-2">
            <Button tone="ngoc" size="sm" onClick={() => toast.current?.show('Đã nhận 50 vàng. Câu dài thì tự xuống dòng trong khung hẹp.')}>Toast</Button>
            <Button tone="dark" size="sm" onClick={() => setModal(true)}>Hộp thoại</Button>
          </div>
        </Section>
      </div>
      <Toast ref={toast} className="top-24" />
      {modal && (
        <Modal onClose={() => setModal(false)}>
          <Dialog title="Đặt lại tướng" actions={<><Button tone="dark" className="flex-1" onClick={() => setModal(false)}>Thôi</Button><Button tone="ngoc" className="flex-1" onClick={() => setModal(false)}>Đặt lại</Button></>}>
            Hoàn lại toàn bộ kinh nghiệm và vàng. <span className="text-muted">Miễn phí, còn 1 lần tuần này.</span>
          </Dialog>
        </Modal>
      )}
      {reward && <RewardPopup reward={DEMO_REWARD as never} onClose={() => setReward(false)} />}

      <div className="mx-auto max-w-[430px] px-3 pb-10">
        <h2 className="title-brush mt-4 text-2xl">Token</h2>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {TOKENS.map(([t, note]) => (
            <div key={t} className="rounded-lg border-2 border-outline bg-ink p-1 text-[10px] font-bold leading-tight">
              <div className="h-9 rounded" style={{ background: `var(--color-${t})` }} />
              {t}<div className="font-normal text-muted">{note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<KitLab />);
