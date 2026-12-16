import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import type { FaceProportions } from './miniatureFace';

export type MiniaturePerson = {
  proportions: FaceProportions;
  hair: 'short' | 'long' | 'bun' | 'bald';
  glasses: boolean;
  beard: boolean;
  size: 'standard' | 'small';
};

type Shape = {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  minZ?: number;
  maxZ?: number;
};

function personShapes(person: MiniaturePerson, center: number, height: number): Shape[] {
  const shapes: Shape[] = [];
  const scale = height * (person.size === 'small' ? 0.78 : 1);
  const face = person.proportions;
  const add = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
    shapes.push({ x: center + x * scale, y: y * scale, z: 4 + z * scale, rx: rx * scale, ry: ry * scale, rz: rz * scale });
  };

  // Soles overlap the shared base; hands stay close enough to the body to fuse.
  for (const side of [-1, 1]) {
    add(side * 0.072, -0.047, 0.022, 0.072, 0.096, 0.041);
    add(side * 0.072, 0, 0.124, 0.062, 0.064, 0.118);
    add(side * 0.128, 0, 0.32, 0.063, 0.061, 0.106);
    add(side * 0.148, -0.008, 0.238, 0.049, 0.052, 0.055);
    add(side * 0.199 * face.width, 0.002, 0.717, 0.044, 0.058, 0.064);
  }
  add(0, 0, 0.275, 0.14, 0.086, 0.146);
  add(0, 0, 0.451, 0.082, 0.076, 0.107);
  add(0, 0, 0.713, 0.221 * face.width, 0.180, 0.247);
  add(0, -0.045, 0.617, 0.178 * face.width * face.jaw, 0.143, 0.148);

  const eyes = 0.093 * face.eyes;
  for (const side of [-1, 1]) {
    add(side * eyes, -0.151, 0.744, 0.049, 0.039, 0.047);
    if (person.glasses) {
      // Raised, fused frames instead of fragile free-standing arms.
      add(side * eyes, -0.165, 0.785, 0.058, 0.034, 0.027);
      add(side * (eyes + 0.038), -0.162, 0.746, 0.027, 0.038, 0.043);
    }
  }
  if (person.glasses) add(0, -0.178, 0.757, 0.064, 0.019, 0.019);
  add(0, -0.175, 0.688, 0.035 * face.nose, 0.047, 0.036);
  add(0, -0.174, 0.611, 0.070 * face.mouth, 0.028, 0.022);
  if (person.beard) add(0, -0.095, 0.572, 0.133 * face.jaw, 0.11, 0.095);

  if (person.hair !== 'bald') {
    add(0, 0.024, 0.837, 0.22 * face.width, 0.173, 0.136);
    add(-0.057, -0.058, 0.874, 0.152, 0.133, 0.088);
  }
  if (person.hair === 'long') {
    add(0, 0.075, 0.68, 0.215 * face.width, 0.140, 0.222);
    for (const side of [-1, 1]) add(side * 0.156, 0.044, 0.549, 0.080, 0.094, 0.161);
  }
  if (person.hair === 'bun') add(0, 0.088, 0.907, 0.096, 0.097, 0.087);
  return shapes;
}

export function buildMiniatureStl(people: MiniaturePerson[], height: number): ArrayBuffer {
  if (people.length < 1 || people.length > 4 || !Number.isFinite(height) || height < 55 || height > 120) {
    throw new Error('Escolha de uma a quatro pessoas e uma altura entre 55 e 120 mm.');
  }

  const spacing = height * 0.61;
  const halfWidth = (people.length - 1) * spacing / 2;
  const shapes = people.flatMap((person, index) => personShapes(person, index * spacing - halfWidth, height));
  // Channel across the base keeps each figure fused into the same printable part.
  shapes.push({ x: 0, y: 0, z: 2.5, rx: halfWidth + height * 0.33, ry: height * 0.26, rz: 8, minZ: 0.017, maxZ: 5.023 });

  const resolution = people.length === 1 ? 84 : 110;
  const halfSize = new Vector3(halfWidth + height * 0.40, height * 0.32, height * 0.58 + 4);
  const centerZ = height * 0.51 + 2;
  const material = new MeshBasicMaterial();
  const surface = new MarchingCubes(resolution, material, false, false, 160_000);
  try {
    surface.isolation = 0;
    surface.field.fill(-2);
    const dx = 2 * halfSize.x / resolution;
    const dy = 2 * halfSize.y / resolution;
    const dz = 2 * halfSize.z / resolution;
    const minX = -halfSize.x;
    const minY = -halfSize.y;
    const minZ = centerZ - halfSize.z;
    for (const shape of shapes) {
      const from = (center: number, radius: number, origin: number, step: number) =>
        Math.max(1, Math.floor((center - radius - origin) / step) - 2);
      const to = (center: number, radius: number, origin: number, step: number) =>
        Math.min(resolution - 2, Math.ceil((center + radius - origin) / step) + 2);
      const firstX = from(shape.x, shape.rx, minX, dx);
      const lastX = to(shape.x, shape.rx, minX, dx);
      const firstY = from(shape.y, shape.ry, minY, dy);
      const lastY = to(shape.y, shape.ry, minY, dy);
      const firstZ = from(shape.z, shape.rz, minZ, dz);
      const lastZ = to(shape.z, shape.rz, minZ, dz);
      for (let z = firstZ; z <= lastZ; z++) {
        const worldZ = minZ + z * dz;
        const zSquared = ((worldZ - shape.z) / shape.rz) ** 2;
        const floor = (worldZ - (shape.minZ ?? -Infinity)) / shape.rz;
        const ceiling = ((shape.maxZ ?? Infinity) - worldZ) / shape.rz;
        for (let y = firstY; y <= lastY; y++) {
          const yzSquared = ((minY + y * dy - shape.y) / shape.ry) ** 2 + zSquared;
          let offset = (z * resolution + y) * resolution + firstX;
          for (let x = firstX; x <= lastX; x++, offset++) {
            const radiusSquared = ((minX + x * dx - shape.x) / shape.rx) ** 2 + yzSquared;
            const strength = Math.min(1 - radiusSquared, floor, ceiling);
            surface.field[offset] = Math.max(surface.field[offset], strength);
          }
        }
      }
    }
    surface.update();
    const total = surface.geometry.drawRange.count;
    const positions = surface.geometry.getAttribute('position');
    if (!total || total > positions.count) throw new Error('A malha ultrapassou o limite de geração.');
    // STLExporter iterates the whole attribute, so discard the reserved tail first.
    const geometry = new BufferGeometry();
    try {
      const coords = Float32Array.from(positions.array.subarray(0, total * 3));
      geometry.setAttribute('position', new BufferAttribute(coords, 3));
      const mesh = new Mesh(geometry, material);
      // Ground the part and map its measured height to the requested millimeters.
      let bottom = Infinity;
      let top = -Infinity;
      for (let index = 2; index < coords.length; index += 3) {
        bottom = Math.min(bottom, coords[index]);
        top = Math.max(top, coords[index]);
      }
      const zScale = height / (top - bottom);
      mesh.scale.set(halfSize.x, halfSize.y, zScale);
      mesh.position.z = -bottom * zScale;
      mesh.updateMatrixWorld();
      const result = new STLExporter().parse(mesh, { binary: true });
      return result.buffer as ArrayBuffer;
    } finally {
      geometry.dispose();
    }
  } finally {
    surface.geometry.dispose();
    material.dispose();
  }
}
