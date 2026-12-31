// Bộ mảnh động dùng chung của công trình màn Nhà. Viết một lần, công trình nào cũng gọi
// qua mục parts của map.json:
//   flag    cờ đuôi nheo gắn cột bên trái: MeshPlane uốn sóng sin, cột (mép trái) đứng yên
//   banner  phướn treo từ thanh ngang trên: MeshPlane đung đưa ngang, mép trên đứng yên
//   smoke   khói bay lên, to dần, mờ dần (đốm mềm vẽ bằng code)
//   glow    quầng đèn cộng màu, nhấp nháy 0,8 đến 1; night thì chỉ bật lúc chiều tà và đêm
//   water   vệt nước chảy xuống trong một khung (thác, suối)
//   bob     vật lơ lửng lên xuống
//   swing   vật treo (đèn lồng) đong đưa quanh điểm treo
//   spin    vật xoay đều (bánh xe nước)
//   sparkle hạt sáng lóe theo đợt (công trình có việc chờ; cảnh tự bật theo chấm đỏ)
// Biên độ nhỏ, chu kỳ 2 đến 6 giây, lệch pha ngẫu nhiên. Tọa độ: gốc container của công trình là điểm chân.
import { Assets, Container, MeshPlane, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { PartDef } from './mapData';
import { softTex, starTex, streakTex } from './tex';
import { assetUrl } from '../../../assets/url';

export interface PartEnv {
  /** Độ sáng đèn đêm 0 đến 1 (ngày 0, chiều tà khoảng 0,6, đêm 1). */
  night: number;
}

export interface Part {
  view: Container;
  behind: boolean;
  update(dt: number, t: number, env: PartEnv): void;
  destroy(): void;
}

/** Hộp ảnh công trình theo px của thế giới, gốc ở điểm chân. */
export interface Frame { w: number; h: number; ax: number; ay: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const hex = (s: string | undefined, d: number) => (s ? parseInt(s.replace('#', ''), 16) : d);
const LAMP = 0xffb35c;

function at(f: Frame, p: [number, number]): [number, number] {
  return [(p[0] - f.ax) * f.w, (p[1] - f.ay) * f.h];
}

async function tex(src: string): Promise<Texture | null> {
  try { return await Assets.load<Texture>(assetUrl(src)); } catch { return null; }
}

/** Dựng một mảnh; ảnh lỗi thì trả null (bỏ mảnh, không làm hỏng công trình). */
export async function makePart(def: PartDef, f: Frame): Promise<Part | null> {
  const [x, y] = at(f, def.at);
  const behind = !!def.behind;
  const ph = rnd(0, Math.PI * 2);
  switch (def.kind) {
    case 'flag':
    case 'banner': {
      const t = def.art ? await tex(def.art) : null;
      if (!t) return null;
      const top = def.kind === 'banner';
      const mesh = new MeshPlane({ texture: t, verticesX: top ? 4 : 10, verticesY: top ? 8 : 4 });
      const w = (def.w ?? 0.3) * f.w;
      const s = w / t.width;
      const [axr, ayr] = def.anchor ?? (top ? [0.5, 0] : [0.06, 1]);
      const holder = new Container();
      holder.addChild(mesh);
      mesh.position.set(-axr * t.width, -ayr * t.height);
      holder.scale.set(def.flip ? -s : s, s);
      holder.position.set(x, y);
      const buf = mesh.geometry.getBuffer('aPosition');
      const base = Float32Array.from(buf.data as Float32Array);
      const amp = ((def.sway ?? 4) / 100) * t.height;
      const speed = rnd(2.2, 3.2);
      // Cột cờ chiếm khoảng 8 phần trăm mép trái ảnh (thanh treo phướn khoảng 8 phần trăm mép trên): vùng đó đứng yên.
      const pin = 0.08;
      return {
        view: holder, behind,
        update(_dt, time) {
          const d = buf.data as Float32Array;
          for (let i = 0; i < d.length; i += 2) {
            const u = base[i]! / t.width, v = base[i + 1]! / t.height;
            if (top) {
              const k = Math.max(0, (v - pin) / (1 - pin));
              d[i] = base[i]! + Math.sin(time * speed * 0.7 + ph + v * 3) * amp * k * k;
              d[i + 1] = base[i + 1]!;
            } else {
              const k = Math.max(0, (u - pin) / (1 - pin));
              d[i] = base[i]! - Math.abs(Math.sin(time * speed * 0.5 + ph)) * amp * 0.25 * k;
              d[i + 1] = base[i + 1]! + Math.sin(time * speed + ph - u * 5) * amp * Math.pow(k, 1.2);
            }
          }
          buf.update();
        },
        destroy() { holder.destroy({ children: true }); }
      };
    }
    case 'smoke': {
      const holder = new Container();
      holder.position.set(x, y);
      const size = (def.w ?? 0.12) * f.w;
      const rate = def.rate ?? 0.6;
      const puffs: { s: Sprite; age: number; life: number; vx: number }[] = [];
      let wait = rnd(0, 1 / rate);
      return {
        view: holder, behind,
        update(dt) {
          if ((wait -= dt) <= 0) {
            wait = (1 / rate) * rnd(0.7, 1.3);
            const s = new Sprite(softTex());
            s.anchor.set(0.5);
            s.tint = 0xdfe6e2;
            holder.addChild(s);
            puffs.push({ s, age: 0, life: rnd(2.6, 3.6), vx: rnd(0.1, 0.35) });
          }
          for (let i = puffs.length - 1; i >= 0; i--) {
            const p = puffs[i]!;
            p.age += dt;
            const k = p.age / p.life;
            if (k >= 1) { p.s.destroy(); puffs.splice(i, 1); continue; }
            p.s.position.set(p.vx * size * k * 2.2, -size * 2.4 * k);
            const sc = (size / 64) * (0.6 + k * 1.4);
            p.s.scale.set(sc);
            p.s.alpha = 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k);
          }
        },
        destroy() { holder.destroy({ children: true }); }
      };
    }
    case 'glow': {
      const s = new Sprite(softTex());
      s.anchor.set(0.5);
      s.position.set(x, y);
      s.blendMode = 'add';
      s.tint = hex(def.color, LAMP);
      const r = (def.w ?? 0.1) * f.w;
      s.scale.set((r * 2) / 64);
      const speed = rnd(1.1, 1.9);
      return {
        view: s, behind: false,
        update(_dt, time, env) {
          const on = def.night === false ? 1 : env.night;
          s.visible = on > 0.01;
          if (!s.visible) return;
          const flick = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(time * speed + ph) * Math.sin(time * speed * 2.3 + ph));
          s.alpha = 0.75 * on * flick;
        },
        destroy() { s.destroy(); }
      };
    }
    case 'water': {
      const holder = new Container();
      const w = (def.w ?? 0.1) * f.w, h = (def.h ?? 0.2) * f.w;
      holder.position.set(x - w / 2, y);
      const n = Math.max(3, Math.round(w / 5));
      const streaks: { s: Sprite; y: number; v: number }[] = [];
      for (let i = 0; i < n; i++) {
        const s = new Sprite(streakTex());
        s.anchor.set(0.5, 0);
        s.alpha = rnd(0.25, 0.55);
        s.x = ((i + rnd(0.2, 0.8)) / n) * w;
        s.scale.set(1, (h * rnd(0.25, 0.45)) / 48);
        holder.addChild(s);
        streaks.push({ s, y: rnd(0, h), v: h * rnd(0.6, 1.0) });
      }
      return {
        view: holder, behind,
        update(dt) {
          for (const k of streaks) {
            k.y += k.v * dt;
            if (k.y > h) k.y -= h * 1.4;
            k.s.y = k.y - k.s.height / 2;
            const e = Math.min(1, Math.max(0, k.y / h));
            k.s.alpha = 0.45 * Math.sin(Math.PI * e);
          }
        },
        destroy() { holder.destroy({ children: true }); }
      };
    }
    case 'bob':
    case 'swing':
    case 'spin': {
      const t = def.art ? await tex(def.art) : null;
      if (!t) return null;
      const s = new Sprite(t);
      const [axr, ayr] = def.anchor ?? (def.kind === 'swing' ? [0.5, 0] : [0.5, 0.5]);
      s.anchor.set(axr, ayr);
      const sc = ((def.w ?? 0.12) * f.w) / t.width;
      s.scale.set(def.flip ? -sc : sc, sc);
      s.position.set(x, y);
      const period = rnd(2.6, 4.2);
      const amp = def.sway ?? (def.kind === 'bob' ? 3 : def.kind === 'swing' ? 3 : 0.08);
      return {
        view: s, behind,
        update(dt, time) {
          if (def.kind === 'bob') s.y = y + Math.sin((time / period) * Math.PI * 2 + ph) * amp;
          else if (def.kind === 'swing') s.rotation = (Math.sin((time / period) * Math.PI * 2 + ph) * amp * Math.PI) / 180;
          else s.rotation += dt * amp * Math.PI * 2;
        },
        destroy() { s.destroy(); }
      };
    }
    case 'sparkle':
      return makeSparkle(x, y, (def.w ?? 0.5) * f.w, behind);
  }
  return null;
}

/** Hạt sáng lóe theo đợt quanh một điểm: 3 đến 5 hạt trong 0,8 giây, nghỉ 3 đến 5 giây. */
export function makeSparkle(x: number, y: number, spread: number, behind = false): Part {
  const holder = new Container();
  holder.position.set(x, y);
  const stars: { s: Sprite; t0: number }[] = [];
  let wait = rnd(0.5, 2);
  let burst = -1;
  return {
    view: holder, behind,
    update(dt) {
      if (burst < 0 && (wait -= dt) <= 0) {
        burst = 0;
        const n = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const s = new Sprite(starTex());
          s.anchor.set(0.5);
          s.blendMode = 'add';
          s.tint = 0xfff1cf;
          s.position.set(rnd(-0.5, 0.5) * spread, rnd(-0.35, 0.25) * spread);
          s.alpha = 0;
          holder.addChild(s);
          stars.push({ s, t0: i * 0.12 + rnd(0, 0.1) });
        }
      }
      if (burst < 0) return;
      burst += dt;
      for (const st of stars) {
        const k = (burst - st.t0) / 0.5;
        const v = k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k);
        st.s.alpha = v * 0.9;
        st.s.scale.set((spread / 300) * (0.4 + v * 0.6));
        st.s.rotation = k * 0.6;
      }
      if (burst > 1.1) {
        for (const st of stars) st.s.destroy();
        stars.length = 0;
        burst = -1;
        wait = rnd(3, 5);
      }
    },
    destroy() { holder.destroy({ children: true }); }
  };
}
