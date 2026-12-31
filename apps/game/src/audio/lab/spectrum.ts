// Vẽ dạng sóng và phổ theo thời gian (STFT, FFT 512 điểm, trục tần số log) lên canvas cho trang thử.

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci, ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti;
        re[a] = re[a]! + tr; im[a] = im[a]! + ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** Bảng màu tối tới vàng, gần kiểu inferno. */
const STOPS: [number, number, number][] = [[5, 7, 13], [40, 20, 90], [150, 40, 110], [240, 110, 40], [250, 230, 120]];
function color(u: number): [number, number, number] {
  const x = Math.min(0.9999, Math.max(0, u)) * (STOPS.length - 1);
  const i = Math.floor(x), f = x - i;
  const a = STOPS[i]!, b = STOPS[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function drawSound(canvas: HTMLCanvasElement, data: Float32Array, sr: number) {
  const W = canvas.width, H = canvas.height, WAVE = 60, SPEC = H - WAVE;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, W, H);

  // Dạng sóng: đỉnh dương, âm trong từng cột.
  g.fillStyle = '#5fd38a';
  const per = data.length / W;
  for (let x = 0; x < W; x++) {
    let lo = 0, hi = 0;
    for (let i = Math.floor(x * per); i < Math.min(data.length, Math.floor((x + 1) * per)); i++) { lo = Math.min(lo, data[i]!); hi = Math.max(hi, data[i]!); }
    const y0 = WAVE / 2 - hi * (WAVE / 2 - 2), y1 = WAVE / 2 - lo * (WAVE / 2 - 2);
    g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
  }

  // Phổ.
  const N = 512, re = new Float64Array(N), im = new Float64Array(N);
  const img = g.createImageData(W, SPEC);
  const fMin = 40, fMax = sr / 2;
  const binOf = new Int32Array(SPEC);
  for (let y = 0; y < SPEC; y++) binOf[y] = Math.min(N / 2 - 1, Math.round((fMin * Math.pow(fMax / fMin, 1 - y / (SPEC - 1)) / sr) * N));
  const mags = new Float32Array(N / 2);
  for (let x = 0; x < W; x++) {
    const start = Math.floor((x / (W - 1)) * Math.max(0, data.length - N));
    for (let i = 0; i < N; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
      re[i] = (data[start + i] ?? 0) * w;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) mags[k] = Math.hypot(re[k]!, im[k]!);
    for (let y = 0; y < SPEC; y++) {
      // Chuẩn về dBFS: sine biên độ 1 qua cửa sổ Hann cho đỉnh N/4.
      const db = 20 * Math.log10(mags[binOf[y]!]! / (N / 4) + 1e-9);
      const [r, gg, b] = color((db + 90) / 90);
      const o = (y * W + x) * 4;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, WAVE);
  g.fillStyle = '#8a95b5';
  g.font = '11px ui-monospace, Consolas, monospace';
  for (const f of [100, 1000, 10000]) {
    if (f > fMax) continue;
    const y = WAVE + (1 - Math.log(f / fMin) / Math.log(fMax / fMin)) * (SPEC - 1);
    g.fillText(f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`, 4, y - 2);
    g.fillRect(0, y, 18, 1);
  }
}
