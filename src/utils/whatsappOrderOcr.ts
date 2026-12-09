export type WhatsAppOcrProgress = {
  percent: number;
  message: string;
};

export type WhatsAppOcrResult = {
  text: string;
  isDarkMode: boolean;
};

const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;
const MAX_SCREENSHOT_SIDE = 2000;
const MAX_UPSCALE = 2.4;

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function ensureAllowedScreenshotFile(file: File): void {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Envie uma imagem JPG, PNG ou WEBP.');
  }
  if (file.size <= 0) {
    throw new Error('A imagem selecionada está vazia.');
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    throw new Error('A imagem do print deve ter no máximo 8 MB.');
  }
}

async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível abrir o print enviado.'));
      image.src = url;
    });
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível preparar a imagem do print.'))),
      'image/png',
    );
  });
}

async function preprocessScreenshot(file: File): Promise<{ blob: Blob; isDarkMode: boolean }> {
  const image = await loadImageFromBlob(file);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const longest = Math.max(sourceWidth, sourceHeight, 1);

  let scale = MAX_SCREENSHOT_SIDE / longest;
  if (scale > 1) scale = Math.min(MAX_UPSCALE, scale);

  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('O navegador não conseguiu preparar o print para leitura.');
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);

  const imageData = context.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  const totalPixels = width * height;
  const greyValues = new Uint8Array(totalPixels);

  let luminanceSum = 0;
  for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
    const grey = Math.max(
      0,
      Math.min(255, Math.round(pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114)),
    );
    greyValues[p] = grey;
    luminanceSum += grey;
  }

  const meanLuminance = luminanceSum / Math.max(1, totalPixels);
  const isDarkMode = meanLuminance < 115;

  for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
    const base = isDarkMode ? 255 - greyValues[p] : greyValues[p];
    const contrasted = Math.max(0, Math.min(255, Math.round((base - 128) * 1.32 + 128)));
    pixels[i] = contrasted;
    pixels[i + 1] = contrasted;
    pixels[i + 2] = contrasted;
    pixels[i + 3] = 255;
  }

  context.putImageData(imageData, 0, 0);
  const blob = await canvasToPngBlob(canvas);
  return { blob, isDarkMode };
}

type CachedOcrWorker = {
  recognize(source: Blob): Promise<{ data: { text?: string } }>;
  terminate(): Promise<void>;
};

let cachedWorkerPromise: Promise<CachedOcrWorker> | null = null;
let activeProgressCallback: ((value: WhatsAppOcrProgress) => void) | undefined;
let cleanupBound = false;

async function getOcrWorker(onProgress?: (value: WhatsAppOcrProgress) => void): Promise<CachedOcrWorker> {
  activeProgressCallback = onProgress;

  if (!cachedWorkerPromise) {
    cachedWorkerPromise = import('tesseract.js')
      .then(({ createWorker }) =>
        createWorker('por', 1, {
          logger: (event) => {
            if (event.status === 'recognizing text' && typeof event.progress === 'number') {
              activeProgressCallback?.({
                percent: Math.round(25 + event.progress * 70),
                message: 'Lendo o texto do print no seu aparelho…',
              });
            }
          },
        }) as unknown as Promise<CachedOcrWorker>,
      )
      .catch((error) => {
        cachedWorkerPromise = null;
        throw error;
      });
  }

  if (!cleanupBound && typeof window !== 'undefined') {
    cleanupBound = true;
    window.addEventListener(
      'pagehide',
      () => {
        const current = cachedWorkerPromise;
        cachedWorkerPromise = null;
        activeProgressCallback = undefined;
        if (current) void current.then((worker) => worker.terminate()).catch(() => undefined);
      },
      { once: true },
    );
  }

  return cachedWorkerPromise;
}

export async function readWhatsAppOrderScreenshot(
  file: File,
  onProgress?: (value: WhatsAppOcrProgress) => void,
): Promise<WhatsAppOcrResult> {
  ensureAllowedScreenshotFile(file);

  onProgress?.({ percent: 10, message: 'Preparando a imagem do print…' });
  const { blob, isDarkMode } = await preprocessScreenshot(file);

  onProgress?.({
    percent: 22,
    message: isDarkMode
      ? 'Modo escuro detectado. Ajustando contraste para ler…'
      : 'Iniciando leitura do print no seu aparelho…',
  });

  const worker = await getOcrWorker(onProgress);
  try {
    const result = await worker.recognize(blob);
    const text = (result.data.text || '').replace(/\r/g, '').trim();
    onProgress?.({ percent: 100, message: 'Leitura do print concluída.' });
    return { text, isDarkMode };
  } finally {
    activeProgressCallback = undefined;
  }
}
