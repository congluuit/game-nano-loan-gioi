// Lớp không khí dùng chung: bộ hạt, lọc màu theo mùa và giờ, cờ tắt chuyển động. Xem đầu từng file.
export { mountAmbient, KIND_COUNT } from './AmbientLayer';
export type { AmbientHandle, AmbientOpts } from './AmbientLayer';
export { createAmbientPixi } from './AmbientPixi';
export type { AmbientPixi, AmbientPixiOpts } from './AmbientPixi';
export { mountGrade, setPixiGrade, tweenMatrix } from './grade';
export type { GradeHandle } from './grade';
export { currentScene, watchScene } from './scene';
export { motionOff, qualityFactor, watchMotion } from './motion';
