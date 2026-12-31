// Shader vật liệu VFX v2, chỉ WebGL (trận chạy preference 'webgl').
// Texture hình: kênh R là cường độ, kênh G là hình (mask). Không dùng kênh alpha để khỏi bị premultiply lúc nạp.
// Texture nhiễu (lặp): R là fbm, G là thớ kéo dài. Cường độ cuối = R hình x nhiễu x intensity, tra dải màu (ramp).
// Dissolve: mask = smoothstep(erosion, erosion + softness, hình x nhiễu), nên phần mỏng và chỗ nhiễu thấp tan trước,
// mép tan thành sợi chứ không mờ đều cả khối.
// Mọi tham số đi theo đỉnh (không theo uniform) để cả lớp vẽ trong một draw call (VfxBatch).
// Lưới chung (VFX_SLOTS > 1): nhiều atlas cùng một lưới, đỉnh mang chỉ số atlas (aTexId). Lấy mẫu bằng textureGrad với
// đạo hàm tính ngoài nhánh, vì texture() trong nhánh không đồng nhất giữa các điểm ảnh không có đạo hàm xác định.
import { GlProgram, Shader } from 'pixi.js';
import type { Texture, TextureSource } from 'pixi.js';

/** Số atlas tối đa một lưới chung (cộng nhiễu, dải màu là 10 đơn vị texture, WebGL2 bảo đảm 16). */
export const VFX_SLOTS = 8;

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
in vec2 aNoise;
in vec4 aParam;   // x: v của dải màu, y: erosion, z: softness, w: intensity
in vec2 aExtra;   // x: alpha, y: trộn thớ (0 fbm, 1 thớ kéo dài)
in float aTexId;  // chỉ số atlas trong lưới chung (0 khi một atlas)

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;
out vec2 vNoise;
out vec4 vParam;
out vec2 vExtra;
out float vTex;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vNoise = aNoise;
  vParam = aParam;
  vExtra = aExtra;
  vTex = aTexId;
}
`;

/** Lấy mẫu atlas: một atlas thì texture() thẳng, nhiều atlas thì chọn theo vTex. */
function sampleMain(slots: number) {
  if (slots <= 1) return 'vec3 m = texture(uMain0, vUV).rgb;';
  const lines = ['vec2 gdx = dFdx(vUV), gdy = dFdy(vUV);', 'vec3 m;'];
  for (let i = 0; i < slots; i++) {
    const head = i === 0 ? 'if' : i === slots - 1 ? 'else' : 'else if';
    const cond = i === slots - 1 ? '' : ` (vTex < ${i}.5)`;
    lines.push(`${head}${cond} m = textureGrad(uMain${i}, vUV, gdx, gdy).rgb;`);
  }
  return lines.join('\n  ');
}

const fragment = (mode: 'add' | 'normal', slots: number) => /* glsl */ `
in vec2 vUV;
in vec2 vNoise;
in vec4 vParam;
in vec2 vExtra;
in float vTex;

${Array.from({ length: Math.max(1, slots) }, (_, i) => `uniform sampler2D uMain${i};`).join('\n')}
uniform sampler2D uNoise;
uniform sampler2D uRamp;
uniform vec4 uColor;

out vec4 finalColor;

void main() {
  ${sampleMain(slots)}
  vec2 nz = texture(uNoise, vNoise).rg;
  float n = mix(nz.r, nz.g, vExtra.y);
  float shape = m.g;
  float e = vParam.y;
  float soft = max(vParam.z, 0.002);
  float v = shape * (0.35 + 0.9 * n);
  float mask = smoothstep(e, e + soft, v);
  float inten = clamp(m.r * (0.3 + 0.75 * n) * vParam.w, 0.0, 1.0) * mask;
  vec3 col = texture(uRamp, vec2(inten * 0.996 + 0.002, vParam.x)).rgb;
  float a = vExtra.x * uColor.a;
${mode === 'add'
    ? '  finalColor = vec4(col * a * smoothstep(0.0, 0.12, inten), 0.0);'
    : '  float k = mask * shape * a;\n  finalColor = vec4(col * k, k);'}
}
`;

/**
 * Shader vật liệu. slots 1: một atlas (main). slots > 1: lưới chung, mọi ô atlas trỏ tạm vào main, gán atlas thật bằng
 * setMaterialSlot khi một hệ VFX xin ô.
 */
export function makeMaterialShader(mode: 'add' | 'normal', main: Texture, noise: Texture, ramp: Texture, slots = 1) {
  const n = Math.max(1, slots);
  // Lưới chung cần textureGrad, dFdx (GLSL ES 3.0): Pixi chỉ biên dịch bản 3.0 khi mã có dòng version, không thì đổi về 1.0.
  const head = n > 1 ? '#version 300 es\n' : '';
  const glProgram = GlProgram.from({ vertex: head + vertex, fragment: head + fragment(mode, n), name: `vfx-material-${mode}-${n}` });
  const resources: Record<string, TextureSource> = { uNoise: noise.source, uRamp: ramp.source };
  for (let i = 0; i < n; i++) resources[`uMain${i}`] = main.source;
  return new Shader({ glProgram, resources });
}

/** Gán atlas cho ô i của shader lưới chung. */
export function setMaterialSlot(shader: Shader, i: number, main: Texture) {
  (shader.resources as Record<string, TextureSource>)[`uMain${i}`] = main.source;
}
