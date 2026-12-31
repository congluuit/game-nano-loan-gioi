// Màu VFX theo trang phục (mục Trang phục). Tướng mặc skin tung tuyệt kỹ hoặc Chiêu Thiên Mệnh (Siêu Việt)
// thì mọi màu và dải màu của timeline đổi theo ultRamp của skin (skins.json, 4 màu tối tới sáng); đòn thường, nội tại giữ gốc.
// Không chép timeline: dữ liệu chiêu (vfx/skills/<phe>.json) giữ nguyên, chỗ dựng ngữ cảnh chiêu (BattleView castCtx) gắn
// SkinTone vào CastCtx, FxStage đổi từng sự kiện lúc chạy:
//   - màu hex trong sự kiện (color, color2, màu đạn...) và màu chiêu: tra theo độ sáng trên dải 4 màu của skin;
//   - dải màu v2 (ramp, hitRamp, tên dải trong params) và mọi dải tra trong lúc chạy sự kiện (kể cả dải viết cứng trong
//     vfx/custom): dải skin_<id> dựng từ ultRamp (withRampOverride ở material/ramps.ts).
// Texture vẫn là texture trắng nền đen tô dải màu như mọi VFX; tướng không mặc skin không có SkinTone nên không đổi gì.
import { skinDef } from '@nxt/data';
import { RAMP_NAMES, registerRamp } from './material/ramps';
import type { FxEvent } from './types';

export interface SkinTone {
  readonly skin: string;
  /** Tên dải màu v2 của skin (đăng ký lúc dựng lần đầu). */
  readonly ramp: string;
  /** Đổi một màu (số) sang dải skin theo độ sáng. */
  color(c: number): number;
  /** Như color cho màu chuỗi '#rrggbb'. */
  hex(c: string): string;
  /** Bản sự kiện đã đổi màu và dải (cache theo sự kiện, không sửa dữ liệu gốc). */
  event(ev: FxEvent): FxEvent;
}

type Ramp4 = readonly [string, string, string, string];

const num = (h: string) => parseInt(h.slice(1), 16);
const toHex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const lerp = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Vị trí 4 nấc trên thang sáng 0 tới 1 khi tra một màu đơn. */
const POS = [0.1, 0.45, 0.75, 1] as const;

/**
 * Độ sáng dùng để tra: trộn độ sáng cảm nhận và kênh lớn nhất, để màu rực vừa (đỏ cam #ff4d2e) rơi vào nấc ba, trắng vào nấc
 * cuối, mực tối vào nấc đầu.
 */
export function toneLevel(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const v = Math.max(r, g, b) / 255;
  return Math.max(0, Math.min(1, 0.55 * v + 0.45 * lum));
}

/** Màu trên dải 4 màu ở độ sáng t (0 tới 1). */
export function rampAt(ramp: Ramp4, t: number): number {
  const cs = ramp.map(num);
  if (t <= POS[0]) return cs[0]!;
  for (let i = 1; i < 4; i++) {
    if (t <= POS[i]!) return lerp(cs[i - 1]!, cs[i]!, (t - POS[i - 1]!) / (POS[i]! - POS[i - 1]!));
  }
  return cs[3]!;
}

/** Mốc dải v2 dựng từ 4 màu: đen ở 0 (blend add không cộng gì chỗ cường độ 0) rồi 4 nấc như dải gốc. */
export function rampStops(ramp: Ramp4): Array<[number, number]> {
  const [a, b, c, d] = ramp.map(num) as [number, number, number, number];
  return [[0, 0x000000], [0.18, a], [0.45, b], [0.72, c], [1, d]];
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Khóa giữ chữ (không phải màu dù trông giống). */
const KEEP = new Set(['text', 'fx', 'at', 'frame', 'v2frame', 'tex', 'kind', 'type', 'layer', 'anim']);
/** Khóa mang tên dải màu v2. */
const RAMP_KEYS = new Set(['ramp', 'hitRamp']);

/** Mọi object do mapDeep dựng (sự kiện con như muzzle, impact của đạn đi qua FxStage.run lần nữa): không đổi màu lần hai. */
const mapped = new WeakSet<object>();

function mapDeep(x: unknown, tone: SkinTone, key: string | undefined, inParams: boolean): unknown {
  if (typeof x === 'string') {
    if (key && KEEP.has(key)) return x;
    if (HEX.test(x)) return tone.hex(x);
    // Tên dải: ở khóa ramp, hitRamp, hoặc tham số tự do của hiệu ứng riêng (params.fire...). Lớp mực giữ nguyên.
    if ((key && RAMP_KEYS.has(key)) || (inParams && RAMP_NAMES.includes(x))) return x === 'ink' ? x : tone.ramp;
    return x;
  }
  if (Array.isArray(x)) return x.map(v => mapDeep(v, tone, undefined, inParams));
  if (x && typeof x === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) o[k] = mapDeep(v, tone, k, inParams || k === 'params');
    mapped.add(o);
    return o;
  }
  return x;
}

const tones = new Map<string, SkinTone | null>();

/** SkinTone của skin (dựng và đăng ký dải lần đầu); không có skin, skin lạ thì undefined (màu gốc). */
export function skinTone(skin?: string | null): SkinTone | undefined {
  if (!skin) return undefined;
  let t = tones.get(skin);
  if (t === undefined) {
    const def = skinDef(skin);
    t = def ? makeTone(skin, def.ultRamp) : null;
    tones.set(skin, t);
  }
  return t ?? undefined;
}

function makeTone(skin: string, ramp: Ramp4): SkinTone {
  const name = `skin_${skin}`;
  registerRamp(name, rampStops(ramp));
  const colors = new Map<number, number>();
  const events = new WeakMap<FxEvent, FxEvent>();
  const tone: SkinTone = {
    skin,
    ramp: name,
    color(c) {
      let out = colors.get(c);
      if (out === undefined) { out = rampAt(ramp, toneLevel(c)); colors.set(c, out); }
      return out;
    },
    hex(c) { return toHex(tone.color(num(c))); },
    event(ev) {
      if (mapped.has(ev)) return ev;
      let out = events.get(ev);
      if (!out) { out = mapDeep(ev, tone, undefined, false) as FxEvent; events.set(ev, out); }
      return out;
    }
  };
  return tone;
}
