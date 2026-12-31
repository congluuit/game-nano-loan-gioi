// Texture của VFX v2: atlas hình (R cường độ, G hình), nhiễu lặp, dải màu. Đóng bằng tools/vfx-tex/build_v2.py từ
// art/vfx/v2 (sheet) cộng mảnh vẽ bằng numpy. Nạp một lần lúc khởi động
// (loadVfxV2); chưa nạp được thì v2Ready() là false và hệ hiệu ứng chạy bản cũ.
import { Assets, Rectangle, Texture } from 'pixi.js';
import { assetUrl } from '../../../assets/url';
import { rampTexture } from './ramps';

/** Mảnh gốc (art/vfx/v2 và mảnh vẽ bằng numpy). Mảnh của từng phe khai ở art/vfx/v2/<phe>/frames.json, tên có tiền tố phe. */
export type V2BaseFrame =
  | 'dragonHead' | 'dragonClaw' | 'dragonClaw2'
  | 'wisp' | 'wispThin' | 'vortex' | 'slashArc' | 'flameRing' | 'sigil'
  | 'dot' | 'lick' | 'band' | 'edge' | 'ring' | 'streak' | 'puff';
export type V2Frame = V2BaseFrame | (string & {});

/** Toạ độ uv của một mảnh trong atlas và cỡ gốc (px). */
export interface V2Rect { u0: number; v0: number; u1: number; v1: number; w: number; h: number }

export interface V2Tex {
  main: Texture;
  noise: Texture;
  ramp: Texture;
  frames: Record<V2BaseFrame, V2Rect> & { [name: string]: V2Rect | undefined };
  /** Điểm neo theo phần của mảnh (0..1): dragonHead.neck, dragonHead.mouth, dragonClaw.hip. */
  meta: Record<string, Record<string, [number, number]>>;
}

/** Công tắc chung của VFX v2 (Lab tắt bằng ?v2=0 để so trước sau). */
export const V2 = { on: true };

let tex: V2Tex | null = null;
let loading: Promise<V2Tex | null> | null = null;

export function v2Tex(): V2Tex | null { return tex; }
export function v2Ready() { return tex !== null; }

/** Nguồn texture để BattleView tải sẵn lên GPU lúc dựng trận. */
export function v2Sources() { return tex ? [tex.main.source, tex.noise.source, tex.ramp.source] : []; }

export function loadVfxV2(base = '/vfx/v2/'): Promise<V2Tex | null> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const [json, main, noise] = await Promise.all([
        fetch(assetUrl(base + 'atlas.json')).then(r => r.json() as Promise<{ size: [number, number]; frames: Record<string, { x: number; y: number; w: number; h: number }>; meta: V2Tex['meta'] }>),
        Assets.load(assetUrl(base + 'atlas.webp')) as Promise<Texture>,
        Assets.load(assetUrl(base + 'noise.webp')) as Promise<Texture>
      ]);
      main.source.scaleMode = 'linear';
      main.source.addressMode = 'clamp-to-edge';
      noise.source.scaleMode = 'linear';
      noise.source.addressMode = 'repeat';
      const [W, H] = json.size;
      const frames = {} as V2Tex['frames'];
      for (const [k, r] of Object.entries(json.frames)) {
        // Lùi nửa điểm ảnh ở mép để lọc tuyến tính không ăn sang mảnh bên cạnh.
        frames[k] = { u0: (r.x + 0.5) / W, v0: (r.y + 0.5) / H, u1: (r.x + r.w - 0.5) / W, v1: (r.y + r.h - 0.5) / H, w: r.w, h: r.h };
      }
      tex = { main, noise, ramp: rampTexture(), frames, meta: json.meta };
      return tex;
    } catch (e) {
      console.warn('[vfx v2] không nạp được atlas', e);
      return null;
    }
  })();
  return loading;
}

/** Texture một mảnh (để soát trong Lab bằng Sprite thường). */
export function v2FrameTexture(name: V2Frame): Texture | null {
  if (!tex) return null;
  const r = tex.frames[name];
  if (!r) return null;
  const W = tex.main.source.width, H = tex.main.source.height;
  return new Texture({ source: tex.main.source, frame: new Rectangle(r.u0 * W, r.v0 * H, (r.u1 - r.u0) * W, (r.v1 - r.v0) * H) });
}
