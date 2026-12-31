// Trang bày bộ nút theo tác vụ (bản mẫu): http://localhost:5190/src/ui-lab/buttons.html
// Mỗi họ nút đặt trong ngữ cảnh màn thật để duyệt hình dáng trước khi thay vào game. ?bg=stone để xem trên đá mực.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { GoldChip, Portrait } from '../app/components/ui';
import {
  BackButton, CloseButton, FilterCoin, FlagTabs, GoldButton, IconTile, JadeButton, KnobButton, SealButton, StoneButton, TagIcon, UP_ICON,
} from '../app/components/GameButtons';
import { RARITY_TIERS, rarityVar } from '../app/rarity';
import { itemIcon } from '@nxt/data';
import { assetUrl } from '../assets/url';
import '../app/styles.css';

const ic = (n: string) => assetUrl(`/ui/icons/${n}.webp`);
const FACTIONS = ['tamquoc', 'giangho', 'luongson', 'thanma', 'datviet'];

const FAMILIES: [string, string, string][] = [
  ['Ấn Chiến', 'tấm son bo tròn, icon hai kiếm, chữ bút lông ngắn, nhãn icon kèm số', 'Vào trận, Khiêu chiến, Chiến lại, Chiêu mộ. Mỗi màn tối đa một'],
  ['Ngọc Bài', 'tấm ngọc thanh bo tròn', 'Xác nhận, Đi đến, Lên cấp, Trang bị'],
  ['Kim Nén', 'tấm hổ phách bo tròn, ô giá mực', 'Nhận, Nhận hết, Mua (kèm giá)'],
  ['Mộc Bài', 'tấm mực bo tròn', 'Thôi, Hủy, Để sau, nút phụ'],
  ['Biển Lui', 'tấm đá xanh xám bo tròn', 'Về (thanh đầu mọi màn)'],
  ['Nút Đóng', 'đĩa son phẳng nét chéo ngà, ngồi góc hộp thoại', 'Đóng popup, bảng chi tiết'],
  ['Ô Chức Năng', 'ô mực vuông bo tròn, chọn thì ngọc, icon chồm mép, dải tên', 'Tiệm, Xếp hạng, Đội hình, Nhiệm vụ cạnh màn'],
  ['Đồng Xu Lọc', 'đĩa mực tròn, chọn thì ngọc và nổi lên', 'Lọc phe, bậc, vai trò'],
  ['Lá Cờ Tab', 'cờ đuôi én phẳng treo dưới thanh trục', 'Tab trong màn (Bang, Tiệm, Sự kiện)'],
  ['Núm Tròn', 'đĩa tròn phẳng có nét ngà', 'Làm mới, Thông tin, Cộng, Lật trang'],
];

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="panel mt-7 px-3 pb-4 pt-6">
      <div className="ribbon">{title}</div>
      {note && <p className="mb-3 text-[13px] leading-snug text-muted">{note}</p>}
      {children}
    </section>
  );
}

function ButtonsLab() {
  const bg = new URLSearchParams(location.search).get('bg');
  const [fac, setFac] = useState<string>('all');
  const [rar, setRar] = useState<string>('SSR');
  const [tab, setTab] = useState<'hall' | 'members' | 'boss' | 'shop'>('hall');
  const [tile, setTile] = useState('');
  const [dialog, setDialog] = useState(true);

  return (
    <div className={`min-h-screen ${bg === 'stone' ? 'bg-panel' : 'night-bg'}`}>
      <div className={`${bg === 'stone' ? '' : 'dot-grid'} mx-auto max-w-[430px] px-3 pb-16`}>
        {/* Thanh đầu màn */}
        <div className="safe-top flex items-center gap-2 pb-2 pt-3">
          <BackButton />
          <h1 className="title-brush min-w-0 flex-1 text-[26px]">Đấu trường</h1>
          <GoldChip amount={2225} compact />
        </div>
        <div className="flex items-start justify-end gap-3 pr-1">
          <IconTile icon={ic('achievements')} label="Xếp hạng" on={tile === 'rank'} onClick={() => setTile('rank')} />
          <IconTile icon={ic('shop')} label="Tiệm" dot onClick={() => setTile('shop')} />
          <IconTile icon={ic('nav_formation')} label="Đội hình" onClick={() => setTile('team')} />
          <IconTile icon={ic('quests')} label="Nhiệm vụ" dot onClick={() => setTile('quest')} />
        </div>

        <Block title="Hàng đối thủ" note="Ấn Chiến là nút nặng nhất màn, Núm Tròn cho việc nhỏ cạnh tiêu đề.">
          <div className="mb-2 flex items-center justify-between">
            <span className="title-brush text-[20px]">Ghế trên đầu</span>
            <KnobButton icon="refresh" label="Làm mới" />
          </div>
          <div className="well flex flex-wrap items-center gap-2 p-2">
            <div className="flex -space-x-2">
              {['lu_bo', 'chu_du', 'tao_thao'].map(h => <Portrait key={h} heroId={h} className="w-11" />)}
            </div>
            <div className="min-w-0 flex-1 text-[13px] leading-tight">
              <div className="font-bold">MuoiLienToanR</div>
              <div className="text-muted">Hạng 921</div>
            </div>
            <SealButton tag={<><TagIcon src={UP_ICON} />30</>}>Khiêu chiến</SealButton>
          </div>
        </Block>

        <Block title="Thanh đáy màn Xếp trận">
          <div className="flex items-center gap-2">
            <StoneButton size="lg">Lưu</StoneButton>
            <SealButton wide>Vào trận 5-1</SealButton>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <StoneButton size="lg">Lưu</StoneButton>
            <SealButton wide disabled>Vào trận 5-1</SealButton>
          </div>
        </Block>

        <Block title="Hộp thoại" note="Nút Đóng ngồi trên góc cuộn lụa. Trong hộp thoại: Mộc Bài là lối lui, Ngọc Bài là đồng ý.">
          {dialog ? (
            <div className="relative mx-2 mt-2">
              <div className="silk px-4 pb-4 pt-5">
                <div className="silk-title">Đặt lại đội hình</div>
                <p className="my-3 text-center text-[14px]">Bỏ hết tướng khỏi sân để xếp lại từ đầu?</p>
                <div className="flex justify-center gap-3">
                  <StoneButton onClick={() => setDialog(false)}>Thôi</StoneButton>
                  <JadeButton onClick={() => setDialog(false)}>Xác nhận</JadeButton>
                </div>
              </div>
              <CloseButton corner onClick={() => setDialog(false)} />
            </div>
          ) : (
            <JadeButton size="sm" onClick={() => setDialog(true)}>Mở lại hộp thoại</JadeButton>
          )}
        </Block>

        <Block title="Tiệm và thưởng" note="Kim Nén luôn là tiền ra hoặc quà vào. Ô giá mực nằm trong nút, thiếu tiền thì số đổi son.">
          <div className="grid grid-cols-2 gap-3">
            <div className="paper flex flex-col items-center gap-2 p-2">
              <span className="text-[13px] font-bold">Đá đột phá x10</span>
              <GoldButton size="sm" price={1200}>Mua</GoldButton>
            </div>
            <div className="paper flex flex-col items-center gap-2 p-2">
              <span className="text-[13px] font-bold">Rương vàng</span>
              <GoldButton size="sm" price={48000} short>Mua</GoldButton>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <GoldButton dot>Nhận hết</GoldButton>
            <GoldButton size="sm">Nhận</GoldButton>
            <GoldButton size="sm" disabled>Đã nhận</GoldButton>
          </div>
        </Block>

        <Block title="Chữ dài trong khung hẹp" note="Chữ co lại rồi xuống dòng, không tràn ra ngoài tấm, không đè lên hai đầu ảnh.">
          <div className="grid grid-cols-3 gap-2">
            <JadeButton size="sm" className="w-full">Nâng sao nhanh toàn đội</JadeButton>
            <GoldButton size="sm" className="w-full" price={1250000}>Mua</GoldButton>
            <StoneButton size="sm" className="w-full">Để lần sau nhé</StoneButton>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <SealButton className="w-full gb-plain" tag={<>-1<TagIcon src={assetUrl(itemIcon('ve_dautruong')!)} /></>}>Chiến lại</SealButton>
            <GoldButton className="w-full">Nhận hết quà đăng nhập</GoldButton>
          </div>
          <div className="mt-3 flex items-start gap-3">
            <IconTile icon={ic('quests')} label="Nâng sao nhanh" />
            <IconTile icon={ic('events')} label="Sự kiện tuần mới" dot />
          </div>
        </Block>

        <Block title="Hành động chính thường">
          <div className="flex flex-wrap items-center gap-3">
            <JadeButton size="lg">Lên cấp</JadeButton>
            <JadeButton>Đi đến</JadeButton>
            <JadeButton size="sm">Trang bị</JadeButton>
            <StoneButton size="sm">Tháo</StoneButton>
            <JadeButton size="sm" disabled>Chưa đủ</JadeButton>
          </div>
        </Block>

        <Block title="Lọc tướng" note="Đồng xu chọn thì nổi lên, đổi ngọc. Đồng xu bậc giữ màu bậc ở viền và chữ.">
          <div className="flex flex-wrap items-center gap-2">
            <FilterCoin on={fac === 'all'} onClick={() => setFac('all')}>Tất cả</FilterCoin>
            {FACTIONS.map(f => <FilterCoin key={f} icon={ic(`fac_${f}`)} on={fac === f} onClick={() => setFac(f)} />)}
          </div>
          <div className="mt-3 flex items-center gap-2">
            {RARITY_TIERS.map(t => (
              <FilterCoin key={t} rarColor={rarityVar(t)} on={rar === t} onClick={() => setRar(t)}>{t}</FilterCoin>
            ))}
          </div>
        </Block>

        <Block title="Tab trong màn">
          <FlagTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'hall', label: 'Sảnh', icon: ic('icon_mainline') },
              { value: 'members', label: 'Thành viên', icon: ic('icon_friends') },
              { value: 'boss', label: 'Boss', icon: ic('boss'), dot: true },
              { value: 'shop', label: 'Tiệm', icon: ic('shop') },
            ]}
          />
          <div className="paper mt-1 p-3 text-[13px]">Nội dung tab đang chọn.</div>
        </Block>

        <Block title="Núm Tròn">
          <div className="flex items-end gap-4">
            <KnobButton icon="refresh" />
            <KnobButton icon="info" />
            <KnobButton icon="plus" jade />
            <KnobButton icon="left" size="sm" />
            <KnobButton icon="right" size="sm" />
            <CloseButton />
          </div>
        </Block>

        <Block title="Bảng họ nút">
          <div className="paper overflow-hidden p-0 text-[12.5px] leading-snug">
            {FAMILIES.map(([n, look, use]) => (
              <div key={n} className="grid grid-cols-[86px_1fr] gap-2 border-b border-paper-3 px-2 py-1.5 last:border-0">
                <b>{n}</b>
                <span>{look}. <span className="text-inkmuted">{use}</span></span>
              </div>
            ))}
          </div>
        </Block>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ButtonsLab />);
