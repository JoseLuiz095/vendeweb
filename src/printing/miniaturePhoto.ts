import { FaceLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryPath from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import { readFaceProportions } from './miniatureFace';

const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export function createMiniatureDetector() {
  return FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 2,
  });
}

export async function readMiniaturePhoto(file: File, detector: Promise<FaceLandmarker>) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Este navegador não conseguiu ler a foto.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { faceLandmarks } = (await detector).detect(canvas);
    if (!faceLandmarks.length) throw new Error('Use uma foto de frente, com o rosto inteiro visível.');
    if (faceLandmarks.length > 1) throw new Error('Use uma foto por pessoa. Para famílias, adicione as pessoas separadamente.');
    return readFaceProportions(faceLandmarks[0], canvas.width / canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}
