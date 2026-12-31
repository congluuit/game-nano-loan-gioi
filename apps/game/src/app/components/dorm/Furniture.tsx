// Nội thất của khu: lớp đồ bày nằm sau canvas tướng nên không bao giờ che người, và các ô để chạm khi sắp đặt.
import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { dormData, itemIcon } from '@nxt/data';
import type { DormDecorView } from '@nxt/core';
import { assetUrl } from '../../../assets/url';
import { t } from '../../../i18n';
import { itemName } from '../HeroCost';
import { DECOR_ART_READY, DECOR_COLS, decorSheet, partitionArt } from './furniture-art';
import { WALL_SLOTS, WALL_X, YARD_SIZE, YARD_SLOTS } from './layout';

const P = { wood: '#8a6f55', woodHi: '#a98b69', jade: '#6d8f80', jadeLo: '#4c6b60', stone: '#8d9896', stoneLo: '#66716e', paper: '#e4dcc6', brick: '#9a5f4c', leaf: '#5f7d55', cloth: '#7d6a72', water: '#8fb0b0' };

/** Hình tạm, khung 100x100: đồ sân chạm đáy, đồ tường ở giữa. */
const DRAWN: Record<string, ReactNode> = {
  nt_ghe_nhua: <><path d="M14 96l5-34h28l5 34M22 78h22" fill="none" /><path d="M16 56h34v9H16z" fill={P.brick} /><path d="M54 96l4-28h26l4 28" fill="none" /><path d="M52 60h38v9H52zM55 50h32v10H55z" fill={P.brick} /></>,
  nt_chau_quat: <><path d="M50 72V50" /><path d="M50 8c22 8 32 26 26 44-10 10-42 10-52 0C18 34 28 16 50 8z" fill={P.leaf} /><g fill="#c08a4a"><circle cx="40" cy="34" r="5" /><circle cx="60" cy="44" r="5" /><circle cx="54" cy="24" r="5" /></g><path d="M28 70h44l-7 27H35z" fill={P.jade} /></>,
  nt_quat_may: <><path d="M50 58v32" strokeWidth="6" /><path d="M30 90h40v7H30z" fill={P.stoneLo} /><circle cx="50" cy="34" r="29" fill={P.stone} /><path d="M50 34c-4-16 10-22 14-12 2 8-8 10-14 12zM50 34c16-4 22 10 12 14-8 2-10-8-12-14zM50 34c4 16-10 22-14 12-2-8 8-10 14-12zM50 34c-16 4-22-10-12-14 8-2 10 8 12 14z" fill={P.jade} /><circle cx="50" cy="34" r="5" fill={P.paper} /></>,
  nt_chum_nuoc: <><path d="M30 38c-22 18-16 48 2 59h36c18-11 24-41 2-59z" fill={P.brick} /><path d="M26 30h48v9H26z" fill={P.woodHi} /><path d="M20 62c18 7 42 7 60 0" fill="none" /><path d="M62 30l16-20" strokeWidth="5" /></>,
  nt_ban_co: <><path d="M26 66l-6 31M74 66l6 31" strokeWidth="6" /><path d="M10 54h80l6 13H4z" fill={P.woodHi} /><path d="M22 54l-4 12M40 54l-2 12M60 54l2 12M78 54l4 12M8 60h84" strokeWidth="1.6" /><g fill={P.paper}><ellipse cx="32" cy="50" rx="7" ry="4" /><ellipse cx="66" cy="50" rx="7" ry="4" /></g><ellipse cx="50" cy="53" rx="7" ry="4" fill={P.brick} /></>,
  nt_tra_da: <><path d="M10 14h80l-8 18H18z" fill={P.jadeLo} /><path d="M20 32v64M80 32v64" strokeWidth="5" /><path d="M14 60h72v12H14z" fill={P.woodHi} /><path d="M22 72h56v22H22z" fill={P.wood} /><path d="M30 40h16v20H30z" fill={P.stone} /><path d="M54 48h8v12h-8zM67 48h8v12h-8z" fill={P.water} /></>,
  nt_xe_dap: <><circle cx="22" cy="76" r="19" fill="none" /><circle cx="78" cy="76" r="19" fill="none" /><path d="M22 76l16-30h30L50 76zM38 46l12 30M68 46l10 30M68 46l-4-14h12M38 46l-3-9" fill="none" stroke={P.jadeLo} strokeWidth="5" /><path d="M26 34h18v5H26z" fill={P.brick} /></>,
  nt_loa_phuong: <><path d="M50 97V30" strokeWidth="7" stroke={P.wood} /><path d="M46 20 14 8v36l32-10zM54 20l32-12v36L54 34z" fill={P.stone} /><path d="M43 18h14v18H43z" fill={P.stoneLo} /><path d="M36 92h28v6H36z" fill={P.stoneLo} /></>,
  nt_tu_lanh: <><path d="M24 6h52v90H24z" fill={P.paper} /><path d="M24 36h52M68 16v12M68 44v18" /><path d="M32 48h14v10H32zM36 66h12v9H36zM32 14h12v9H32z" fill="#c4a97a" strokeWidth="2" /></>,
  nt_vong: <><path d="M12 97V26M88 97V26" strokeWidth="7" stroke={P.wood} /><path d="M12 36c14 46 62 46 76 0-16 24-60 24-76 0z" fill={P.jade} /><path d="M26 58c14 12 34 12 48 0" fill="none" /></>,
  nt_hon_non_bo: <><path d="M8 80h84l-7 17H15z" fill={P.stone} /><path d="M18 80l10-34 10 8L50 10l14 34 8-8 12 44z" fill={P.stoneLo} /><path d="M50 10l-3 30 9 16-6 24" fill="none" strokeWidth="2" /><path d="M22 60c-8-6 0-14 6-10 6-4 12 6 4 10zM66 40c-6-6 2-12 6-8 6-2 8 8 2 9z" fill={P.leaf} /></>,
  nt_may_photo: <><path d="M16 42h68v54H16z" fill={P.stone} /><path d="M12 28h76v14H12z" fill={P.paper} /><path d="M20 18h48v10H20z" fill={P.stoneLo} /><path d="M26 54h34v10H26z" fill="#2c3835" /><path d="M30 60h26l5 16H26z" fill={P.paper} /><path d="M70 50h8M70 57h8" /></>,
  nt_ban_bi_lac: <><path d="M20 66v31M80 66v31" strokeWidth="7" /><path d="M8 40h84v27H8z" fill={P.wood} /><path d="M14 40h72v9H14z" fill={P.leaf} /><path d="M2 34h96M2 56h96" stroke={P.stoneLo} strokeWidth="4" /><path d="M32 30h8v18h-8zM60 30h8v18h-8z" fill={P.brick} /></>,
  nt_ho_ca: <><ellipse cx="50" cy="76" rx="46" ry="20" fill={P.stone} /><ellipse cx="50" cy="72" rx="37" ry="13" fill={P.water} /><path d="M30 72c8-7 16-5 20 0-4 5-12 7-20 0zM30 72l-7-5v10z" fill="#b0705a" strokeWidth="2" /><ellipse cx="68" cy="69" rx="9" ry="4" fill={P.leaf} strokeWidth="2" /></>,
  nt_su_tu_da: <><path d="M18 82h64v15H18z" fill={P.stoneLo} /><path d="M28 82c-4-26 4-38 14-42h20c14 10 14 26 10 42z" fill={P.stone} /><circle cx="46" cy="30" r="22" fill={P.stone} /><path d="M34 28h5M52 28h5M38 40c5 5 11 5 16 0M28 14c6-6 12-6 16-2 6-6 14-4 18 2" fill="none" /></>,
  nt_long_lo_to: <><path d="M28 97l10-40M72 97 62 57M20 97h60" strokeWidth="5" stroke={P.wood} /><circle cx="50" cy="40" r="29" fill={P.paper} /><path d="M50 11v58M21 40h58M30 20c14 12 14 28 0 40M70 20c-14 12-14 28 0 40" fill="none" strokeWidth="2" /><path d="M79 40h13v-12" fill="none" /><g fill={P.brick} strokeWidth="2"><circle cx="42" cy="56" r="6" /><circle cx="57" cy="58" r="6" /></g></>,
  nt_lich_bloc: <><path d="M20 12h60v14H20z" fill={P.brick} /><path d="M22 26h56v60H22z" fill={P.paper} /><path d="M36 40h28M42 40v32M34 78h32" fill="none" strokeWidth="5" /></>,
  nt_dong_ho: <><path d="M28 6h44v88H28z" fill={P.wood} /><circle cx="50" cy="30" r="16" fill={P.paper} /><path d="M50 30V20M50 30l7 5M50 54v18" /><circle cx="50" cy="78" r="7" fill="#b89f68" /></>,
  nt_bang_khen: <><path d="M8 20h84v60H8z" fill={P.wood} /><path d="M16 28h68v44H16z" fill={P.paper} /><path d="M30 40h40M26 50h48" strokeWidth="2.5" /><circle cx="68" cy="62" r="6" fill={P.brick} strokeWidth="2" /></>,
  nt_guong_soi: <><ellipse cx="50" cy="50" rx="33" ry="44" fill={P.wood} /><ellipse cx="50" cy="50" rx="25" ry="36" fill="#b9c9c6" /><path d="M38 56l18-26M46 66l14-20" stroke={P.paper} /></>,
  nt_den_giay: <><path d="M50 2v14M50 84v14" /><path d="M36 16h28v7H36zM36 78h28v7H36z" fill={P.wood} /><path d="M34 23h32c22 18 22 38 0 55H34c-22-17-22-37 0-55z" fill="#a8604e" /><path d="M42 23c-10 18-10 38 0 55M58 23c10 18 10 38 0 55" fill="none" strokeWidth="2" /></>,
  nt_tu_binh: <>{[4, 28, 52, 76].map((x, i) => <g key={x}><path d={`M${x} 12h20v76H${x}z`} fill={P.paper} /><path d={`M${x + 6} 78c0-20 8-24 6-46`} fill="none" strokeWidth="2.5" /><circle cx={x + 12} cy="34" r="5" fill={['#b98a90', P.leaf, '#b98d55', P.stone][i]} strokeWidth="2" /></g>)}</>,
  nt_quat_giay: <><path d="M50 84 6 42C26 12 74 12 94 42z" fill={P.paper} /><path d="M50 84 22 27M50 84V19M50 84l28-57" strokeWidth="2" /><path d="M50 84 36 71c7-7 21-7 28 0z" fill={P.wood} /></>,
  nt_co_thi_dua: <><path d="M12 12h76" strokeWidth="6" stroke={P.wood} /><path d="M20 14h60v56L50 90 20 70z" fill={P.brick} /><path d="M34 34h32M30 46h40M38 58h24" stroke={P.paper} /></>
};

const ORDER = new Map(dormData.decor.items.map((x, i) => [x.item, i]));
const ROWS = Math.ceil(dormData.decor.items.length / DECOR_COLS);

/** Hình một món, ô vuông theo cỡ của phần tử cha. */
export function DecorArt({ item }: { item: string }) {
  if (DECOR_ART_READY) {
    const i = ORDER.get(item) ?? 0, col = i % DECOR_COLS, row = Math.floor(i / DECOR_COLS);
    const style: CSSProperties = { backgroundImage: `url(${decorSheet})`, backgroundSize: `${DECOR_COLS * 100}% ${ROWS * 100}%`, backgroundPosition: `${(col * 100) / (DECOR_COLS - 1)}% ${ROWS > 1 ? (row * 100) / (ROWS - 1) : 0}%` };
    return <span className="dd-art" style={style} aria-hidden />;
  }
  if (DRAWN[item]) return <svg className="dd-art" viewBox="0 0 100 100" fill="none" stroke="#1c211c" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{DRAWN[item]}</svg>;
  const src = itemIcon(item);
  return src ? <img className="dd-art dd-pic" src={assetUrl(src)} width={96} height={96} alt="" draggable={false} /> : null;
}

function Partition() {
  if (DECOR_ART_READY) return <img src={partitionArt} width={840} height={840} alt="" draggable={false} />;
  return (
    <svg viewBox="0 0 280 280" preserveAspectRatio="none" stroke="#1c211c" strokeWidth="3" strokeLinejoin="round" aria-hidden>
      <path d="M12 30h256v236H12z" fill="#b8b099" />
      <path d="M12 184h256v82H12z" fill="#8b7a60" />
      {Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${28 + i * 16} 186v78`} strokeWidth="1.6" />)}
      <path d="M8 30h14v248H8zM258 30h14v248h-14z" fill="#75604a" />
      <path d="M2 32 16 6h248l14 26z" fill="#6f7d74" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${28 + i * 20} 8v22`} strokeWidth="1.6" />)}
    </svg>
  );
}

const spot = (slot: string): CSSProperties => {
  const y = YARD_SLOTS[slot];
  return y ? { left: `${y.x * 100}%`, bottom: `${(1 - y.foot) * 100}%` } : { left: `${WALL_SLOTS[slot]!.x * 100}%` };
};
const kind = (slot: string) => (YARD_SLOTS[slot] ? 'is-yard' : 'is-wall');

/** Vách và đồ đang bày, đứng yên. */
export const DecorLayer = memo(function DecorLayer({ put }: { put: Readonly<Record<string, string>> }) {
  return (
    <div className="dd-layer" aria-hidden>
      {WALL_X.map(x => <span key={x} className="dd-partition" style={{ left: `${x * 100}%` }}><Partition /></span>)}
      {Object.entries(put).map(([slot, item]) => <span key={slot} className={`dd-slot ${kind(slot)}`} style={{ ...spot(slot), '--k': YARD_SIZE[item] ?? 1 } as CSSProperties} data-testid={`dorm-put-${slot}`}><DecorArt item={item} /></span>)}
    </div>
  );
}, (a, b) => JSON.stringify(a.put) === JSON.stringify(b.put));

const Plus = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
const Lock = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>;

/** Nút trên từng ô lúc sắp đặt. */
export function SlotButtons({ view, onPick }: { view: DormDecorView; onPick: (slot: string) => void }) {
  return (
    <>
      {[...view.zones.san.slots, ...view.zones.tuong.slots].map(s => (
        <button key={s.id} type="button" className={`dd-slot dd-btn ${kind(s.id)} ${s.item ? 'is-full' : s.open ? 'is-empty' : 'is-locked'}`} style={spot(s.id)}
          onClick={() => onPick(s.id)} aria-label={s.item ? itemName(s.item) : t(s.open ? 'dorm.decor.emptySlot' : 'dorm.decor.lockedSlot')} data-testid={`dorm-slot-${s.id}`}>
          {!s.item && (s.open ? <Plus /> : <Lock />)}
        </button>
      ))}
    </>
  );
}
