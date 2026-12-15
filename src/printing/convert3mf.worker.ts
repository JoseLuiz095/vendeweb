import { read3mfGeometry } from './convert3mf';

self.onmessage = (event: MessageEvent<{buffer: ArrayBuffer; allowMetricsOnly: boolean}>) => {
  try {
    const result = read3mfGeometry(event.data.buffer, event.data.allowMetricsOnly);
    postMessage(result, {transfer: result.stl ? [result.stl] : []});
  } catch (error) {
    postMessage({error: error instanceof Error ? error.message : 'Não foi possível abrir este 3MF.'});
  }
};
