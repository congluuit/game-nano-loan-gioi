// Ba lớp nền của khu: trời đứng gần yên, dãy nhà trôi chậm, sân trôi theo tay. Mỗi lớp là một dải lặp ngang.
import type { CSSProperties } from 'react';
import type { DormStationId } from '@nxt/data';
import { DORM_ART_READY, dormArt } from './art';

const INK = '#14201d';

function Drawn({ name }: { name: 'sky' | 'houses' | 'yard' }) {
  const line = { stroke: '#8d917f', strokeWidth: 3, strokeLinejoin: 'round' } as const;
  return (
    <svg width="100%" height="100%" aria-hidden>
      <defs>
        <pattern id={`dm-${name}`} width="420" height="100%" patternUnits="userSpaceOnUse">
          {name === 'sky' && (
            <svg width="420" height="100%" viewBox="0 0 420 700" preserveAspectRatio="none">
              <path d="M0 120C60 40 110 20 160 90s90 20 130-40 90-10 130 70v580H0z" fill="#a9bbb2" />
              <path d="M0 180c50-50 120-60 190-10s150 40 230 10v520H0z" fill="#92a79c" />
            </svg>
          )}
          {name === 'houses' && (
            <svg width="420" height="100%" viewBox="0 0 420 300" preserveAspectRatio="none">
              <path d="M-10 92h440v208H-10z" fill="#c9c6b2" {...line} />
              <path d="M0 176h420" {...line} />
              <path d="M-10 92V56h440v36z" fill="#93a197" {...line} />
              {[46, 146, 246, 346].map(x => <path key={x} d={`M${x} 112h36v46h-36zM${x} 200h36v46h-36z`} fill="#aab3a4" {...line} />)}
              <path d="M96 116v40M110 116v40M200 122h30M296 116v40M310 116v40" {...line} strokeWidth="3" />
              <path d="M196 122h12v18h-12zM216 122h14v24h-14z" fill="#c0a294" {...line} strokeWidth="3" />
            </svg>
          )}
          {name === 'yard' && (
            <svg width="420" height="100%" viewBox="0 0 420 300" preserveAspectRatio="none">
              <path d="M0 0h420v300H0z" fill="#b3a98d" />
              <path d="M0 0h420v16H0z" fill="#7f8f78" />
              <path d="M40 80h70M210 60h50M320 130h64M90 190h90M260 240h70" stroke="#9b9177" strokeWidth="5" strokeLinecap="round" />
            </svg>
          )}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#dm-${name})`} />
    </svg>
  );
}

export function Backdrop({ name, innerRef }: { name: 'sky' | 'houses' | 'yard'; innerRef?: (el: HTMLDivElement | null) => void }) {
  const style: CSSProperties | undefined = DORM_ART_READY ? { backgroundImage: `url(${dormArt(name)})` } : undefined;
  return <div ref={innerRef} className={`dm-back is-${name}`} style={style} aria-hidden>{!DORM_ART_READY && <Drawn name={name} />}</div>;
}

/** Trạm hai trạng thái: đang có người làm và trống. */
export function StationArt({ id, busy }: { id: DormStationId; busy: boolean }) {
  if (DORM_ART_READY) return <img className="dm-station-art" src={dormArt(`${id}_${busy ? 'on' : 'off'}`)} alt="" draggable={false} />;
  const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <svg className="dm-station-art" viewBox="0 0 200 150" aria-hidden>
      {id === 'bep' && (
        <>
          <path d="M34 58h132v84H34z" fill="#c9bfa2" {...line} />
          <path d="M16 60 44 22h112l28 38z" fill="#8f5a4c" {...line} />
          <path d="M124 30V6h20v24" fill="#8d8a7c" {...line} />
          <path d="M50 76h64v38H50z" fill={busy ? '#d9b36c' : '#5f7069'} {...line} />
          <path d="M56 114c2 16 50 16 52 0z" fill="#4c5b58" {...line} />
          <path d="M128 78h26v64h-26z" fill="#8a6f55" {...line} />
        </>
      )}
      {id === 'vuon' && (
        <>
          <path d="M10 142 34 92h132l24 50z" fill="#7a6248" {...line} />
          <path d="M44 92 28 142M78 92l-8 50M122 92l8 50M156 92l16 50" fill="none" {...line} strokeWidth="3" />
          <path d="M22 92V48M178 92V48M22 60h156" fill="none" {...line} strokeWidth="6" />
          {(busy ? [40, 72, 104, 136, 164] : [56, 144]).map(x => <path key={x} d={`M${x} 118c-16-6-14-26 0-24 14-2 16 18 0 24z`} fill={busy ? '#6f8f63' : '#9b9177'} {...line} />)}
        </>
      )}
      {id === 'san' && (
        <>
          <path d="M8 142 28 116h144l20 26z" fill="#a99f86" {...line} />
          <path d="M44 130V46M156 130V46" fill="none" {...line} strokeWidth="9" />
          <path d="M22 50h156" {...line} strokeWidth="8" />
          <path d="M22 34h16v32H22zM162 34h16v32h-16z" fill={busy ? '#b06a52' : '#4c5b58'} {...line} />
          <path d="M66 112h68v14H66z" fill="#8a6f55" {...line} />
        </>
      )}
    </svg>
  );
}
