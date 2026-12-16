import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMiniatureStl } from '../src/printing/miniatureGeometry.ts';
import { neutralFace, readFaceProportions } from '../src/printing/miniatureFace.ts';
import { computeStlMeshMetrics, inspectStl } from '../src/printing/stlInspection.ts';

const adult = { proportions: neutralFace, hair: 'short', glasses: false, beard: false, size: 'standard' };
const shortFigure = { ...adult, hair: 'bun', size: 'small', glasses: true };

function assertClosedAndConnected(buffer) {
  const { triangles } = inspectStl(buffer);
  const data = new DataView(buffer);
  const points = new Map();
  const edges = new Map();
  const parents = [];
  let minZ = Infinity;
  function root(id) {
    while (parents[id] !== id) {
      parents[id] = parents[parents[id]];
      id = parents[id];
    }
    return id;
  }
  for (let index = 0; index < triangles; index++) {
    const vertices = Array.from({ length: 3 }, (_, corner) => {
      const offset = 96 + index * 50 + corner * 12;
      const xyz = [0, 4, 8].map((axis) => data.getFloat32(offset + axis, true));
      assert.ok(xyz.every(Number.isFinite));
      minZ = Math.min(minZ, xyz[2]);
      const key = xyz.map((axis) => Math.round(axis * 100000)).join(',');
      if (!points.has(key)) {
        points.set(key, parents.length);
        parents.push(parents.length);
      }
      return points.get(key);
    });
    for (let index = 0; index < 3; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % 3];
      assert.notEqual(a, b, 'aresta degenerada');
      const key = a < b ? a + ':' + b : b + ':' + a;
      edges.set(key, (edges.get(key) || 0) + 1);
      parents[root(a)] = root(b);
    }
  }
  for (const count of edges.values()) assert.equal(count, 2, 'aresta da malha sem dois triângulos adjacentes');
  assert.equal(new Set(parents.map((_, index) => root(index))).size, 1, 'as figuras devem estar unidas à base');
  assert.ok(Math.abs(minZ) < 0.001, 'a base deve assentar no plano Z=0');
}

test('gera STL individual fechado e com base plana', () => {
  const stl = buildMiniatureStl([adult], 85);
  assertClosedAndConnected(stl);
  const { sizeRaw, volumeRaw3 } = computeStlMeshMetrics(stl);
  assert.ok(Math.abs(sizeRaw[2] - 85) < 0.001);
  assert.ok(volumeRaw3 > 0);
});

test('gera até quatro figuras com penteados e tamanhos diferentes na mesma base', () => {
  const group = [adult, shortFigure, { ...adult, hair: 'long', beard: true }, { ...shortFigure, hair: 'bald' }];
  for (const height of [55, 120]) {
    const stl = buildMiniatureStl(group, height);
    assertClosedAndConnected(stl);
    const { sizeRaw } = computeStlMeshMetrics(stl);
    assert.ok(sizeRaw[0] > height * 2);
  }
  assert.throws(() => buildMiniatureStl([], 85), /quatro pessoas/);
  assert.throws(() => buildMiniatureStl([adult], 121), /altura/);
});

test('proporções medidas na foto alteram o STL', () => {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  points[10].y = 0.18;
  points[152].y = 0.85;
  points[234].x = 0.24;
  points[454].x = 0.76;
  const narrowFace = readFaceProportions(points, 0.9);
  points[234].x = 0.13;
  points[454].x = 0.87;
  const widerFace = readFaceProportions(points, 0.9);
  assert.ok(widerFace.width > narrowFace.width);
  const narrow = buildMiniatureStl([{ ...adult, proportions: narrowFace }], 85);
  const wide = buildMiniatureStl([{ ...adult, proportions: widerFace }], 85);
  assert.ok(computeStlMeshMetrics(wide).volumeRaw3 > computeStlMeshMetrics(narrow).volumeRaw3);
});
