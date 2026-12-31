// Con rối tướng chạy tại chỗ cho màn tải, dựng bằng DOM thay vì Pixi để hiện ngay (không đợi khởi tạo WebGL, không nạp
// pixi.js vào gói đầu). Đọc đúng rig.json và atlas.json của con rối trong trận (battle/puppet): mỗi xương có ảnh là một div
// cắt từ atlas.webp, đặt bằng ma trận thế giới giống Puppet.place (world nhân phép dời -pivot), thứ tự vẽ theo rig.draw.
// Chu kỳ chạy là vài đường sin tự viết (chân, tay đánh ngược nhau, thân nhún), không dùng bộ animation của trận.
import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../../../assets/url';

interface BoneJson { name: string; parent?: string | null; frame?: string; pivot: [number, number]; pos: [number, number]; rot?: number }
interface RigJson { id: string; height: number; atlas?: string; draw?: string[]; bones: BoneJson[] }
interface AtlasJson {
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
  meta: { image: string; size: { w: number; h: number } };
}
interface Loaded { rig: RigJson; atlas: AtlasJson; image: string }

/** Tướng hay xuất hiện ở màn tải: rối có sẵn, dáng chạy dễ nhìn. */
export const RUNNER_HEROES = ['lu_bo', 'ton_ngo_khong', 'truong_phi', 'chu_cuoi', 'thanh_giong', 'gia_cat_luong', 'tru_bat_gioi', 'quan_vu', 'na_tra', 'vo_tong'];

export const pickRunner = (): string => RUNNER_HEROES[Math.floor(Math.random() * RUNNER_HEROES.length)]!;

const DEG = Math.PI / 180;
const cache = new Map<string, Promise<Loaded>>();

function loadRig(heroId: string): Promise<Loaded> {
  let p = cache.get(heroId);
  if (!p) {
    const base = `/rigs/${heroId}/`;
    p = (async () => {
      const rig = (await (await fetch(assetUrl(base + 'rig.json'))).json()) as RigJson;
      const atlas = (await (await fetch(assetUrl(base + (rig.atlas ?? 'atlas.json')))).json()) as AtlasJson;
      const image = assetUrl(base + atlas.meta.image);
      // Đợi ảnh tải xong mới hiện, tránh rối hiện từng mảnh.
      await new Promise<void>((ok, fail) => { const img = new Image(); img.onload = () => ok(); img.onerror = fail; img.src = image; });
      return { rig, atlas, image };
    })();
    p.catch(() => cache.delete(heroId));
    cache.set(heroId, p);
  }
  return p;
}

/** Góc thêm (độ) của từng xương ở pha p của chu kỳ chạy. */
function runPose(name: string, p: number): number {
  const s = Math.sin(p);
  switch (name) {
    case 'frontLeg': return 34 * s;
    case 'backLeg': return -34 * s;
    case 'frontArm': return -38 * s;
    case 'backArm': return 38 * s;
    case 'frontFore': return -18 - 10 * s;
    case 'backFore': return -18 + 10 * s;
    case 'torso': return 7 + 2 * Math.sin(2 * p);
    case 'head': return -4 + 2 * Math.sin(2 * p + 0.6);
    default: return 0;
  }
}

/** Ma trận 2D [a, b, c, d, tx, ty] như Pixi Matrix. */
type M = [number, number, number, number, number, number];
const mul = (P: M, L: M): M => [
  P[0] * L[0] + P[2] * L[1], P[1] * L[0] + P[3] * L[1],
  P[0] * L[2] + P[2] * L[3], P[1] * L[2] + P[3] * L[3],
  P[0] * L[4] + P[2] * L[5] + P[4], P[1] * L[4] + P[3] * L[5] + P[5]
];

export interface RunnerRigProps {
  heroId: string;
  /** Chiều cao hiển thị (px) của con rối, tính theo rig.height. */
  size?: number;
  /** Đứng yên ở tư thế chạy (giảm chuyển động). */
  still?: boolean;
  /** Số bước mỗi giây; dưới 2 thì đi bộ, bớt nhún. */
  pace?: number;
  className?: string;
}

export function RunnerRig({ heroId, size = 120, still = false, pace = 2.4, className = '' }: RunnerRigProps) {
  const [data, setData] = useState<Loaded | null>(null);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dead = false;
    setData(null);
    loadRig(heroId).then(d => { if (!dead) setData(d); }, () => { /* thiếu rối thì màn tải vẫn chạy, chỉ không có người chạy */ });
    return () => { dead = true; };
  }, [heroId]);

  useEffect(() => {
    const el = host.current;
    if (!data || !el) return;
    const { rig, atlas, image } = data;
    const scale = size / rig.height;
    const byName = new Map(rig.bones.map(b => [b.name, b]));
    // Xương sắp theo thứ tự cha trước con để dựng ma trận thế giới một lượt.
    const ordered: BoneJson[] = [];
    const seen = new Set<string>();
    const add = (b: BoneJson) => {
      if (seen.has(b.name)) return;
      if (b.parent) { const pb = byName.get(b.parent); if (pb) add(pb); }
      seen.add(b.name);
      ordered.push(b);
    };
    rig.bones.forEach(add);

    const draw = rig.draw ?? rig.bones.filter(b => b.frame).map(b => b.name);
    const nodes = new Map<string, HTMLDivElement>();
    el.replaceChildren();
    const stage = document.createElement('div');
    stage.className = 'ld-rig-stage';
    stage.style.transform = `scale(${scale})`;
    el.appendChild(stage);
    for (const name of draw) {
      const b = byName.get(name);
      const f = b?.frame ? atlas.frames[b.frame]?.frame : undefined;
      if (!b || !f) continue;
      const d = document.createElement('div');
      d.className = 'ld-rig-part';
      d.style.width = `${f.w}px`;
      d.style.height = `${f.h}px`;
      d.style.backgroundImage = `url("${image}")`;
      d.style.backgroundPosition = `${-f.x}px ${-f.y}px`;
      d.style.backgroundSize = `${atlas.meta.size.w}px ${atlas.meta.size.h}px`;
      stage.appendChild(d);
      nodes.set(name, d);
    }

    const world = new Map<string, M>();
    const pose = (p: number, bob: number) => {
      for (const b of ordered) {
        const r = ((b.rot ?? 0) + runPose(b.name, p)) * DEG;
        const cos = Math.cos(r), sin = Math.sin(r);
        const y = b.name === 'root' ? b.pos[1] - bob : b.pos[1];
        const L: M = [cos, sin, -sin, cos, b.pos[0], y];
        const P = b.parent ? world.get(b.parent) : undefined;
        const W = P ? mul(P, L) : L;
        world.set(b.name, W);
        const d = nodes.get(b.name);
        if (d) {
          const px = -b.pivot[0], py = -b.pivot[1];
          const tx = W[0] * px + W[2] * py + W[4], ty = W[1] * px + W[3] * py + W[5];
          d.style.transform = `matrix(${W[0]},${W[1]},${W[2]},${W[3]},${tx},${ty})`;
        }
      }
    };

    // Đặt tư thế ngay, không đợi khung hình đầu (tab nền có thể dừng requestAnimationFrame).
    pose(0.9, 0);
    if (still) return () => el.replaceChildren();
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = ((now - t0) / 1000) * Math.PI * 2 * pace;
      pose(p, (pace < 2 ? 6 : 16) * Math.abs(Math.sin(p)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); el.replaceChildren(); };
  }, [data, size, still, pace]);

  return <div ref={host} className={`ld-rig ${data ? 'is-ready' : ''} ${className}`} style={{ height: size }} aria-hidden data-hero={heroId} />;
}
