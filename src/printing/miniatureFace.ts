// Distances are roll-invariant and account for the image aspect ratio.
type Point = { x: number; y: number };

export type FaceProportions = {
  width: number;
  jaw: number;
  eyes: number;
  nose: number;
  mouth: number;
};

export const neutralFace: FaceProportions = { width: 1, jaw: 1, eyes: 1, nose: 1, mouth: 1 };

const ratio = (value: number, low = 0.76, high = 1.24) => Math.min(high, Math.max(low, value));

export function readFaceProportions(points: Point[], aspect = 1): FaceProportions {
  const between = (a: number, b: number) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const height = between(10, 152);
  const width = between(234, 454);
  if (!Number.isFinite(width + height) || width <= 0 || height <= 0) {
    throw new Error('Use uma foto de frente, com o rosto inteiro visível.');
  }
  return {
    width: ratio(width / height / 0.85),
    jaw: ratio(between(172, 397) / width / 0.73),
    eyes: ratio(between(33, 263) / width / 0.66),
    nose: ratio(between(98, 327) / width / 0.23),
    mouth: ratio(between(61, 291) / width / 0.36),
  };
}
