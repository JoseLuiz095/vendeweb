import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/ferramentas/imagem-em-relevo.js', import.meta.url), 'utf8');
const { buildRelief, exportSTL, export3MF, meshColor, crc32 } = runInNewContext(
  source.replace(/\nstart\(\);\s*$/, '\n({ buildRelief, exportSTL, export3MF, meshColor, crc32 });'),
  { TextEncoder },
);
const nx = 17;
const ny = 19;
const pixels = new Uint8Array(nx * ny * 4);
for (let y = 0; y < ny; y++) {
  for (let x = 0; x < nx; x++) {
    const inside = x > 4 && x < 12 && y > 4 && y < 14;
    const tone = x === 8 ? 28 : 114;
    pixels.set(inside ? [tone, tone, tone, 255] : [250, 240, 222, 255], (y * nx + x) * 4);
  }
}

const settings = {
  width: 180, height: 216, isolate: true, background: '#faf0de', tolerance: 29,
  margin: true, outline: true, relief: 1.44, palette: 'sepia',
};

test('creates a closed, positively oriented relief with a flat base', () => {
  const { vertices, indices, peak } = buildRelief(pixels, nx, ny, settings);
  assert.ok(peak > 2.7 && peak < 3.05);
  assert.ok(Math.abs(vertices[2] - 1.6) < 0.0001);
  assert.ok(vertices.some((value, index) => index % 3 === 2 && value === 0));
  assert.equal(vertices[(nx - 1) * 3], 180);
  assert.equal(vertices[(nx * (ny - 1)) * 3 + 1], 216);
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    assert.equal(new Set(ids).size, 3);
    const [a, b, c] = ids.map(id => vertices.slice(id * 3, id * 3 + 3));
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let j = 0; j < 3; j++) {
      const u = ids[j];
      const v = ids[(j + 1) % 3];
      const key = [Math.min(u, v), Math.max(u, v)].join(':');
      const edge = edges.get(key) || { count: 0, direction: 0 };
      edge.count++;
      edge.direction += u < v ? 1 : -1;
      edges.set(key, edge);
    }
  }
  assert.ok([...edges.values()].every(({ count, direction }) => count === 2 && direction === 0));
  assert.ok(volume > 180 * 216 * 1.6);
});

test('exports the same closed mesh as STL and a color-tagged 3MF package', () => {
  const mesh = buildRelief(pixels, nx, ny, settings);
  const triangles = mesh.indices.length / 3;
  const stl = new DataView(exportSTL(mesh));
  assert.equal(stl.getUint32(80, true), triangles);
  assert.equal(stl.byteLength, 84 + 50 * triangles);

  const blocks = export3MF(mesh);
  const entries = new Map();
  for (let index = 0; index < 9; index += 3) {
    const header = new DataView(blocks[index]);
    const bytes = blocks[index + 2];
    assert.equal(header.getUint32(0, true), 0x04034b50);
    assert.equal(header.getUint32(18, true), bytes.length);
    assert.equal(header.getUint32(14, true), crc32(bytes));
    const name = new TextDecoder().decode(blocks[index + 1]);
    entries.set(name, new TextDecoder().decode(bytes));
  }
  assert.match(entries.get('_rels/.rels'), /Target="\/3D\/3dmodel\.model"/);
  const model = entries.get('3D/3dmodel.model');
  assert.match(model, /unit="millimeter"/);
  assert.equal([...model.matchAll(/<triangle /g)].length, triangles);
  assert.deepEqual([...new Set([...model.matchAll(/p1="(\d)"/g)].map(match => Number(match[1])))].sort(), [0, 1, 2, 3]);
  assert.equal(meshColor(1.6, mesh.stops), 0);
  const negative = buildRelief(pixels, nx, ny, { ...settings, palette: 'white' });
  assert.deepEqual(Array.from(negative.vertices), Array.from(mesh.vertices));
  assert.match(new TextDecoder().decode(export3MF(negative)[8]), /<base name="Marrom" displaycolor="#714831"\/><base name="Branco"/);
});
