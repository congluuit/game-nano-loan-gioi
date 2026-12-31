// Sân thử chiêu của lớp phủ Xem thử trang phục (yêu cầu người dùng: xem trước skin trước khi mua).
// Dựng BattleView như VFX Lab (vfx-lab/main.ts) trên Application Pixi dùng chung (battle/host.ts): tướng mặc skin (UnitInput.skin,
// rối và màu tuyệt kỹ, Thiên Mệnh theo ultRamp do BattleView tự tra) đứng bên trái, ba hình nộm (Lính Quảng Cáo) bên phải; nút
// ngoài gọi cast('basic' | 'ult' | 'tc') thành labCast, không chạy sim. Tướng chưa sở hữu vẫn xem được (cấp, sao giả cố định).
// Canvas dùng chung chỉ một chỗ được giữ: lớp phủ dựng sân này thì nơi gọi phải gỡ HeroIdle khác đang mở.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { content } from '@nxt/data';
import type { BattleInput } from '@nxt/sim';
import { acquireApp, getApp, loadBattleBg } from '../../../battle/host';
import { BattleView } from '../../../battle/BattleView';
import { battleHeroIds, preloadHeroes } from '../../../assets/preload';
import { sk } from './text';

export type SkinMove = 'basic' | 'ult' | 'tc';

export interface SkinArenaHandle {
  cast: (move: SkinMove) => void;
}

/** Hình nộm đứng chịu đòn: ba lính quảng cáo chung một bộ rối (quái chương đầu). */
const DUMMY = 'linh_quang_cao_bien';
/** Nền trận chương 1 (Sơn Thủy). */
const BG = '/bg/ch01.webp';

export const SkinArena = forwardRef<SkinArenaHandle, { heroId: string; skin: string | null; className?: string; onReady?: () => void }>(
  function SkinArena({ heroId, skin, className = '', onReady }, ref) {
    const host = useRef<HTMLDivElement>(null);
    const view = useRef<BattleView | null>(null);
    const ids = useRef<{ caster: string; foes: string[] } | null>(null);
    const readyRef = useRef(onReady);
    readyRef.current = onReady;

    useImperativeHandle(ref, () => ({
      cast: (move: SkinMove) => {
        const v = view.current, u = ids.current, h = content.heroes[heroId];
        if (!v || !u || !h) return;
        const id = move === 'basic' ? h.basic.id : move === 'ult' ? (h.ultimate ?? h.basic).id : h.transcend?.id;
        if (!id) return;
        v.labCast(u.caster, id, u.foes, { tc: move === 'tc' });
      }
    }), [heroId]);

    useEffect(() => {
      let dead = false;
      let cleanup: (() => void) | null = null;
      const h = content.heroes[heroId];
      if (!h) return;
      const fourth = !!h.transcend;
      const input: BattleInput = {
        seed: 7,
        left: { units: [{ heroId, level: 60, cell: 4, ...(fourth ? { star: 10, transcend: 1 } : {}), ...(skin ? { skin } : {}) }] },
        right: { units: [0, 1, 2].map(i => ({ heroId: DUMMY, name: sk('dummyName'), level: 1, cell: i })) }
      };
      // Giữ app trận chạy trong lúc màn này dùng (battle/host.ts acquireApp), nhả khi rời.
      const release = acquireApp();
      void Promise.all([getApp(), preloadHeroes(battleHeroIds(input)), loadBattleBg(BG)]).then(([app]) => {
        const el = host.current;
        if (dead || !el) return;
        el.appendChild(app.canvas);
        app.canvas.style.display = '';
        app.resizeTo = el;
        app.resize();
        const v = new BattleView(app, input, content, { bg: BG });
        v.setSpeed(1);
        view.current = v;
        const units = v.labUnits();
        const ci = v.battle.units.findIndex(x => x.side === 0 && x.cell === 4);
        const caster = units[ci]!;
        const foes = units.filter(x => x.side === 1);
        const melee = v.battle.units[ci]!.melee;
        // Canvas rộng ZOOM lần khung xem, neo mép trái (CSS .skp-arena) nên BattleView phóng sân lên; phần thấy được là mép trái sân,
        // chừng x 0..450, y 280..1000 (cụm đặt hơi dưới giữa vì chữ tên, số sát thương bay lên) của sân 720x1280: tướng bên trái,
        // hình nộm bên phải. Neo trái để dải tên tuyệt kỹ (giữ mình trong mép canvas) không tràn khỏi khung.
        const cx = melee ? 120 : 100, cy = melee ? 790 : 860;
        v.labPlace(caster.uid, cx, cy, 1);
        const fx = melee ? cx + 120 : 300, fy = melee ? cy : 720;
        const spots: Array<[number, number]> = [[0, 0], [80, -90], [90, 90]];
        foes.forEach((f, i) => { const [dx, dy] = spots[i]!; v.labPlace(f.uid, fx + dx, fy + dy, -1); });
        if (fourth && !v.battle.units[ci]!.skills.transcend && h.transcend) v.labTc(caster.uid, h.transcend);
        ids.current = { caster: caster.uid, foes: foes.map(f => f.uid) };
        readyRef.current?.();
        cleanup = () => {
          ids.current = null;
          view.current = null;
          v.destroy();
          if (app.canvas.parentElement === el) app.canvas.remove();
          if (app.resizeTo === el) app.resizeTo = window;
        };
      });
      return () => { dead = true; cleanup?.(); release(); };
    }, [heroId, skin]);

    return <div ref={host} className={`skp-arena ${className}`} data-testid="skin-arena" />;
  }
);
