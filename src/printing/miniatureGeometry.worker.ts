import { buildMiniatureStl, type MiniaturePerson } from './miniatureGeometry';

self.onmessage = ({ data }: MessageEvent<{ people: MiniaturePerson[]; height: number }>) => {
  try {
    const buffer = buildMiniatureStl(data.people, data.height);
    self.postMessage({ buffer }, { transfer: [buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Falha ao gerar a miniatura.' });
  }
};
