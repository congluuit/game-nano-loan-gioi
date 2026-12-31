// Tranh tướng "thở": không cần Spine, Live2D hay mặt nạ riêng. Một canvas WebGL nhỏ riêng (không
// dùng Application Pixi của trận vì canvas đó không trong suốt) vẽ lại tranh với hai lớp chuyển động:
//   1. Thở: nửa trên tranh phóng 100% đến 101% quanh điểm ngực theo nhịp 3 giây.
//   2. Gió: texture nhiễu hai kênh cuộn chậm làm lệch điểm lấy mẫu (như DisplacementFilter). Cường độ gần 0 ở mặt và thân
//      (giữa, phần trên), tăng dần ra hai mép và xuống nửa dưới (tóc xõa, tay áo, vạt áo, dải lụa).
// Có mặt nạ (ảnh xám cùng khung với tranh, trắng là động) thì dùng mặt nạ thay trọng số tự tính.
// API:
//   <LivingArt src="/ui/splash/na_tra.webp" className="..." position="50% 0%" intensity={1} mask={url?} onLoad={fn} />
//     Khung là div, rộng cao theo CSS của nơi gọi (thường absolute inset 0). Tranh phủ kín khung như object-fit: cover,
//     neo theo position (mặc định 50% 0%: giữ mặt ở phần trên).
//     intensity  hệ số biên độ gió và thở (1 mặc định; 0,5 cho khung nhỏ, 1,4 cho lộ tướng toàn màn).
//     still      ép đứng yên. Mặc định tự đứng yên khi settings.reduceMotion, quality low, prefers-reduced-motion.
//     mask       tùy chọn, ảnh xám cùng khung với tranh (trắng động, đen đứng). Chưa có tranh nào có, để dành.
//   Tranh đã tách nền (nhân vật đứng idle riêng với nền) dùng LivingSplash.tsx, chung giới hạn MAX_LIVE và các hàm WebGL dưới đây.
//     onLoad     gọi khi tranh nạp xong (có canvas hay không).
// Chi phí: một quad, hai lần lấy mẫu nhiễu và một lần lấy mẫu tranh mỗi điểm ảnh; vẽ 30 khung mỗi giây, độ phân giải tối đa
// 1,5 lần (chất lượng cao 2 lần), dừng khi khung ra khỏi màn hoặc tab ẩn. Tối đa MAX_LIVE canvas sống cùng lúc, khung thứ
// MAX_LIVE + 1 trở đi đứng yên (trình duyệt giới hạn số ngữ cảnh WebGL). Số đo ở livingArtStats (bản dev: window.__nxtLivingArt).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useStillMotion } from './InkSweep';
import { useGame } from '../store';

export interface LivingArtProps {
  src: string;
  mask?: string;
  intensity?: number;
  /** Như object-position, hai phần trăm "x% y%". */
  position?: string;
  still?: boolean;
  className?: string;
  style?: CSSProperties;
  onLoad?: () => void;
  testId?: string;
}

/** Số canvas WebGL sống cùng lúc tối đa. */
export const LIVING_ART_MAX_LIVE = 4;
const FPS = 30;
const BREATH_SEC = 3;

/** Số đo cho công cụ đo: khung đã vẽ, tổng ms CPU của lệnh vẽ, số canvas đang sống. */
export const livingArtStats = { frames: 0, cpuMs: 0, live: 0, fallback: 0 };
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __nxtLivingArt: typeof livingArtStats }).__nxtLivingArt = livingArtStats;

// WebGL

const VS = `attribute vec2 p;
varying vec2 v;
void main() { v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `precision mediump float;
varying vec2 v;
uniform sampler2D u_img;
uniform sampler2D u_noise;
uniform sampler2D u_mask;
uniform float u_hasMask;
uniform float u_t;
uniform float u_amp;
uniform float u_breath;
uniform vec4 u_map;
uniform float u_aspect;
void main() {
  vec2 iuv = v * u_map.xy + u_map.zw;
  float w;
  if (u_hasMask > 0.5) {
    w = texture2D(u_mask, iuv).r;
  } else {
    float side = smoothstep(0.16, 0.5, abs(v.x - 0.5));
    float low = smoothstep(0.42, 0.98, v.y);
    float crown = smoothstep(0.14, 0.0, v.y) * 0.5;
    w = 0.06 + 0.94 * clamp(max(max(side, low), crown), 0.0, 1.0);
  }
  vec2 c = vec2(0.5, 0.52);
  float up = 1.0 - smoothstep(0.3, 0.72, v.y);
  vec2 q = c + (v - c) / (1.0 + u_breath * up);
  vec2 nuv = vec2(v.x * u_aspect, v.y) * 1.6;
  vec2 n1 = texture2D(u_noise, nuv + vec2(u_t * 0.031, -u_t * 0.047)).rg - 0.5;
  vec2 n2 = texture2D(u_noise, nuv * 2.4 + vec2(-u_t * 0.058, -u_t * 0.021)).rg - 0.5;
  vec2 d = (n1 + n2 * 0.55) * u_amp * w;
  d.x += sin(u_t * 1.1 + v.y * 5.0) * u_amp * 0.22 * w;
  vec2 uv = clamp((q + d) * u_map.xy + u_map.zw, 0.0, 1.0);
  gl_FragColor = texture2D(u_img, uv);
}`;

/** Nhiễu giá trị hai kênh 128x128 lát kín (lưới 8 ô nội suy smoothstep), sinh một lần. */
let noiseData: Uint8Array | null = null;
export function noise(): Uint8Array {
  if (noiseData) return noiseData;
  const N = 128, G = 8, cell = N / G;
  let s = 1234567;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const grid = [new Float32Array(G * G), new Float32Array(G * G)];
  for (const g of grid) for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Uint8Array(N * N * 4);
  const sm = (x: number) => x * x * (3 - 2 * x);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = x / cell, gy = y / cell;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = sm(gx - x0), fy = sm(gy - y0);
    const o = (y * N + x) * 4;
    for (let k = 0; k < 2; k++) {
      const g = grid[k]!;
      const at = (i: number, j: number) => g[((j % G) * G) + (i % G)]!;
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      out[o + k] = Math.round((a + (b - a) * fy) * 255);
    }
    out[o + 3] = 255;
  }
  return (noiseData = out);
}

interface Gl {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
  tex: WebGLTexture[];
}

export function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
  return sh;
}

export function texture(gl: WebGLRenderingContext, unit: number, repeat: boolean) {
  const t = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}

function setup(canvas: HTMLCanvasElement, img: HTMLImageElement, mask: HTMLImageElement | null): Gl | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  try {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const tImg = texture(gl, 0, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const tNoise = texture(gl, 1, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise());
    const tMask = texture(gl, 2, false);
    if (mask) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    const u: Gl['u'] = {};
    for (const n of ['u_img', 'u_noise', 'u_mask', 'u_hasMask', 'u_t', 'u_amp', 'u_breath', 'u_map', 'u_aspect']) u[n] = gl.getUniformLocation(prog, n);
    gl.uniform1i(u.u_img!, 0);
    gl.uniform1i(u.u_noise!, 1);
    gl.uniform1i(u.u_mask!, 2);
    gl.uniform1f(u.u_hasMask!, mask ? 1 : 0);
    return { gl, prog, u, tex: [tImg, tNoise, tMask] };
  } catch {
    return null;
  }
}

/** Phần trăm "x% y%" thành hai số 0..1. */
export function parsePos(p: string): [number, number] {
  const m = p.match(/(-?[\d.]+)%\s+(-?[\d.]+)%/);
  return m ? [Number(m[1]) / 100, Number(m[2]) / 100] : [0.5, 0];
}

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}

/**
 * Đo chi phí (công cụ dev): vẽ `frames` khung tranh src ở cỡ w x h điểm ảnh thật, mỗi khung đọc lại một điểm ảnh để ép GPU
 * vẽ xong, trả ms trung bình mỗi khung (gồm cả độ trễ đọc lại, nên là cận trên). Không đụng canvas đang hiện.
 */
export async function benchLivingArt(src: string, w = 585, h = 1100, frames = 60): Promise<number> {
  const img = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = setup(c, img, null);
  if (!g) return -1;
  const { gl, u } = g;
  gl.viewport(0, 0, w, h);
  gl.uniform4f(u.u_map!, 0.4, 1, 0.3, 0);
  gl.uniform1f(u.u_aspect!, w / h);
  gl.uniform1f(u.u_amp!, 0.014);
  const px = new Uint8Array(4);
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    gl.uniform1f(u.u_t!, i / FPS);
    gl.uniform1f(u.u_breath!, 0.005);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }
  const ms = (performance.now() - t0) / frames;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return ms;
}

/** Chụp khung (công cụ dev, ảnh tài liệu): tranh src cỡ w x h ở các mốc giây `times`, trả data URL PNG. */
export async function snapLivingArt(src: string, w: number, h: number, times: number[], intensity = 1, position = '50% 0%'): Promise<string[]> {
  const img = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = setup(c, img, null);
  if (!g) return [];
  const { gl, u } = g;
  const [px, py] = parsePos(position);
  const av = w / h, ai = img.naturalWidth / img.naturalHeight;
  let sx = 1, sy = 1;
  if (ai > av) sx = av / ai; else sy = ai / av;
  gl.viewport(0, 0, w, h);
  gl.uniform4f(u.u_map!, sx, sy, (1 - sx) * px, (1 - sy) * py);
  gl.uniform1f(u.u_aspect!, av);
  gl.uniform1f(u.u_amp!, 0.011 * intensity);
  const out: string[] = [];
  for (const t of times) {
    gl.uniform1f(u.u_t!, t);
    gl.uniform1f(u.u_breath!, 0.01 * Math.min(1.4, intensity) * (0.5 - 0.5 * Math.cos((t / BREATH_SEC) * Math.PI * 2)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    out.push(c.toDataURL('image/png'));
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return out;
}

// Thành phần

export function LivingArt({ src, mask, intensity = 1, position = '50% 0%', still, className = '', style, onLoad, testId }: LivingArtProps) {
  const auto = useStillMotion();
  const high = useGame(s => s.state.settings.quality === 'high');
  const calm = still ?? auto;
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const loadRef = useRef(onLoad);
  loadRef.current = onLoad;

  useEffect(() => {
    setLive(false);
    if (calm || intensity <= 0) return;
    if (livingArtStats.live >= LIVING_ART_MAX_LIVE) { livingArtStats.fallback++; return; }
    let dead = false, shown = false, g: Gl | null = null, raf = 0, last = 0, t0 = 0, visible = true;
    let io: IntersectionObserver | null = null, ro: ResizeObserver | null = null;
    let img: HTMLImageElement | null = null;
    livingArtStats.live++;
    const [px, py] = parsePos(position);
    const amp = 0.011 * intensity, breath = 0.01 * Math.min(1.4, intensity);

    const size = () => {
      const c = cv.current, b = box.current;
      if (!c || !b || !g || !img) return;
      const dpr = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5);
      const w = Math.max(1, Math.round(b.clientWidth * dpr)), h = Math.max(1, Math.round(b.clientHeight * dpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.gl.viewport(0, 0, w, h);
      // Phủ kín như object-fit: cover, neo theo position.
      const av = w / h, ai = img.naturalWidth / img.naturalHeight;
      let sx = 1, sy = 1;
      if (ai > av) sx = av / ai; else sy = ai / av;
      g.gl.uniform4f(g.u.u_map!, sx, sy, (1 - sx) * px, (1 - sy) * py);
      g.gl.uniform1f(g.u.u_aspect!, av);
    };

    const frame = (now: number) => {
      raf = 0;
      if (dead || !g || !visible || document.hidden) return;
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / FPS - 2) return;
      last = now;
      if (!t0) t0 = now;
      const t = (now - t0) / 1000;
      const a = performance.now();
      const { gl, u } = g;
      gl.uniform1f(u.u_t!, t);
      gl.uniform1f(u.u_amp!, amp);
      gl.uniform1f(u.u_breath!, breath * (0.5 - 0.5 * Math.cos((t / BREATH_SEC) * Math.PI * 2)));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      livingArtStats.frames++;
      livingArtStats.cpuMs += performance.now() - a;
      if (!shown) { shown = true; setLive(true); }
    };
    const kick = () => { if (!raf && !dead && visible && !document.hidden) raf = requestAnimationFrame(frame); };
    const onVis = () => kick();

    void Promise.all([loadImage(src), mask ? loadImage(mask).catch(() => null) : Promise.resolve(null)]).then(([im, mk]) => {
      if (dead || !cv.current) return;
      img = im;
      g = setup(cv.current, im, mk);
      if (!g) { livingArtStats.fallback++; return; }
      cv.current.addEventListener('webglcontextlost', () => { g = null; setLive(false); }, { once: true });
      size();
      ro = new ResizeObserver(() => size());
      if (box.current) ro.observe(box.current);
      io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); kick(); });
      if (box.current) io.observe(box.current);
      document.addEventListener('visibilitychange', onVis);
      kick();
    }, () => undefined);

    return () => {
      dead = true;
      livingArtStats.live--;
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (g) {
        for (const t of g.tex) g.gl.deleteTexture(t);
        g.gl.deleteProgram(g.prog);
        g.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      g = null;
    };
  }, [src, mask, intensity, position, calm, high]);

  return (
    <div ref={box} className={`living-art ${live ? 'is-live' : ''} ${className}`} style={style} data-testid={testId} data-living={live ? 'gl' : 'still'}>
      <img className="living-art-img" src={src} alt="" draggable={false} style={{ objectPosition: position }} onLoad={() => loadRef.current?.()} />
      {/* Mỗi bộ tham số một canvas mới: canvas đã loseContext không lấy lại ngữ cảnh được. */}
      {!calm && <canvas key={`${src}|${mask ?? ''}|${intensity}|${position}|${high}`} ref={cv} className="living-art-cv" aria-hidden />}
    </div>
  );
}
