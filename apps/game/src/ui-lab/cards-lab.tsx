// Trang thử thẻ tướng: /src/ui-lab/cards.html trên dev server.
// Bày HeroCard đủ 4 bậc (UR là tướng UR thật trong dữ liệu) ở 3 cỡ, đủ trạng thái: có, trên sân, chấm đỏ, chưa có
// kèm mảnh, mở được, đang chọn, mờ, nhãn phụ, tướng không có ảnh thẻ (dùng chân dung rối hoặc chữ viết tắt). Hàng so UR với
// SSR Siêu Việt (khung SSR, dấu Siêu Việt mang số bậc) ở hai kiểu framed và bleed. Cuối trang là lưới đủ tướng.
// ?motion=0 trên URL không đổi gì: tắt chuyển động bằng cài đặt hệ điều hành (prefers-reduced-motion).
// Khối "Khung tướng động" đầu trang (data-testid frame-tiers): năm khung vuông bậc VFX 0 đến 4, khung chưa sở hữu,
// bốn thẻ R, SR, SSR, UR ở bậc cao nhất của bậc đó (cả kiểu framed và bleed), cỡ nhỏ của HUD trận. Lưới cuối trang mỗi thẻ một bậc
// VFX 1 đến 4 xoay vòng để đo trường hợp nặng nhất (?grid=1 chỉ hiện lưới, cho đo FPS ở 360x740).
import { createRoot } from 'react-dom/client';
import { heroOrder, monsterOrder, content } from '@nxt/data';
import { HeroCard } from '../app/components/HeroCard';
import { HeroFrame } from '../app/components/HeroFrame';
import { StarRow } from '../app/components/StarRow';
import { useEffect, useState } from 'react';
import { Portrait } from '../app/components/Portrait';
import type { FrameTier } from '../app/rarity';
import type { HeroCardSize } from '../app/components/HeroCard';
import { heroTier } from '../app/rarity';
import type { RarityTier } from '../app/rarity';
import '../app/styles.css';

const pick = (r: string, n = 0) => heroOrder.filter(id => content.heroes[id]!.rarity === r)[n]!;
const SAMPLES: { id: string; tier: RarityTier }[] = [
  { id: pick('R'), tier: 'R' },
  { id: pick('SR'), tier: 'SR' },
  { id: pick('SSR'), tier: 'SSR' },
  { id: pick('UR'), tier: 'UR' }
];
/** So UR thật với SSR Siêu Việt: nhãn, khung, dấu Siêu Việt. */
const VS: { label: string; id: string; transcend?: number }[] = [
  { label: 'SSR', id: pick('SSR') },
  { label: 'SSR Siêu Việt 3', id: pick('SSR'), transcend: 3 },
  { label: 'UR', id: pick('UR') },
  { label: 'UR Siêu Việt 2', id: pick('UR'), transcend: 2 }
];
const SIZES: HeroCardSize[] = ['row', 'grid', 'large'];
const WIDTH: Record<HeroCardSize, number | undefined> = { row: undefined, grid: 110, large: undefined };

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="title-brush text-lg">{title}</h2>
      <div className="mt-2 flex flex-wrap items-start gap-3">{children}</div>
    </section>
  );
}

/** Năm khung vuông theo bậc VFX: bậc, tướng mẫu, sao. */
const FRAMES: { tier: FrameTier; r: RarityTier; star: number; max: number; label: string }[] = [
  { tier: 0, r: 'R', star: 3, max: 5, label: 'Bậc 0: dưới 5 sao' },
  { tier: 1, r: 'SR', star: 5, max: 7, label: 'Bậc 1: 5 đến 6 sao' },
  { tier: 2, r: 'SSR', star: 8, max: 10, label: 'Bậc 2: 7 đến 9 sao, thức tỉnh' },
  { tier: 3, r: 'SSR', star: 10, max: 10, label: 'Bậc 3: 10 sao' },
  { tier: 4, r: 'UR', star: 10, max: 10, label: 'Bậc 4: Siêu Việt, UR' }
];
const CARD_TIER: Record<RarityTier, FrameTier> = { R: 1, SR: 2, SSR: 3, UR: 4 };
const qs = new URLSearchParams(location.search);
const gridOnly = qs.get('grid') === '1';
/** ?fx=0: lưới không VFX, làm mốc so FPS. */
const gridFx = qs.get('fx') !== '0';

function FrameTiers() {
  return (
    <section className="mt-4 rounded-xl bg-[#141c1b] px-6 py-4" data-testid="frame-tiers">
      <h2 className="title-brush text-lg">Khung tướng động</h2>
      <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-8" data-testid="frame-row">
        {FRAMES.map(f => (
          <div key={f.tier} className="flex w-[84px] flex-col items-center gap-2" data-testid={`frame-t${f.tier}`}>
            <HeroFrame rarity={f.r} tier={f.tier} size={84} star={f.star} starMax={f.max}>
              <Portrait heroId={pick(f.r, 1)} className="w-full" />
            </HeroFrame>
            <span className="text-center text-[10px] leading-tight text-muted">{f.label}</span>
          </div>
        ))}
        <div className="flex w-[84px] flex-col items-center gap-2">
          <HeroFrame rarity="SSR" tier={null} size={84}><Portrait heroId={pick('SSR', 2)} className="w-full" /></HeroFrame>
          <span className="text-center text-[10px] leading-tight text-muted">Chưa sở hữu</span>
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-start gap-4" data-testid="frame-cards">
        {SAMPLES.map(s => (
          <div key={s.tier} className="w-[96px]">
            <HeroCard heroId={s.id} tier={s.tier} size="grid" level={120} star={s.tier === 'R' ? 5 : s.tier === 'SR' ? 7 : 10}
              starMax={s.tier === 'R' ? 5 : s.tier === 'SR' ? 7 : 10} power={345678} frame={CARD_TIER[s.tier]} />
          </div>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-start gap-4" data-testid="frame-bleed">
        {SAMPLES.map(s => (
          <div key={s.tier} className="w-[96px]">
            <HeroCard heroId={s.id} tier={s.tier} look="bleed" slim role level={120} star={s.tier === 'R' ? 5 : 10} starMax={s.tier === 'R' ? 5 : 10}
              power={345678} frame={CARD_TIER[s.tier]} living={false} />
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-end gap-4" data-testid="frame-small">
        {FRAMES.map(f => (
          <HeroFrame key={f.tier} rarity={f.r} tier={f.tier} size={44}><Portrait heroId={pick(f.r, 1)} className="w-full" /></HeroFrame>
        ))}
      </div>
    </section>
  );
}

/** Sao lấp lánh: các hàng sao mẫu và một hàng tự lên sao 6 tới 10 mỗi 1,2 giây (thấy is-star-up). */
function StarsBlock() {
  const [n, setN] = useState(6);
  useEffect(() => {
    const id = window.setInterval(() => setN(v => (v >= 10 ? 6 : v + 1)), 1200);
    return () => window.clearInterval(id);
  }, []);
  const rows: [string, number, number, boolean][] = [['Đủ 10 sao', 10, 10, false], ['10 sao thức tỉnh', 10, 10, true], ['7 trên 10', 7, 10, false], ['SR 5 trên 7', 5, 7, false]];
  return (
    <section className="mt-4 rounded-xl bg-[#141c1b] px-6 py-4" data-testid="stars-block">
      <h2 className="title-brush text-lg">Sao lấp lánh</h2>
      <div className="mt-3 flex flex-col gap-3">
        {rows.map(([label, star, max, aw]) => (
          <div key={label} className="flex items-center gap-4"><span className="w-[120px] text-[11px] text-muted">{label}</span><StarRow star={star} max={max} size={16} awakened={aw} /></div>
        ))}
        <div className="flex items-center gap-4" data-testid="stars-up"><span className="w-[120px] text-[11px] text-muted">Lên sao (tự chạy)</span><StarRow star={n} max={10} size={16} /></div>
      </div>
    </section>
  );
}

function CardsLab() {
  if (gridOnly) {
    return (
      <div className="night-bg h-screen overflow-y-auto p-3 text-cream" data-testid="frame-grid-scroll">
        <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
          {heroOrder.map((id, i) => (
            <HeroCard key={id} heroId={id} tier={heroTier(content.heroes[id]!)} look="bleed" slim role level={100} star={10} starMax={10}
              power={123456} frame={gridFx ? ((i % 4) + 1) as FrameTier : null} living={false} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="night-bg min-h-screen p-4 text-cream">
      <FrameTiers />
      <StarsBlock />
      <h1 className="title-brush text-3xl">Thẻ tướng</h1>
      <p className="text-[12px] text-muted">4 bậc x 3 cỡ (row 72 px, grid 110 px, large 160 px). Khung UR chỉ cho tướng UR thật; SSR Siêu Việt giữ khung SSR, có dấu son mang số bậc. Sáng theo bậc: R quầng ngọc, SR quầng bạc và vệt bạc quét chéo, SSR quầng vàng thở và đốm sáng chạy vòng, UR quầng đỏ vàng và hai đốm đổi sắc.</p>

      {SIZES.map(size => (
        <Row key={size} title={`Cỡ ${size}`}>
          {SAMPLES.map(s => (
            <div key={s.tier} style={{ width: WIDTH[size] }}>
              <HeroCard heroId={s.id} tier={s.tier} size={size} level={60} star={s.tier === 'R' ? 3 : 5} starMax={s.tier === 'R' ? 5 : 10}
                power={123456} onField={s.tier === 'R'} ready={s.tier === 'SSR'} onClick={() => undefined} />
            </div>
          ))}
        </Row>
      ))}

      <Row title="UR và SSR Siêu Việt (cỡ grid, framed)">
        {VS.map(v => (
          <div key={v.label} className="w-[110px]" data-testid={`vs-${v.label}`}>
            <HeroCard heroId={v.id} transcend={v.transcend} level={120} star={10} starMax={10} power={987654} />
            <div className="mt-1 text-[10px] text-muted">{v.label}</div>
          </div>
        ))}
      </Row>

      <Row title="UR và SSR Siêu Việt (kiểu bleed của màn Tướng)">
        {VS.map(v => (
          <div key={v.label} className="w-[110px]">
            <HeroCard heroId={v.id} look="bleed" role transcend={v.transcend} level={120} star={10} starMax={10} power={987654} living={false} />
            <div className="mt-1 text-[10px] text-muted">{v.label}</div>
          </div>
        ))}
      </Row>

      <Row title="Trạng thái (cỡ grid)">
        {[
          { label: 'Chưa có, thiếu mảnh', node: <HeroCard heroId={pick('SR', 1)} owned={false} shards={{ have: 12, need: 50 }} star={1} starMax={10} /> },
          { label: 'Chưa có, mở được', node: <HeroCard heroId={pick('SSR', 1)} owned={false} shards={{ have: 80, need: 80 }} ready star={1} starMax={10} /> },
          { label: 'Đang chọn', node: <HeroCard heroId={pick('R', 1)} selected level={20} star={2} starMax={5} power={4200} /> },
          { label: 'Mờ (bị cấm)', node: <HeroCard heroId={pick('SR', 2)} dim badge="Cấm" level={40} star={4} starMax={10} power={56000} /> },
          { label: 'Nhãn phụ', node: <HeroCard heroId={pick('SSR', 2)} badge="Mới" level={1} star={5} starMax={10} power={9800} /> },
          { label: 'Không có ảnh thẻ (quái, chân dung rối)', node: <HeroCard heroId={monsterOrder[0]!} level={5} /> }
        ].map(c => (
          <div key={c.label} className="w-[110px]">
            {c.node}
            <div className="mt-1 text-[10px] text-muted">{c.label}</div>
          </div>
        ))}
      </Row>

      <Row title="Trên nền giấy">
        <div className="paper flex flex-wrap gap-3 p-3">
          {SAMPLES.map(s => (
            <div key={s.tier} className="w-[78px]"><HeroCard heroId={s.id} tier={s.tier} level={30} star={3} starMax={5} /></div>
          ))}
        </div>
      </Row>

      <Row title={`Đủ ${heroOrder.length} tướng (cỡ grid, ô lưới 3 cột như màn Tướng)`}>
        <div className="grid w-[366px] grid-cols-3 gap-2">
          {heroOrder.map(id => (
            <HeroCard key={id} heroId={id} tier={heroTier(content.heroes[id]!)} level={1} star={1} starMax={5} power={1000} frame={null} />
          ))}
        </div>
      </Row>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<CardsLab />);
