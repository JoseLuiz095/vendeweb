export type Palette = 'brown' | 'white' | 'sepia';

export type ReliefMesh = {
  vertices: Float32Array;
  indices: Uint32Array;
  width: number;
  height: number;
  palette: Palette;
  stops: number[];
  peak: number;
};

export function buildRelief(pixels: Uint8Array | Uint8ClampedArray, nx: number, ny: number, settings: {
  width: number;
  height: number;
  background: string;
  tolerance: number;
  isolate: boolean;
  margin: boolean;
  outline: boolean;
  relief: number;
  palette: Palette;
}): ReliefMesh;
export function exportSTL(mesh: ReliefMesh): ArrayBuffer;
export function export3MF(mesh: ReliefMesh): BlobPart[];
