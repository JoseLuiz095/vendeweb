export const MAX_STL_BYTES = 100 * 1024 * 1024;
export const MAX_STL_TRIANGLES = 2000000;

export type StlInspectionInfo = {
  format: 'binary' | 'ascii';
  triangles: number;
};

export type StlMeshMetrics = {
  format: 'binary' | 'ascii';
  triangles: number;
  sizeRaw: [number, number, number];
  surfaceAreaRaw2: number;
  volumeRaw3: number;
  openMeshFallback: boolean;
};

export type StlPrintEstimateOptions = {
  unit?: 'mm' | 'cm';
  infillPercent?: number;
  layerHeightMm?: number;
  wallLoops?: number;
  densityGPerCm3?: number;
  speedProfile?: 'fast' | 'standard';
  supports?: boolean;
};

export type StlPrintEstimate = {
  grams: number;
  hours: number;
  solidVolumeCm3: number;
  printedVolumeCm3: number;
  dimensionsMm: [number, number, number];
  dimensionsLabel: string;
  openMeshFallback: boolean;
};

export function inspectStl(buffer: ArrayBuffer): StlInspectionInfo {
  if (!buffer.byteLength || buffer.byteLength > MAX_STL_BYTES) {
    throw new Error('Use um STL de até 100 MiB para a prévia.');
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 84) {
    const count = new DataView(buffer).getUint32(80, true);
    if (84 + count * 50 === bytes.length) {
      if (!count || count > MAX_STL_TRIANGLES) {
        throw new Error('A prévia aceita até 2 milhões de triângulos. Simplifique uma cópia do modelo.');
      }
      return { format: 'binary' as const, triangles: count };
    }
  }
  const text = new TextDecoder().decode(bytes);
  if (!/^\s*solid\b/i.test(text) || !/^\s*endsolid\b/im.test(text)) {
    throw new Error('STL inválido ou incompleto.');
  }
  let triangles = 0;
  let vertices = 0;
  for (const unused of text.matchAll(/\bfacet\s+normal\b/gi)) {
    void unused;
    if (++triangles > MAX_STL_TRIANGLES) {
      throw new Error('A prévia aceita até 2 milhões de triângulos. Simplifique uma cópia do modelo.');
    }
  }
  for (const unused of text.matchAll(/\bvertex\s+/gi)) {
    void unused;
    vertices++;
  }
  if (!triangles || vertices !== triangles * 3) {
    throw new Error('STL sem triângulos válidos.');
  }
  return { format: 'ascii' as const, triangles };
}

export function validateStlPositions(values: ArrayLike<number>) {
  if (!values.length || values.length % 9 || values.length > MAX_STL_TRIANGLES * 9) {
    throw new Error('Geometria fora dos limites da prévia.');
  }
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i]) || Math.abs(values[i]) > 1e9) {
      throw new Error('O modelo contém coordenadas inválidas.');
    }
  }
}

export function createStlMetricsAccumulator() {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let originSet = false;
  let ox = 0;
  let oy = 0;
  let oz = 0;
  let signedVolume6 = 0;
  let area2 = 0;

  const addTriangle = (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
  ) => {
    for (const v of [x1, y1, z1, x2, y2, z2, x3, y3, z3]) {
      if (!Number.isFinite(v) || Math.abs(v) > 1e9) {
        throw new Error('O modelo contém coordenadas inválidas.');
      }
    }
    if (!originSet) {
      ox = x1;
      oy = y1;
      oz = z1;
      originSet = true;
    }
    if (x1 < minX) minX = x1;
    if (x2 < minX) minX = x2;
    if (x3 < minX) minX = x3;
    if (x1 > maxX) maxX = x1;
    if (x2 > maxX) maxX = x2;
    if (x3 > maxX) maxX = x3;

    if (y1 < minY) minY = y1;
    if (y2 < minY) minY = y2;
    if (y3 < minY) minY = y3;
    if (y1 > maxY) maxY = y1;
    if (y2 > maxY) maxY = y2;
    if (y3 > maxY) maxY = y3;

    if (z1 < minZ) minZ = z1;
    if (z2 < minZ) minZ = z2;
    if (z3 < minZ) minZ = z3;
    if (z1 > maxZ) maxZ = z1;
    if (z2 > maxZ) maxZ = z2;
    if (z3 > maxZ) maxZ = z3;

    const ux = x2 - x1;
    const uy = y2 - y1;
    const uz = z2 - z1;
    const vx = x3 - x1;
    const vy = y3 - y1;
    const vz = z3 - z1;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    area2 += Math.hypot(cx, cy, cz);

    const ax = x1 - ox;
    const ay = y1 - oy;
    const az = z1 - oz;
    const bx = x2 - ox;
    const by = y2 - oy;
    const bz = z2 - oz;
    const dx = x3 - ox;
    const dy = y3 - oy;
    const dz = z3 - oz;
    signedVolume6 += ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx);
  };

  return {
    addTriangle,
    finish(info: Pick<StlMeshMetrics, 'format' | 'triangles'>): StlMeshMetrics {
      const sx = Math.max(0, maxX - minX);
      const sy = Math.max(0, maxY - minY);
      const sz = Math.max(0, maxZ - minZ);
      const surfaceAreaRaw2 = area2 * 0.5;
      const rawVolume = Math.abs(signedVolume6) / 6;
      const openMeshFallback = rawVolume <= 1e-6 && surfaceAreaRaw2 > 0;
      const volumeRaw3 = openMeshFallback ? surfaceAreaRaw2 * 1.2 : rawVolume;

      return {
        format: info.format,
        triangles: info.triangles,
        sizeRaw: [sx, sy, sz],
        surfaceAreaRaw2,
        volumeRaw3,
        openMeshFallback,
      };
    },
  };
}

export function computeStlMeshMetrics(buffer: ArrayBuffer): StlMeshMetrics {
  const info = inspectStl(buffer);
  const {addTriangle, finish} = createStlMetricsAccumulator();
  if (info.format === 'binary') {
    const view = new DataView(buffer);
    for (let i = 0; i < info.triangles; i++) {
      const base = 84 + i * 50 + 12;
      addTriangle(
        view.getFloat32(base, true),
        view.getFloat32(base + 4, true),
        view.getFloat32(base + 8, true),
        view.getFloat32(base + 12, true),
        view.getFloat32(base + 16, true),
        view.getFloat32(base + 20, true),
        view.getFloat32(base + 24, true),
        view.getFloat32(base + 28, true),
        view.getFloat32(base + 32, true),
      );
    }
  } else {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const coords: number[] = [];
    for (const match of text.matchAll(/\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi)) {
      coords.push(Number(match[1]), Number(match[2]), Number(match[3]));
    }
    validateStlPositions(coords);
    for (let i = 0; i < coords.length; i += 9) {
      addTriangle(
        coords[i],
        coords[i + 1],
        coords[i + 2],
        coords[i + 3],
        coords[i + 4],
        coords[i + 5],
        coords[i + 6],
        coords[i + 7],
        coords[i + 8],
      );
    }
  }

  return finish(info);
}

export function estimatePrintFromStlMetrics(
  metrics: StlMeshMetrics,
  options: StlPrintEstimateOptions = {},
): StlPrintEstimate {
  const unitFactorMm = options.unit === 'cm' ? 10 : 1;
  const infillPercent = Math.max(0, Math.min(100, options.infillPercent ?? 15));
  const layerHeightMm = Math.max(0.08, Math.min(0.4, options.layerHeightMm ?? 0.2));
  const wallLoops = Math.max(1, Math.min(6, Math.trunc(options.wallLoops ?? 2)));
  const density = Math.max(0.5, Math.min(3, options.densityGPerCm3 ?? 1.24));
  const speedProfile = options.speedProfile ?? 'fast';
  const supports = Boolean(options.supports);

  const dxMm = metrics.sizeRaw[0] * unitFactorMm;
  const dyMm = metrics.sizeRaw[1] * unitFactorMm;
  const dzMm = metrics.sizeRaw[2] * unitFactorMm;

  const surfaceAreaMm2 = metrics.surfaceAreaRaw2 * unitFactorMm * unitFactorMm;
  const solidVolumeMm3 = metrics.volumeRaw3 * unitFactorMm * unitFactorMm * unitFactorMm;

  const surfaceAreaCm2 = surfaceAreaMm2 / 100;
  const solidVolumeCm3 = Math.max(0.05, solidVolumeMm3 / 1000);

  const wallThicknessCm = (wallLoops * 0.42) / 10;
  const topBottomThicknessCm = (8 * layerHeightMm) / 10;
  const avgSkinThicknessCm = (2 / 3) * wallThicknessCm + (1 / 3) * topBottomThicknessCm;

  const ratio = (surfaceAreaCm2 * avgSkinThicknessCm) / solidVolumeCm3;
  const shellFraction = 1 - Math.exp(-Math.max(0.05, ratio));
  const shellVolumeCm3 = solidVolumeCm3 * shellFraction;
  const interiorVolumeCm3 = Math.max(0, solidVolumeCm3 - shellVolumeCm3);
  const basePrintedCm3 = shellVolumeCm3 + interiorVolumeCm3 * (infillPercent / 100);
  const supportFactor = supports ? 1.18 : 1.03;
  const printedVolumeCm3 = basePrintedCm3 * supportFactor;

  const grams = Math.max(0.5, Math.round(printedVolumeCm3 * density * 10) / 10);

  const extrudedMm3 = printedVolumeCm3 * 1000;
  const baseFlowMm3PerSec = speedProfile === 'fast' ? 9.5 : 5.5;
  const flowMm3PerSec = baseFlowMm3PerSec * Math.pow(layerHeightMm / 0.2, 0.75);
  const extrusionSeconds = extrudedMm3 / Math.max(1, flowMm3PerSec);
  const layersCount = Math.max(1, dzMm / layerHeightMm);
  const travelAndLayerSeconds = layersCount * (speedProfile === 'fast' ? 1.1 : 1.6);
  const prepSeconds = 240;
  const hours = Math.max(0.05, Math.round(((extrusionSeconds + travelAndLayerSeconds + prepSeconds) / 3600) * 100) / 100);

  const fmtDim = (mm: number) =>
    (mm >= 100
      ? (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
      : mm.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
  const useCmLabel = Math.max(dxMm, dyMm, dzMm) >= 100;
  const dimensionsLabel = useCmLabel
    ? `${fmtDim(dxMm)} × ${fmtDim(dyMm)} × ${fmtDim(dzMm)} cm`
    : `${fmtDim(dxMm)} × ${fmtDim(dyMm)} × ${fmtDim(dzMm)} mm`;

  return {
    grams,
    hours,
    solidVolumeCm3: Math.round(solidVolumeCm3 * 100) / 100,
    printedVolumeCm3: Math.round(printedVolumeCm3 * 100) / 100,
    dimensionsMm: [
      Math.round(dxMm * 10) / 10,
      Math.round(dyMm * 10) / 10,
      Math.round(dzMm * 10) / 10,
    ],
    dimensionsLabel,
    openMeshFallback: metrics.openMeshFallback,
  };
}
